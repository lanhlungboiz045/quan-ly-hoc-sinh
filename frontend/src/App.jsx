import { useEffect, useState } from "react";
import { createResource, currentUser, deleteResource, listResource, listStudents, login, logout, request, updateResource } from "./api.js";

const adminNav = [["overview","Tổng quan"],["students","Học sinh"],["classes","Lớp học"],["schedules","Lịch học"],["attendance","Chuyên cần"],["grades","Điểm"],["payments","Học phí"],["users","Giáo viên"],["reports","Báo cáo"]];
const teacherNav = [["students","Học sinh"],["schedules","Lịch học"]];
const titles = { overview:"Tổng quan", reports:"Báo cáo tháng", students:"Học sinh", classes:"Lớp học", schedules:"Lịch học", attendance:"Chuyên cần", grades:"Điểm đánh giá", payments:"Học phí", users:"Giáo viên" };
const statusNames = { ACTIVE:"Đang học", INACTIVE:"Đã nghỉ", PRESENT:"Có mặt", ABSENT:"Vắng", LATE:"Đi trễ", EXCUSED:"Có phép", UNPAID:"Chưa thu", PARTIAL:"Thu một phần", PAID:"Đã thu" };
const today = new Date().toISOString().slice(0,10);
const month = today.slice(0,7);
const relation = { classes:"classes", schedules:"schedules", enrollments:"enrollments" };
const staticChoices = {
  status:[["ACTIVE","Đang học"],["INACTIVE","Đã nghỉ"]],
  attendanceStatus:[["PRESENT","Có mặt"],["ABSENT","Vắng"],["LATE","Đi trễ"],["EXCUSED","Có phép"]]
};
const schemas = {
  students:{ fields:[["full_name","Họ và tên","text",true],["date_of_birth","Ngày sinh","date"],["contact_phone","Điện thoại liên hệ","tel"],["address","Địa chỉ","text"],["notes","Ghi chú","textarea"],["status","Tình trạng","status"]], cols:[["full_name","Họ tên"],["date_of_birth","Ngày sinh"],["contact_phone","Liên hệ"],["classes","Lớp đang học"],["status","Tình trạng"]] },
  classes:{ fields:[["name","Tên lớp","text",true],["description","Mô tả","textarea"],["monthly_fee_vnd","Học phí tháng (VND)","number"]], cols:[["id","Mã"],["name","Lớp"],["description","Mô tả"],["monthly_fee_vnd","Học phí tháng"],["teachers","Giáo viên"],["is_active","Tình trạng"]] },
  schedules:{ fields:[["class_id","Lớp","classes",true],["starts_at","Bắt đầu","datetime-local",true],["ends_at","Kết thúc","datetime-local",true],["location","Địa điểm","text"],["notes","Ghi chú","textarea"]], cols:[["class_name","Lớp"],["starts_at","Bắt đầu"],["ends_at","Kết thúc"],["location","Địa điểm"]] },
  attendance:{ fields:[["schedule_id","Buổi học","schedules",true],["enrollment_id","Học sinh / lớp","enrollments",true],["status","Tình trạng","attendanceStatus",true],["note","Ghi chú","text"]], cols:[["full_name","Học sinh"],["status","Chuyên cần"],["note","Ghi chú"]] },
  grades:{ fields:[["enrollment_id","Học sinh / lớp","enrollments",true],["title","Tên bài đánh giá","text",true],["score","Điểm","number",true],["max_score","Điểm tối đa","number",true],["assessed_at","Ngày đánh giá","date",true],["note","Ghi chú","textarea"]], cols:[["full_name","Học sinh"],["class_name","Lớp"],["title","Bài đánh giá"],["score","Điểm"],["max_score","Tối đa"],["assessed_at","Ngày"]] },
  payments:{ fields:[["enrollment_id","Học sinh / lớp","enrollments",true],["billing_month","Tháng","month",true],["due_amount_vnd","Số tiền đến hạn (VND)","number",true],["paid_amount_vnd","Số tiền đã thu (VND)","number",true],["paid_at","Ngày thu","date"],["note","Ghi chú","textarea"]], cols:[["full_name","Học sinh"],["class_name","Lớp"],["billing_month","Tháng"],["due_amount_vnd","Đến hạn"],["paid_amount_vnd","Đã thu"],["status","Tình trạng"]] },
  users:{ fields:[["username","Tên đăng nhập","text",true],["display_name","Tên hiển thị","text",true],["password","Mật khẩu (ít nhất 10 ký tự)","password"]], cols:[["id","Mã"],["display_name","Giáo viên"],["username","Tên đăng nhập"],["is_active","Tình trạng"]] }
};

