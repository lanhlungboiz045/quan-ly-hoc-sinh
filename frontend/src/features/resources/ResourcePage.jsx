import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { keys, OPTION_STALE_MS, invalidateRelated } from "../../lib/queries.js";
import { createSchedules, createStudent, importClass, listStudents } from "../../api.js";
import ConfirmDialog from "../../components/ConfirmDialog.jsx";
import { exportTable, saveExcel } from "../../lib/excelFile.js";
import { gradesExport } from "../../lib/exportConfig.js";
import { getToday } from "../../lib/clock.js";
import { itemNames, titles } from "../../lib/nav.js";
import { useSession } from "../../lib/session.js";
import { TableSkeleton } from "../../components/LoadingSkeleton.jsx";
import WeeklyScheduleDialog from "../schedules/WeeklyScheduleDialog.jsx";
import ClassImportDialog from "./ClassImportDialog.jsx";
import { parseClassSheets, isSameStudent, parseStudentSheets, sheetHighlights, sheetMatrix } from "./excelImport.js";
import ImportWarnings from "./ImportWarnings.jsx";
import ResourceFormDialog from "./ResourceFormDialog.jsx";
import ResourceTable from "./ResourceTable.jsx";
import { createStudentListFile } from "./rosterExcel.js";
import StudentImportDialog from "./StudentImportDialog.jsx";
import {
  createStudentTemplateFile,
  STUDENT_TEMPLATE_FILENAME,
} from "./studentTemplate.js";
import useResourceController from "./useResourceController.js";

