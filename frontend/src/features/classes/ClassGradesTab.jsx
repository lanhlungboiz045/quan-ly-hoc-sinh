import { useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getClassGrades } from "../../api.js";
import { TableSkeleton } from "../../components/LoadingSkeleton.jsx";
import { exportTable } from "../../lib/excelFile.js";
import { gradesExport } from "../../lib/exportConfig.js";
import { formatDay } from "../../lib/format.js";
import { keys } from "../../lib/queries.js";
import { useSession } from "../../lib/session.js";
import AssessmentEditor from "./AssessmentEditor.jsx";
import { canReceiveScore, identityOf, isSameAssessment, sameNameDetails, scoreText } from "./gradeDraft.js";

// Đánh dấu nút mở màn nhập để đưa tiêu điểm về; null là nút Thêm bài.
const buttonKey = (assessment) => JSON.stringify(assessment && identityOf(assessment));

// Mỗi điểm một dòng, lần lượt theo từng bài.
const exportRows = ({ assessments, students }, className) =>
  assessments.flatMap((assessment, index) =>
    students.flatMap(({ full_name, cells }) => {
      const cell = cells[index];
      return cell ? [{ full_name, class_name: className, ...identityOf(assessment), score: cell.score, note: cell.note }] : [];
    }),
  );

function Score({ cell }) {
  if (!cell) {
    return (
      <>
        <span aria-hidden="true">–</span>
        <span className="sr-only">Chưa có điểm</span>
      </>
    );
  }
  return (
    <>
      {scoreText(cell.score)}
      {cell.note && <small>{cell.note}</small>}
    </>
  );
}

function GradeGrid({ assessments, students, onEdit }) {
  const details = sameNameDetails(students);
  return (
    <div className="table-scroll month-attendance-scroll" role="region" aria-label="Bảng điểm" tabIndex={0}>
      <table className="month-attendance grade-table" aria-label="Điểm của lớp">
        <thead>
          <tr>
            <th scope="col">Học sinh</th>
            {assessments.map((assessment) => {
              const { title, max_score: maxScore, copy } = assessment;
              const day = formatDay(assessment.assessed_at);
              return (
                <th key={`${copy}:${buttonKey(assessment)}`} scope="col">
                  <span className="grade-title">{title}</span>
                  <small>{`${day} · thang ${scoreText(maxScore)}${copy > 1 ? ` (lần ${copy})` : ""}`}</small>
                  <button
                    type="button"
                    className="text-action"
                    data-assessment={buttonKey(assessment)}
                    aria-label={`Sửa bài ${title} ngày ${day}`}
                    onClick={() => onEdit(identityOf(assessment))}
                  >
                    Sửa
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {students.map((student) => (
            <tr key={student.student_id}>
              <th scope="row">
                {student.full_name}
                {details[student.student_id] && <small>{details[student.student_id]}</small>}
                {!canReceiveScore(student) && <small>Đã nghỉ</small>}
              </th>
              {student.cells.map((cell, index) => (
                <td key={index}>
                  <Score cell={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ClassGrades({ classRow }) {
  const { notify } = useSession();
  const queryClient = useQueryClient();
  const queryKey = keys.classPart(classRow.id, "grades");
  const query = useQuery({ queryKey, queryFn: () => getClassGrades(classRow.id) });
  const { data } = query;
  // Màn nhập giữ bảng điểm lúc mở, không theo dữ liệu tải lại ngầm.
  const [editor, setEditor] = useState(null);
  const [nobodyToGrade, setNobodyToGrade] = useState(false);
  const contentRef = useRef(null);
  const returnTo = useRef(null);

  // Màn nhập đóng lại: tiêu điểm về nút Sửa của bài đó, không có thì về nút Thêm bài (đứng đầu).
  useEffect(() => {
    if (editor || !returnTo.current) return;
    const buttons = [...contentRef.current.querySelectorAll("[data-assessment]")];
    (buttons.find((item) => item.dataset.assessment === returnTo.current) || buttons[0]).focus();
    returnTo.current = null;
  });

  function open(original, gradebook) {
    setNobodyToGrade(false);
    setEditor((current) => ({ id: (current?.id ?? 0) + 1, original, gradebook }));
  }
  function close(assessment) {
    returnTo.current = buttonKey(assessment);
    setEditor(null);
  }
  function add() {
    if (data.students.some(canReceiveScore)) open(null, data);
    else setNobodyToGrade(true);
  }
  // Gọi thẳng API để mất mạng thì báo lỗi ngay, màn nhập còn nguyên chữ đã gõ.
  async function reload(original) {
    const fresh = await getClassGrades(classRow.id);
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData(queryKey, fresh);
    if (fresh.assessments.some((assessment) => isSameAssessment(assessment, original))) open(original, fresh);
    else close(original);
  }

  if (editor) {
    const { id, original, gradebook } = editor;
    return (
      <div className="class-detail-content">
        <AssessmentEditor
          key={id}
          classId={classRow.id}
          gradebook={gradebook}
          original={original}
          onDone={close}
          onReload={() => reload(original)}
        />
      </div>
    );
  }

  return (
    <div className="class-detail-content" ref={contentRef}>
      <div className="grade-toolbar">
        <button type="button" data-assessment={buttonKey(null)} disabled={!data} onClick={add}>
          Thêm bài
        </button>
        <button
          type="button"
          className="plain-button"
          disabled={!data?.assessments.length}
          onClick={() => exportTable(gradesExport(classRow.name), exportRows(data, classRow.name), notify)}
        >
          Xuất Excel
        </button>
      </div>
      {nobodyToGrade && (
        <p className="muted grade-hint" role="status">
          Lớp chưa có học sinh đang học nên chưa thêm bài được.
        </p>
      )}
      {query.isError && (
        <div className="notice error" role="alert">
          Không tải được bảng điểm.{" "}
          <button type="button" className="plain-button" disabled={query.isFetching} onClick={() => query.refetch()}>
            Thử lại
          </button>
        </div>
      )}
      {query.isPending && <TableSkeleton columns={5} rows={4} />}
      {data &&
        (data.assessments.length ? (
          <GradeGrid {...data} onEdit={(original) => open(original, data)} />
        ) : (
          <p className="muted">Lớp chưa có bài kiểm tra nào.</p>
        ))}
    </div>
  );
}

export default function ClassGradesTab() {
  const { classRow } = useOutletContext();
  return <ClassGrades key={classRow.id} classRow={classRow} />;
}
