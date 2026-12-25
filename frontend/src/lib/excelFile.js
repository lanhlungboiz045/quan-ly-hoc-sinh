import { getToday } from "./clock.js";

const EXCEL_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
// Kiểu ô; mỗi kiểu có ba bản: không màu, vàng, xanh.
const KINDS = {
  title: { bold: true, align: "center", border: false },
  head: { bold: true, align: "center" },
  text: {},
  center: { align: "center" },
  date: { align: "right", format: 164 },
  number: { align: "right" },
  money: { align: "right", format: 3 },
  total: { bold: true, align: "right", format: 3 },
  // Ô để người dùng điền dạng văn bản: Excel giữ số 0 đầu và không đảo ngày/tháng.
  input: { format: 49 },
  plain: { border: false },
};
const FILLS = ["", "YELLOW", "GREEN"];

export function downloadExcelFile(filename, data) {
  const url = URL.createObjectURL(new Blob([data], { type: EXCEL_MIME }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Tạo file rồi tải về; trả về false và báo lỗi nếu không tạo được. Thư viện Excel chỉ tải khi cần. */
export async function saveExcel(filename, build, notify) {
  try {
    const XLSX = await import("xlsx");
    downloadExcelFile(filename.replace(/[\\/:*?"<>|]/g, " "), build(XLSX));
    return true;
  } catch (error) {
    notify(error.message || "Không tạo được file Excel.", "error");
    return false;
  }
}

export const exportTable = (config, rows, notify) =>
  saveExcel(config.filename, (XLSX) => createTableFile(XLSX, config, rows), notify);

// "YYYY-MM-DD" hoặc mốc thời gian đầy đủ → số ngày của Excel.
export function excelDate(value) {
  if (!value) return null;
  const text = String(value);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : getToday(new Date(text));
  const time = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(time) ? time / 86400000 + 25569 : null;
}

export const sheetTitle = (name, fallback) => name.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || fallback;

function stylesXml() {
  const border = ["left", "right", "top", "bottom"].map((side) => `<${side} style="thin"><color auto="1"/></${side}>`).join("");
  const fill = (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
  const xf = (kind, fillId) => {
    const { bold, align, format = 0, border: bordered = true } = KINDS[kind];
    return `<xf numFmtId="${format}" fontId="${bold ? 1 : 0}" fillId="${fillId}" borderId="${bordered ? 1 : 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${align ? ` horizontal="${align}"` : ""}${kind === "title" ? "" : ' wrapText="1"'}/></xf>`;
  };
  const xfs = Object.keys(KINDS).flatMap((kind) => [0, 2, 3].map((fillId) => xf(kind, fillId)));
  const font = (bold) => `<font>${bold ? "<b/>" : ""}<sz val="12"/><name val="Times New Roman"/><family val="1"/></font>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="d/m/yyyy"/></numFmts><fonts count="2">${font(false)}${font(true)}</fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill("FFFFFF00")}${fill("FF92D050")}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${border}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length + 1}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${xfs.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}

function sheetXml(XLSX, xml, { kindOf, fillOf = () => "", frozenRows, choices = [] }) {
  const styled = xml.replace(/<c r="([A-Z]+\d+)"([^>]*?)>/g, (_match, ref, rest) => {
    const { r, c } = XLSX.utils.decode_cell(ref);
    const style = 1 + Object.keys(KINDS).indexOf(kindOf(r, c)) * 3 + Math.max(0, FILLS.indexOf(fillOf(r)));
    return `<c r="${ref}" s="${style}"${rest.replace(/ s="\d+"/, "")}>`;
  });
  const frozen = !frozenRows ? styled : styled.replace(
    '<sheetView workbookViewId="0"/>',
    `<sheetView workbookViewId="0"><pane ySplit="${frozenRows}" topLeftCell="A${frozenRows + 1}" activePane="bottomLeft" state="frozen"/></sheetView>`,
  );
  if (!choices.length) return frozen;
  const validations = choices.map(({ range, values, message }) =>
    `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Chưa đúng" error="${message}" sqref="${range}"><formula1>"${values.join(",")}"</formula1></dataValidation>`);
  // Theo thứ tự bắt buộc của định dạng xlsx, phần này đứng ngay sau mergeCells.
  return frozen.replace("</mergeCells>", `</mergeCells><dataValidations count="${choices.length}">${validations.join("")}</dataValidations>`);
}

/**
 * Ghi workbook ra .xlsx kèm khung, chữ đậm, màu, hàng tiêu đề cố định và danh sách chọn.
 * Bản SheetJS miễn phí không ghi được các phần này nên chúng được chèn vào sau.
 * layouts: mỗi sheet một mục { kindOf(r, c), fillOf(r), frozenRows, choices }.
 */
export function writeStyledFile(XLSX, workbook, layouts) {
  const plain = XLSX.write(workbook, { type: "array", bookType: "xlsx", sheetStubs: true });
  const zip = XLSX.CFB.read(new Uint8Array(plain), { type: "array" });
  const replace = (path, update) => {
    const entry = XLSX.CFB.find(zip, path);
    entry.content = new TextEncoder().encode(update(new TextDecoder().decode(new Uint8Array(entry.content))));
    entry.size = entry.content.length;
  };
  replace("/xl/styles.xml", stylesXml);
  layouts.forEach((layout, index) => replace(`/xl/worksheets/sheet${index + 1}.xml`, (xml) => sheetXml(XLSX, xml, layout)));
  return new Uint8Array(XLSX.CFB.write(zip, { type: "array", fileType: "zip", compression: true }));
}

/** Bảng phẳng: dòng tiêu đề lớn, dòng đầu cột có bộ lọc, dữ liệu, và dòng tổng nếu có cột total. */
export function createTableFile(XLSX, { title, sheet: name, columns }, rows) {
  const all = [{ label: "STT", type: "center", width: 6, value: (_row, index) => index + 1 }, ...columns];
  const valueOf = (column, row, index) => {
    const value = column.value(row, index);
    return column.type === "date" ? excelDate(value) : value === "" || value === undefined ? null : value;
  };
  const matrix = [
    [title, ...Array(all.length - 1).fill(null)],
    all.map((column) => column.label),
    ...rows.map((row, index) => all.map((column) => valueOf(column, row, index))),
  ];
  const lastRow = matrix.length;
  const hasTotal = rows.length > 0 && columns.some((column) => column.total);
  if (hasTotal) {
    matrix.push(all.map((column, index) => {
      if (index === 1) return "Tổng cộng";
      if (!column.total) return null;
      const letter = XLSX.utils.encode_col(index);
      return { t: "n", f: `SUM(${letter}3:${letter}${lastRow})`, v: rows.reduce((sum, row) => sum + Number(column.value(row) || 0), 0) };
    }));
  }
  const sheet = XLSX.utils.aoa_to_sheet(matrix, { sheetStubs: true });
  sheet["!cols"] = all.map((column) => ({ wch: column.width || 14 }));
  sheet["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: all.length - 1 } }];
  sheet["!autofilter"] = { ref: `A2:${XLSX.utils.encode_col(all.length - 1)}${lastRow}` };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetTitle(name, "Dữ liệu"));
  return writeStyledFile(XLSX, workbook, [{
    frozenRows: 2,
    kindOf: (r, c) => (r === 0 ? "title" : r === 1 ? "head" : hasTotal && r === lastRow ? "total" : all[c].type || "text"),
  }]);
}
