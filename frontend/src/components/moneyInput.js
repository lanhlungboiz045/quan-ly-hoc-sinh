const formatter = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });

export function digitsOnly(value) {
  return String(value ?? "").replace(/\D/g, "");
}

export function parseVndInput(value) {
  const digits = digitsOnly(value).replace(/^0+(?=\d)/, "");
  if (!digits) return 0;
  const amount = Number(digits);
  return Number.isSafeInteger(amount) ? amount : 0;
}

export function formatVndInput(value) {
  const digits = digitsOnly(value).replace(/^0+(?=\d)/, "");
  if (!digits) return "";
  const amount = Number(digits);
  return Number.isSafeInteger(amount) ? formatter.format(amount) : digits;
}
