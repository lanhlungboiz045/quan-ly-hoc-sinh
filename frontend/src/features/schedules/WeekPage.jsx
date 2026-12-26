import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isValidDate } from "../../../../shared/validation.js";
import { getWeek, listResource } from "../../api.js";
import { TableSkeleton } from "../../components/LoadingSkeleton.jsx";
import { getToday } from "../../lib/clock.js";
import { formatShortDay } from "../../lib/format.js";
import { paramsFromLocation, toPath } from "../../lib/hashRoute.js";
import { keys, OPTION_STALE_MS } from "../../lib/queries.js";
import { useSession } from "../../lib/session.js";
import { createFormValues } from "../resources/formValues.js";
import SessionDialog from "./SessionDialog.jsx";
import SessionFormDialog from "./SessionFormDialog.jsx";
import useSessionActions from "./useSessionActions.js";
import WeeklyScheduleDialog from "./WeeklyScheduleDialog.jsx";
import WeekGrid from "./WeekGrid.jsx";
import { makeupForm, shiftWeek, weekDays, weekOf, weekStart } from "./weekState.js";

const optionQuery = (name) => ({
  queryKey: keys.option(name),
  queryFn: () => listResource(name),
  staleTime: OPTION_STALE_MS,
});

// Bộ lọc trong URL chỉ có tác dụng khi hộp chọn cũng hiện được nó; danh sách chưa tải xong thì tạm tin.
const knownId = (value, items) =>
  /^\d+$/.test(value || "") && (!items || items.some((item) => String(item.id) === value)) ? value : "";

function weekRange(monday) {
  const days = weekDays(monday);
  return `${formatShortDay(days[0])} – ${formatShortDay(days[6])}`;
}

// Biểu mẫu sửa hay xếp bù thuộc về buổi đang mở: buổi đóng lại (cả bằng nút Quay lại), hoặc người khác
// vừa làm cho việc đó không còn làm được, thì bỏ.
function isStaleForm(form, session) {
  if (form.id) return form.id !== session?.id || session.cancelled;
  if (form.makeup_for) return form.makeup_for !== session?.id || !session.cancelled || Boolean(session.makeup);
  return false;
}

function LoadError({ children, busy, onRetry }) {
  return (
    <div className="notice error" role="alert">
      {children}{" "}
      <button type="button" className="plain-button" disabled={busy} onClick={onRetry}>
        Thử lại
      </button>
    </div>
  );
}

// active: tên tạm cho mục đang lọc khi danh sách chưa tải được, để không hiện nhầm là đang xem tất cả.
function FilterSelect({ label, value, all, active, items, onChange }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{all}</option>
        {value && !items.some((item) => String(item.id) === value) && <option value={value}>{active}</option>}
        {items.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name || item.display_name}
          </option>
        ))}
      </select>
    </label>
  );
}

// draft giữ ngày đang gõ: đổi giá trị ô theo tuần vừa nhảy tới sẽ cắt ngang việc gõ. Rời ô thì lại hiện thứ Hai của tuần.
function WeekJump({ monday, onJump }) {
  const [draft, setDraft] = useState(null);
  return (
    <label>
      Xem tuần có ngày
      <input
        type="date"
        value={draft ?? monday}
        onBlur={() => setDraft(null)}
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text);
          if (isValidDate(text)) onJump(weekStart(text));
        }}
      />
    </label>
  );
}

