import { useState } from "react";
import { formatMoney, formatMonth } from "../../lib/clock.js";
import { statusNames } from "../../lib/format.js";
import { remainingOf } from "./paymentState.js";

const PAGE_SIZE = 20;

// Trang hiện tại do bảng giữ: nơi dùng đổi `key` khi bộ lọc đổi để quay về trang đầu.
export default function PaymentsTable({ caption, rows, showClass = true, onCollect, onReceipt }) {
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <div className="table-scroll payments-table-scroll">
      <table className="payments-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Học sinh</th>
            {showClass && <th scope="col">Lớp</th>}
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
              {showClass && <td data-label="Lớp">{row.class_name}</td>}
              <td data-label="Tháng">{formatMonth(row.billing_month)}</td>
              <td data-label="Đến hạn" className="num">{formatMoney(row.due_amount_vnd)}</td>
              <td data-label="Đã thu" className="num">{formatMoney(row.paid_amount_vnd)}</td>
              <td data-label="Tình trạng">
                <span className={`status-pill is-${String(row.status).toLowerCase()}`}>
                  {statusNames[row.status] || row.status}
                </span>
              </td>
              <td className="row-actions" data-label="Thao tác">
                <button type="button" className="text-action" disabled={!remainingOf(row)} onClick={() => onCollect(row)}>
                  Thu tiền
                </button>
                <button type="button" className="text-action" onClick={() => onReceipt(row)}>
                  Biên lai
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="payment-pagination">
        <span>
          Hiển thị {rows.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0}–
          {Math.min(currentPage * PAGE_SIZE, rows.length)} trên {rows.length} hóa đơn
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
  );
}
