import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { deleteClassAssessment, saveClassAssessment } from "../../api.js";
import ConfirmDialog from "../../components/ConfirmDialog.jsx";
import { getToday } from "../../lib/clock.js";
import { invalidateRelated } from "../../lib/queries.js";
import { useSession } from "../../lib/session.js";
import useUnsavedGuard from "../../lib/useUnsavedGuard.js";
import { createDraft, validateDraft } from "./gradeDraft.js";

const leavesPage = ({ currentLocation, nextLocation }) => nextLocation.pathname !== currentLocation.pathname;
const noErrors = { fields: {}, cells: [] };
const discardReasons = { close: "Đóng màn nhập điểm", reload: "Tải bản mới", leave: "Rời trang này" };

const isDirty = (draft, opened) =>
  ["title", "assessed_at", "max_score"].some((field) => draft[field] !== opened[field])
  || draft.rows.some((row, index) => row.score !== opened.rows[index].score || row.note !== opened.rows[index].note);

const isCellOf = (row, field) => (cell) =>
  cell.field === field && cell.student_id === row.student_id && cell.grade_id === row.grade_id;

function firstWrong({ fields, cells }, rows) {
  const field = ["title", "assessed_at", "max_score"].find((name) => fields[name]);
  if (field) return `[data-field="${field}"]`;
  for (const row of rows) {
    for (const name of ["score", "note"]) if (cells.some(isCellOf(row, name))) return `[data-cell="${row.key}:${name}"]`;
  }
  return null;
}

function Field({ name, label, error, ...props }) {
  const errorId = `assessment-${name}-error`;
  return (
    <div className="form-field">
      <label>
        {label}
        <input
          data-field={name}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          {...props}
        />
      </label>
      {error && (
        <p className="field-error" id={errorId}>
          {error}
        </p>
      )}
    </div>
  );
}

