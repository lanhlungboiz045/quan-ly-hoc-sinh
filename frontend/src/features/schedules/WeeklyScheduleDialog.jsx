import { useMemo, useState } from "react";
import { checkField, checkRecord, isValidDate, rules } from "../../../../shared/validation.js";
import {
  buildWeeklySessions,
  daysBetween,
  MAX_BULK_SESSIONS,
  MAX_RANGE_DAYS,
  sessionsOverlap,
} from "../../../../shared/weeklySessions.js";
import Dialog from "../../components/Dialog.jsx";
import { getToday } from "../../lib/clock.js";
import { formatDay } from "../../lib/format.js";

const WEEKDAYS = [
  [1, "T2", "Thứ Hai"],
  [2, "T3", "Thứ Ba"],
  [3, "T4", "Thứ Tư"],
  [4, "T5", "Thứ Năm"],
  [5, "T6", "Thứ Sáu"],
  [6, "T7", "Thứ Bảy"],
  [7, "CN", "Chủ nhật"],
];
const dayOf = (session) => session.starts_at.slice(0, 10);
const weekdayName = (day) => WEEKDAYS[(new Date(`${day}T00:00:00Z`).getUTCDay() || 7) - 1][2];

function timeError({ start, end }) {
  if (!start || !end) return "Nhập đủ giờ bắt đầu và giờ kết thúc.";
  // Ngày nào cũng được, chỉ cần so hai giờ theo quy tắc chung của buổi học.
  const session = { starts_at: `2027-01-01T${start}`, ends_at: `2027-01-01T${end}` };
  return Object.values(checkRecord("schedules", session, { fields: ["starts_at", "ends_at"] }).errors)[0];
}

function rangeError(from, to) {
  if (!to) return "Đến ngày là bắt buộc.";
  if (!isValidDate(to)) return "Đến ngày phải là ngày có thật.";
  if (!isValidDate(from)) return undefined;
  if (to < from) return "Đến ngày phải sau hoặc trùng Từ ngày.";
  return daysBetween(from, to) > MAX_RANGE_DAYS ? "Chỉ tạo được tối đa một năm mỗi lần." : undefined;
}

