import { useQuery } from "@tanstack/react-query";
import { getTodayOverview } from "../../api.js";
import { TableSkeleton } from "../../components/LoadingSkeleton.jsx";
import { keys } from "../../lib/queries.js";
import SessionList from "./SessionList.jsx";

export default function TodayPage() {
  const { data, isPending } = useQuery({ queryKey: keys.today, queryFn: getTodayOverview });

  return (
    <section className="today-section">
      <h2>Buổi học</h2>
      {isPending && <TableSkeleton columns={4} rows={3} />}
      {data?.sessions.length > 0 && <SessionList sessions={data.sessions} label="Buổi học" />}
    </section>
  );
}
