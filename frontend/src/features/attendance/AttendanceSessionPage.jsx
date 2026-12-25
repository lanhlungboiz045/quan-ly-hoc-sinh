import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getAttendanceSession, listResource, saveAttendanceSession } from "../../api.js";
import { formatDateTime } from "../../lib/clock.js";
import { downloadCsv } from "../../lib/csv.js";
import { statusNames } from "../../lib/format.js";
import { keys, invalidateRelated } from "../../lib/queries.js";
import { useSession } from "../../lib/session.js";
import ConfirmDialog from "../../components/ConfirmDialog.jsx";
import { TableSkeleton } from "../../components/LoadingSkeleton.jsx";
import {
  ATTENDANCE_STATUSES,
  buildRecords,
  countMarked,
  draftFromRoster,
  groupSchedulesByClass,
  markAll,
  mergeAttendanceRecords,
  pickDefaultSchedule,
  schedulesOfClass,
  setNote,
  setStatus,
} from "./sessionState.js";

const shortcutKeys = ["1", "2", "3", "4"];

export default function AttendanceSessionPage() {
  const { user, notify } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  // Nháp tách khỏi cache server: tải lại ngầm không ghi đè thao tác chưa lưu.
  const [edited, setEdited] = useState(null);
  const [pendingScheduleId, setPendingScheduleId] = useState(null);
  const scheduleId = searchParams.get("session") || "";
  const setScheduleId = useCallback((id) => setSearchParams({ session: id }), [setSearchParams]);

  const schedulesQuery = useQuery({
    queryKey: keys.schedules,
    queryFn: () => listResource("schedules"),
  });
  const schedules = useMemo(() => schedulesQuery.data || [], [schedulesQuery.data]);

  const sessionQuery = useQuery({
    queryKey: keys.attendanceSession(scheduleId),
    queryFn: () => getAttendanceSession(scheduleId),
    enabled: Boolean(scheduleId),
  });
  const session = sessionQuery.data || null;
  const roster = session?.roster || [];

  const dirty = edited?.scheduleId === scheduleId;
  const draft = dirty ? edited.entries : draftFromRoster(roster);
  const saveMutation = useMutation({
    mutationFn: ({ id, records }) => saveAttendanceSession(id, records),
    onMutate: async ({ id, records }) => {
      const key = keys.attendanceSession(id);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData(key);
      queryClient.setQueryData(key, mergeAttendanceRecords(previous, records));
      return { key, previous };
    },
    onSuccess: (result, { id }, context) => {
      queryClient.setQueryData(context.key, (current) => mergeAttendanceRecords(current, result.records));
      setEdited((current) => (current?.scheduleId === String(id) ? null : current));
      notify("Đã lưu điểm danh buổi học.");
    },
    onError: (error, _variables, context) => {
      if (context) queryClient.setQueryData(context.key, context.previous);
      // Nháp vẫn giữ để sửa/thử lại; không hiển thị Đã lưu khi server từ chối.
      notify(error.message, "error");
    },
    onSettled: () => invalidateRelated(queryClient, "attendance"),
  });
  const busy = saveMutation.isPending;

  useEffect(() => {
    if (schedulesQuery.error) notify(schedulesQuery.error.message, "error");
  }, [schedulesQuery.error, notify]);
  useEffect(() => {
    if (sessionQuery.error) notify(sessionQuery.error.message, "error");
  }, [sessionQuery.error, notify]);

  // Chọn buổi mặc định khi URL chưa có, hoặc thay buổi vừa bị xoá.
  useEffect(() => {
    if (!schedules.length) return;
    if (schedules.some((item) => String(item.id) === scheduleId)) return;
    const preferred = pickDefaultSchedule(schedules);
    if (preferred) setScheduleId(String(preferred.id));
  }, [schedules, scheduleId, setScheduleId]);

  // Hộp chọn nhóm theo lớp để còn chuyển lớp được; còn "Buổi trước/Sau" chỉ
  // đi trong các buổi của lớp đang chọn, không nhảy sang lớp khác cùng ngày.
  const grouped = useMemo(() => groupSchedulesByClass(schedules), [schedules]);
  const currentClassId = schedules.find((item) => String(item.id) === scheduleId)?.class_id;
  const classOrdered = useMemo(() => schedulesOfClass(schedules, currentClassId), [schedules, currentClassId]);
  const classIndex = classOrdered.findIndex((item) => String(item.id) === scheduleId);
  const marked = countMarked(draft);
  const present = Object.values(draft).filter((entry) => entry.status === "PRESENT").length;
  const unmarked = Math.max(0, roster.length - marked);

  function editDraft(transform) {
    if (busy || !session) return;
    setEdited((current) => ({
      scheduleId,
      entries: transform(current?.scheduleId === scheduleId ? current.entries : draftFromRoster(roster)),
    }));
  }
  function updateStatus(enrollmentId, status) {
    editDraft((current) => setStatus(current, enrollmentId, status));
  }
  function updateNote(enrollmentId, note) {
    editDraft((current) => setNote(current, enrollmentId, note));
  }

  function changeSchedule(nextId) {
    if (busy || nextId === scheduleId) return;
    if (dirty) {
      setPendingScheduleId(nextId);
      return;
    }
    setEdited(null);
    setScheduleId(nextId);
  }

  function confirmDiscardAndSwitch() {
    if (!pendingScheduleId) return;
    const nextId = pendingScheduleId;
    setPendingScheduleId(null);
    setEdited(null);
    setScheduleId(nextId);
  }

  function save() {
    if (session && !busy) saveMutation.mutate({ id: session.schedule.id, records: buildRecords(draft) });
  }

  function exportCsv() {
    if (!session) return;
    const headers = ["Mã buổi học", "Lớp", "Thời gian học", "Mã học sinh", "Họ tên", "Chuyên cần", "Ghi chú"];
    const rows = roster.map((row) => {
      const entry = draft[row.enrollment_id] || {};
      return [
        session.schedule.id,
        session.schedule.class_name,
        session.schedule.starts_at,
        row.student_id,
        row.full_name,
        statusNames[entry.status] || "",
        entry.note || "",
      ];
    });
    downloadCsv(
      `chuyen-can-${session.schedule.id}-${String(session.schedule.starts_at).slice(0, 10)}.csv`,
      headers,
      rows,
    );
  }

  function handleKeyDown(event) {
    if (event.ctrlKey || event.altKey || event.metaKey || event.target.closest?.("input")) return;
    const index = shortcutKeys.indexOf(event.key);
    if (index < 0) return;
    const row = event.target.closest?.("tr[data-enrollment]");
    if (!row) return;
    event.preventDefault();
    updateStatus(Number(row.dataset.enrollment), ATTENDANCE_STATUSES[index]);
  }

  if (schedulesQuery.isPending)
    return (
      <section>
        <div className="page-heading">
          <div>
            <p className="muted">Điểm danh theo buổi học</p>
          </div>
        </div>
        <TableSkeleton columns={3} rows={6} />
      </section>
    );

  if (schedulesQuery.isError && !schedules.length)
    return (
      <section>
        <p role="alert">Không tải được lịch học.</p>
        <button type="button" onClick={() => schedulesQuery.refetch()}>
          Thử lại
        </button>
      </section>
    );

  if (!schedules.length) {
    const teacher = user?.role === "TEACHER";
    return (
      <section>
        <div className="page-heading">
          <div>
            <p className="muted">Điểm danh theo buổi học</p>
          </div>
        </div>
        <div className="empty-state">
          <strong>{teacher ? "Chưa có buổi học nào của lớp bạn phụ trách." : "Chưa có buổi học nào."}</strong>
          <p>
            {teacher
              ? "Liên hệ quản trị viên để được phân công lớp và xếp lịch học. Buổi học của lớp được gán sẽ xuất hiện ở đây."
              : "Tạo buổi học ở màn Lịch học trước, sau đó quay lại đây để điểm danh cả lớp trong một lần."}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="attendance-page">
      <div className="attendance-controls">
        <div className="attendance-session-select">
          <label>
            Buổi học
            <select disabled={busy} value={scheduleId} onChange={(event) => changeSchedule(event.target.value)}>
              {grouped.map((group) => (
                <optgroup key={group.classId} label={group.className}>
                  {group.items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {group.className} · {formatDateTime(item.starts_at)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="attendance-session-nav">
            <button type="button" className="plain-button" aria-label="Buổi trước" disabled={busy || classIndex <= 0}
              onClick={() => changeSchedule(String(classOrdered[classIndex - 1].id))}>‹</button>
            <button type="button" className="plain-button" aria-label="Buổi sau" disabled={busy || classIndex < 0 || classIndex >= classOrdered.length - 1}
              onClick={() => changeSchedule(String(classOrdered[classIndex + 1].id))}>›</button>
          </div>
        </div>
        <div className="attendance-session-summary">
          <span>{marked}/{roster.length} đã điểm danh{dirty ? " · chưa lưu" : ""}</span>
          <span><strong>{present}</strong> có mặt</span>
          <span><strong>{unmarked}</strong> chưa điểm danh</span>
        </div>
        <div className="attendance-actions">
          <button type="button" className="plain-button" disabled={!roster.length} onClick={exportCsv}>Xuất CSV</button>
          <button type="button" className="plain-button" disabled={!roster.length || busy}
            onClick={() => editDraft((current) => markAll(roster, current, "PRESENT"))}>Tất cả có mặt</button>
          <button type="button" disabled={!dirty || busy} onClick={save}>
            {busy ? "Đang lưu…" : dirty ? "Lưu buổi học" : "Đã lưu"}
          </button>
        </div>
      </div>

      {sessionQuery.isError && (
        <div className="notice error" role="alert">
          Không tải được sổ điểm danh.{" "}
          <button type="button" className="plain-button" onClick={() => sessionQuery.refetch()}>
            Thử lại
          </button>
        </div>
      )}
      {sessionQuery.isPending ? (
        <TableSkeleton columns={3} rows={6} />
      ) : !session ? null : !roster.length ? (
        <div className="empty-state">
          <strong>Lớp chưa có học sinh.</strong>
          <p>Chỉ học sinh có hiệu lực vào ngày của buổi học mới xuất hiện trong danh sách.</p>
        </div>
      ) : (
        <div className="table-scroll">
          <table className="attendance-table" onKeyDown={handleKeyDown}>
            <caption className="sr-only">Điểm danh buổi {formatDateTime(session.schedule.starts_at)}</caption>
            <thead>
              <tr>
                <th scope="col">Học sinh</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              {roster.map((row) => (
                <tr key={row.enrollment_id} data-enrollment={row.enrollment_id}>
                  <td>
                    <span className="student-name">{row.full_name}</span>
                    {row.contact_phone && <small className="student-phone">{row.contact_phone}</small>}
                  </td>
                  <td>
                    <div className="status-group" role="group" aria-label={`Chuyên cần của ${row.full_name}`}>
                      {ATTENDANCE_STATUSES.map((status, index) => (
                        <button
                          key={status}
                          type="button"
                          disabled={busy}
                          aria-pressed={draft[row.enrollment_id]?.status === status}
                          className={`status-choice is-${status.toLowerCase()}`}
                          title={`${statusNames[status]} (phím ${index + 1})`}
                          onClick={() => updateStatus(row.enrollment_id, status)}
                        >
                          {statusNames[status]}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td>
                    <input
                      className="note-input"
                      disabled={busy}
                      value={draft[row.enrollment_id]?.note || ""}
                      placeholder="—"
                      aria-label={`Ghi chú cho ${row.full_name}`}
                      onChange={(event) => updateNote(row.enrollment_id, event.target.value)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {roster.length > 0 && (
        <p className="session-hint">
          Mẹo: chọn trạng thái bằng phím 1–4 sau khi bấm vào một nút trạng thái. Nghỉ có phép không bị tính vào mẫu số chuyên cần.
        </p>
      )}
      {pendingScheduleId && (
        <ConfirmDialog
          title="Bỏ thay đổi chưa lưu?"
          description="Buổi học này có thay đổi điểm danh chưa lưu. Chuyển sang buổi khác sẽ bỏ các thay đổi đó."
          confirmLabel="Bỏ thay đổi"
          busy={busy}
          onCancel={() => setPendingScheduleId(null)}
          onConfirm={confirmDiscardAndSwitch}
        />
      )}
    </section>
  );
}