export default function WeeklyScheduleDialog({ classes, existing, busy, onClose, onSubmit }) {
  const [classId, setClassId] = useState(classes.length === 1 ? String(classes[0].id) : "");
  const [days, setDays] = useState([]);
  const [time, setTime] = useState({ start: "", end: "" });
  const [perDay, setPerDay] = useState(false);
  const [dayTimes, setDayTimes] = useState({});
  const [from, setFrom] = useState(() => getToday());
  const [to, setTo] = useState("");
  const [location, setLocation] = useState("");
  const [excluded, setExcluded] = useState([]);
  const [submitted, setSubmitted] = useState(false);

  const timeOf = (day) => (perDay && dayTimes[day]) || time;
  const errors = {
    class: classId ? undefined : "Lớp là bắt buộc.",
    days: days.length ? undefined : "Chọn ít nhất một thứ trong tuần.",
    time: (perDay && days.length ? days.map(timeOf) : [time]).map(timeError).find(Boolean),
    from: isValidDate(from) ? undefined : "Từ ngày là bắt buộc.",
    to: rangeError(from, to),
    location: checkField(rules.schedules.location, location).error,
  };
  const ready = !errors.days && !errors.time && !errors.from && !errors.to;
  const slotKey = JSON.stringify(days.map((day) => [day, timeOf(day)]));
  const planned = useMemo(() => {
    if (!ready) return [];
    const taken = existing.filter((row) => String(row.class_id) === classId);
    return buildWeeklySessions({ from, to, slots: Object.fromEntries(JSON.parse(slotKey)) })
      .map((session) => {
        const clashes = taken.filter((row) => sessionsOverlap(row, session));
        if (!clashes.length) return session;
        return { ...session, clash: clashes.every((row) => row.cancelled_at) ? "đã báo nghỉ" : "trùng buổi đã có" };
      });
  }, [ready, existing, classId, from, to, slotKey]);
  const chosen = planned.filter((session) => !session.clash && !excluded.includes(dayOf(session)));
  let listError;
  if (ready && !planned.length) listError = "Khoảng ngày này không có thứ nào đã chọn.";
  else if (ready && !chosen.length) listError = "Chưa có buổi nào được chọn để tạo.";
  else if (chosen.length > MAX_BULK_SESSIONS) listError = `Mỗi lần tạo tối đa ${MAX_BULK_SESSIONS} buổi. Hãy rút ngắn khoảng ngày.`;

  function submit(event) {
    event.preventDefault();
    setSubmitted(true);
    if (Object.values(errors).some(Boolean) || listError) return;
    onSubmit({
      class_id: Number(classId),
      location: location.trim(),
      sessions: chosen.map(({ starts_at, ends_at }) => ({ starts_at, ends_at })),
    });
  }

  function togglePerDay(checked) {
    setPerDay(checked);
    if (checked) setDayTimes(Object.fromEntries(WEEKDAYS.map(([day]) => [day, time])));
  }

  const toggleIn = (list, item) => (list.includes(item) ? list.filter((other) => other !== item) : [...list, item].sort());
  const shown = (key) => (submitted ? errors[key] : undefined);
  const errorProps = (key) => ({
    "aria-invalid": shown(key) ? true : undefined,
    "aria-describedby": shown(key) ? `weekly-${key}-error` : undefined,
  });
  const errorText = (key) => shown(key) && (
    <p className="field-error" id={`weekly-${key}-error`}>
      {shown(key)}
    </p>
  );
  const field = (key, title, input) => (
    <div className="form-field">
      <label>
        {title}
        {input}
      </label>
      {errorText(key)}
    </div>
  );

  return (
    <Dialog
      title="Tạo lịch theo tuần"
      description="Chọn các thứ và giờ học, mọi buổi trong khoảng ngày sẽ được tạo cùng lúc."
      initialFocusSelector="select"
      busy={busy}
      onClose={onClose}
    >
      <form noValidate onSubmit={submit}>
        <div className="form-grid">
          {field("class", "Lớp", (
            <select {...errorProps("class")} value={classId} onChange={(event) => setClassId(event.target.value)}>
              <option value="">Chọn…</option>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          ))}
          {field("location", "Địa điểm", (
            <input {...errorProps("location")} value={location} onChange={(event) => setLocation(event.target.value)} />
          ))}
          <fieldset className="weekday-field">
            <legend>Học vào</legend>
            <div className="weekday-group">
              {WEEKDAYS.map(([day, short, name]) => (
                <button
                  key={day}
                  type="button"
                  className="weekday-choice"
                  aria-label={name}
                  aria-pressed={days.includes(day)}
                  onClick={() => setDays((current) => toggleIn(current, day))}
                >
                  {short}
                </button>
              ))}
            </div>
            {errorText("days")}
          </fieldset>
          {!perDay ? (
            [["start", "Giờ bắt đầu"], ["end", "Giờ kết thúc"]].map(([key, title]) => (
              <label key={key}>
                {title}
                <input
                  {...errorProps("time")}
                  type="time"
                  value={time[key]}
                  onChange={(event) => setTime({ ...time, [key]: event.target.value })}
                />
              </label>
            ))
          ) : (
            <div className="weekday-times">
              {!days.length && <p className="muted">Chọn thứ trong tuần để nhập giờ.</p>}
              {WEEKDAYS.filter(([day]) => days.includes(day)).map(([day, , name]) => (
                <div key={day}>
                  <span>{name}</span>
                  {[["start", "bắt đầu"], ["end", "kết thúc"]].map(([key, title]) => (
                    <input
                      key={key}
                      type="time"
                      aria-label={`Giờ ${title} ${name}`}
                      aria-invalid={submitted && timeError(timeOf(day)) ? true : undefined}
                      value={timeOf(day)[key]}
                      onChange={(event) => setDayTimes({ ...dayTimes, [day]: { ...timeOf(day), [key]: event.target.value } })}
                    />
                  ))}
                </div>
              ))}
            </div>
          )}
          <div className="weekly-wide">
            {errorText("time")}
            <label className="weekly-check">
              <input type="checkbox" checked={perDay} onChange={(event) => togglePerDay(event.target.checked)} />
              Mỗi ngày một giờ khác nhau
            </label>
          </div>
          {field("from", "Từ ngày", (
            <input {...errorProps("from")} type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          ))}
          {field("to", "Đến ngày", (
            <input {...errorProps("to")} type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          ))}
        </div>
        {planned.length > 0 && (
          <fieldset className="weekly-preview">
            <legend>Sẽ tạo {chosen.length} buổi. Bỏ chọn những ngày nghỉ.</legend>
            <div>
              {planned.map((session) => {
                const day = dayOf(session);
                return (
                  <label key={day} className="weekly-check">
                    <input
                      type="checkbox"
                      disabled={Boolean(session.clash)}
                      checked={!session.clash && !excluded.includes(day)}
                      onChange={() => setExcluded((current) => toggleIn(current, day))}
                    />
                    <span>
                      {weekdayName(day)}, {formatDay(day)}, {session.starts_at.slice(11)}–{session.ends_at.slice(11)}
                      {session.clash && ` (${session.clash})`}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
        {listError && (
          <p className="field-error" role="alert">
            {listError}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="plain-button" disabled={busy} onClick={onClose}>
            Hủy
          </button>
          <button disabled={busy}>
            {busy ? "Đang tạo…" : chosen.length ? `Tạo ${chosen.length} buổi học` : "Tạo buổi học"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
