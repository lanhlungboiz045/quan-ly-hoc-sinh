import { rules } from "../../../../shared/validation.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getAttendanceSession, listResource, saveAttendanceSession } from "../../api.js";
import { formatDateTime } from "../../lib/clock.js";
import { exportTable } from "../../lib/excelFile.js";
import { attendanceExport } from "../../lib/exportConfig.js";
import { formatDay, statusNames } from "../../lib/format.js";
import { keys, invalidateRelated } from "../../lib/queries.js";
import { useSession } from "../../lib/session.js";
import useUnsavedGuard from "../../lib/useUnsavedGuard.js";
import ConfirmDialog from "../../components/ConfirmDialog.jsx";
import { TableSkeleton } from "../../components/LoadingSkeleton.jsx";
import { weekPath } from "../schedules/weekState.js";
import {
  ATTENDANCE_STATUSES,
  buildRecords,
  countMarked,
  draftFromRoster,
  groupSchedulesByClass,
  markAll,
  mergeAttendanceRecords,
  schedulesOfClass,
  selectableSchedules,
  setNote,
  setStatus,
} from "./sessionState.js";

const shortcutKeys = ["1", "2", "3", "4"];
const sessionOf = ({ search }) => new URLSearchParams(search).get("session");
// Đổi buổi trên cùng màn cũng là rời buổi đang mở.
const leavesSession = ({ currentLocation, nextLocation }) =>
  nextLocation.pathname !== currentLocation.pathname || sessionOf(nextLocation) !== sessionOf(currentLocation);

