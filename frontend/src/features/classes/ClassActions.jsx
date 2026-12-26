import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { assignClassTeachers, createResource, leaveEnrollment, listResource, listStudents } from "../../api.js";
import { getToday } from "../../lib/clock.js";
import { invalidateRelated, keys, OPTION_STALE_MS } from "../../lib/queries.js";
import { useSession } from "../../lib/session.js";
import { EnrollmentDialog, LeaveClassDialog, TeacherAssignmentDialog } from "../resources/ClassActionDialogs.jsx";
import ResourceFormDialog from "../resources/ResourceFormDialog.jsx";
import useResourceController from "../resources/useResourceController.js";

const toggleId = (id, checked) => (current) => (checked ? [...current, id] : current.filter((item) => item !== id));

export default function ClassActions({ classRow }) {
  const { user, notify } = useSession();
  const client = useQueryClient();
  const controller = useResourceController("classes", user, notify, { loadRows: false });
  const [open, setOpen] = useState(false);
  const [enrollTarget, setEnrollTarget] = useState(null);
  const [enrollStudentIds, setEnrollStudentIds] = useState([]);
  const [assignTarget, setAssignTarget] = useState(null);
  const [assignedTeacherIds, setAssignedTeacherIds] = useState([]);
  const [leaveTarget, setLeaveTarget] = useState(null);
  const [leaveEnrollmentId, setLeaveEnrollmentId] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const menuRef = useRef(null);
  const triggerRef = useRef(null);
  const busy = controller.busy || actionBusy;

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => {
      if (!menuRef.current.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      triggerRef.current.focus();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function choose(action) {
    setOpen(false);
    // Mục vừa bấm sắp biến mất: trả tiêu điểm về nút mở để hộp thoại đóng lại đúng chỗ.
    triggerRef.current.focus();
    action(classRow);
  }

  // Lưu xong thì đóng hộp thoại, báo và làm mới dữ liệu; lỗi thì giữ hộp thoại để thử lại.
  async function save(request, { close, message, resource }) {
    setActionBusy(true);
    try {
      await request();
      close();
      notify(message);
      await invalidateRelated(client, resource);
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setActionBusy(false);
    }
  }

  async function openEnrollment(row) {
    try {
      const students = await client.fetchQuery({
        queryKey: keys.students(""),
        queryFn: () => listStudents(""),
        staleTime: OPTION_STALE_MS,
      });
      setEnrollStudentIds([]);
      const gradeLevel = Number(row.grade_level);
      setEnrollTarget({
        ...row,
        students: students.filter(
          (student) =>
            student.status === "ACTIVE" &&
            Number.isInteger(gradeLevel) &&
            Number(student.grade_level) === gradeLevel &&
            !student.classes?.some((item) => Number(item.id) === Number(row.id)),
        ),
      });
    } catch (error) {
      notify(error.message, "error");
    }
  }

  function saveEnrollment(event) {
    event.preventDefault();
    if (!enrollStudentIds.length) return;
    save(
      () => createResource("enrollments", { class_id: enrollTarget.id, student_ids: enrollStudentIds, joined_on: getToday() }),
      {
        close: () => setEnrollTarget(null),
        message: `Đã xếp ${enrollStudentIds.length} học sinh vào lớp.`,
        resource: "enrollments",
      },
    );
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

  function saveAssignment(event) {
    event.preventDefault();
    save(() => assignClassTeachers(assignTarget.id, assignedTeacherIds), {
      close: () => setAssignTarget(null),
      message: "Đã gán giáo viên.",
      resource: "assignment",
    });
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

  function saveLeave(event) {
    event.preventDefault();
    if (!leaveEnrollmentId) return;
    save(() => leaveEnrollment(Number(leaveEnrollmentId), getToday()), {
      close: () => setLeaveTarget(null),
      message: "Đã rút học sinh khỏi lớp.",
      resource: "enrollments",
    });
  }

  const items = [
    ["Sửa lớp", controller.openForm],
    ["Gán giáo viên", openAssignment],
    ["Xếp học sinh", openEnrollment],
    ["Rút học sinh", openLeave],
    [classRow.is_active ? "Khóa lớp" : "Mở lớp", controller.toggleRow],
  ];

  return (
    <>
      <div className="class-menu" ref={menuRef}>
        <button
          type="button"
          ref={triggerRef}
          className="plain-button"
          aria-label="Thêm thao tác lớp học"
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >
          Thêm <span aria-hidden="true">▾</span>
        </button>
        {open && (
          <div className="class-menu-list" role="group" aria-label="Thao tác lớp học">
            {items.map(([label, action]) => (
              <button key={label} type="button" className="class-menu-item" disabled={busy} onClick={() => choose(action)}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <ResourceFormDialog
        resource="classes"
        teacher={controller.teacher}
        form={controller.form}
        options={controller.options}
        busy={busy}
        onChange={(key, value) => controller.setForm((current) => ({ ...current, [key]: value }))}
        onClose={() => controller.setForm(null)}
        onSubmit={controller.saveForm}
      />
      <EnrollmentDialog
        target={enrollTarget}
        students={enrollTarget?.students || []}
        studentIds={enrollStudentIds}
        busy={busy}
        onStudentToggle={(id, checked) => setEnrollStudentIds(toggleId(id, checked))}
        onClose={() => setEnrollTarget(null)}
        onSubmit={saveEnrollment}
      />
      <TeacherAssignmentDialog
        target={assignTarget}
        teachers={assignTarget?.teachers || []}
        assignedTeacherIds={assignedTeacherIds}
        busy={busy}
        onToggle={(id, checked) => setAssignedTeacherIds(toggleId(id, checked))}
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
    </>
  );
}