function Cell({ as: Control, row, field, label, error, onChange, ...props }) {
  const errorId = `assessment-error-${row.key}-${field}`;
  return (
    <td>
      <Control
        {...props}
        data-cell={`${row.key}:${field}`}
        aria-label={`${label} của ${row.full_name}${row.detail ? `, ${row.detail}` : ""}${row.copy > 1 ? ` (lần ${row.copy})` : ""}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        value={row[field]}
        onChange={(event) => onChange(row, field, event.target.value)}
      />
      {error && (
        <p className="field-error" id={errorId}>
          {error}
        </p>
      )}
    </td>
  );
}

/**
 * Nhập điểm cả lớp cho một bài. original là bài đang sửa, hoặc null khi thêm bài.
 * Nháp được chụp một lần lúc mở: bảng điểm tải lại ngầm không đổi chữ đang gõ hay giá trị đã tải.
 * onDone(bài): đóng màn nhập và quay về bảng điểm. onReload(): tải bản mới rồi mở lại, ném lỗi nếu không tải được.
 */
export default function AssessmentEditor({ classId, gradebook, original, onDone, onReload }) {
  const { notify } = useSession();
  const queryClient = useQueryClient();
  const [opened] = useState(() => createDraft(gradebook, original, getToday()));
  const [draft, setDraft] = useState(opened);
  const [errors, setErrors] = useState(noErrors);
  const [problem, setProblem] = useState(null);
  const [pending, setPending] = useState(null);
  const [finished, setFinished] = useState(false);
  const [confirming, setConfirming] = useState(null);
  const rootRef = useRef(null);
  const running = useRef(false);
  const mounted = useRef(true);
  const focusTarget = useRef(original ? '[data-cell$=":score"]' : '[data-field="title"]');

  const dirty = !finished && isDirty(draft, opened);
  const { asking, stay, leave } = useUnsavedGuard(dirty, leavesPage);
  const gradeCount = opened.rows.filter((row) => row.grade_id !== null).length;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // Chờ ô được mở khóa và hộp thoại đóng rồi mới đưa tiêu điểm vào.
  useEffect(() => {
    if (!focusTarget.current || pending || asking || confirming) return;
    rootRef.current.querySelector(focusTarget.current)?.focus();
    focusTarget.current = null;
  });

  function editField(field, value) {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors(({ fields, cells }) => ({
      fields: { ...fields, [field]: undefined },
      // Đổi điểm tối đa thì lỗi điểm cũ có thể không còn đúng; lần lưu sau sẽ kiểm tra lại.
      cells: field === "max_score" ? cells.filter((cell) => cell.field !== "score") : cells,
    }));
  }
  function editCell(row, field, value) {
    setDraft((current) => ({
      ...current,
      rows: current.rows.map((item) => (item.key === row.key ? { ...item, [field]: value } : item)),
    }));
    setErrors((current) => ({ ...current, cells: current.cells.filter((cell) => !isCellOf(row, field)(cell)) }));
  }

  // Enter xuống dòng cùng cột, Shift+Enter lên. Phím Enter của bộ gõ tiếng Việt thì để nguyên.
  function handleKeyDown(event) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    const { cell } = event.target.dataset;
    const field = cell.slice(cell.lastIndexOf(":") + 1);
    const index = draft.rows.findIndex((row) => `${row.key}:${field}` === cell);
    const next = draft.rows[index + (event.shiftKey ? -1 : 1)];
    if (!next) return;
    const control = rootRef.current.querySelector(`[data-cell="${next.key}:${field}"]`);
    control.focus();
    control.select();
  }

  function showFailure(kind, error) {
    // Hết phiên đăng nhập: màn đăng nhập đã báo, quay lại thì chỉ cần bấm Lưu lần nữa.
    if (error.status === 401) return;
    const cells = error.cells || [];
    const offScreen = cells.some((cell) => !draft.rows.some((row) => isCellOf(row, cell.field)(cell)));
    setErrors({ fields: {}, cells });
    setProblem({
      message: offScreen ? `${error.message} Có ô sai không nằm trong bảng đang mở, hãy tải bản mới.` : error.message,
      // Bài mới bị trùng thì chỉ cần đổi tên; tải bản mới sẽ bỏ hết điểm vừa gõ.
      canReload: original !== null && (error.status === 409 || offScreen || kind === "reload"),
    });
    focusTarget.current = firstWrong({ fields: {}, cells }, draft.rows) || `[data-action="${kind}"]`;
  }

  // Mỗi lúc chỉ chạy một việc. Ref chặn cú bấm thứ hai tới trước khi nút kịp khóa.
  async function run(kind, action) {
    if (running.current) return;
    running.current = true;
    setPending(kind);
    try {
      await action();
    } catch (error) {
      if (mounted.current) showFailure(kind, error);
      else if (kind !== "reload") {
        // Đã rời màn nhập: không còn chỗ hiện lỗi, nhưng vẫn phải biết là chưa lưu.
        const failed = kind === "save" ? "Chưa lưu điểm bài" : "Chưa xóa bài";
        notify(`${failed} ${draft.title}. ${error.message}`, "error");
      }
    } finally {
      running.current = false;
      setPending(null);
    }
  }

  // Máy chủ đã nhận: hết thay đổi chưa lưu, chờ bảng điểm mới rồi đóng để không hiện lại điểm cũ.
  async function finish(message, assessment) {
    setFinished(true);
    notify(message);
    await invalidateRelated(queryClient, "grades");
    onDone(assessment);
  }

  function save() {
    const { fields, cells, payload } = validateDraft(draft, original);
    setErrors({ fields, cells });
    if (!payload) {
      const count = Object.keys(fields).length + cells.length;
      setProblem({ message: `Có ${count} ô chưa đúng. Chưa lưu ô nào.`, canReload: false });
      focusTarget.current = firstWrong({ fields, cells }, draft.rows);
      return;
    }
    setProblem(null);
    void run("save", async () => {
      await saveClassAssessment(classId, payload);
      await finish(`Đã lưu điểm bài ${payload.assessment.title}.`, payload.assessment);
    });
  }

  function remove() {
    setConfirming(null);
    setProblem(null);
    void run("delete", async () => {
      await deleteClassAssessment(classId, original, gradeCount);
      await finish(`Đã xóa bài ${original.title}.`, null);
    });
  }

  function discard(kind) {
    setConfirming(null);
    if (kind === "close") onDone(original);
    else void run("reload", onReload);
  }
  // Chỉ hỏi khi có chữ sẽ mất.
  function askToDiscard(kind) {
    if (dirty) setConfirming(kind);
    else discard(kind);
  }

  const fieldProps = (name) => ({
    name,
    error: errors.fields[name],
    value: draft[name],
    onChange: (event) => editField(name, event.target.value),
  });
  const cellProps = (row, field) => ({
    row,
    field,
    error: errors.cells.find(isCellOf(row, field))?.message,
    onChange: editCell,
  });
  const question = asking ? "leave" : confirming;

  return (
    <section ref={rootRef} className="assessment-editor" aria-label={original ? `Sửa bài ${original.title}` : "Thêm bài"}>
      <fieldset disabled={Boolean(pending)}>
        <div className="assessment-fields">
          <Field label="Tên bài" {...fieldProps("title")} />
          <Field label="Ngày" type="date" max={getToday()} {...fieldProps("assessed_at")} />
          <Field label="Điểm tối đa" inputMode="decimal" {...fieldProps("max_score")} />
        </div>
        <div className="table-scroll">
          <table className="assessment-table" aria-label="Nhập điểm cả lớp" onKeyDown={handleKeyDown}>
            <thead>
              <tr>
                <th scope="col">Học sinh</th>
                <th scope="col">Điểm</th>
                <th scope="col">Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              {draft.rows.map((row) => (
                <tr key={row.key}>
                  <th scope="row">
                    {row.full_name}
                    {row.copy > 1 && ` (lần ${row.copy})`}
                    {row.detail && <small>{row.detail}</small>}
                    {row.has_left && <small>Đã nghỉ</small>}
                  </th>
                  <Cell as="input" label="Điểm" inputMode="decimal" autoComplete="off" {...cellProps(row, "score")} />
                  {/* textarea để ghi chú cũ có nhiều dòng không bị dồn thành một. */}
                  <Cell as="textarea" label="Ghi chú" rows={1} {...cellProps(row, "note")} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="assessment-footer">
          {problem && (
            <div className="notice error" role="alert">
              <span>{problem.message}</span>
              {problem.canReload && (
                <button type="button" className="plain-button" data-action="reload" onClick={() => askToDiscard("reload")}>
                  Tải bản mới
                </button>
              )}
            </div>
          )}
          <div className="assessment-actions">
            {original && (
              <button type="button" className="text-action danger-text" data-action="delete" onClick={() => setConfirming("delete")}>
                Xóa bài
              </button>
            )}
            <span className="is-dirty">{dirty && "Có thay đổi chưa lưu"}</span>
            <button type="button" className="plain-button" onClick={() => askToDiscard("close")}>
              Hủy
            </button>
            <button type="button" data-action="save" disabled={!dirty} onClick={save}>
              {pending === "save" ? "Đang lưu…" : "Lưu"}
            </button>
          </div>
        </div>
      </fieldset>

      {question === "delete" && (
        <ConfirmDialog
          title="Xóa bài kiểm tra?"
          description={`Xóa bài “${original.title}” và ${gradeCount} điểm của lớp? Không thể khôi phục.`}
          confirmLabel="Xóa bài"
          onCancel={() => setConfirming(null)}
          onConfirm={remove}
        />
      )}
      {question && question !== "delete" && (
        <ConfirmDialog
          title="Bỏ thay đổi chưa lưu?"
          description={`Bài kiểm tra này có thay đổi chưa lưu. ${discardReasons[question]} sẽ bỏ các thay đổi đó.`}
          confirmLabel="Bỏ thay đổi"
          onCancel={asking ? stay : () => setConfirming(null)}
          onConfirm={asking ? leave : () => discard(confirming)}
        />
      )}
    </section>
  );
}
