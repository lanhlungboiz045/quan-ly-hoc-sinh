import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { sortRows } from "../../components/dataTable.js";
import { formatDay } from "../../lib/format.js";
import { callName, cellText, hasLeft, highlightChoices, parseCell, rosterColumns } from "./rosterColumns.js";

const groupStart = (index) => rosterColumns[index].group && rosterColumns[index - 1]?.group !== rosterColumns[index].group;
const rowClass = { YELLOW: "is-yellow", GREEN: "is-green" };
const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

function CellEditor({ row, column, replace, onCommit, onCancel }) {
  const original = cellText(row, column);
  const [value, setValue] = useState(replace ? "" : original);
  const [error, setError] = useState("");
  const ref = useRef(null);
  const finished = useRef(false);
  useLayoutEffect(() => {
    ref.current.focus();
    if (!replace) ref.current.select?.();
  }, [replace]);

  function commit(move) {
    if (finished.current) return;
    // Không đổi gì thì không lưu, để ô chỉ xem qua không bị ghi lại.
    const result = value === original ? {} : parseCell(column, value);
    if (result.error) {
      setError(result.error);
      return;
    }
    finished.current = true;
    onCommit(result.value, move);
  }

  const errorId = `roster-error-${row.id}-${column.key}`;
  const props = {
    ref,
    value,
    className: "roster-editor",
    "aria-label": `${column.label} của ${row.full_name}`,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? errorId : undefined,
    onChange: (event) => {
      setValue(event.target.value);
      setError("");
    },
    onBlur: () => commit(null),
    onKeyDown: (event) => {
      if (event.nativeEvent.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        finished.current = true;
        onCancel();
      } else if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        const step = event.shiftKey ? -1 : 1;
        commit(event.key === "Enter" ? [step, 0] : [0, step]);
      }
    },
  };
  if (column.type !== "gender") {
    return (
      <>
        <input {...props} autoComplete="off" inputMode={column.type === "phone" ? "tel" : undefined} />
        {error && (
          <span className="roster-error" id={errorId} role="alert">
            {error}
          </span>
        )}
      </>
    );
  }
  return (
    <select {...props}>
      {[...new Set(["", "Nam", "Nữ", original])].map((option) => (
        <option key={option} value={option}>
          {option || "—"}
        </option>
      ))}
    </select>
  );
}

export default function ClassRosterTable({ caption, rows, editable, onOrder, onSave, onHighlight }) {
  const tableRef = useRef(null);
  const focusTarget = useRef(null);
  const [sort, setSort] = useState({ key: "call_name", direction: "asc" });
  const [editing, setEditing] = useState(null);
  // Khóa bảng thì đóng luôn ô đang mở dở.
  if (!editable && editing) setEditing(null);
  const ordered = useMemo(() => {
    const sortable = sortRows(rows, "full_name").map((row) => ({ ...row, call_name: callName(row), source: row }));
    return sortRows(sortable, sort.key, sort.direction).map((item) => item.source);
  }, [rows, sort]);

  useEffect(() => onOrder(ordered), [onOrder, ordered]);
  useEffect(() => {
    if (!focusTarget.current) return;
    tableRef.current.querySelector(`[data-cell="${focusTarget.current}"]`)?.focus();
    focusTarget.current = null;
  });

  function neighbour(row, columnIndex, [down, right]) {
    const nextRow = ordered[ordered.indexOf(row) + down];
    const nextColumn = rosterColumns[columnIndex + right];
    return nextRow && nextColumn ? `${nextRow.id}:${nextColumn.key}` : `${row.id}:${rosterColumns[columnIndex].key}`;
  }

  function commit(row, columnIndex, value, move) {
    const { key } = rosterColumns[columnIndex];
    if (move) focusTarget.current = neighbour(row, columnIndex, move);
    setEditing((current) => (current?.id === row.id && current.key === key ? null : current));
    if (value !== undefined && value !== (row[key] || "")) onSave(row, key, value);
  }

  function handleCellKey(event, row, columnIndex) {
    const move = arrows[event.key];
    if (move) {
      event.preventDefault();
      tableRef.current.querySelector(`[data-cell="${neighbour(row, columnIndex, move)}"]`)?.focus();
    } else if (event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // Gõ chữ là ghi đè ô, như Excel. Ký tự vừa gõ rơi vào ô nhập mới mở.
      const column = rosterColumns[columnIndex];
      setEditing({ id: row.id, key: column.key, replace: column.type !== "gender" });
    }
  }

  const header = (column, props) => {
    const active = sort.key === column.key;
    return (
      <th
        key={column.key}
        scope="col"
        className={column.key === "full_name" ? "roster-name" : undefined}
        aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : undefined}
        {...props}
      >
        <button
          type="button"
          className="table-sort"
          onClick={() => setSort({ key: column.key, direction: active && sort.direction === "asc" ? "desc" : "asc" })}
        >
          {column.label}
          {active && <span aria-hidden="true"> {sort.direction === "asc" ? "↑" : "↓"}</span>}
        </button>
      </th>
    );
  };

  return (
    <div className="table-scroll roster-scroll">
      <table className="roster-table" ref={tableRef}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" rowSpan={2} className="roster-index">STT</th>
            {rosterColumns.map((column, index) =>
              !column.group ? (
                header(column, { rowSpan: 2 })
              ) : groupStart(index) ? (
                <th key={column.group} scope="colgroup" colSpan={2}>{column.group}</th>
              ) : null,
            )}
            {editable && <th scope="col" rowSpan={2} className="roster-mark">Tô màu</th>}
          </tr>
          <tr>{rosterColumns.filter((column) => column.group).map((column) => header(column))}</tr>
        </thead>
        <tbody>
          {ordered.map((row, rowIndex) => (
            <tr key={row.id} className={rowClass[row.highlight]}>
              <td className="roster-index">{rowIndex + 1}</td>
              {rosterColumns.map((column, columnIndex) => (
                <td key={column.key} className={`is-${column.key}${column.key === "full_name" ? " roster-name" : ""}`}>
                  {!editable ? (
                    <span className="roster-cell">{cellText(row, column)}</span>
                  ) : editing?.id === row.id && editing.key === column.key ? (
                    <CellEditor
                      row={row}
                      column={column}
                      replace={editing.replace}
                      onCommit={(value, move) => commit(row, columnIndex, value, move)}
                      onCancel={() => {
                        focusTarget.current = `${row.id}:${column.key}`;
                        setEditing(null);
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      className="roster-cell"
                      data-cell={`${row.id}:${column.key}`}
                      aria-label={`Sửa ${column.label} của ${row.full_name}: ${cellText(row, column) || "trống"}`}
                      onClick={() => setEditing({ id: row.id, key: column.key })}
                      onKeyDown={(event) => handleCellKey(event, row, columnIndex)}
                    >
                      {cellText(row, column)}
                    </button>
                  )}
                  {column.key === "full_name" && hasLeft(row) && (
                    <span className="roster-left">Nghỉ từ {formatDay(row.left_on)}</span>
                  )}
                </td>
              ))}
              {editable && (
                <td className="roster-mark">
                  <select
                    aria-label={`Tô màu dòng của ${row.full_name}`}
                    value={row.highlight}
                    onChange={(event) => onHighlight(row, event.target.value)}
                  >
                    {highlightChoices.map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
