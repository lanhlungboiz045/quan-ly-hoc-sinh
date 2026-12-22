import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { generateInvoices, listPayments, listResource, updatePayment } from "../../api.js";
import MonthPicker from "../../components/MonthPicker.jsx";
import { formatMoney, getCurrentMonth, monthPattern } from "../../lib/clock.js";
import { downloadCsv } from "../../lib/csv.js";
import { statusNames } from "../../lib/format.js";
import { keys, OPTION_STALE_MS, invalidateRelated } from "../../lib/queries.js";
import { useSession } from "../../lib/session.js";
import { CollectDialog, GenerateDialog, ReceiptDialog } from "./PaymentDialogs.jsx";
import { paymentPayload, remainingOf, summarize } from "./paymentState.js";
import { MetricSkeleton, TableSkeleton } from "../../components/LoadingSkeleton.jsx";

const EMPTY_PAYMENTS = [];

export default function PaymentsPage() {
  const { notify } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const monthParam = searchParams.get("month") || "";
  const period = monthPattern.test(monthParam) ? monthParam : getCurrentMonth();
  const classId = searchParams.get("class") || "";
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  // Giữ nguyên tháng trên URL khi đổi lớp, và ngược lại.
  const setParams = useCallback(
    (patch) => {
      setSearchParams((current) => {
        const next = { month: current.get("month") || "", class: current.get("class") || "", ...patch };
        return Object.fromEntries(Object.entries(next).filter(([, value]) => value));
      });
    },
    [setSearchParams],
  );
  const [generateOpen, setGenerateOpen] = useState(false);
  const [collectTarget, setCollectTarget] = useState(null);
  const [receipt, setReceipt] = useState(null);

  // Danh sách lớp dùng cho form và bộ lọc — staleTime dài, dùng lại với các màn khác.
  const classesQuery = useQuery({
    queryKey: keys.option("classes"),
    queryFn: () => listResource("classes"),
    staleTime: OPTION_STALE_MS,
  });
  const classes = classesQuery.data || [];

  const rowsQuery = useQuery({
    queryKey: keys.payments(period, classId),
    queryFn: () => listPayments(period, classId),
  });
  const rows = rowsQuery.data || EMPTY_PAYMENTS;
  const loading = rowsQuery.isPending;
  const filteredRows = useMemo(
    () => rows.filter((row) => {
      if (statusFilter === "OUTSTANDING") return remainingOf(row) > 0;
      return !statusFilter || row.status === statusFilter;
    }),
    [rows, statusFilter],
  );
  const pageSize = 20;
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filteredRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  useEffect(() => {
    if (rowsQuery.error) notify(rowsQuery.error.message, "error");
  }, [rowsQuery.error, notify]);
  useEffect(() => {
    if (classesQuery.error) notify(classesQuery.error.message, "error");
  }, [classesQuery.error, notify]);
  useEffect(() => {
    setPage(1);
  }, [period, classId, statusFilter]);

  const totals = summarize(rows);
  const activeClasses = classes.filter((item) => item.is_active);

  // Không optimistic với tiền: chỉ báo đã thu sau khi server xác nhận;
  // không tự thử lại mutation để tránh gửi lặp khi mất kết nối.
  const generateMutation = useMutation({
    mutationFn: ({ classId, month }) => generateInvoices(Number(classId), month),
    onSuccess: async (result, { classId, month }) => {
      notify(
        result.created
          ? `Đã tạo ${result.created} hoá đơn, bỏ qua ${result.skipped} hoá đơn đã có.`
          : `Không tạo mới: ${result.skipped} hoá đơn của tháng này đã tồn tại.`,
      );
      setGenerateOpen(false);
      await invalidateRelated(queryClient, "payments");
      setParams({ class: String(classId), month });
    },
    onError: (error) => notify(error.message, "error"),
  });
  const collectMutation = useMutation({
    mutationFn: ({ target, values }) => updatePayment(target.id, paymentPayload(target, values)),
    onSuccess: async (_result, { target, values }) => {
      notify(`Đã thu ${formatMoney(values.amount)} của ${target.full_name}.`);
      setCollectTarget(null);
      await invalidateRelated(queryClient, "payments");
    },
    onError: (error) => notify(error.message, "error"),
  });
  const busy = generateMutation.isPending || collectMutation.isPending;
  function generate(values) {
    if (!busy) generateMutation.mutate(values);
  }
  function collect(values) {
    if (collectTarget && !busy) collectMutation.mutate({ target: collectTarget, values });
  }

  function exportCsv() {
    const headers = [
      "Mã hoá đơn",
      "Học sinh",
      "Lớp",
      "Tháng",
      "Đến hạn",
      "Đã thu",
      "Còn nợ",
      "Tình trạng",
      "Ngày thu",
      "Ghi chú",
    ];
    const values = rows.map((row) => [
      row.id,
      row.full_name,
      row.class_name,
      row.billing_month,
      row.due_amount_vnd,
      row.paid_amount_vnd,
      remainingOf(row),
      statusNames[row.status] || row.status,
      row.paid_at || "",
      row.note || "",
    ]);
    downloadCsv(`hoc-phi-${period}.csv`, headers, values);
  }

  return (
    <section className="payments-page">
      {loading ? <MetricSkeleton count={3} /> : (
        <div className="money-summary">
          <div className="money-card is-paid">
            <span>Đã thu tháng {period}</span>
            <strong>{formatMoney(totals.paid)}</strong>
          </div>
          <div className="money-card is-due">
            <span>Còn phải thu</span>
            <strong>{formatMoney(totals.remaining)}</strong>
          </div>
          <div className="money-card">
            <span>Khoản cần theo dõi</span>
            <strong>{rows.filter((row) => remainingOf(row) > 0).length} hóa đơn</strong>
          </div>
        </div>
      )}

      <div className="payment-toolbar">
        <div className="payment-month-field">
          <span className="payment-field-label">Tháng</span>
          <MonthPicker
            value={period}
            inputLabel="Tháng"
            groupLabel="Chọn tháng học phí"
            onChange={(value) => setParams({ month: value })}
          />
        </div>
        <label>
          Lớp
          <select value={classId} onChange={(event) => setParams({ class: event.target.value })}>
            <option value="">Tất cả lớp</option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
        </label>
        <label>
          Trạng thái
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="">Tất cả trạng thái</option>
            <option value="PAID">Đã thu đủ</option>
            <option value="OUTSTANDING">Còn phải thu</option>
            <option value="PARTIAL">Thu một phần</option>
            <option value="UNPAID">Chưa thu</option>
          </select>
        </label>
        <div className="payment-toolbar-actions">
          <button type="button" className="plain-button" disabled={!rows.length} onClick={exportCsv}>Xuất CSV</button>
          <button type="button" disabled={!activeClasses.length} onClick={() => setGenerateOpen(true)}>Tạo hóa đơn</button>
        </div>
      </div>

      {rowsQuery.error && (
        <div className="notice error" role="alert">
          Không tải được học phí.{" "}
          <button type="button" className="plain-button" onClick={() => rowsQuery.refetch()}>
            Thử lại
          </button>
        </div>
      )}
      {loading ? (
        <TableSkeleton columns={7} />
      ) : !filteredRows.length ? (
        <div className="empty-state">
          <strong>{rows.length ? "Không có hóa đơn phù hợp với bộ lọc." : `Chưa có hóa đơn cho tháng ${period}.`}</strong>
          <p>
            {rows.length
              ? "Hãy đổi trạng thái hoặc lớp để xem các khoản khác."
              : "Tạo hóa đơn cho lớp theo học phí đã khai báo, sau đó ghi nhận thu tiền từng học sinh."}
          </p>
        </div>
      ) : (
        <div className="table-scroll payments-table-scroll">
          <table className="payments-table">
            <caption className="sr-only">Học phí tháng {period}, {filteredRows.length} hóa đơn</caption>
            <thead>
              <tr>
                <th scope="col">Học sinh</th>
                <th scope="col">Lớp</th>
                <th scope="col">Tháng</th>
                <th scope="col" className="num">Đến hạn</th>
                <th scope="col" className="num">Đã thu</th>
                <th scope="col">Tình trạng</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row) => (
                <tr key={row.id}>
                  <td data-label="Học sinh">{row.full_name}</td>
                  <td data-label="Lớp">{row.class_name}</td>
                  <td data-label="Tháng">{row.billing_month}</td>
                  <td data-label="Đến hạn" className="num">{formatMoney(row.due_amount_vnd)}</td>
                  <td data-label="Đã thu" className="num">{formatMoney(row.paid_amount_vnd)}</td>
                  <td data-label="Tình trạng">
                    <span className={`status-pill is-${String(row.status).toLowerCase()}`}>
                      {statusNames[row.status] || row.status}
                    </span>
                  </td>
                  <td className="row-actions" data-label="Thao tác">
                    <button
                      type="button"
                      className="text-action"
                      disabled={!remainingOf(row)}
                      onClick={() => setCollectTarget(row)}
                    >
                      Thu tiền
                    </button>
                    <button type="button" className="text-action" onClick={() => setReceipt(row)}>
                      Biên lai
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="payment-pagination">
            <span>
              Hiển thị {filteredRows.length ? (currentPage - 1) * pageSize + 1 : 0}–
              {Math.min(currentPage * pageSize, filteredRows.length)} trên {filteredRows.length} hóa đơn
            </span>
            <div>
              <button type="button" className="plain-button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
                Trước
              </button>
              <button type="button" className="plain-button" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>
                Sau
              </button>
            </div>
          </div>
        </div>
      )}

      {generateOpen && (
        <GenerateDialog
          classes={activeClasses}
          defaultClassId={classId}
          defaultMonth={period}
          busy={busy}
          onClose={() => setGenerateOpen(false)}
          onSubmit={generate}
        />
      )}
      {collectTarget && (
        <CollectDialog payment={collectTarget} busy={busy} onClose={() => setCollectTarget(null)} onSubmit={collect} />
      )}
      {receipt && <ReceiptDialog payment={receipt} onClose={() => setReceipt(null)} />}
    </section>
  );
}
