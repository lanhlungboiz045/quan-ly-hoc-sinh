import { useState } from "react";
import { Navigate, useOutletContext, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { listPayments } from "../../api.js";
import { MetricSkeleton, TableSkeleton } from "../../components/LoadingSkeleton.jsx";
import MonthPicker from "../../components/MonthPicker.jsx";
import { formatMoney, getCurrentMonth, monthPattern } from "../../lib/clock.js";
import { exportTable } from "../../lib/excelFile.js";
import { paymentsExport } from "../../lib/exportConfig.js";
import { keys } from "../../lib/queries.js";
import { useSession } from "../../lib/session.js";
import { CollectDialog, GenerateDialog, ReceiptDialog } from "../payments/PaymentDialogs.jsx";
import { summarize } from "../payments/paymentState.js";
import PaymentsTable from "../payments/PaymentsTable.jsx";
import usePaymentActions from "../payments/usePaymentActions.js";

function ClassPayments({ classRow }) {
  const { notify } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const currentMonth = getCurrentMonth();
  const monthParam = searchParams.get("month") || "";
  const month = monthPattern.test(monthParam) ? monthParam : currentMonth;
  // Thay mục lịch sử: nút Quay lại rời thẻ thay vì đi lùi từng tháng.
  const showMonth = (value) => setSearchParams(value && value !== currentMonth ? { month: value } : {}, { replace: true });
  const [generateOpen, setGenerateOpen] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const { busy, generate, collectTarget, setCollectTarget, collect } = usePaymentActions({
    onGenerated: (values) => {
      setGenerateOpen(false);
      showMonth(values.month);
    },
  });
  // Cùng khóa với trang Học phí khi lọc theo lớp.
  const query = useQuery({
    queryKey: keys.payments(month, classRow.id),
    queryFn: () => listPayments(month, classRow.id),
  });
  const rows = query.data;
  const totals = rows && summarize(rows);
  const hasFee = classRow.monthly_fee_vnd > 0;

  return (
    <div className="class-detail-content">
      {hasFee ? (
        <p className="class-fee">
          <span className="muted">Học phí tháng của lớp:</span> <strong>{formatMoney(classRow.monthly_fee_vnd)}</strong>
        </p>
      ) : (
        <p className="class-fee">Lớp chưa khai báo học phí tháng. Vào Thêm → Sửa lớp để nhập.</p>
      )}
      {!classRow.is_active && <p className="muted class-fee">Lớp đã khóa nên không tạo thêm học phí.</p>}

      <div className="payment-toolbar">
        <div className="payment-month-field">
          <span className="payment-field-label">Tháng</span>
          <MonthPicker value={month} inputLabel="Tháng" groupLabel="Chọn tháng học phí" onChange={showMonth} />
        </div>
        <div className="payment-toolbar-actions">
          <button type="button" className="plain-button" disabled={!rows?.length} onClick={() => exportTable(paymentsExport(month, classRow.name), rows, notify)}>
            Xuất Excel
          </button>
          <button type="button" disabled={!hasFee || !classRow.is_active} onClick={() => setGenerateOpen(true)}>
            Tạo học phí tháng
          </button>
        </div>
      </div>

      {query.isError && (
        <div className="notice error" role="alert">
          Không tải được học phí.{" "}
          <button type="button" className="plain-button" disabled={query.isFetching} onClick={() => query.refetch()}>
            Thử lại
          </button>
        </div>
      )}
      {query.isPending && (
        <>
          <MetricSkeleton count={2} />
          <TableSkeleton columns={6} rows={4} />
        </>
      )}
      {rows && (
        <>
          <div className="money-summary">
            <div className="money-card is-paid">
              <span>Đã thu</span>
              <strong>{formatMoney(totals.paid)}</strong>
            </div>
            <div className="money-card is-due">
              <span>Còn phải thu</span>
              <strong>{formatMoney(totals.remaining)}</strong>
            </div>
          </div>
          {rows.length ? (
            <PaymentsTable
              key={month}
              caption={`Học phí tháng ${month}, ${rows.length} hóa đơn`}
              rows={rows}
              showClass={false}
              onCollect={setCollectTarget}
              onReceipt={setReceipt}
            />
          ) : (
            <div className="empty-state">
              <strong>Chưa tạo học phí tháng này</strong>
            </div>
          )}
        </>
      )}

      {generateOpen && (
        <GenerateDialog
          classes={[classRow]}
          defaultClassId={String(classRow.id)}
          defaultMonth={month}
          busy={busy}
          onClose={() => setGenerateOpen(false)}
          onSubmit={generate}
        />
      )}
      {collectTarget && (
        <CollectDialog payment={collectTarget} busy={busy} onClose={() => setCollectTarget(null)} onSubmit={collect} />
      )}
      {receipt && <ReceiptDialog payment={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}

export default function ClassPaymentsTab() {
  const { classRow } = useOutletContext();
  const { user } = useSession();
  // Chặn trước khi gọi API: giáo viên không bao giờ tải dữ liệu học phí.
  if (user.role !== "ADMIN") return <Navigate to={`/classes/${classRow.id}`} replace />;
  return <ClassPayments key={classRow.id} classRow={classRow} />;
}
