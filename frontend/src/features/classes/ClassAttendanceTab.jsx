import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { getClassAttendance } from "../../api.js";
import { TableSkeleton } from "../../components/LoadingSkeleton.jsx";
import MonthPicker from "../../components/MonthPicker.jsx";
import { formatMonth, formatTime, getCurrentMonth, monthPattern } from "../../lib/clock.js";
import { formatDay, formatShortDay } from "../../lib/format.js";
import { toPath } from "../../lib/hashRoute.js";
import { keys } from "../../lib/queries.js";

const marks = { PRESENT: "Có", ABSENT: "Vắng", LATE: "Trễ", EXCUSED: "Phép" };

const countOf = (statuses, status) => Object.values(statuses).filter((value) => value === status).length;

// Không có trạng thái: em không học buổi đó. Chuỗi rỗng: có trong danh sách buổi nhưng chưa điểm danh.
function Mark({ status }) {
  if (status === undefined) return null;
  if (status) return marks[status] || status;
  return (
    <>
      <span aria-hidden="true">–</span>
      <span className="sr-only">Chưa điểm danh</span>
    </>
  );
}

function AttendanceGrid({ month, sessions, students }) {
  const days = sessions.map((session) => session.starts_at.slice(0, 10));
  const title = `tháng ${formatMonth(month)}`;
  return (
    <div className="table-scroll month-attendance-scroll" role="region" aria-label={`Bảng chuyên cần ${title}`} tabIndex={0}>
      <table className="month-attendance" aria-label={`Chuyên cần ${title}`}>
        <thead>
          <tr>
            <th scope="col">Học sinh</th>
            {sessions.map((session, index) => {
              const fullDay = formatDay(session.starts_at);
              const time = formatTime(session.starts_at);
              const repeated = days.indexOf(days[index]) !== days.lastIndexOf(days[index]);
              return (
                <th key={session.id} scope="col">
                  <Link to={toPath("attendance", { session: session.id })} aria-label={`Mở điểm danh ngày ${fullDay} lúc ${time}`}>
                    {formatShortDay(session.starts_at)}
                    {repeated && <small>{time}</small>}
                  </Link>
                </th>
              );
            })}
            <th scope="col">Vắng</th>
            <th scope="col">Có phép</th>
          </tr>
        </thead>
        <tbody>
          {students.map((student) => (
            <tr key={student.student_id}>
              <th scope="row">
                {student.full_name}
                {student.left_on && <small>Đã nghỉ</small>}
              </th>
              {sessions.map((session) => (
                <td key={session.id}>
                  <Mark status={student.statuses[session.id]} />
                </td>
              ))}
              <td>{countOf(student.statuses, "ABSENT")}</td>
              <td>{countOf(student.statuses, "EXCUSED")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ClassAttendanceTab() {
  const { classRow } = useOutletContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const currentMonth = getCurrentMonth();
  const monthParam = searchParams.get("month") || "";
  const month = monthPattern.test(monthParam) ? monthParam : currentMonth;
  // Mỗi tháng một khóa và không giữ dữ liệu cũ: không bao giờ hiện số liệu tháng này dưới tên tháng khác.
  const query = useQuery({
    queryKey: keys.classPart(classRow.id, "attendance", month),
    queryFn: () => getClassAttendance(String(classRow.id), month),
  });
  const { data } = query;

  return (
    <div className="class-detail-content">
      <div className="month-attendance-toolbar">
        <MonthPicker
          value={month}
          // Thay mục lịch sử: nút Quay lại rời thẻ thay vì đi lùi từng tháng.
          onChange={(value) => setSearchParams(value && value !== currentMonth ? { month: value } : {}, { replace: true })}
        />
      </div>
      {query.isError && (
        <div className="notice error" role="alert">
          Không tải được chuyên cần.{" "}
          <button type="button" className="plain-button" disabled={query.isFetching} onClick={() => query.refetch()}>
            Thử lại
          </button>
        </div>
      )}
      {query.isPending && <TableSkeleton columns={5} rows={4} />}
      {data &&
        (!data.sessions.length ? (
          <p className="muted">Tháng {formatMonth(data.month)} lớp không có buổi học.</p>
        ) : !data.students.length ? (
          <p className="muted">Chưa có học sinh nào trong các buổi của tháng này.</p>
        ) : (
          <AttendanceGrid {...data} />
        ))}
    </div>
  );
}
