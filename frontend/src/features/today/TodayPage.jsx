import { Link } from "react-router-dom";
import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { getTodayOverview, markAbsenceNotified, undoAbsenceNotified } from "../../api.js";
import { TableSkeleton } from "../../components/LoadingSkeleton.jsx";
import { formatMonth } from "../../lib/clock.js";
import { formatLongDay } from "../../lib/format.js";
import { toPath } from "../../lib/hashRoute.js";
import { keys } from "../../lib/queries.js";
import { useSession } from "../../lib/session.js";
import AbsenceList from "./AbsenceList.jsx";
import SessionList from "./SessionList.jsx";

const notifiedKey = ["absence-notified"];

export default function TodayPage() {
  const { user, notify } = useSession();
  const queryClient = useQueryClient();
  const { data, isError, refetch } = useQuery({
    queryKey: keys.today,
    queryFn: getTodayOverview,
    staleTime: 0,
    refetchInterval: 60_000,
    // Tab ẩn thì ngừng tải định kỳ: quay lại sau nửa đêm phải thấy ngay ngày mới.
    refetchOnWindowFocus: true,
  });

  // Hủy lượt tải đang chạy rồi tải lại, kể cả khi đã rời trang, để dữ liệu cũ về muộn không ghi đè.
  const reload = () => void queryClient.invalidateQueries({ queryKey: keys.today, refetchType: "all" });

  // Chạy từ thông báo, có thể sau khi đã rời trang: chỉ dùng queryClient và notify.
  async function undo(row) {
    try {
      await undoAbsenceNotified(row.id);
    } catch (error) {
      notify(error.message, "error");
    }
    reload();
  }

  const notifiedMutation = useMutation({
    mutationKey: notifiedKey,
    mutationFn: (row) => markAbsenceNotified(row.id),
    // Mất mạng thì báo lỗi ngay, không treo chờ có mạng rồi mới gửi.
    networkMode: "always",
    onSuccess: (_result, row) => {
      queryClient.setQueryData(keys.today, (current) =>
        current?.absences && { ...current, absences: current.absences.filter((item) => item.id !== row.id) });
      notify(`Đã báo phụ huynh của ${row.full_name}.`, "success", { label: "Hoàn tác", onClick: () => void undo(row) });
    },
    onError: (error) => notify(error.message, "error"),
    onSettled: reload,
  });
  // Ẩn em đang gửi thay vì sửa cache: lỗi thì chỉ em đó hiện lại, và lượt tải nền không làm em đó nháy lại.
  const sending = useMutationState({
    filters: { mutationKey: notifiedKey, status: "pending" },
    select: (mutation) => mutation.state.variables.id,
  });

  if (!data) {
    return isError ? (
      <div className="notice error" role="alert">
        Không tải được trang Hôm nay.{" "}
        <button type="button" className="plain-button" onClick={() => refetch()}>Thử lại</button>
      </div>
    ) : (
      <section className="today-section">
        <h2>Buổi học</h2>
        <TableSkeleton columns={4} rows={3} />
      </section>
    );
  }

  const { date, sessions, next_session: nextSession, unfinished, absences, tuition } = data;
  return (
    <div className="today-page">
      <section className="today-section">
        <div className="today-heading">
          <h2>Buổi học</h2>
          <time className="muted" dateTime={date}>{formatLongDay(date)}</time>
        </div>
        {sessions.length > 0 ? (
          <SessionList sessions={sessions} label="Buổi học" />
        ) : (
          <EmptyDay nextSession={nextSession} hasUnfinished={unfinished.length > 0} isAdmin={user?.role === "ADMIN"} />
        )}
      </section>
      {unfinished.length > 0 && (
        <section className="today-section">
          <h2>Buổi trước chưa điểm danh xong</h2>
          <SessionList sessions={unfinished} showDate label="Buổi trước chưa điểm danh xong" />
        </section>
      )}
      {absences && (
        <AbsenceList rows={absences.filter((row) => !sending.includes(row.id))} onNotified={notifiedMutation.mutate} />
      )}
      {tuition && <TuitionSummary tuition={tuition} />}
    </div>
  );
}

function EmptyDay({ nextSession, hasUnfinished, isAdmin }) {
  if (nextSession || hasUnfinished) {
    return (
      <>
        <p className="today-empty">Hôm nay không có buổi học.</p>
        {nextSession && <SessionList sessions={[nextSession]} showDate upcoming label="Buổi kế tiếp" />}
      </>
    );
  }
  if (!isAdmin) {
    return <p className="today-empty">Bạn chưa có buổi học nào. Liên hệ quản lý để được phân công lớp hoặc xếp lịch.</p>;
  }
  return (
    <p className="today-empty">
      <span>Chưa có buổi học nào được xếp.</span> <Link to={toPath("schedules")}>Mở Lịch học</Link>
    </p>
  );
}

function TuitionSummary({ tuition }) {
  const { students_owing: owing, classes_without_invoices: missing } = tuition;
  const month = formatMonth(tuition.month);
  return (
    <section className="today-section">
      <h2>Học phí tháng {month}</h2>
      {!owing && !missing && <p className="muted">Không có em nào còn nợ học phí tháng {month}.</p>}
      <div className="today-tuition">
        {owing > 0 && <Link to={toPath("payments", { month: tuition.month, status: "OUTSTANDING" })}>{owing} em còn nợ</Link>}
        {missing > 0 && <Link to={toPath("payments", { month: tuition.month })}>{missing} lớp chưa tạo học phí tháng {month}</Link>}
      </div>
    </section>
  );
}