export default function ResourcePage({ resource }) {
  const { user, notify } = useSession();
  const navigate = useNavigate();
  const controller = useResourceController(resource, user, notify);
  const client = useQueryClient();
  const [pendingDelete, setPendingDelete] = useState(null);
  const [studentStatus, setStudentStatus] = useState("");
  const [weeklyOpen, setWeeklyOpen] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [importPreview, setImportPreview] = useState(null);
  const [importProgress, setImportProgress] = useState(null);
  const [classImportPreview, setClassImportPreview] = useState(null);
  const [classImportResult, setClassImportResult] = useState(null);
  const importInputRef = useRef(null);
  const classImportInputRef = useRef(null);
  const busy = controller.busy || actionBusy;
  const visibleRows =
    resource === "students" && studentStatus
      ? controller.rows.filter((row) => row.status === studentStatus)
      : controller.rows;
  const exportable = ["students", "grades"].includes(resource);
  const teacherClasses = resource === "classes" && controller.teacher;
  const canCreate = !controller.teacher || resource === "schedules";
  const createLabel =
    resource === "users"
      ? "giáo viên"
      : resource === "students"
        ? "học sinh"
        : resource === "classes"
          ? "lớp"
          : resource === "schedules"
            ? "buổi học"
            : "mục";

  async function saveWeekly(values) {
    setActionBusy(true);
    try {
      const { created, skipped } = await createSchedules(values);
      setWeeklyOpen(false);
      notify(`Đã tạo ${created} buổi học.${skipped ? ` Bỏ qua ${skipped} buổi trùng giờ.` : ""}`);
      await invalidateRelated(client, "schedules");
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setActionBusy(false);
    }
  }

  async function confirmRemove() {
    if (await controller.deleteRow(pendingDelete)) setPendingDelete(null);
  }

  async function exportRows() {
    setActionBusy(true);
    if (resource === "students") {
      await saveExcel(`hoc-sinh-${getToday()}.xlsx`, (XLSX) => createStudentListFile(XLSX, visibleRows), notify);
    } else {
      await exportTable(gradesExport(), visibleRows, notify);
    }
    setActionBusy(false);
  }

  async function downloadStudentTemplate() {
    setActionBusy(true);
    await saveExcel(STUDENT_TEMPLATE_FILENAME, (XLSX) => createStudentTemplateFile(XLSX), notify);
    setActionBusy(false);
  }

  async function importStudents(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setActionBusy(true);
    setImportResult(null);
    try {
      const XLSX = await import("xlsx");
      // Đọc raw để ô ngày là số serial; tự quy đổi ở parseStudentSheets cho khỏi lệch múi giờ.
      const workbook = XLSX.read(await file.arrayBuffer(), { cellDates: false });
      const sheets = workbook.SheetNames.map((name) => ({
        name,
        matrix: sheetMatrix(XLSX, workbook.Sheets[name]),
      }));
      const parsed = parseStudentSheets(sheets, { gradeLevel: 9 });
      if (!parsed.students.length) {
        notify("Không tìm thấy học sinh hợp lệ trong file Excel.", "error");
        return;
      }
      const existing = await client.fetchQuery({
        queryKey: keys.students(""),
        queryFn: () => listStudents(""),
        staleTime: OPTION_STALE_MS,
      });
      const fresh = parsed.students.filter((student) => !(existing || []).some((other) => isSameStudent(student, other)));
      setImportPreview({
        ...parsed,
        fileName: file.name,
        gradeLevel: 9,
        existingCount: parsed.students.length - fresh.length,
        fresh,
      });
    } catch (error) {
      notify(error.message || "Không đọc được file Excel.", "error");
    } finally {
      setActionBusy(false);
    }
  }

  async function confirmImport() {
    if (!importPreview) return;
    const rows = importPreview.fresh.map(({
      full_name,
      grade_level,
      grade_from_file,
      call_name,
      gender,
      date_of_birth,
      contact_phone,
      address,
      school_class,
      school_name,
      parent_name,
      registered_subjects,
      notes,
    }) => ({
      full_name,
      call_name,
      gender,
      date_of_birth,
      contact_phone,
      address,
      school_class,
      school_name,
      parent_name,
      registered_subjects,
      notes,
      grade_level: grade_from_file ? grade_level : importPreview.gradeLevel,
    }));
    const preview = importPreview;
    setActionBusy(true);
    setImportProgress({ done: 0, total: rows.length });
    let imported = 0;
    const errors = [];
    try {
      for (let index = 0; index < rows.length; index++) {
        try {
          await createStudent(rows[index]);
          imported++;
        } catch (error) {
          errors.push(`${rows[index].full_name}: ${error.message}`);
        }
        setImportProgress({ done: index + 1, total: rows.length });
      }
      await invalidateRelated(client, "students");
      setImportResult({
        imported,
        total: rows.length,
        errors,
        existingCount: preview.existingCount,
        duplicateCount: preview.duplicates.length,
        invalidCount: preview.invalidRows.length,
        warnings: preview.warnings.filter((item) => rows.some((row) => row.full_name === item.full_name)),
      });
      setImportPreview(null);
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setActionBusy(false);
      setImportProgress(null);
    }
  }

  async function importClassSheet(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setActionBusy(true);
    setClassImportResult(null);
    try {
      const XLSX = await import("xlsx");
      const workbook = XLSX.read(await file.arrayBuffer(), { cellDates: false, cellStyles: true });
      const sheets = workbook.SheetNames.map((sheetName) => ({
        name: sheetName,
        matrix: sheetMatrix(XLSX, workbook.Sheets[sheetName]),
        highlights: sheetHighlights(XLSX, workbook.Sheets[sheetName]),
      }));
      const parsed = parseClassSheets(sheets);
      if (!parsed.classes.length) {
        const skipped = parsed.skippedSheets.slice(0, 2).map((item) => `${item.name}: ${item.reason}`).join(" ");
        notify(`Không tìm thấy danh sách lớp hợp lệ trong file Excel.${skipped ? ` ${skipped}` : ""}`, "error");
        return;
      }
      const existingStudents = await client.fetchQuery({
        queryKey: keys.students(""),
        queryFn: () => listStudents(""),
        staleTime: OPTION_STALE_MS,
      });
      const first = parsed.classes[0];
      setClassImportPreview({
        fileName: file.name,
        classes: parsed.classes,
        skippedSheets: parsed.skippedSheets,
        existingStudents: existingStudents || [],
        selectedIndex: 0,
        name: first.suggestedName,
        gradeLevel: first.gradeLevel,
      });
    } catch (error) {
      notify(error.message || "Không đọc được file Excel.", "error");
    } finally {
      setActionBusy(false);
    }
  }

  async function confirmClassImport() {
    if (!classImportPreview) return;
    const sheet = classImportPreview.classes[classImportPreview.selectedIndex];
    const name = classImportPreview.name.trim();
    if (!sheet || !name) return;
    const payload = {
      name,
      grade_level: classImportPreview.gradeLevel,
      students: sheet.students.map(({
        full_name,
        call_name,
        gender,
        date_of_birth,
        contact_phone,
        address,
        school_class,
        school_name,
        parent_name,
        registered_subjects,
        notes,
        highlight,
      }) => ({
        full_name,
        call_name,
        gender,
        date_of_birth,
        contact_phone,
        address,
        school_class,
        school_name,
        parent_name,
        registered_subjects,
        notes,
        highlight,
      })),
    };
    setActionBusy(true);
    try {
      const result = await importClass(payload);
      setClassImportPreview(null);
      setClassImportResult({ ...result, warnings: sheet.warnings });
      notify(
        result.created
          ? `Đã tạo lớp “${result.class.name}” và nhập học sinh.`
          : `Đã nhập học sinh vào lớp “${result.class.name}”.`,
      );
      await Promise.all([
        invalidateRelated(client, "classes"),
        invalidateRelated(client, "enrollments"),
      ]);
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <section>
      {resource === "students" ? (
        <div className="student-toolbar">
          <label className="student-search">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3" /><path d="m15.5 15.5 4.2 4.2" /></svg>
            <span className="sr-only">Tìm học sinh</span>
            <input
              placeholder="Tìm kiếm học sinh..."
              value={controller.query}
              onChange={(event) => controller.setQuery(event.target.value)}
            />
          </label>
          <label className="student-filter">
            <span className="sr-only">Lọc theo trạng thái</span>
            <select value={studentStatus} onChange={(event) => setStudentStatus(event.target.value)}>
              <option value="">Tất cả trạng thái</option>
              <option value="ACTIVE">Đang học</option>
              <option value="INACTIVE">Đã nghỉ</option>
            </select>
          </label>
          <div className="student-toolbar-actions">
            {canCreate && (
              <>
                <button
                  type="button"
                  className="plain-button"
                  disabled={busy || controller.loading}
                  onClick={downloadStudentTemplate}
                >
                  Tải mẫu Excel
                </button>
                <button
                  type="button"
                  className="plain-button"
                  disabled={busy || controller.loading}
                  onClick={() => importInputRef.current?.click()}
                >
                  Nhập Excel
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  hidden
                  aria-label="Nhập danh sách học sinh từ Excel"
                  onChange={importStudents}
                />
              </>
            )}
            <button type="button" className="plain-button" disabled={busy || controller.loading || !visibleRows.length} onClick={exportRows}>
              Xuất Excel
            </button>
            {canCreate && <button onClick={() => controller.openForm(null)}>Thêm học sinh</button>}
          </div>
        </div>
      ) : (
        <div className="page-heading">
          <div>
            <h1>{titles[resource]}</h1>
            <p className="muted">
              {controller.rows.length} {itemNames[resource]}
            </p>
          </div>
          <div className="page-actions">
            {resource === "classes" && canCreate && (
              <>
                <button
                  type="button"
                  className="plain-button"
                  disabled={busy || controller.loading}
                  onClick={() => classImportInputRef.current?.click()}
                >
                  Nhập lớp Excel
                </button>
                <input
                  ref={classImportInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  hidden
                  aria-label="Nhập lớp từ Excel"
                  onChange={importClassSheet}
                />
              </>
            )}
            {exportable && (
              <button type="button" className="plain-button" disabled={busy || controller.loading || !visibleRows.length} onClick={exportRows}>
                Xuất Excel
              </button>
            )}
            {canCreate && (
              <button
                type="button"
                className={resource === "schedules" ? "plain-button" : undefined}
                onClick={() => controller.openForm(null)}
              >
                Thêm {createLabel}
              </button>
            )}
            {resource === "schedules" && (
              <button type="button" disabled={busy || controller.loading} onClick={() => setWeeklyOpen(true)}>
                Tạo lịch theo tuần
              </button>
            )}
          </div>
        </div>
      )}
      {resource === "classes" && classImportResult && (
        <div className="notice" role="status">
          {classImportResult.created ? "Đã tạo lớp" : "Đã dùng lớp"} “{classImportResult.class.name}” (khối{" "}
          {classImportResult.class.grade_level}): nhập mới {classImportResult.imported} học sinh, dùng lại{" "}
          {classImportResult.existing} hồ sơ, xếp {classImportResult.enrolled} học sinh vào lớp
          {classImportResult.alreadyEnrolled > 0 &&
            `, ${classImportResult.alreadyEnrolled} học sinh đã có trong lớp`}.
          {classImportResult.skipped.length > 0 && (
            <details>
              <summary>Bỏ qua {classImportResult.skipped.length} dòng</summary>
              <ul>
                {classImportResult.skipped.map((item, index) => (
                  <li key={index}>
                    {item.full_name}: {item.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <ImportWarnings warnings={classImportResult.warnings} />
        </div>
      )}
      {resource === "students" && importResult && (
        <div className="notice" role="status">
          Đã nhập {importResult.imported}/{importResult.total} học sinh.
          {importResult.existingCount > 0 && ` Bỏ qua ${importResult.existingCount} học sinh đã có trong sổ.`}
          {importResult.duplicateCount > 0 && ` Bỏ qua ${importResult.duplicateCount} dòng trùng trong file.`}
          {importResult.invalidCount > 0 && ` Bỏ qua ${importResult.invalidCount} dòng lỗi.`}
          {importResult.errors.length > 0 && (
            <details>
              <summary>{importResult.errors.length} dòng lỗi khi lưu</summary>
              <ul>
                {importResult.errors.map((error, i) => (
                  <li key={i}>{error}</li>
                ))}
              </ul>
            </details>
          )}
          <ImportWarnings warnings={importResult.warnings} />
        </div>
      )}
      {controller.error && (
        <div className="notice error" role="alert">
          Không tải được danh sách.{" "}
          <button type="button" className="plain-button" onClick={controller.refresh}>
            Thử lại
          </button>
        </div>
      )}
      {controller.loading ? (
        <TableSkeleton columns={controller.schema.cols.length + (resource === "classes" ? 0 : 1)} />
      ) : teacherClasses && !visibleRows.length ? (
        // Tải lỗi thì chưa biết giáo viên có lớp hay không: chỉ để thông báo lỗi ở trên.
        !controller.error && (
          <div className="empty-state">
            <strong>Bạn chưa được phân công lớp nào. Hãy liên hệ quản lý.</strong>
          </div>
        )
      ) : !visibleRows.length ? (
        <div className="empty-state">
          <strong>
            {controller.rows.length
              ? "Không tìm thấy học sinh phù hợp."
              : `Chưa có ${titles[resource].toLocaleLowerCase("vi")} nào.`}
          </strong>
          <p>{controller.rows.length ? "Thử đổi từ khóa hoặc trạng thái lọc." : "Dữ liệu sẽ xuất hiện ở đây sau khi được ghi vào sổ lớp."}</p>
          {canCreate && resource !== "schedules" && (
            <button type="button" onClick={() => controller.openForm(null)}>
              Thêm {createLabel}
            </button>
          )}
        </div>
      ) : (
        <ResourceTable
          resource={resource}
          schema={controller.schema}
          rows={visibleRows}
          user={user}
          busy={busy}
          onEdit={controller.openForm}
          onViewClass={(row) => navigate(`/classes/${row.id}`)}
          onToggle={controller.toggleRow}
          onRemove={setPendingDelete}
        />
      )}
      <ResourceFormDialog
        resource={resource}
        teacher={controller.teacher}
        form={controller.form}
        options={controller.options}
        busy={busy}
        onChange={(key, value) => controller.setForm((current) => ({ ...current, [key]: value }))}
        onClose={() => controller.setForm(null)}
        onSubmit={controller.saveForm}
      />
      {weeklyOpen && (
        <WeeklyScheduleDialog
          classes={controller.options.classes || []}
          existing={controller.rows}
          busy={busy}
          onClose={() => setWeeklyOpen(false)}
          onSubmit={saveWeekly}
        />
      )}
      {pendingDelete && (
        <ConfirmDialog
          title="Xóa bản ghi?"
          description={`Bản ghi “${pendingDelete.full_name || pendingDelete.name || pendingDelete.title || pendingDelete.id}” sẽ bị xóa và không thể khôi phục.`}
          busy={busy}
          onCancel={() => setPendingDelete(null)}
          onConfirm={confirmRemove}
        />
      )}
      <StudentImportDialog
        preview={importPreview}
        busy={busy}
        progress={importProgress}
        onGradeLevelChange={(gradeLevel) =>
          setImportPreview((current) => (current ? { ...current, gradeLevel } : current))
        }
        onClose={() => setImportPreview(null)}
        onSubmit={confirmImport}
      />
      <ClassImportDialog
        preview={classImportPreview}
        busy={busy}
        onSelectSheet={(selectedIndex) =>
          setClassImportPreview((current) => {
            const sheet = current?.classes[selectedIndex];
            if (!sheet) return current;
            return {
              ...current,
              selectedIndex,
              name: sheet.suggestedName,
              gradeLevel: sheet.gradeLevel,
            };
          })
        }
        onNameChange={(name) =>
          setClassImportPreview((current) => (current ? { ...current, name } : current))
        }
        onGradeLevelChange={(gradeLevel) =>
          setClassImportPreview((current) => (current ? { ...current, gradeLevel } : current))
        }
        onClose={() => setClassImportPreview(null)}
        onSubmit={confirmClassImport}
      />
    </section>
  );
}
