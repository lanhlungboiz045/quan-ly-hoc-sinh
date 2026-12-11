function isEmpty(value) {
  return value === null || value === undefined || value === "";
}

function comparableValue(value) {
  if (Array.isArray(value)) {
    return value.map((item) => item?.display_name || item?.full_name || item?.name || item).join(", ");
  }
  if (value && typeof value === "object") {
    return value.display_name || value.full_name || value.name || "";
  }
  return value;
}

function compareValues(left, right, numeric) {
  const a = comparableValue(left);
  const b = comparableValue(right);

  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  if (numeric || (typeof a === "number" && typeof b === "number")) {
    const numberA = Number(a);
    const numberB = Number(b);
    if (Number.isFinite(numberA) && Number.isFinite(numberB)) return numberA - numberB;
  }
  return String(a).localeCompare(String(b), "vi", { numeric: true, sensitivity: "base" });
}

export function sortRows(rows, key, direction = "asc", numeric = false) {
  const multiplier = direction === "desc" ? -1 : 1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((left, right) => {
      const a = left.row[key];
      const b = right.row[key];
      if (isEmpty(a) !== isEmpty(b)) return isEmpty(a) ? 1 : -1;
      if (isEmpty(a)) return left.index - right.index;
      return compareValues(a, b, numeric) * multiplier || left.index - right.index;
    })
    .map(({ row }) => row);
}

export function pageRows(rows, page, size = 50) {
  const pageSize = Number.isInteger(size) && size > 0 ? size : 50;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(Math.max(1, Number.isInteger(page) ? page : 1), pageCount);
  return rows.slice((safePage - 1) * pageSize, safePage * pageSize);
}
