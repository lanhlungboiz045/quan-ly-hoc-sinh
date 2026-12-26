# Sổ lớp – Quản lý lớp học thêm

Ứng dụng quản lý lớp học thêm bằng tiếng Việt. `backend/` chạy Express + PostgreSQL (`pg`); `frontend/` là React + Vite; `shared/validation.js` chứa quy tắc kiểm tra dữ liệu dùng chung cho cả hai. Khi build production, backend phục vụ React cùng origin để cookie phiên hoạt động an toàn.

## Trang Hôm nay

Sau khi đăng nhập, cả hai vai trò vào trang Hôm nay:

- **Buổi học**: các buổi trong ngày, mỗi buổi có nút mở thẳng sổ điểm danh. Ngày hiện cạnh tiêu đề là ngày của máy chủ và tự cập nhật khi quay lại tab. Ngày không có buổi thì hiện buổi kế tiếp để xem trước.
- **Buổi trước chưa điểm danh xong**: buổi còn thiếu điểm danh trong 7 ngày trước hôm nay.
- **Vắng cần báo phụ huynh** (chỉ quản lý): mọi lượt "Vắng" chưa báo, không giới hạn ngày, cũ nhất trước, kèm tên phụ huynh và số điện thoại liên hệ. "Nghỉ có phép" và "Đi trễ" không vào danh sách. Gọi hoặc nhắn xong thì bấm "Đã báo"; bấm "Hoàn tác" trên thông báo nếu bấm nhầm. Ứng dụng không tự gửi tin. Đổi trạng thái điểm danh của một lượt sẽ xóa dấu "Đã báo" của lượt đó.
- **Học phí tháng này** (chỉ quản lý): số em còn nợ và số lớp chưa tạo học phí.

Màn điểm danh không có mục riêng trên thanh bên: mở từ một buổi học ở trang Hôm nay, hoặc bấm "Điểm danh" ở dòng của buổi bất kỳ trong Lịch học. Rời màn này khi còn thay đổi chưa lưu thì ứng dụng hỏi lại trước.

## Yêu cầu

- Node.js 22.12 trở lên.
- Không cần Internet khi vận hành sau khi đã cài dependency.

## Cài đặt

```powershell
npm install
```

## Cấu hình database

Tạo PostgreSQL database trên Supabase Free, sau đó dùng connection string dạng URI có SSL (`sslmode=require`). Chế độ này mã hóa kết nối nhưng không xác minh chứng chỉ máy chủ; để xác minh, tải root certificate của Supabase trong Database Settings và dùng `sslmode=verify-full` cùng `sslrootcert`. Tại Supabase chọn **Connect → Session pooler** nếu máy chủ deploy không hỗ trợ IPv6; dùng **Transaction pooler** cho môi trường serverless. Không commit connection string hoặc mật khẩu thật vào Git.

Ví dụ thiết lập biến môi trường trên PowerShell:

```powershell
$env:DATABASE_URL = "postgresql://USER:PASSWORD@HOST:PORT/DATABASE?sslmode=require"
$env:PGSSLMODE = "require"
$env:TZ = "Asia/Ho_Chi_Minh"
```

`.env.example` liệt kê các biến cần có. Thay giá trị mẫu bằng thông tin riêng trong dashboard deploy hoặc PowerShell; không đưa file `.env` thật lên Git.

## Tạo quản trị viên đầu tiên

Không có tài khoản hoặc mật khẩu mặc định. Khai báo biến môi trường trong PowerShell rồi seed một lần:

```powershell
$env:INITIAL_ADMIN_USERNAME = "quanly"
$env:INITIAL_ADMIN_PASSWORD = "thay-bang-mat-khau-rieng-it-nhat-10-ky-tu"
$env:INITIAL_ADMIN_NAME = "Quản lý trung tâm"
npm run seed:admin --workspace backend
Remove-Item Env:INITIAL_ADMIN_USERNAME, Env:INITIAL_ADMIN_PASSWORD, Env:INITIAL_ADMIN_NAME
```

Lệnh tự tạo schema PostgreSQL trước khi seed. Mật khẩu dùng `scrypt` với salt ngẫu nhiên; lệnh không in mật khẩu. Seed thất bại nếu username đã tồn tại.