export default function WeekPage() {
  const { user, notify } = useSession();
  const client = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [form, setForm] = useState(null);
  // Mọi buổi học đã tải cho hộp thoại tạo lịch; null là đang đóng.
  const [weeklyExisting, setWeeklyExisting] = useState(null);
  const [opening, setOpening] = useState(false);
  const titleRef = useRef(null);
  const gridRef = useRef(null);
  const openedId = useRef(null);
  const closing = useRef(false);

  const admin = user.role === "ADMIN";
  const classQuery = useQuery({ ...optionQuery("classes"), enabled: admin });
  const teacherQuery = useQuery({ ...optionQuery("users"), enabled: admin });
  const failedOptions = [classQuery, teacherQuery].filter((query) => query.isError);
  const classes = admin ? classQuery.data : user.classes || [];

  const params = paramsFromLocation(location);
  const monday = weekStart(isValidDate(params.week) ? params.week : getToday());
  const classId = knownId(params.class, classes);
  const teacherId = admin ? knownId(params.teacher, teacherQuery.data) : "";
  const weekQuery = useQuery({
    queryKey: keys.week(monday, classId, teacherId),
    queryFn: () => getWeek({ from: monday, classId, teacherId }),
  });
  const { data } = weekQuery;
  const today = data?.date ?? getToday();
  const selected = data?.sessions.find((session) => String(session.id) === params.session);
  const selectedId = selected?.id;

  if (form && isStaleForm(form, selected)) setForm(null);

  useEffect(() => {
    closing.current = false;
  }, [location]);

  // Hộp thoại mở thẳng từ liên kết không nhớ nút nào đã mở nó, nên trang tự trả tiêu điểm.
  useEffect(() => {
    if (!selectedId && openedId.current) {
      const button = gridRef.current?.querySelector(`[data-session="${openedId.current}"]`);
      (button || titleRef.current).focus();
    }
    openedId.current = selectedId;
  }, [selectedId]);

  // Thay mục lịch sử: nút Quay lại rời trang thay vì đi lùi từng tuần. Chuyển tuần hay lọc đều bỏ buổi đang mở.
  const show = (changes) => navigate(toPath("schedules", { ...params, session: "", ...changes }), { replace: true });

  const openSession = (session) =>
    navigate(toPath("schedules", { ...params, session: session.id }), { state: { openedHere: true } });

  function closeSession() {
    // Lùi lịch sử không có hiệu lực ngay: bấm Đóng hai lần liền không được lùi hai mục.
    if (closing.current) return;
    closing.current = true;
    if (location.state?.openedHere) navigate(-1);
    else show({});
  }

  const actions = useSessionActions({
    onDone(id, saved) {
      if (!id) {
        setForm(null);
        setWeeklyExisting(null);
      }
      // Người dùng có thể đã đóng buổi học trong lúc chờ: khi đó không chuyển đi đâu nữa.
      const openedFrom = id ?? saved?.makeup_for;
      if (openedFrom && String(openedFrom) !== params.session) return;
      if (saved && weekOf(saved) !== monday) show({ week: weekOf(saved) });
      else if (openedFrom) closeSession();
    },
  });

  // Buổi sang tuần khác, hoặc bị bộ lọc lớp che mất, thì câu báo phải nói rõ ngày.
  function savedMessage(saved) {
    const hidden = classId && String(saved.class_id) !== classId;
    return hidden || weekOf(saved) !== monday ? `Đã lưu buổi học ngày ${formatShortDay(saved.starts_at)}.` : "Đã lưu thay đổi.";
  }

  async function openWeekly() {
    if (opening) return;
    setOpening(true);
    try {
      const [existing] = await Promise.all([
        client.fetchQuery({ queryKey: keys.schedules, queryFn: () => listResource("schedules"), staleTime: 0 }),
        admin && client.fetchQuery(optionQuery("classes")),
      ]);
      setWeeklyExisting(existing);
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setOpening(false);
    }
  }

  return (
    <section>
      <div className="week-toolbar">
        <div className="week-nav">
          <button type="button" className="plain-button" onClick={() => show({ week: shiftWeek(monday, -1) })}>
            ‹ Tuần trước
          </button>
          <h2 ref={titleRef} tabIndex={-1} aria-live="polite">
            {weekRange(monday)}
          </h2>
          <button type="button" className="plain-button" onClick={() => show({ week: shiftWeek(monday, 1) })}>
            Tuần sau ›
          </button>
          <button type="button" className="plain-button" onClick={() => show({ week: "" })}>
            Tuần này
          </button>
        </div>
        <div className="week-actions">
          <button
            type="button"
            className="plain-button"
            disabled={opening}
            onClick={() => setForm({ ...createFormValues("schedules"), class_id: classId })}
          >
            Thêm buổi
          </button>
          <button type="button" onClick={openWeekly}>
            {opening ? "Đang mở…" : "Tạo lịch theo tuần"}
          </button>
        </div>
      </div>
      <div className="week-filters">
        <WeekJump monday={monday} onJump={(week) => show({ week })} />
        <FilterSelect
          label="Lớp"
          all="Tất cả lớp"
          active="Lớp đang lọc"
          value={classId}
          items={classes || []}
          onChange={(value) => show({ class: value })}
        />
        {admin && (
          <FilterSelect
            label="Giáo viên"
            all="Tất cả giáo viên"
            active="Giáo viên đang lọc"
            value={teacherId}
            items={teacherQuery.data || []}
            onChange={(value) => show({ teacher: value })}
          />
        )}
      </div>
      {failedOptions.length > 0 && (
        <LoadError
          busy={failedOptions.some((query) => query.isFetching)}
          onRetry={() => failedOptions.forEach((query) => query.refetch())}
        >
          Không tải được danh sách lớp và giáo viên.
        </LoadError>
      )}
      {weekQuery.isError && (
        <LoadError busy={weekQuery.isFetching} onRetry={() => weekQuery.refetch()}>
          Không tải được lịch học.
        </LoadError>
      )}
      {weekQuery.isPending && <TableSkeleton columns={7} rows={4} />}
      {data &&
        (data.sessions.length ? (
          <WeekGrid ref={gridRef} monday={monday} today={today} sessions={data.sessions} onOpen={openSession} />
        ) : (
          <div className="empty-state">
            <strong>
              {monday === weekStart(today) ? "Tuần này chưa có buổi học." : `Tuần ${weekRange(monday)} chưa có buổi học.`}
            </strong>
          </div>
        ))}
      {selected && (
        <SessionDialog
          key={selectedId}
          session={selected}
          today={today}
          busy={actions.busy}
          onClose={closeSession}
          makeupPath={selected.makeup && toPath("schedules", { ...params, week: weekOf(selected.makeup), session: selected.makeup.id })}
          actions={{
            ...actions,
            edit: (session) => setForm(createFormValues("schedules", session)),
            makeup: (session) => setForm(makeupForm(session)),
          }}
        />
      )}
      {form && (
        <SessionFormDialog
          form={form}
          classes={classes || []}
          busy={actions.busy}
          onClose={() => setForm(null)}
          onSubmit={(values) => actions.save(values, savedMessage)}
        />
      )}
      {weeklyExisting && (
        <WeeklyScheduleDialog
          classes={classes || []}
          existing={weeklyExisting}
          busy={actions.busy}
          onClose={() => setWeeklyExisting(null)}
          onSubmit={actions.saveWeekly}
        />
      )}
    </section>
  );
}
