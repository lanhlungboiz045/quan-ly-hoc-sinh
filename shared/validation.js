// Quy tắc cho mọi trường dữ liệu, dùng chung cho API (backend) và form, bảng, nhập Excel (frontend).
// Sửa quy tắc ở đây thì cả hai bên cùng đổi.
const pad = (value) => String(value).padStart(2, "0");
const isBlank = (value) => value === undefined || value === null || value === "";

export const MAX_MONEY_VND = 100_000_000;
const MAX_ID = 2_147_483_647;
const MAX_SESSION_HOURS = 12;
const STUDENT_AGE = [8, 25];
const MOBILE = /^0[35789]\d{8}$/;
const LANDLINE = /^02\d{9}$/;

const text = (label, max, options) => ({ type: "text", label, max, ...options });
const note = (label, max = 1000) => text(label, max, { multiline: true });
const id = (label) => ({ type: "id", label, required: true });
const money = (label) => ({ type: "money", label, required: true });
const personName = { required: true, name: true };
// pattern: [mẫu cho phép, câu báo lỗi]
const lettersOnly = [/^[\p{L}\p{M} .,;'’()/&+-]+$/u, "chỉ gồm chữ cái, không có số hay ký tự đặc biệt."];

export const rules = {
  students: {
    full_name: text("Họ và tên", 100, { ...personName, pattern: [/^(?!.*\d{3})/, "không được chứa dãy số."] }),
    call_name: text("Tên gọi", 50, { name: true }),
    gender: { type: "gender", label: "Giới tính" },
    grade_level: { type: "grade", label: "Khối" },
    date_of_birth: { type: "date", label: "Ngày sinh", age: STUDENT_AGE },
    contact_phone: { type: "phone", label: "Điện thoại liên hệ" },
    address: text("Địa chỉ", 255, { name: true }),
    school_class: text("Lớp", 10, { pattern: [/^[6-9][\p{L}\p{M}\d ./-]*$/u, "phải bắt đầu bằng khối 6–9, ví dụ 9A2."] }),
    school_name: text("Trường THCS", 150, { name: true }),
    parent_name: text("Họ tên bố/mẹ", 150, { name: true, pattern: lettersOnly }),
    registered_subjects: text("Đăng ký học", 200, { name: true, pattern: lettersOnly }),
    notes: note("Ghi chú"),
    status: { type: "choice", label: "Tình trạng", choices: ["ACTIVE", "INACTIVE"], required: true },
  },
  classes: {
    name: text("Tên lớp", 100, { required: true }),
    grade_level: { type: "grade", label: "Khối" },
    description: note("Mô tả"),
    monthly_fee_vnd: money("Học phí tháng"),
  },
  schedules: {
    class_id: id("Lớp học"),
    starts_at: { type: "datetime", label: "Giờ bắt đầu", required: true },
    ends_at: { type: "datetime", label: "Giờ kết thúc", required: true },
    location: text("Địa điểm", 150),
    notes: note("Ghi chú"),
  },
  attendance: {
    schedule_id: id("Buổi học"),
    enrollment_id: id("Học sinh"),
    status: { type: "choice", label: "Tình trạng", choices: ["PRESENT", "ABSENT", "LATE", "EXCUSED"], required: true },
    note: note("Ghi chú", 500),
  },
  grades: {
    enrollment_id: id("Học sinh"),
    title: text("Tên bài đánh giá", 150, { required: true }),
    score: { type: "number", label: "Điểm", min: 0, max: 1000, required: true },
    max_score: { type: "number", label: "Điểm tối đa", min: 0.01, max: 1000, required: true },
    assessed_at: { type: "date", label: "Ngày đánh giá", past: true, required: true },
    note: note("Ghi chú"),
  },
  payments: {
    enrollment_id: id("Học sinh"),
    billing_month: { type: "month", label: "Tháng học phí", required: true },
    due_amount_vnd: money("Số tiền đến hạn"),
    paid_amount_vnd: money("Số tiền đã thu"),
    paid_at: { type: "date", label: "Ngày thu", past: true },
    note: note("Ghi chú", 500),
  },
  users: {
    username: { type: "username", label: "Tên đăng nhập", required: true },
    display_name: text("Tên hiển thị", 100, personName),
    password: { type: "password", label: "Mật khẩu", required: true },
  },
};

export function localToday(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isValidDate(value) {
  if (typeof value !== "string" || !/^(19|20)\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

export function isValidMonth(value) {
  return typeof value === "string" && /^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(value);
}

function normalizeOnePhone(value) {
  const digits = value.replace(/[\s.()-]/g, "").replace(/^(\+|00)84/, "0");
  // Ô số của Excel cắt mất số 0 đầu.
  return /^([35789]\d{8}|2\d{9})$/.test(digits) ? `0${digits}` : digits;
}

// Một ô có thể ghi nhiều số, ngăn bằng "/", "," hoặc ";".
export function normalizePhone(value) {
  if (isBlank(value)) return "";
  return String(typeof value === "number" ? Math.trunc(value) : value)
    .split(/[/,;]/)
    .map(normalizeOnePhone)
    .filter(Boolean)
    .join(" / ");
}

const types = {
  text(value, rule) {
    if (typeof value !== "string") return { error: "không hợp lệ." };
    if (/\p{Cc}/u.test(value.replace(/[\t\r\n]/g, ""))) return { error: "có ký tự không hợp lệ." };
    const result = rule.multiline ? value.trim() : value.replace(/\s+/g, " ").trim();
    if (result.length > rule.max) return { error: `không được dài quá ${rule.max} ký tự.` };
    if (rule.name && result && (!/\p{L}/u.test(result) || /[<>{}[\]\\|@#$%^*=~_!?"]/.test(result))) {
      return { error: "phải có chữ cái và không chứa ký tự đặc biệt." };
    }
    if (rule.pattern && !rule.pattern[0].test(result)) return { error: rule.pattern[1] };
    return { value: result };
  },
  phone(value) {
    if (!["string", "number"].includes(typeof value)) return { error: "không hợp lệ." };
    const phones = normalizePhone(value);
    const valid = phones.split(" / ").every((phone) => MOBILE.test(phone) || LANDLINE.test(phone));
    return !phones && String(value).trim() === "" ? { value: "" }
      : valid ? { value: phones }
        : { error: "phải là số di động 10 chữ số (ví dụ 0912345678) hoặc số bàn 11 chữ số." };
  },
  gender(value) {
    const result = typeof value === "string" ? value.trim() : null;
    if (result === "") return { value: "" };
    if (/^nam$/i.test(result)) return { value: "Nam" };
    return /^(nữ|nu)$/iu.test(result) ? { value: "Nữ" } : { error: "chỉ nhận Nam hoặc Nữ." };
  },
  grade(value) {
    const grade = Number(value);
    return Number.isInteger(grade) && grade >= 6 && grade <= 9 ? { value: grade } : { error: "phải từ 6 đến 9 (THCS)." };
  },
  date(value, rule, today) {
    if (!isValidDate(value)) return { error: "phải là ngày có thật, theo dạng ngày/tháng/năm." };
    if ((rule.past || rule.age) && value > today) return { error: "không được ở tương lai." };
    if (rule.age) {
      const age = Number(today.slice(0, 4)) - Number(value.slice(0, 4));
      const [min, max] = rule.age;
      if (age < min || age > max) return { error: `chưa hợp lý: học sinh phải từ ${min} đến ${max} tuổi.` };
    }
    return { value };
  },
  month: (value) => (isValidMonth(value) ? { value } : { error: "phải theo dạng tháng/năm hợp lệ." }),
  datetime(value) {
    const valid = typeof value === "string"
      && /T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)
      && isValidDate(value.split("T")[0]);
    return valid ? { value } : { error: "phải là ngày giờ hợp lệ." };
  },
  money(value) {
    if (!Number.isSafeInteger(value) || value < 0) return { error: "phải là số nguyên VND không âm." };
    if (value > MAX_MONEY_VND) return { error: `không được vượt quá ${MAX_MONEY_VND.toLocaleString("vi-VN")} ₫.` };
    return { value };
  },
  number(value, rule) {
    if (typeof value !== "number" || !Number.isFinite(value)) return { error: "phải là số." };
    if (value < rule.min || value > rule.max) {
      return { error: rule.min > 0 ? `phải lớn hơn 0 và không quá ${rule.max}.` : `phải từ ${rule.min} đến ${rule.max}.` };
    }
    return Number(value.toFixed(2)) === value ? { value } : { error: "chỉ nhận tối đa 2 chữ số thập phân." };
  },
  id(value) {
    const valid = /^\d+$/.test(String(value)) && Number(value) > 0 && Number(value) <= MAX_ID;
    return valid ? { value: Number(value) } : { error: "không hợp lệ." };
  },
  choice: (value, rule) => (rule.choices.includes(value) ? { value } : { error: "không hợp lệ." }),
  username(value) {
    const result = typeof value === "string" ? value.trim() : "";
    return /^[a-z0-9._@-]{3,50}$/i.test(result)
      ? { value: result }
      : { error: "cần 3–50 ký tự, chỉ gồm chữ không dấu, số và các dấu . _ - @" };
  },
  password(value) {
    if (typeof value !== "string" || !value.trim()) return { error: "không hợp lệ." };
    return value.length >= 10 && value.length <= 128 ? { value } : { error: "cần từ 10 đến 128 ký tự." };
  },
};

// Trả về { value } đã chuẩn hóa, hoặc { error } là câu báo lỗi tiếng Việt.
export function checkField(rule, value, { today = localToday() } = {}) {
  if (isBlank(value) || (typeof value === "string" && !value.trim())) {
    if (rule.required) return { error: `${rule.label} là bắt buộc.` };
    return { value: rule.type === "grade" ? null : "" };
  }
  const result = types[rule.type](value, rule, today);
  return result.error ? { error: `${rule.label} ${result.error}` } : result;
}

// Các quy tắc cần nhìn hai trường cùng lúc; chỉ chạy khi từng trường đã đúng.
const relations = {
  schedules({ starts_at: start, ends_at: end }) {
    const hours = (Date.parse(`${end.slice(0, 16)}Z`) - Date.parse(`${start.slice(0, 16)}Z`)) / 3_600_000;
    if (hours <= 0) return { ends_at: "Giờ kết thúc phải sau giờ bắt đầu." };
    return hours > MAX_SESSION_HOURS ? { ends_at: `Một buổi học không được dài quá ${MAX_SESSION_HOURS} giờ.` } : {};
  },
  grades: ({ score, max_score: max }) => (score > max ? { score: "Điểm phải nằm trong khoảng từ 0 đến điểm tối đa." } : {}),
  payments: ({ due_amount_vnd: due, paid_amount_vnd: paid }) =>
    paid > due ? { paid_amount_vnd: "Số tiền đã thu không thể lớn hơn số tiền đến hạn." } : {},
};

/**
 * Kiểm tra cả bản ghi. fields: chỉ kiểm tra các trường này (mặc định là tất cả).
 * skip(key): giữ nguyên giá trị, dùng cho dữ liệu cũ mà lần sửa này không đụng tới.
 */
export function checkRecord(resource, data, { fields = Object.keys(rules[resource]), skip = () => false, today } = {}) {
  const values = {};
  const errors = {};
  for (const key of fields) {
    const result = skip(key) ? { value: data[key] } : checkField(rules[resource][key], data[key], { today });
    if (result.error) errors[key] = result.error;
    else values[key] = result.value;
  }
  if (!Object.keys(errors).length && relations[resource]) Object.assign(errors, relations[resource](values));
  return { values, errors };
}
