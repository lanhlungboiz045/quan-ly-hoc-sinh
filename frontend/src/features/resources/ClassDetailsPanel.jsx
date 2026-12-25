import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { listRoster } from "../../api.js";
import { TableSkeleton } from "../../components/LoadingSkeleton.jsx";
import { formatMoney, getToday, schoolYear } from "../../lib/clock.js";
import { saveExcel } from "../../lib/excelFile.js";
import { show } from "../../lib/format.js";
import { printDocument } from "../../lib/print.js";
import { keys } from "../../lib/queries.js";
import ClassRosterTable from "./ClassRosterTable.jsx";
import RosterAddForm from "./RosterAddForm.jsx";
import { hasLeft } from "./rosterColumns.js";
import { createRosterFile } from "./rosterExcel.js";
import useRosterEdits from "./useRosterEdits.js";

export default function ClassDetailsPanel({ target, notify }) {
  const rosterQuery = useQuery({ queryKey: keys.roster(target.id), queryFn: () => listRoster(target.id) });
  const edits = useRosterEdits(target.id, notify);
  const [showLeft, setShowLeft] = useState(true);
  const [editing, setEditing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const all = useMemo(() => rosterQuery.data || [], [rosterQuery.data]);
  const leftCount = all.filter(hasLeft).length;
  const rows = useMemo(() => (showLeft ? all : all.filter((row) => !hasLeft(row))), [all, showLeft]);
  // Thứ tự đang hiện trên bảng, để file xuất ra giống hệt màn hình.
  const [ordered, setOrdered] = useState([]);
  const activeCount = rosterQuery.data ? all.length - leftCount : (target.student_count ?? 0);

  async function exportExcel() {
    setExporting(true);
    await saveExcel(`${target.name}-${getToday()}.xlsx`, (XLSX) => createRosterFile(XLSX, target.name, ordered), notify);
    setExporting(false);
  }

  return (
    <div className="class-detail-content">
      <dl className="class-detail-grid">
        <div>
          <dt>Mã lớp</dt>
          <dd>{target.id}</dd>
        </div>
        <div>
          <dt>Khối</dt>
          <dd>{show(target, "grade_level")}</dd>
        </div>
        <div>
          <dt>Tình trạng</dt>
          <dd>{target.is_active ? "Đang hoạt động" : "Đã khóa"}</dd>
        </div>
        <div>
          <dt>Học phí tháng</dt>
          <dd>{formatMoney(target.monthly_fee_vnd)}</dd>
        </div>
        <div>
          <dt>Giáo viên phụ trách</dt>
          <dd>{show(target, "teachers")}</dd>
        </div>
        <div>
          <dt>Sĩ số đang học</dt>
          <dd>{activeCount} học sinh</dd>
        </div>
        {target.description && (
          <div className="class-detail-description">
            <dt>Mô tả</dt>
            <dd>{target.description}</dd>
          </div>
        )}
      </dl>
      <div className="roster-toolbar">
        <div>
          <h3 className="class-roster-title">Danh sách học sinh năm học {schoolYear()}</h3>
          <p className="class-roster-description">
            {activeCount} em đang học{leftCount > 0 && `, ${leftCount} em đã nghỉ`}.{editing && " Đang sửa: bấm vào ô để đổi nội dung."}{" "}
            <span role="status">{edits.message}</span>
          </p>
        </div>
        {rosterQuery.data && (
          <div className="roster-toolbar-actions">
            {leftCount > 0 && (
              <label className="roster-toggle">
                <input type="checkbox" checked={showLeft} onChange={(event) => setShowLeft(event.target.checked)} />
                Hiện học sinh đã nghỉ
              </label>
            )}
            {(all.length > 0 || Boolean(target.is_active)) && (
              <button
                type="button"
                className={editing ? undefined : "plain-button"}
                onClick={() => setEditing((current) => !current)}
              >
                {editing ? "Xong" : "Sửa danh sách"}
              </button>
            )}
            <button type="button" className="plain-button" disabled={exporting || !rows.length} onClick={exportExcel}>
              Xuất Excel
            </button>
            <button type="button" className="plain-button print-action" disabled={!rows.length} onClick={() => printDocument("class-roster")}>
              In danh sách lớp
            </button>
          </div>
        )}
      </div>
      {rosterQuery.isPending ? (
        <TableSkeleton columns={6} rows={6} />
      ) : !rosterQuery.data ? (
        <div className="notice error" role="alert">
          Không tải được học sinh của lớp.{" "}
          <button
            type="button"
            className="plain-button"
            disabled={rosterQuery.isFetching}
            onClick={() => rosterQuery.refetch()}
          >
            Thử lại
          </button>
        </div>
      ) : (
        <>
          {rows.length ? (
            <ClassRosterTable
              caption={`Danh sách học sinh lớp ${target.name}`}
              rows={rows}
              editable={editing}
              onOrder={setOrdered}
              onSave={edits.saveCell}
              onHighlight={edits.setHighlight}
            />
          ) : (
            <div className="empty-state">
              <strong>Lớp chưa có học sinh đang học.</strong>
              <p>
                {target.is_active
                  ? "Bấm “Sửa danh sách” để thêm học sinh mới, hoặc dùng “Xếp học sinh” để chọn hồ sơ đã có."
                  : "Mở lớp trước khi thêm học sinh."}
              </p>
            </div>
          )}
          {editing && Boolean(target.is_active) && <RosterAddForm classId={target.id} notify={notify} />}
          {editing && rows.length > 0 && (
            <p className="session-hint">
              Enter để lưu và xuống dòng, Tab để lưu và sang ô kế tiếp, Esc để bỏ thay đổi. Phím mũi tên để đi giữa các ô.
            </p>
          )}
        </>
      )}
    </div>
  );
}
