import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { getTodayOverview, markAbsenceNotified, undoAbsenceNotified } from "../../api.js";
import { TableSkeleton } from "../../components/LoadingSkeleton.jsx";
import { formatMonth } from "../../lib/clock.js";
import { formatLongDay } from "../../lib/format.js";
import { toPath } from "../../lib/hashRoute.js";
import { keys } from "../../lib/queries.js";
import { useSession } from "../../lib/session.js";
import SessionFormDialog from "../schedules/SessionFormDialog.jsx";
import useSessionActions from "../schedules/useSessionActions.js";
import { makeupForm } from "../schedules/weekState.js";
import AbsenceList from "./AbsenceList.jsx";
import CancellationList from "./CancellationList.jsx";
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

  const absenceHeadingRef = useRef(null);
  // Biểu mẫu xếp bù đang mở; null là đang đóng.
  const [form, setForm] = useState(null);
  const actions = useSessionActions({ onDone: () => setForm(null) });
  // Người khác vừa xếp bù hoặc xử lý xong buổi đó: biểu mẫu không còn việc để làm.
  // Đang lưu thì chờ kết quả: có thể chính lần lưu này đã xếp bù.
  const settledElsewhere =
    Boolean(form && data) && !actions.busy && !data.cancellations?.some((row) => row.id === form.makeup_for && !row.makeup);
  useEffect(() => {
    if (!settledElsewhere) return;
    setForm(null);
    notify("Buổi nghỉ này vừa được xử lý ở nơi khác.", "error");
  }, [settledElsewhere, notify]);

  async function saveMakeup(values) {
    const error = await actions.save(values);
    // Máy chủ từ chối vì buổi nghỉ vừa đổi, và đã báo rõ lý do.
    if (error?.status === 409) setForm(null);
  }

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

  const { date, sessions, next_session: nextSession, unfinished, absences, cancellations, tuition } = data;

  return (
    <div className="today-page">
      <section className="today-section">
        <div className="today-heading">
          <h2>Buổi học</h2>
          <time className="muted" dateTime={date}>{formatLongDay(date)}</time>
        </div>
        {sessions.length > 0 ? (
          <>
            <SessionList sessions={sessions} label="Buổi học" />
            {/* Máy chủ chỉ gửi buổi kế tiếp khi hôm nay không còn buổi nào có dạy. */}
            {nextSession && (
              <>
                <h3 className="today-next">Buổi kế tiếp</h3>
                <NextSession session={nextSession} />
              </>
            )}
          </>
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
        <AbsenceList
          rows={absences.filter((row) => !sending.includes(row.id))}
          headingRef={absenceHeadingRef}
          onNotified={notifiedMutation.mutate}
        />
      )}
      {cancellations && (
        <CancellationList
          rows={cancellations}
          busy={actions.busy}
          paused={Boolean(form)}
          fallbackRef={absenceHeadingRef}
          onNotified={actions.markNotified}
          onMakeup={(row) => setForm(makeupForm(row))}
          onSkipMakeup={(row) => actions.skipMakeup(row, true)}
        />
      )}
      {tuition && <TuitionSummary tuition={tuition} />}
      {form && <SessionFormDialog form={form} busy={actions.busy} onClose={() => setForm(null)} onSubmit={saveMakeup} />}
    </div>
  );
}

function NextSession({ session }) {
  return <SessionList sessions={[session]} showDate upcoming label="Buổi kế tiếp" />;
}

function EmptyDay({ nextSession, hasUnfinished, isAdmin }) {
  if (nextSession || hasUnfinished) {
    return (
      <>
        <p className="today-empty">Hôm nay không có buổi học.</p>
        {nextSession && <NextSession session={nextSession} />}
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
