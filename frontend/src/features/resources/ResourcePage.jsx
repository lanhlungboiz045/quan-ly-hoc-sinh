import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { keys, OPTION_STALE_MS, invalidateRelated } from "../../lib/queries.js";
import { assignClassTeachers, createResource, leaveEnrollment, listResource, listStudents } from "../../api.js";
import ConfirmDialog from "../../components/ConfirmDialog.jsx";
import { downloadCsv } from "../../lib/csv.js";
import { today } from "../../lib/clock.js";
import { show } from "../../lib/format.js";
import { titles } from "../../lib/nav.js";
import { useSession } from "../../lib/session.js";
import { TableSkeleton } from "../../components/LoadingSkeleton.jsx";
import {
  ClassDetailsPanel,
  EnrollmentDialog,
  LeaveClassDialog,
  TeacherAssignmentDialog,
} from "./ClassActionDialogs.jsx";
import ResourceFormDialog from "./ResourceFormDialog.jsx";
import ResourceTable from "./ResourceTable.jsx";
import useResourceController from "./useResourceController.js";

function csvConfig(resource) {
  return {
    students: {
      name: "hoc-sinh",
      headers: [
        "Mã học sinh",
        "Họ tên",
        "Khối",
        "Ngày sinh",
        "Điện thoại liên hệ",
        "Địa chỉ",
        "Ghi chú",
        "Tình trạng",
        "Lớp đang học",
      ],
      values: (row) => [
        row.id,
        row.full_name,
        row.grade_level ? `Khối ${row.grade_level}` : "",
        row.date_of_birth,
        row.contact_phone,
        row.address,
        row.notes,
        show(row, "status"),
        show(row, "classes"),
      ],
    },
    attendance: {
      name: "chuyen-can",
      headers: [
        "Mã buổi học",
        "Lớp",
        "Thời gian học",
        "Mã học sinh",
        "Họ tên",
        "Chuyên cần",
        "Ghi chú",
        "Thời gian ghi nhận",
      ],
      values: (row) => [
        row.schedule_id,
        row.class_name,
        row.starts_at,
        row.student_id,
        row.full_name,
        show(row, "status"),
        row.note,
        row.recorded_at,
      ],
    },
    grades: {
      name: "diem",
      headers: ["Mã đánh giá", "Họ tên", "Lớp", "Bài đánh giá", "Điểm", "Điểm tối đa", "Ngày đánh giá", "Ghi chú"],
      values: (row) => [
        row.id,
        row.full_name,
        row.class_name,
        row.title,
        row.score,
        row.max_score,
        row.assessed_at,
        row.note,
      ],
    },
    payments: {
      name: "hoc-phi",
      headers: ["Mã khoản thu", "Họ tên", "Lớp", "Tháng", "Đến hạn", "Đã thu", "Tình trạng", "Ngày thu", "Ghi chú"],
      values: (row) => [
        row.id,
        row.full_name,
        row.class_name,
        row.billing_month,
        row.due_amount_vnd,
        row.paid_amount_vnd,
        show(row, "status"),
        row.paid_at,
        row.note,
      ],
    },
  }[resource];
}

