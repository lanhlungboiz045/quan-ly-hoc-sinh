import { useEffect, useRef } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { getClass } from "../../api.js";
import { TableSkeleton } from "../../components/LoadingSkeleton.jsx";
import { formatTime } from "../../lib/clock.js";
import { formatDay, formatWeekday } from "../../lib/format.js";
import { toPath } from "../../lib/hashRoute.js";
import { classTabs } from "../../lib/nav.js";
import { keys } from "../../lib/queries.js";
import { useSession } from "../../lib/session.js";
import ClassActions from "./ClassActions.jsx";

// Lỗi mà tải lại cũng không hết: giải thích và đưa về danh sách lớp.
const blockedMessages = {
  400: "Không tìm thấy lớp học.",
  403: "Bạn không được phân công lớp này.",
  404: "Không tìm thấy lớp học.",
};

function summary({ grade_level: grade, student_count: count, teachers }) {
  const names = (teachers || []).map((teacher) => teacher.display_name).join(", ");
  return [grade && `Khối ${grade}`, `${count ?? 0} em`, names ? `GV: ${names}` : "Chưa gán giáo viên"].filter(Boolean).join(" · ");
}

function nextSessionText(session) {
  if (!session) return "Chưa xếp buổi tới";
  const place = session.location ? `, ${session.location}` : "";
  return `Buổi tới: ${formatWeekday(session.starts_at)} ${formatDay(session.starts_at).slice(0, 5)} ${formatTime(session.starts_at)}${place}`;
}

export default function ClassPage() {
  const { classId } = useParams();
  const { user } = useSession();
  const navigate = useNavigate();
  const query = useQuery({ queryKey: keys.classPart(classId, "detail"), queryFn: () => getClass(classId) });
  const classRow = query.data;
  const blocked = blockedMessages[query.error?.status];
  const { pathname } = useLocation();
  const tabsRef = useRef(null);
  const loaded = Boolean(classRow);

  // Trên màn hẹp thanh thẻ cuộn ngang: đưa thẻ đang mở vào tầm nhìn.
  useEffect(() => {
    tabsRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [pathname, loaded]);

  if (blocked) {
    return (
      <section>
        <div className="empty-state">
          <strong>{blocked}</strong>
          <button type="button" className="plain-button" onClick={() => navigate("/classes")}>
            Quay lại danh sách lớp
          </button>
        </div>
      </section>
    );
  }
  if (!classRow) {
    return (
      <section>
        {query.isPending ? (
          <TableSkeleton columns={4} rows={4} />
        ) : (
          <div className="notice error" role="alert">
            Không tải được thông tin lớp.{" "}
            <button type="button" className="plain-button" disabled={query.isFetching} onClick={() => query.refetch()}>
              Thử lại
            </button>
          </div>
        )}
      </section>
    );
  }

  // Tiền học chỉ dành cho quản lý, kể cả khi máy chủ lỡ gửi về.
  const tuition = user.role === "ADMIN" ? classRow.tuition : null;
  return (
    // Khi in, print.css chỉ giữ .class-detail-heading và .class-detail-content là con trực tiếp của <section>.
    <section>
      {query.isError && (
        <div className="notice error" role="alert">
          Không cập nhật được thông tin lớp.{" "}
          <button type="button" className="plain-button" disabled={query.isFetching} onClick={() => query.refetch()}>
            Thử lại
          </button>
        </div>
      )}
      <div className="class-detail-heading">
        <div className="class-detail-title">
          <button type="button" className="plain-button class-back-action" onClick={() => navigate("/classes")}>
            ← Danh sách lớp
          </button>
          <h2>{classRow.name}</h2>
          {!classRow.is_active && <span className="status-pill is-inactive">Đã khóa</span>}
          <p className="muted">{summary(classRow)}</p>
          {classRow.description && <p className="class-detail-note">{classRow.description}</p>}
          <p className="class-detail-note">
            <span>{nextSessionText(classRow.next_session)}</span>
            {tuition?.students_owing > 0 && (
              // Mở đúng tháng đã đếm để danh sách khớp với con số.
              <Link to={{ pathname: "payments", search: `?month=${tuition.month}` }}>
                {`${tuition.students_owing} em còn nợ học phí tháng ${Number(tuition.month.slice(5))}`}
              </Link>
            )}
            {tuition && !tuition.has_invoices && classRow.is_active && classRow.monthly_fee_vnd > 0 && (
              <span>{`Chưa tạo học phí tháng ${Number(tuition.month.slice(5))}`}</span>
            )}
          </p>
        </div>
        <div className="class-detail-actions">
          {classRow.attendance_session_id && (
            <Link className="session-action is-primary" to={toPath("attendance", { session: classRow.attendance_session_id })}>
              Điểm danh
            </Link>
          )}
          {user.role === "ADMIN" && <ClassActions key={classRow.id} classRow={classRow} />}
        </div>
      </div>
      <nav ref={tabsRef} className="class-tabs" aria-label="Các thẻ của lớp">
        {classTabs(user.role).map(([segment, name]) => (
          <NavLink key={segment} to={segment || "."} end={!segment}>
            {name}
          </NavLink>
        ))}
      </nav>
      <Outlet context={{ classRow }} />
    </section>
  );
}