## Nạp dữ liệu mẫu

Chạy dữ liệu demo vào database hiện tại:

```powershell
npm run seed:demo
```

Nếu database đã có dữ liệu, lệnh sẽ dừng để tránh ghi đè. Để xóa toàn bộ dữ liệu ứng dụng rồi nạp lại bộ demo:

```powershell
node backend/seed-demo.js --reset
```

Lệnh dừng lại và in ra database sắp bị xóa. Kiểm tra đúng database rồi chạy lại kèm `--confirm=...` như thông báo. Lệnh luôn bị từ chối khi `NODE_ENV=production`.

Luôn dừng backend trước khi seed database. Tài khoản demo:

- Quản trị viên: `demo-admin` / `DemoAdmin2026!`
- Giáo viên: `demo-giaovien1`, `demo-giaovien2`, `demo-giaovien3`
- Mật khẩu chung của giáo viên: `GiaoVien2026!`

Dữ liệu demo gồm 4 lớp, 18 học sinh, lịch học, điểm danh, điểm kiểm tra và học phí tháng 9–12/2026.

## Chuyển dữ liệu SQLite cũ sang PostgreSQL

Nếu đang có file SQLite, sao lưu file trước, tạo PostgreSQL database rỗng và đặt `DATABASE_URL`. Sau đó chạy một lần:

```powershell
npm run migrate:sqlite -- "backend/data.sqlite"
```

Hoặc truyền đường dẫn file SQLite khác. Công cụ chỉ nhập vào các bảng PostgreSQL còn rỗng; nếu phát hiện dữ liệu đích, lệnh dừng mà không ghi đè. SQLite được giữ ở `devDependencies` chỉ để chạy công cụ chuyển dữ liệu, không được dùng khi backend vận hành.

## Chạy phát triển

Mở hai terminal:

```powershell
npm run dev:backend
```

```powershell
npm run dev:frontend
```

Mở `http://localhost:5173`. Vite chuyển `/api` tới Express ở cổng `3001`.

## Chạy production cục bộ

```powershell
npm run build
npm start
```

Mở `http://localhost:3001`. Backend phục vụ `frontend/dist` và API trên cùng origin.

## Xuất Excel

Các màn Học sinh, Điểm danh, Điểm và Học phí có thể xuất dữ liệu đang hiển thị ra file `.xlsx`. Ngày và số tiền là giá trị thật của Excel, nội dung do người dùng nhập luôn được ghi dạng chữ chứ không thành công thức. File xuất ở màn Học sinh nhập lại được bằng nút Nhập Excel.

## Thời gian

Giờ học lưu theo giờ địa phương của máy chủ dạng `YYYY-MM-DDTHH:mm:ss`, không quy đổi UTC. Nhờ vậy buổi học 00:30 hay 19:00 vẫn thuộc đúng ngày và đúng tháng báo cáo, và mở lại form sửa không bị lệch giờ. Máy chủ cần đặt đúng múi giờ (ví dụ `Asia/Ho_Chi_Minh`) để giờ hiển thị khớp với lịch thực tế.

## Deploy miễn phí

1. Tạo project Supabase Free, chọn **Connect → Session pooler** cho backend Render chạy thường trực; dùng **Transaction pooler** cho môi trường serverless. Sao chép URI PostgreSQL có SSL từ dashboard.
2. Tạo Web Service trên Render từ repository này. Build command: `npm install && npm run build`; Start command: `npm start`.
3. Khai báo trên Render: `DATABASE_URL`, `PGSSLMODE=require`, `NODE_ENV=production`, `TZ=Asia/Ho_Chi_Minh`. Render tự cấp `PORT`.
4. Chạy seed từ máy local với cùng `DATABASE_URL` và ba biến quản trị trong PowerShell. Không cần thêm mật khẩu seed vào cấu hình Render:

   ```powershell
   $env:DATABASE_URL = "postgresql://USER:PASSWORD@HOST:PORT/DATABASE?sslmode=require"
   $env:INITIAL_ADMIN_USERNAME = "quanly"
   $env:INITIAL_ADMIN_PASSWORD = "mat-khau-rieng-it-nhat-10-ky-tu"
   $env:INITIAL_ADMIN_NAME = "Quản lý trung tâm"
   npm run seed:admin --workspace backend
   Remove-Item Env:INITIAL_ADMIN_USERNAME, Env:INITIAL_ADMIN_PASSWORD, Env:INITIAL_ADMIN_NAME
   ```

