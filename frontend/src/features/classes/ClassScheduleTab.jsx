import { useEffect, useRef, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { getClassSessions } from "../../api.js";
import { TableSkeleton } from "../../components/LoadingSkeleton.jsx";
import { toPath } from "../../lib/hashRoute.js";
import { keys } from "../../lib/queries.js";
import { needsMakeup } from "../schedules/weekState.js";
import SessionList from "../today/SessionList.jsx";

const PAST_LIMIT = 10;

function Group({ ref, title, sessions, children, ...listProps }) {
  if (!sessions.length) return null;
  return (
    <section ref={ref} className="class-session-group">
      <h3>{title}</h3>
      <SessionList sessions={sessions} label={title} {...listProps} />
      {children}
    </section>
  );
}

function SessionGroups({ date, sessions }) {
  const [showAll, setShowAll] = useState(false);
  const pastRef = useRef(null);
  // Nút "Xem cả" biến mất sau khi bấm: đưa focus tới buổi đầu tiên vừa hiện.
  useEffect(() => {
    if (showAll) pastRef.current?.querySelectorAll("a")[PAST_LIMIT]?.focus();
  }, [showAll]);

  // Máy chủ trả buổi mới nhất trước; "date" là ngày hôm nay theo máy chủ.
  const dayOf = (session) => session.starts_at.slice(0, 10);
  const today = sessions.filter((session) => dayOf(session) === date).reverse();
  const upcoming = sessions.filter((session) => dayOf(session) > date).reverse();
  const past = sessions.filter((session) => dayOf(session) < date);
  const unsettled = sessions.filter(needsMakeup).length;

  return (
    <>
      {unsettled > 0 && <p className="class-unsettled">{unsettled} buổi nghỉ chưa xếp bù</p>}
      <Group title="Hôm nay" sessions={today} />
      <Group title="Sắp tới" sessions={upcoming} showDate="full" upcoming />
      <Group ref={pastRef} title="Đã qua" sessions={showAll ? past : past.slice(0, PAST_LIMIT)} showDate="full">
        {!showAll && past.length > PAST_LIMIT && (
          <button type="button" className="plain-button" onClick={() => setShowAll(true)}>
            Xem cả {past.length} buổi đã qua
          </button>
        )}
      </Group>
    </>
  );
}

export default function ClassScheduleTab() {
  const { classRow } = useOutletContext();
  const query = useQuery({
    queryKey: keys.classPart(classRow.id, "sessions"),
    queryFn: () => getClassSessions(String(classRow.id)),
  });
  const { data } = query;

  return (
    <div className="class-detail-content">
      {query.isError && (
        <div className="notice error" role="alert">
          Không tải được lịch học của lớp.{" "}
          <button type="button" className="plain-button" disabled={query.isFetching} onClick={() => query.refetch()}>
            Thử lại
          </button>
        </div>
      )}
      {query.isPending && <TableSkeleton columns={4} rows={3} />}
      {data &&
        (data.sessions.length ? (
          <SessionGroups key={classRow.id} {...data} />
        ) : (
          <p className="muted">
            <span>Lớp chưa có buổi học.</span> <Link to={toPath("schedules")}>Mở Lịch học</Link>
          </p>
        ))}
    </div>
  );
}