export default function ResourcePage({ resource }) {
  const { user, notify } = useSession();
  const navigate = useNavigate();
  const { classId } = useParams();
  const controller = useResourceController(resource, user, notify);
  const client = useQueryClient();
  const [pendingDelete, setPendingDelete] = useState(null);
  const [studentStatus, setStudentStatus] = useState("");
  const [enrollTarget, setEnrollTarget] = useState(null);
  const [enrollStudentIds, setEnrollStudentIds] = useState([]);
  const [assignTarget, setAssignTarget] = useState(null);
  const [assignedTeacherIds, setAssignedTeacherIds] = useState([]);
  const [leaveTarget, setLeaveTarget] = useState(null);
  const [leaveEnrollmentId, setLeaveEnrollmentId] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const busy = controller.busy || actionBusy;
  const classDetail = resource === "classes" && classId
    ? controller.rows.find((row) => Number(row.id) === Number(classId))
    : null;
  const visibleRows =
    resource === "students" && studentStatus
      ? controller.rows.filter((row) => row.status === studentStatus)
      : controller.rows;
  const exportable = ["students", "attendance", "grades", "payments"].includes(resource);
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

  async function enroll(row) {
    try {
      const students = await client.fetchQuery({
        queryKey: keys.students(""),
        queryFn: () => listStudents(""),
        staleTime: OPTION_STALE_MS,
      });
      controller.setForm(null);
      setEnrollStudentIds([]);
      const gradeLevel = Number(row.grade_level);
      setEnrollTarget({
        ...row,
        students: students.filter(
          (student) =>
            student.status === "ACTIVE" &&
            Number.isInteger(gradeLevel) &&
            Number(student.grade_level) === gradeLevel &&
            !student.classes?.some((classRow) => Number(classRow.id) === Number(row.id)),
        ),
      });
    } catch (error) {
      notify(error.message, "error");
    }
  }

  async function saveEnrollment(event) {
    event.preventDefault();
    if (!enrollTarget || !enrollStudentIds.length) return;
    setActionBusy(true);
    try {
      await createResource("enrollments", {
        class_id: enrollTarget.id,
        student_ids: enrollStudentIds,
        joined_on: today,
      });
      setEnrollTarget(null);
      notify(`Đã xếp ${enrollStudentIds.length} học sinh vào lớp.`);
      await invalidateRelated(client, "enrollments");
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setActionBusy(false);
    }
  }

  async function openAssignment(row) {
    try {
      const teachers = await client.fetchQuery({
        queryKey: keys.option("users"),
        queryFn: () => listResource("users"),
        staleTime: OPTION_STALE_MS,
      });
      setAssignedTeacherIds((row.teachers || []).map(({ id }) => id));
      setAssignTarget({ ...row, teachers });
    } catch (error) {
      notify(error.message, "error");
    }
  }

  async function saveAssignment(event) {
    event.preventDefault();
    if (!assignTarget) return;
    setActionBusy(true);
    try {
      await assignClassTeachers(assignTarget.id, assignedTeacherIds);
      setAssignTarget(null);
      notify("Đã gán giáo viên.");
      await invalidateRelated(client, "assignment");
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setActionBusy(false);
    }
  }

  async function openLeave(row) {
    try {
      const filter = `classId=${encodeURIComponent(row.id)}`;
      const enrollments = (
        await client.fetchQuery({
          queryKey: keys.resource("enrollments", filter),
          queryFn: () => listResource("enrollments", filter),
        })
      ).filter((item) => item.status === "ACTIVE");
      if (!enrollments.length) return notify("Lớp chưa có học sinh đang theo học.", "error");
      setLeaveEnrollmentId("");
      setLeaveTarget({ ...row, enrollments });
    } catch (error) {
      notify(error.message, "error");
    }
  }

  async function saveLeave(event) {
    event.preventDefault();
    if (!leaveEnrollmentId) return;
    setActionBusy(true);
    try {
      await leaveEnrollment(Number(leaveEnrollmentId), today);
      setLeaveTarget(null);
      notify("Đã rút học sinh khỏi lớp.");
      await invalidateRelated(client, "enrollments");
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setActionBusy(false);
    }
  }

  async function confirmRemove() {
    if (await controller.deleteRow(pendingDelete)) setPendingDelete(null);
  }

  function exportRows() {
    const config = csvConfig(resource);
    if (config) downloadCsv(`${config.name}-${today}.csv`, config.headers, controller.rows.map(config.values));
  }

  return (
    <section>
      {resource === "classes" && classId ? (
        controller.loading && !classDetail ? (
          <TableSkeleton columns={4} rows={4} />
        ) : controller.error && !classDetail ? (
          <div className="notice error" role="alert">
            Không tải được thông tin lớp.{" "}
            <button type="button" className="plain-button" onClick={controller.refresh}>
              Thử lại
            </button>
          </div>
        ) : !classDetail ? (
          <div className="empty-state">
            <strong>Không tìm thấy lớp học.</strong>
            <button type="button" className="plain-button" onClick={() => navigate("/classes")}>
              Quay lại danh sách lớp
            </button>
          </div>
        ) : (
          <>
            <div className="class-detail-heading">
              <div className="class-detail-title">
                <button type="button" className="plain-button class-back-action" onClick={() => navigate("/classes")}>
                  ← Danh sách lớp
                </button>
                <h2>{classDetail.name}</h2>
                <p className="muted">
                  Khối {classDetail.grade_level} · {classDetail.student_count ?? 0} học sinh đang học
                </p>
              </div>
            </div>
            <div className="class-detail-actions" role="group" aria-label="Thao tác lớp học">
              <button type="button" className="plain-button" disabled={busy} onClick={() => controller.openForm(classDetail)}>
                Sửa lớp
              </button>
              <button type="button" className="plain-button" disabled={busy} onClick={() => openAssignment(classDetail)}>
                Gán giáo viên
              </button>
              <button type="button" className="plain-button" disabled={busy} onClick={() => enroll(classDetail)}>
                Xếp học sinh
              </button>
              <button type="button" className="plain-button" disabled={busy} onClick={() => openLeave(classDetail)}>
                Rút học sinh
              </button>
              <button type="button" className="plain-button" disabled={busy} onClick={() => controller.toggleRow(classDetail)}>
                {classDetail.is_active ? "Khóa lớp" : "Mở lớp"}
              </button>
            </div>
            <ClassDetailsPanel target={classDetail} />
          </>
        )
      ) : (
        <>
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
                <button type="button" className="plain-button" disabled={controller.loading} onClick={exportRows}>
                  Xuất CSV
                </button>
                {canCreate && <button onClick={() => controller.openForm(null)}>Thêm học sinh</button>}
              </div>
            </div>
          ) : (
            <div className="page-heading">
              <div>
                <h1>{titles[resource]}</h1>
                <p className="muted">
                  {controller.rows.length} {resource === "classes" ? "lớp học" : "bản ghi"}
                </p>
              </div>
              <div className="page-actions">
                {exportable && (
                  <button type="button" className="plain-button" disabled={controller.loading} onClick={exportRows}>
                    Xuất CSV
                  </button>
                )}
                {canCreate && <button onClick={() => controller.openForm(null)}>Thêm {createLabel}</button>}
              </div>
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
          ) : !visibleRows.length ? (
            <div className="empty-state">
              <strong>
                {controller.rows.length
                  ? "Không tìm thấy học sinh phù hợp."
                  : `Chưa có ${titles[resource].toLocaleLowerCase("vi")} nào.`}
              </strong>
              <p>{controller.rows.length ? "Thử đổi từ khóa hoặc trạng thái lọc." : "Dữ liệu sẽ xuất hiện ở đây sau khi được ghi vào sổ lớp."}</p>
              {canCreate && (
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
              onAssign={openAssignment}
              onEnroll={enroll}
              onViewClass={(row) => navigate(`/classes/${row.id}`)}
              onLeave={openLeave}
              onToggle={controller.toggleRow}
              onRemove={setPendingDelete}
            />
          )}
        </>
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
      {pendingDelete && (
        <ConfirmDialog
          title="Xóa bản ghi?"
          description={`Bản ghi “${pendingDelete.full_name || pendingDelete.name || pendingDelete.title || pendingDelete.id}” sẽ bị xóa và không thể khôi phục.`}
          busy={busy}
          onCancel={() => setPendingDelete(null)}
          onConfirm={confirmRemove}
        />
      )}
      <EnrollmentDialog
        target={enrollTarget}
        students={enrollTarget?.students || []}
        studentIds={enrollStudentIds}
        busy={busy}
        onStudentToggle={(id, checked) =>
          setEnrollStudentIds((current) =>
            checked ? [...current, id] : current.filter((studentId) => studentId !== id),
          )
        }
        onClose={() => setEnrollTarget(null)}
        onSubmit={saveEnrollment}
      />
      <TeacherAssignmentDialog
        target={assignTarget}
        teachers={assignTarget?.teachers || []}
        assignedTeacherIds={assignedTeacherIds}
        busy={busy}
        onToggle={(id, checked) =>
          setAssignedTeacherIds((current) =>
            checked ? [...current, id] : current.filter((currentId) => currentId !== id),
          )
        }
        onClose={() => setAssignTarget(null)}
        onSubmit={saveAssignment}
      />
      <LeaveClassDialog
        target={leaveTarget}
        enrollments={leaveTarget?.enrollments || []}
        enrollmentId={leaveEnrollmentId}
        busy={busy}
        onEnrollmentChange={setLeaveEnrollmentId}
        onClose={() => setLeaveTarget(null)}
        onSubmit={saveLeave}
      />
    </section>
  );
}