Render Free có thể ngủ khi không có truy cập và khởi động lại; dữ liệu nằm trên Supabase nên không phụ thuộc ổ đĩa Render. Hạn mức miễn phí của nhà cung cấp có thể thay đổi.

Hiện frontend gọi API cùng origin và backend đặt cookie `SameSite=Lax`; vì vậy cấu hình repo hiện tại chạy production theo kiểu Render phục vụ cả frontend lẫn backend. Deploy frontend tách riêng trên Vercel rồi gọi thẳng API Render chưa được hỗ trợ; cần cấu hình reverse proxy cùng origin trước để giữ phiên đăng nhập ổn định.

## Dữ liệu và sao lưu

PostgreSQL trên Supabase là nguồn dữ liệu runtime. Dùng công cụ backup/export của Supabase và kiểm tra khả năng khôi phục định kỳ. Không lưu database production trên filesystem của Render.

## Kiểm tra

```powershell
npm run lint     # ESLint cho backend ESM và frontend JSX
npm test
npm run build
npm run verify   # chạy cả ba bước trên
npm run test:e2e # production build + luồng trình duyệt Playwright
```

`npm run format` chạy Prettier cho mã nguồn (không đụng tài liệu).

Backend tests dùng PGlite (PostgreSQL chạy trong tiến trình), nên không cần `DATABASE_URL` hoặc tài khoản Supabase. E2E cần Google Chrome Stable cài trên máy (`channel: "chrome"`). Bộ kiểm thử xác minh đăng nhập, xếp lớp, điểm danh, báo vắng cho phụ huynh, thu học phí, phân quyền giáo viên, giao diện 375/390/768px, chế độ sáng/tối và ba kiểu in.

Lighthouse Accessibility mục tiêu ≥95 chưa được đo trong môi trường hiện tại: Chrome DevTools MCP yêu cầu Node.js 22.12 trở lên, còn runtime đang dùng 22.11.0. Không xem các kiểm thử Playwright thay thế cho điểm Lighthouse.

## Hiệu năng frontend

Đo bằng Chrome cold-load production ở trang Tổng quan ngày 2026-12-11. Năm asset được tải có tổng `transferSize` 406.803 byte trước nén; sau khi bật gzip trong Express là 129.833 byte (giảm 68,1%). Các route khác vẫn được lazy-load; không thêm `manualChunks` hay thư viện biểu đồ.

## Phân quyền

- Admin quản lý toàn bộ dữ liệu, giáo viên và báo cáo.
- Giáo viên chỉ xem/sửa thông tin học sinh thuộc lớp được gán; CRUD lịch và điểm danh buổi học thuộc lớp được gán.
- Giáo viên không xem được điểm, học phí và báo cáo.
- Danh sách vắng cần báo phụ huynh và việc đánh dấu "Đã báo" chỉ dành cho quản lý. Trang Hôm nay của giáo viên chỉ có buổi học của lớp được gán.
- Backend kiểm tra session và phân quyền; frontend không phải ranh giới bảo mật.
- Học sinh rút rồi nhập lại tạo đợt ghi danh mới. Chuyên cần kiểm tra hiệu lực đợt học ở ngày buổi học.
- Ứng dụng giới hạn cho THCS (khối 6–9). Khi xếp nhiều học sinh cùng lúc, danh sách chỉ gồm học sinh đang học, cùng khối và chưa thuộc lớp. Dữ liệu cũ cần khai báo khối ở thông tin học sinh và lớp trước khi xếp mới.

## Giới hạn

- Demo seed dùng tài khoản/mật khẩu công khai; không bật trên production.
- Không lịch lặp, gửi tin, xuất PDF hoặc kế toán đầy đủ.
