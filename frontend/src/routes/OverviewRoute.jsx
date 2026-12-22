import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { reportOverview, reportTrends } from "../api.js";
import OverviewPage from "../features/overview/OverviewPage.jsx";
import { getCurrentMonth, monthPattern } from "../lib/clock.js";
import { keys } from "../lib/queries.js";
import { useSession } from "../lib/session.js";

// Tổng quan tự tải số liệu theo tháng trên URL, nên đổi tháng chỉ đổi query —
// không phải dựng lại cả app như cách truyền state từ App trước đây.
// Khóa theo tháng: quay lại tháng đã xem hiện số liệu cache ngay và tải lại ngầm.
export default function OverviewRoute() {
  const { notify } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const monthParam = searchParams.get("month") || "";
  const currentMonth = getCurrentMonth();
  const period = monthPattern.test(monthParam) ? monthParam : currentMonth;

  const overviewQuery = useQuery({
    queryKey: keys.overview(period),
    queryFn: () => reportOverview(period),
  });
  const trendsQuery = useQuery({
    queryKey: keys.trends(period),
    queryFn: () => reportTrends(period),
  });

  useEffect(() => {
    if (overviewQuery.error) notify(overviewQuery.error.message, "error");
  }, [overviewQuery.error, notify]);

  return (
    <>
      {overviewQuery.isError && (
        <div className="notice error" role="alert">
          Không tải được tổng quan.{" "}
          <button type="button" className="plain-button" onClick={() => overviewQuery.refetch()}>
            Thử lại
          </button>
        </div>
      )}
      <OverviewPage
        data={overviewQuery.data || null}
        loading={overviewQuery.isPending}
        hasError={overviewQuery.isError}
        period={period}
        onMonth={(value) => setSearchParams(value && value !== currentMonth ? { month: value } : {}, { replace: true })}
        trends={trendsQuery.data}
        trendsLoading={trendsQuery.isPending}
        trendsError={trendsQuery.error}
        onRetryTrends={() => trendsQuery.refetch()}
      />
    </>
  );
}