function show(row,key) {
  const v=row[key];
  if (["classes","teachers"].includes(key)) return v?.map((x)=>x.name||x.display_name).join(", ")||"—";
  if(key==="is_active") return v?"Đang hoạt động":"Đã khóa";
  if(key.endsWith("_vnd")) return Number(v||0).toLocaleString("vi-VN")+" ₫";
  if(["starts_at","ends_at"].includes(key)) return v?new Date(v).toLocaleString("vi-VN"):"—";
  return statusNames[v]||v||"—";
}

function Login({onLogin,error}) {
  const [username,setUsername]=useState(""); const [password,setPassword]=useState(""); const [busy,setBusy]=useState(false);
  async function submit(e){e.preventDefault();setBusy(true);try{await onLogin({username,password});}finally{setBusy(false);}}
  return <main className="login-page"><section className="login-sheet"><div className="brand-mark">S</div><p className="eyebrow">Sổ lớp · Quản lý dạy thêm</p><h1>Đăng nhập</h1><p className="muted">Dùng tài khoản do quản trị viên cấp.</p>{error&&<p className="notice error" role="alert">{error}</p>}<form className="form-grid" onSubmit={submit}><label>Tên đăng nhập<input required autoComplete="username" value={username} onChange={(e)=>setUsername(e.target.value)}/></label><label>Mật khẩu<input required type="password" autoComplete="current-password" value={password} onChange={(e)=>setPassword(e.target.value)}/></label><button disabled={busy}>{busy?"Đang kiểm tra…":"Đăng nhập"}</button></form></section></main>;
}

function Overview({data,loading,onMonth}) {
  const [period,setPeriod]=useState(month);
  const rows=[["Học sinh đang học",data?.activeStudents||0,"người"],["Lớp đang mở",data?.activeClasses||0,"lớp"],["Có mặt trong tháng",((data?.attendanceRate||0)*100).toFixed(1)+"%","loại trừ nghỉ có phép"],["Tỷ lệ điểm",((data?.averageScore||0)*100).toFixed(1)+"%","tổng điểm / tổng tối đa"],["Đã thu",Number(data?.collectedVnd||0).toLocaleString("vi-VN")+" ₫",period],["Còn phải thu",Number(data?.outstandingVnd||0).toLocaleString("vi-VN")+" ₫",period]];
  return <section><div className="page-heading"><div><h1>Tổng quan</h1><p className="muted">Số liệu sổ lớp theo tháng</p></div><label>Tháng<input type="month" value={period} onChange={(e)=>{setPeriod(e.target.value);onMonth(e.target.value);}}/></label></div>{loading?<p className="muted">Đang tải số liệu…</p>:<div className="metric-sheet">{rows.map(([name,value,caption])=><div className="metric" key={name}><span>{name}</span><strong>{value}</strong><small>{caption}</small></div>)}</div>}<div className="overview-note"><h2>Ghi sổ theo buổi học</h2><p>Chuyên cần tính theo đợt ghi danh có hiệu lực vào ngày học. Nghỉ có phép không nằm trong mẫu số.</p></div></section>;
}