export default function AttendanceSessionPage() {
  const { notify } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  // Nháp tách khỏi cache server: tải lại ngầm không ghi đè thao tác chưa lưu.
  const [edited, setEdited] = useState(null);
  const pickerRef = useRef(null);
  const scheduleId = searchParams.get("session") || "";
  const setScheduleId = useCallback((id) => setSearchParams({ session: id }), [setSearchParams]);

  const schedulesQuery = useQuery({
    queryKey: keys.schedules,
    queryFn: () => listResource("schedules"),
  });
  const sessionQuery = useQuery({
    queryKey: keys.attendanceSession(scheduleId),
    queryFn: () => getAttendanceSession(scheduleId),
    enabled: Boolean(scheduleId),
    // Mất mạng thì báo lỗi ngay, không treo chờ có mạng: nút Tải lại phải luôn có kết quả.
    networkMode: "always",
    // "always" tắt luôn việc tự tải lại khi có mạng trở lại, nên phải bật riêng.
    refetchOnReconnect: true,
  });
  const session = sessionQuery.data || null;
  const roster = session?.roster || [];

  // Danh sách lịch lưu tạm có thể chưa có buổi vừa được người khác tạo: ghép buổi đang mở vào
  // để hộp chọn và "Buổi trước/Sau" vẫn đúng.
  const listed = schedulesQuery.data;
  const missingFromList = Boolean(session && listed && !listed.some((item) => String(item.id) === scheduleId));
  const schedules = useMemo(
    () => selectableSchedules(missingFromList ? [...listed, session.schedule] : listed, scheduleId),
    [listed, missingFromList, session, scheduleId],
  );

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
  // Buổi có thể bị báo nghỉ trong lúc đang điểm danh: khóa sổ nhưng giữ nháp, rời trang vẫn hỏi.
  const cancelled = Boolean(session?.schedule.cancelled);
  // Máy chủ cho biết buổi học chưa tới ngày.
  const upcoming = !cancelled && Boolean(session?.schedule.upcoming);
  const closed = cancelled || upcoming;
  const locked = busy || closed;

  useEffect(() => {
    if (schedulesQuery.error) notify(schedulesQuery.error.message, "error");
  }, [schedulesQuery.error, notify]);
  useEffect(() => {
    if (sessionQuery.error) notify(sessionQuery.error.message, "error");
  }, [sessionQuery.error, notify]);

  // Chỉ 404 của chính buổi học mới có nghĩa là buổi không còn.
  const sessionGone = !scheduleId || sessionQuery.error?.status === 404;
  const { asking, stay } = useUnsavedGuard(dirty, leavesSession, !sessionGone);

  // Tải lại danh sách lịch nhiều nhất một lần cho mỗi buổi được mở, để không lặp mãi.
  const { isFetching: schedulesFetching, refetch: refetchSchedules } = schedulesQuery;
  const refetchedFor = useRef("");
  useEffect(() => {
    if (!missingFromList || schedulesFetching || refetchedFor.current === scheduleId) return;
    refetchedFor.current = scheduleId;
    void refetchSchedules();
  }, [missingFromList, schedulesFetching, scheduleId, refetchSchedules]);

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
    if (locked || !session) return;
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
    setScheduleId(nextId);
  }

  function save() {
    if (session && !locked) saveMutation.mutate({ id: session.schedule.id, records: buildRecords(draft) });
  }

  // Báo nghỉ có thể đã được hoàn tác ở nơi khác. Lượt tải lỗi được báo qua sessionQuery.error.
  async function reload(event) {
    if (sessionQuery.isFetching) return;
    const button = event.currentTarget;
    const { data } = await sessionQuery.refetch();
    // Sổ mở khóa thì nút này biến mất: đưa tiêu điểm về hộp chọn buổi, trừ khi người dùng đã sang chỗ khác.
    const stayed = [document.body, button].includes(document.activeElement);
    if (stayed && data && !data.schedule.cancelled) pickerRef.current?.focus();
  }

  function exportExcel() {
    if (!session) return;
    exportTable(attendanceExport(session.schedule), roster.map((row) => ({ ...row, ...draft[row.enrollment_id] })), notify);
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

  if (sessionGone) return <Navigate to="/today" replace />;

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

  if (schedulesQuery.isError && !listed)
    return (
      <section>
        <p role="alert">Không tải được lịch học.</p>
        <button type="button" onClick={() => schedulesQuery.refetch()}>
          Thử lại
        </button>
      </section>
    );

  return (
    <section className="attendance-page">
      <div className="attendance-controls">
        <div className="attendance-session-select">
          <label>
            Buổi học
            <select ref={pickerRef} disabled={busy} value={scheduleId} onChange={(event) => changeSchedule(event.target.value)}>
              {classIndex < 0 && <option value={scheduleId}>Buổi đang mở</option>}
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
          <span className={dirty ? "is-dirty" : undefined}>{dirty ? "Có thay đổi chưa lưu" : `${marked}/${roster.length} đã điểm danh`}</span>
          <span><strong>{present}</strong> có mặt</span>
          <span><strong>{unmarked}</strong> chưa điểm danh</span>
        </div>
        <div className="attendance-actions">
          <button type="button" className="plain-button" disabled={!roster.length || cancelled} onClick={exportExcel}>Xuất Excel</button>
          <button type="button" className="plain-button" disabled={!roster.length || locked}
            onClick={() => editDraft((current) => markAll(roster, current, "PRESENT"))}>Tất cả có mặt</button>
          {(dirty || !closed) && (
            <button type="button" disabled={!dirty || locked} onClick={save}>
              {busy ? "Đang lưu…" : dirty ? "Lưu buổi học" : "Đã lưu"}
            </button>
          )}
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
      {cancelled && (
        <div className="notice is-cancelled" role="status">
          <span>Buổi học này đã báo nghỉ nên không điểm danh.</span>
          <span className="notice-actions">
            <Link to={weekPath(session.schedule)}>Xem trong lịch</Link>
            {/* aria-disabled thay cho disabled để nút không mất tiêu điểm trong lúc tải. */}
            <button type="button" className="plain-button" aria-disabled={sessionQuery.isFetching} onClick={reload}>
              {sessionQuery.isFetching ? "Đang tải…" : "Tải lại"}
            </button>
          </span>
        </div>
      )}
      {upcoming && (
        <div className="notice" role="status">
          Chưa đến ngày học, từ ngày {formatDay(session.schedule.starts_at)} mới điểm danh được.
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
                          disabled={locked}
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
                      maxLength={rules.attendance.note.max}
                      disabled={locked}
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

      {roster.length > 0 && !closed && (
        <p className="session-hint">
          Mẹo: chọn trạng thái bằng phím 1–4 sau khi bấm vào một nút trạng thái. Nghỉ có phép không bị tính vào mẫu số chuyên cần.
        </p>
      )}
      {asking && (
        <ConfirmDialog
          title="Bỏ thay đổi chưa lưu?"
          description={`Buổi học này có thay đổi điểm danh chưa lưu. ${
            asking.pathname === pathname ? "Chuyển sang buổi khác" : "Rời trang này"
          } sẽ bỏ các thay đổi đó.`}
          confirmLabel="Bỏ thay đổi"
          onCancel={stay}
          onConfirm={() => setEdited(null)}
        />
      )}
    </section>
  );
}
