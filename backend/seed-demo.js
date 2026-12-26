import path from "node:path";
import { fileURLToPath } from "node:url";
import { hashPassword } from "./auth.js";
import { localDateString } from "./dates.js";
import { createDatabase, initializeDatabase, withTransaction } from "./db.js";
import { createStore } from "./store.js";

const resetTables = [
  "attendance_records",
  "grades",
  "payments",
  "schedules",
  "sessions",
  "enrollments",
  "class_teachers",
  "classes",
  "students",
  "users",
];

export async function seedDemo(db) {
  const counts = await Promise.all(resetTables.map(async (table) => {
    const result = await db.query(`SELECT COUNT(*) AS count FROM ${table}`);
    return result.rows[0].count;
  }));
  if (counts.some((count) => count > 0)) {
    throw new Error("Database đã có dữ liệu. Dùng lệnh với --reset để xóa dữ liệu cũ trước khi nạp dữ liệu mẫu.");
  }

  const credentials = await Promise.all([
    hashPassword("DemoAdmin2026!"),
    hashPassword("GiaoVien2026!"),
  ]);

  return withTransaction(db, async (client) => {
    const store = createStore(client);
    const admin = await store.createUser({
      username: "demo-admin",
      displayName: "Quản trị viên Demo",
      passwordHash: credentials[0].hash,
      passwordSalt: credentials[0].salt,
      role: "ADMIN",
    });
    const teacherNames = [
      ["demo-giaovien1", "Nguyễn Minh Anh"],
      ["demo-giaovien2", "Trần Thanh Bình"],
      ["demo-giaovien3", "Lê Thu Hà"],
    ];
    const teachers = [];
    for (const [username, displayName] of teacherNames) {
      teachers.push(await store.createUser({
        username,
        displayName,
        passwordHash: credentials[1].hash,
        passwordSalt: credentials[1].salt,
        role: "TEACHER",
      }));
    }

    const classes = [];
    classes.push(await store.createClass({ name: "Toán 7A", gradeLevel: 7, description: "Lớp Toán nâng cao dành cho học sinh lớp 7", monthlyFeeVnd: 650000 }));
    classes.push(await store.createClass({ name: "Văn 7A", gradeLevel: 7, description: "Luyện đọc hiểu và viết văn lớp 7", monthlyFeeVnd: 600000 }));
    classes.push(await store.createClass({ name: "Anh ngữ 8A", gradeLevel: 8, description: "Giao tiếp và luyện kỹ năng tiếng Anh lớp 8", monthlyFeeVnd: 750000 }));
    classes.push(await store.createClass({ name: "Luyện thi 9", gradeLevel: 9, description: "Ôn tập tổng hợp chuẩn bị thi chuyển cấp", monthlyFeeVnd: 900000 }));
    await store.assignTeachers(classes[0].id, [teachers[0].id]);
    await store.assignTeachers(classes[1].id, [teachers[1].id]);
    await store.assignTeachers(classes[2].id, [teachers[2].id]);
    await store.assignTeachers(classes[3].id, [teachers[0].id, teachers[1].id]);

    const studentData = [
      ["Nguyễn An", "2013-02-14", "0901256781", "45 Lê Lợi, Quận 1"],
      ["Trần Bình", "2013-05-20", "0912345672", "18 Hai Bà Trưng, Quận 3"],
      ["Lê Châu", "2013-08-11", "0934512783", "72 Nguyễn Huệ, Quận 1"],
      ["Phạm Đức", "2012-12-02", "0978123454", "21 Phan Chu Trinh, Quận 1"],
      ["Võ Gia Hân", "2013-03-09", "0903987655", "33 Lý Thường Kiệt, Quận 10"],
      ["Đỗ Khánh", "2012-10-25", "0933555776", "56 Pasteur, Quận 3"],
      ["Huỳnh Linh", "2013-07-18", "0966123787", "90 Điện Biên Phủ, Quận Bình Thạnh"],
      ["Bùi Minh", "2013-01-30", "0987234568", "12 Trần Hưng Đạo, Quận 5"],
      ["Hoàng Nam", "2012-09-16", "0911888999", "27 Cách Mạng Tháng 8, Quận 10"],
      ["Đặng Phúc", "2013-06-07", "0944556670", "64 Võ Văn Tần, Quận 3"],
      ["Mai Quỳnh", "2013-04-22", "0908765431", "41 Nguyễn Trãi, Quận 5"],
      ["Vũ Sơn", "2012-11-13", "0932987652", "19 Nam Kỳ Khởi Nghĩa, Quận 3"],
      ["Lý Thiên", "2013-09-05", "0976554433", "88 Tôn Đản, Quận 4"],
      ["Ngô Uyên", "2013-02-28", "0967443214", "35 Hòa Hảo, Quận 10"],
      ["Đinh Xuân", "2012-08-19", "0922334455", "52 Lê Văn Sỹ, Quận Phú Nhuận"],
      ["Tôn Yến", "2013-12-08", "0911223346", "77 Bạch Đằng, Quận Bình Thạnh"],
      ["Hà Khang", "2012-07-24", "0903344557", "16 Xô Viết Nghệ Tĩnh, Quận Bình Thạnh"],
      ["Cao My", "2013-10-17", "0933445568", "24 Đinh Tiên Hoàng, Quận 1"],
    ];
    const students = [];
    for (const [index, [full_name, date_of_birth, contact_phone, address]] of studentData.entries()) {
      students.push(await store.createStudent({
        full_name,
        date_of_birth,
        contact_phone,
        address,
        grade_level: [7, 7, 8, 9][index % 4],
        notes: index % 5 === 0 ? "Học sinh tích cực tham gia hoạt động lớp." : "",
      }));
    }

    const enrollments = [];
    for (let index = 0; index < students.length; index += 1) {
      const classIndex = index % 4;
      enrollments.push(await store.createEnrollment({
        classId: classes[classIndex].id,
        studentId: students[index].id,
        joinedOn: "2026-09-01",
      }));
    }

    for (let classIndex = 0; classIndex < classes.length; classIndex += 1) {
      const classRow = classes[classIndex];
      for (let sessionIndex = 0; sessionIndex < 6; sessionIndex += 1) {
        const day = 2 + sessionIndex * 2;
        const schedule = await store.createSchedule({
          class_id: classRow.id,
          starts_at: `2026-12-${String(day).padStart(2, "0")}T${classIndex % 2 ? "18:30" : "17:30"}:00`,
          ends_at: `2026-12-${String(day).padStart(2, "0")}T${classIndex % 2 ? "20:00" : "19:00"}:00`,
          location: ["Phòng A101", "Phòng B205", "Phòng Lab 3", "Phòng A202"][classIndex],
          notes: sessionIndex === 5 ? "Buổi học tổng kết tháng." : "",
        }, admin.id);

        const roster = (await store.attendanceRoster(schedule.id)).roster;
        for (let recordIndex = 0; recordIndex < roster.length; recordIndex += 1) {
          let status = "PRESENT";
          if ((recordIndex + sessionIndex + classIndex) % 11 === 0) status = "ABSENT";
          else if ((recordIndex + sessionIndex) % 9 === 0) status = "LATE";
          else if ((recordIndex + sessionIndex) % 17 === 0) status = "EXCUSED";
          await store.saveAttendance({
            scheduleId: schedule.id,
            enrollmentId: roster[recordIndex].enrollment_id,
            status,
            note: status === "ABSENT" ? "Chưa liên hệ phụ huynh" : "",
          });
        }
      }
    }

    // Chỉ để lại buổi vắng trong 7 ngày gần đây là "cần báo phụ huynh".
    const noticeLimit = new Date();
    noticeLimit.setDate(noticeLimit.getDate() - 7);
    await client.query(`UPDATE attendance_records a SET notified_at = CURRENT_TIMESTAMP
      FROM schedules s
      WHERE s.id = a.schedule_id AND a.status = 'ABSENT' AND substring(s.starts_at from 1 for 10) < $1`,
    [localDateString(noticeLimit)]);

    for (const enrollment of enrollments) {
      const classRow = classes.find((item) => item.id === enrollment.class_id);
      await store.saveGrade(undefined, {
        enrollment_id: enrollment.id,
        title: "Kiểm tra 15 phút",
        score: 7 + (enrollment.id % 4),
        max_score: 10,
        assessed_at: "2026-12-05",
        note: "Bài kiểm tra đầu tháng.",
      });
      await store.saveGrade(undefined, {
        enrollment_id: enrollment.id,
        title: "Kiểm tra cuối kỳ",
        score: 16 + (enrollment.id % 5),
        max_score: 20,
        assessed_at: "2026-12-12",
        note: "",
      });
      for (let monthIndex = 9; monthIndex <= 12; monthIndex += 1) {
        const month = `2026-${String(monthIndex).padStart(2, "0")}`;
        const paidAmount = month === "2026-12"
          ? (enrollment.id % 3 === 0 ? classRow.monthly_fee_vnd : 300000)
          : classRow.monthly_fee_vnd;
        await store.savePayment(undefined, {
          enrollment_id: enrollment.id,
          billing_month: month,
          due_amount_vnd: classRow.monthly_fee_vnd,
          paid_amount_vnd: paidAmount,
          paid_at: `${month}-10T09:00:00`,
          note: paidAmount === classRow.monthly_fee_vnd ? "Đã thanh toán đủ" : "Thanh toán từng phần",
        });
      }
    }

    return {
      admin,
      teachers,
      classes: classes.length,
      students: students.length,
      enrollments: enrollments.length,
    };
  });
}