function ResourcePage({resource,user,notify}) {
  const schema=schemas[resource]; const teacher=user.role==="TEACHER";
  const [rows,setRows]=useState([]); const [options,setOptions]=useState({}); const [query,setQuery]=useState(""); const [form,setForm]=useState(null); const [loading,setLoading]=useState(true); const [busy,setBusy]=useState(false);
  async function load(){
    setLoading(true);
    try{
      setRows(resource==="students"?await listStudents(query):await listResource(resource));
      const names=[...new Set(schema.fields.map((f)=>relation[f[2]]).filter(Boolean))];
      const pairs=await Promise.all(names.map(async(n)=>[n,n==="classes"&&teacher?user.classes||[]:await listResource(n)]));
      const values=Object.fromEntries(pairs);
      if(["attendance","grades","payments"].includes(resource)) values.enrollments=await listResource("enrollments");
      setOptions(values);
    }catch(e){notify(e.message,"error");}finally{setLoading(false);}
  }
  useEffect(()=>{load();},[resource]); useEffect(()=>{if(resource==="students")load();},[query]);
  function open(row){
    const next=row?{...row}:{};
    for(const [key,,type] of schema.fields) if(next[key]===undefined) next[key]=type==="number"?"0":key==="status"?"ACTIVE":key==="assessed_at"?today:key==="billing_month"?month:"";
    if(resource==="users") next.password="";
    if(resource==="classes") next.is_active=row?Boolean(row.is_active):true;
    if(resource==="schedules"&&row){next.starts_at=new Date(row.starts_at).toISOString().slice(0,16);next.ends_at=new Date(row.ends_at).toISOString().slice(0,16);}
    setForm(next);
  }
  async function save(e){
    e.preventDefault();setBusy(true);
    try{
      const body={};
      for(const [key,,type] of schema.fields){
        if(resource==="students"&&teacher&&key==="status")continue;
        let val=form[key];
        if(type==="number"||["class_id","schedule_id","enrollment_id"].includes(key))val=val===""?null:Number(val);
        if(type==="datetime-local"&&val)val=new Date(val).toISOString();
        body[key]=val??"";
      }
      if(resource==="classes")body.is_active=form.is_active;
      if(resource==="users"&&!body.password)delete body.password;
      if(form.id)await updateResource(resource,form.id,body);else await createResource(resource,body);
      setForm(null);notify("Đã lưu thay đổi.");await load();
    }catch(e){notify(e.message,"error");}finally{setBusy(false);}
  }
  async function remove(row){if(!window.confirm("Xóa bản ghi “"+(row.full_name||row.name||row.title||row.id)+"”?"))return;try{await deleteResource(resource,row.id);notify("Đã xóa bản ghi.");await load();}catch(e){notify(e.message,"error");}}
  async function toggle(row){
    try{
      if(resource==="users")await request("/api/users/"+row.id+(row.is_active?"/lock":"/unlock"),{method:"POST"});
      else if(resource==="classes")await updateResource(resource,row.id,{name:row.name,description:row.description,monthly_fee_vnd:row.monthly_fee_vnd,is_active:!row.is_active});
      else await updateResource(resource,row.id,{...row,status:row.status==="ACTIVE"?"INACTIVE":"ACTIVE"});
      notify("Đã cập nhật tình trạng.");await load();
    }catch(e){notify(e.message,"error");}
  }
  async function assign(row){
    const ids=window.prompt("Nhập ID giáo viên, cách nhau bằng dấu phẩy. Xem ID trong màn Giáo viên.",(row.teachers||[]).map((x)=>x.id).join(","));
    if(ids===null)return;
    try{await request("/api/classes/"+row.id+"/teachers",{method:"PUT",body:JSON.stringify({teacher_ids:ids.split(",").map((x)=>Number(x.trim())).filter(Number.isInteger)})});notify("Đã gán giáo viên.");await load();}catch(e){notify(e.message,"error");}
  }
  async function enroll(row){
    try{const students=await listStudents("");const list=students.map((x)=>x.id+": "+x.full_name).join("\\n");const id=Number(window.prompt("Nhập ID học sinh để xếp vào "+row.name+":\\n"+list));if(!Number.isInteger(id)||id<1)return;await createResource("enrollments",{class_id:row.id,student_id:id,joined_on:today});notify("Đã xếp học sinh vào lớp.");}catch(e){notify(e.message,"error");}
  }
  async function leaveClass(row){
    try{const enrollments=await listResource("enrollments","classId="+row.id);const active=enrollments.filter((item)=>item.status==="ACTIVE");if(!active.length){notify("Lớp chưa có học sinh đang theo học.","error");return;}const list=active.map((item)=>item.id+": "+item.full_name).join("\\n");const id=Number(window.prompt("Nhập mã đợt ghi danh cần rút:\\n"+list));if(!active.some((item)=>item.id===id))return;await request("/api/enrollments/"+id+"/leave",{method:"POST",body:JSON.stringify({left_on:today})});notify("Đã rút học sinh khỏi lớp.");}catch(e){notify(e.message,"error");}
  }
  function fieldInput([key,title,type,required]){
    const choices=staticChoices[type];
    if(choices)return <label key={key}>{title}<select required={required} value={form[key]||""} onChange={(e)=>setForm({...form,[key]:e.target.value})}><option value="">Chọn…</option>{choices.map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>;
    const name=relation[type];
    if(name)return <label key={key}>{title}<select required={required} value={form[key]||""} onChange={(e)=>setForm({...form,[key]:e.target.value})}><option value="">Chọn…</option>{(options[name]||[]).map((item)=><option key={item.id} value={item.id}>{(item.full_name?item.full_name+" · ":"")+(item.class_name||item.name||item.starts_at||("#"+item.id))}</option>)}</select></label>;
    const input=type==="textarea"?<textarea required={required} value={form[key]||""} onChange={(e)=>setForm({...form,[key]:e.target.value})}/>:<input type={type} min={type==="number"?0:undefined} step={["score","max_score"].includes(key)?"any":undefined} required={required&&!(resource==="users"&&form.id&&key==="password")} value={form[key]??""} onChange={(e)=>setForm({...form,[key]:e.target.value})}/>;
    return <label key={key}>{title}{input}</label>;
  }
  return <section><div className="page-heading"><div><h1>{titles[resource]}</h1><p className="muted">{rows.length} bản ghi</p></div>{(!teacher||resource==="schedules")&&<button onClick={()=>open(null)}>Thêm {resource==="users"?"giáo viên":resource==="students"?"học sinh":resource==="classes"?"lớp":resource==="schedules"?"buổi học":"mục"}</button>}</div>
    {resource==="students"&&<label className="search-control">Tìm học sinh<input placeholder="Tên hoặc số điện thoại" value={query} onChange={(e)=>setQuery(e.target.value)}/></label>}
    {loading?<p className="muted">Đang tải danh sách…</p>:!rows.length?<div className="empty-state"><strong>Chưa có {titles[resource].toLocaleLowerCase("vi")} nào.</strong><p>Dữ liệu sẽ xuất hiện ở đây sau khi được ghi vào sổ lớp.</p></div>:<div className="table-scroll"><table><thead><tr>{schema.cols.map(([key,name])=><th key={key}>{name}</th>)}<th>Thao tác</th></tr></thead><tbody>{rows.map((row)=><tr key={row.id}>{schema.cols.map(([key])=><td key={key}>{show(row,key)}</td>)}<td className="row-actions"><button className="text-action" onClick={()=>open(row)}>Sửa</button>
      {resource==="classes"&&<><button className="text-action" onClick={()=>assign(row)}>Gán giáo viên</button><button className="text-action" onClick={()=>enroll(row)}>Xếp học sinh</button><button className="text-action" onClick={()=>leaveClass(row)}>Rút học sinh</button><button className="text-action" onClick={()=>toggle(row)}>{row.is_active?"Khóa lớp":"Mở lớp"}</button></>}
      {resource==="users"&&<button className="text-action" onClick={()=>toggle(row)}>{row.is_active?"Khóa tài khoản":"Mở khóa"}</button>}
      {resource==="students"&&user.role==="ADMIN"&&<><button className="text-action" onClick={()=>toggle(row)}>{row.status==="ACTIVE"?"Đánh dấu đã nghỉ":"Đánh dấu đang học"}</button><button className="text-action danger-text" onClick={()=>remove(row)}>Xóa</button></>}
      {["schedules","attendance","grades","payments"].includes(resource)&&<button className="text-action danger-text" onClick={()=>remove(row)}>Xóa</button>}
    </td></tr>)}</tbody></table></div>}
    {form&&<div className="modal-backdrop"><form className="modal-sheet" role="dialog" aria-modal="true" onSubmit={save}><div className="modal-heading"><div><p className="eyebrow">Sổ lớp · {titles[resource]}</p><h2>{form.id?"Sửa thông tin":"Thêm mới"}</h2></div><button type="button" className="plain-button" onClick={()=>setForm(null)}>Đóng</button></div><div className="form-grid">{schema.fields.filter(([key])=>!(resource==="students"&&teacher&&key==="status")).map(fieldInput)}{resource==="classes"&&form.id&&<label>Tình trạng<select value={form.is_active?"true":"false"} onChange={(e)=>setForm({...form,is_active:e.target.value==="true"})}><option value="true">Đang mở</option><option value="false">Đã khóa</option></select></label>}</div><div className="modal-actions"><button type="button" className="plain-button" onClick={()=>setForm(null)}>Hủy</button><button disabled={busy}>{busy?"Đang lưu…":"Lưu thay đổi"}</button></div></form></div>}
  </section>;
}

export default function App(){
  const [user,setUser]=useState(null);const [boot,setBoot]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState(null);const [view,setView]=useState(window.location.hash.slice(1)||"overview");const [report,setReport]=useState(null);const [reportBusy,setReportBusy]=useState(false);
  const nav=user?.role==="ADMIN"?adminNav:teacherNav;const visible=nav.some(([id])=>id===view)||(user?.role==="ADMIN"&&view==="reports");
  useEffect(()=>{currentUser().then((x)=>setUser(x.user)).catch(()=>{}).finally(()=>setBoot(false));},[]);
  useEffect(()=>{if(!user)return;if(!visible)setView(user.role==="ADMIN"?"overview":"students");window.location.hash=visible?view:(user.role==="ADMIN"?"overview":"students");},[user,view,visible]);
  async function fetchReport(period){setReportBusy(true);try{setReport(await listResource("reports/overview","month="+encodeURIComponent(period||month)));}catch(e){setNotice({text:e.message,kind:"error"});}finally{setReportBusy(false);}}
  useEffect(()=>{if(user?.role==="ADMIN"&&["overview","reports"].includes(view))fetchReport(month);},[user,view]);
  function notify(text,kind="success"){setNotice({text,kind});}
  async function signIn(credentials){try{const x=await login(credentials);setUser(x.user);setError("");setView(x.user.role==="ADMIN"?"overview":"students");}catch(e){setError(e.message);throw e;}}
  async function signOut(){try{await logout();}catch(e){notify(e.message,"error");}setUser(null);setView("overview");window.location.hash="";}
  if(boot)return <main className="boot-screen">Đang mở sổ lớp…</main>;
  if(!user)return <Login onLogin={signIn} error={error}/>;
  return <div className="app-frame"><aside className="sidebar"><div className="brand"><span className="brand-mark">S</span><span><strong>Sổ lớp</strong><small>Quản lý dạy thêm</small></span></div><nav aria-label="Điều hướng chính">{nav.map(([id,name])=><button key={id} className={view===id?"nav-link active":"nav-link"} onClick={()=>setView(id)}>{name}</button>)}</nav><div className="sidebar-foot"><span>{user.display_name}</span><small>{user.role==="ADMIN"?"Quản trị viên":"Giáo viên"}</small></div></aside><div className="workspace"><header className="topbar"><span>{titles[view]}</span><div><span className="account-name">{user.display_name}</span><button className="plain-button" onClick={signOut}>Đăng xuất</button></div></header><main className="content-sheet">{notice&&<div className={"notice "+notice.kind} role={notice.kind==="error"?"alert":"status"}><span>{notice.text}</span><button className="dismiss" aria-label="Đóng thông báo" onClick={()=>setNotice(null)}>×</button></div>}{user.role==="ADMIN"&&["overview","reports"].includes(view)?<Overview data={report} loading={reportBusy} onMonth={fetchReport}/>:<ResourcePage key={view} resource={view} user={user} notify={notify}/>}</main></div></div>;
}
