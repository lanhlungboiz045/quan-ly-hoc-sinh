// Buổi nghỉ và buổi bù. Mọi lệnh ghi khóa dòng buổi học trước khi kiểm tra, để báo nghỉ,
// xếp bù và điểm danh cùng lúc không chen vào nhau.
import { withTransaction } from "./db.js";
import { badRequest, HttpError } from "./http.js";
import { one } from "./query.js";

const conflict = (message) => new HttpError(message, 409);

const selectForUpdate = (client, id) => one(client, `SELECT id, class_id, starts_at, cancelled_at, makeup_for
  FROM schedules WHERE id = $1 FOR UPDATE`, [id]);

export async function lockSession(client, id) {
  const session = await selectForUpdate(client, id);
  if (!session) throw new HttpError("Không tìm thấy buổi học.", 404);
  return session;
}

// Điểm danh được từ đầu ngày học, không đợi tới giờ học.
export async function lockSessionForAttendance(client, id, today) {
  const session = await lockSession(client, id);
  if (session.cancelled_at) throw conflict("Buổi học đã báo nghỉ nên không điểm danh được.");
  const day = session.starts_at.slice(0, 10);
  if (day > today) throw conflict(`Chưa đến ngày học, từ ngày ${day.split("-").reverse().join("/")} mới điểm danh được.`);
  return session;
}

export async function hasAttendance(client, id) {
  return Boolean(await one(client, "SELECT 1 FROM attendance_records WHERE schedule_id = $1 LIMIT 1", [id]));
}

const hasMakeup = async (client, id) => Boolean(await one(client, "SELECT 1 FROM schedules WHERE makeup_for = $1", [id]));

export async function refuseIfMakeupExists(client, id) {
  if (await hasMakeup(client, id)) throw conflict("Buổi nghỉ đã xếp buổi bù. Hãy xóa buổi bù trước.");
}

function requireCancelled(session) {
  if (!session.cancelled_at) throw conflict("Buổi học này không báo nghỉ.");
}

async function lockCancelledSession(client, id) {
  requireCancelled(await lockSession(client, id));
}

export function createCancellations(db, { insertSchedule }) {
  return {
    // Báo lần hai không đổi gì, để giữ người và giờ báo đầu tiên.
    async cancel(id, userId, { makeupSkipped = false } = {}) {
      await withTransaction(db, async (client) => {
        const session = await lockSession(client, id);
        if (session.cancelled_at) return;
        if (await hasAttendance(client, id)) {
          throw conflict("Buổi học đã có điểm danh nên không báo nghỉ được. Quản lý cần xóa điểm danh của buổi này trước.");
        }
        await client.query(`UPDATE schedules SET cancelled_at = CURRENT_TIMESTAMP, cancelled_by = $1, makeup_skipped = $2,
          updated_at = CURRENT_TIMESTAMP WHERE id = $3`, [userId, makeupSkipped, id]);
      });
    },
    // Xóa cả dấu "đã báo phụ huynh": báo nghỉ lại thì phải báo lại.
    async restore(id) {
      await withTransaction(db, async (client) => {
        await lockCancelledSession(client, id);
        await refuseIfMakeupExists(client, id);
        await client.query(`UPDATE schedules SET cancelled_at = NULL, cancelled_by = NULL, cancel_notified_at = NULL,
          cancel_notified_by = NULL, makeup_skipped = FALSE, updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [id]);
      });
    },
    async setMakeupSkipped(id, skipped) {
      await withTransaction(db, async (client) => {
        await lockCancelledSession(client, id);
        if (skipped) await refuseIfMakeupExists(client, id);
        await client.query("UPDATE schedules SET makeup_skipped = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2", [skipped, id]);
      });
    },
    // userId null là hoàn tác. COALESCE giữ người và giờ báo đầu tiên khi hai quản lý cùng bấm.
    async setCancelNotified(id, userId) {
      const assignment = userId === null
        ? "cancel_notified_at = NULL, cancel_notified_by = NULL"
        : "cancel_notified_at = COALESCE(cancel_notified_at, CURRENT_TIMESTAMP), cancel_notified_by = COALESCE(cancel_notified_by, $2)";
      await withTransaction(db, async (client) => {
        await lockCancelledSession(client, id);
        await client.query(`UPDATE schedules SET ${assignment}, updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
          userId === null ? [id] : [id, userId]);
      });
    },
    async createMakeup(originalId, data, userId) {
      return withTransaction(db, async (client) => {
        const original = await selectForUpdate(client, originalId);
        if (original?.class_id !== data.class_id) throw badRequest("Buổi nghỉ cần bù không hợp lệ.");
        requireCancelled(original);
        if (await hasMakeup(client, originalId)) throw conflict("Buổi nghỉ này đã có buổi bù.");
        await client.query("UPDATE schedules SET makeup_skipped = FALSE, updated_at = CURRENT_TIMESTAMP WHERE id = $1", [originalId]);
        return insertSchedule(client, data, userId, originalId);
      });
    },
    // count: số lượt điểm danh người dùng đã thấy khi đồng ý xóa, là chuỗi trên đường dẫn.
    async clearAttendance(id, count) {
      if (typeof count !== "string" || !/^\d+$/.test(count)) throw badRequest("Thiếu số lượt điểm danh đang thấy.");
      await withTransaction(db, async (client) => {
        await lockSession(client, id);
        const { rows } = await client.query("DELETE FROM attendance_records WHERE schedule_id = $1 RETURNING id", [id]);
        // Báo lỗi ở đây thì transaction trả lại các lượt vừa xóa.
        if (rows.length !== Number(count)) throw conflict("Điểm danh của buổi này vừa thay đổi. Hãy tải lại rồi thử lại.");
      });
    },
  };
}