export function assertDemoSeedAllowed({ args = [], env = process.env } = {}) {
  if (env.NODE_ENV === "production") {
    throw new Error("Không nạp dữ liệu mẫu khi NODE_ENV=production: tài khoản demo dùng mật khẩu công khai.");
  }
  if (!args.includes("--reset")) return;
  if (!URL.canParse(env.DATABASE_URL)) throw new Error("DATABASE_URL must be a valid PostgreSQL connection string.");
  // Kèm username vì các project Supabase có thể dùng chung host và tên database.
  const { username, hostname, pathname } = new URL(env.DATABASE_URL);
  const target = `${username}@${hostname}${pathname}`;
  if (!args.includes(`--confirm=${target}`)) {
    throw new Error(`--reset sẽ xóa toàn bộ dữ liệu trong ${target}. Nếu chắc chắn, chạy lại kèm --confirm=${target}`);
  }
}

export async function resetDemoDatabase(db) {
  const tables = resetTables.map((table) => `"${table}"`).join(", ");
  await withTransaction(db, (client) => client.query(`TRUNCATE TABLE ${tables} RESTART IDENTITY`));
}

const modulePath = fileURLToPath(import.meta.url);
const invokedPath = process.argv[1] && path.resolve(process.argv[1]);
if (invokedPath === modulePath) {
  let db;
  try {
    assertDemoSeedAllowed({ args: process.argv.slice(2) });
    db = createDatabase();
    await initializeDatabase(db);
    if (process.argv.includes("--reset")) await resetDemoDatabase(db);
    const result = await seedDemo(db);
    console.log("Đã nạp dữ liệu mẫu:");
    console.log(`- ${result.classes} lớp`);
    console.log(`- ${result.students} học sinh`);
    console.log(`- ${result.enrollments} ghi danh`);
    console.log("- Tài khoản: demo-admin / DemoAdmin2026!");
    console.log("- Giáo viên: demo-giaovien1, demo-giaovien2, demo-giaovien3");
    console.log("- Mật khẩu giáo viên: GiaoVien2026!");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await db?.end();
  }
}
