import { useEffect, useState } from "react";
import { createStudent, deleteStudent, listStudents, updateStudent } from "./api.js";

const emptyStudent = { full_name: "", date_of_birth: "", parent_phone: "", address: "", notes: "" };

export default function App() {
  const [students, setStudents] = useState([]);
  const [query, setQuery] = useState("");
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function load(search = query) {
    setLoading(true);
    setError("");
    try { setStudents(await listStudents(search)); } catch (err) { setError(err.message); } finally { setLoading(false); }
  }

  useEffect(() => { load(""); }, []);

  async function submit(event) {
    event.preventDefault();
    setError("");
    try {
      form.id ? await updateStudent(form.id, form) : await createStudent(form);
      setForm(null);
      await load();
    } catch (err) { setError(err.message); }
  }

  async function remove(student) {
    if (!window.confirm(`Xóa học sinh “${student.full_name}”?`)) return;
    setError("");
    try { await deleteStudent(student.id); await load(); } catch (err) { setError(err.message); }
  }

  return <main className="app-shell">
    <header><div><p className="eyebrow">Lớp dạy thêm</p><h1>Quản lý học sinh</h1></div><button onClick={() => setForm({ ...emptyStudent })}>Thêm học sinh</button></header>
    {error && <p className="alert" role="alert">{error}</p>}
    <form className="search" onSubmit={(event) => { event.preventDefault(); load(); }}>
      <label htmlFor="search">Tìm học sinh</label>
      <div><input id="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tên hoặc số điện thoại phụ huynh" /><button>Tìm</button></div>
    </form>
    <section className="table-wrap" aria-live="polite">
      {loading ? <p>Đang tải danh sách...</p> : students.length === 0 ? <p className="empty">Chưa có học sinh nào.</p> : <table><thead><tr><th>Họ tên</th><th>Ngày sinh</th><th>SĐT phụ huynh</th><th>Địa chỉ</th><th>Thao tác</th></tr></thead><tbody>{students.map((student) => <tr key={student.id}><td>{student.full_name}</td><td>{student.date_of_birth || "—"}</td><td>{student.parent_phone || "—"}</td><td>{student.address || "—"}</td><td className="actions"><button className="text-button" onClick={() => setForm({ ...student })}>Sửa</button><button className="text-button danger" onClick={() => remove(student)}>Xóa</button></td></tr>)}</tbody></table>}
    </section>
    {form && <div className="modal-backdrop" role="presentation"><form className="modal" onSubmit={submit}><div className="modal-title"><h2>{form.id ? "Sửa học sinh" : "Thêm học sinh"}</h2><button type="button" className="text-button" onClick={() => setForm(null)}>Đóng</button></div><label>Họ tên *<input required autoFocus value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} /></label><label>Ngày sinh<input type="date" value={form.date_of_birth || ""} onChange={(event) => setForm({ ...form, date_of_birth: event.target.value })} /></label><label>SĐT phụ huynh<input value={form.parent_phone || ""} onChange={(event) => setForm({ ...form, parent_phone: event.target.value })} /></label><label>Địa chỉ<input value={form.address || ""} onChange={(event) => setForm({ ...form, address: event.target.value })} /></label><label>Ghi chú<textarea value={form.notes || ""} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label><div className="modal-actions"><button type="button" className="text-button" onClick={() => setForm(null)}>Hủy</button><button>Lưu học sinh</button></div></form></div>}
  </main>;
}
