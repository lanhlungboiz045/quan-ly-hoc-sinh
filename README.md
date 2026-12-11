# Sổ lớp – Quản lý lớp học thêm

Ứng dụng cục bộ tiếng Việt cho lớp/trung tâm dạy thêm. `backend/` chạy Express + SQLite; `frontend/` là React + Vite. Khi build production, backend phục vụ React cùng origin để cookie phiên hoạt động an toàn.

## Yêu cầu

- Node.js 22.12 trở lên.
- Không cần Internet khi vận hành sau khi đã cài dependency.

## Cài đặt

```powershell
npm install
```

## Tạo quản trị viên đầu tiên

Không có tài khoản hoặc mật khẩu mặc định. Khai báo biến môi trường trong PowerShell rồi seed một lần:

```powershell
$env:INITIAL_ADMIN_USERNAME = "quanly"
$env:INITIAL_ADMIN_PASSWORD = "thay-bang-mat-khau-rieng-it-nhat-12-ky-tu"
$env:INITIAL_ADMIN_NAME = "Quản lý trung tâm"
npm run seed:admin --workspace backend
Remove-Item Env:INITIAL_ADMIN_USERNAME, Env:INITIAL_ADMIN_PASSWORD, Env:INITIAL_ADMIN_NAME
```

Mật khẩu dùng `scrypt` với salt ngẫu nhiên; lệnh không in mật khẩu. Seed thất bại nếu username đã tồn tại.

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

## Xuất CSV

Các màn Học sinh, Chuyên cần, Điểm và Học phí có thể xuất dữ liệu đang hiển thị ra CSV. File dùng UTF-8 BOM, mở đúng tiếng Việt trong spreadsheet và chặn công thức nguy hiểm từ nội dung dữ liệu.

## Thời gian

Giờ học lưu theo giờ địa phương của máy chủ dạng `YYYY-MM-DDTHH:mm:ss`, không quy đổi UTC. Nhờ vậy buổi học 00:30 hay 19:00 vẫn thuộc đúng ngày và đúng tháng báo cáo, và mở lại form sửa không bị lệch giờ. Máy chủ cần đặt đúng múi giờ (ví dụ `Asia/Ho_Chi_Minh`) để giờ hiển thị khớp với lịch thực tế.

## Dữ liệu và sao lưu

SQLite nằm tại `backend/data.sqlite`. Luôn dừng backend trước khi sao lưu hoặc khôi phục, rồi sao chép toàn bộ file SQLite. Không sao chép nóng database khi SQLite/WAL đang chạy.

## Kiểm tra

```powershell
npm run lint     # ESLint cho backend ESM và frontend JSX
npm test
npm run build
npm run verify   # chạy cả ba bước trên
npm run test:e2e # production build + luồng trình duyệt Playwright
```

`npm run format` chạy Prettier cho mã nguồn (không đụng tài liệu).

E2E dùng một file SQLite tạm riêng cho từng kiểm thử và cần Google Chrome Stable cài trên máy (`channel: "chrome"`). Bộ kiểm thử xác minh đăng nhập, xếp lớp, điểm danh, thu học phí, phân quyền giáo viên, giao diện 375/390/768px, chế độ sáng/tối và ba kiểu in.

Lighthouse Accessibility mục tiêu ≥95 chưa được đo trong môi trường hiện tại: Chrome DevTools MCP yêu cầu Node.js 22.12 trở lên, còn runtime đang dùng 22.11.0. Không xem các kiểm thử Playwright thay thế cho điểm Lighthouse.

## Hiệu năng frontend

Đo bằng Chrome cold-load production ở trang Tổng quan ngày 2026-12-11. Năm asset được tải có tổng `transferSize` 406.803 byte trước nén; sau khi bật gzip trong Express là 129.833 byte (giảm 68,1%). Các route khác vẫn được lazy-load; không thêm `manualChunks` hay thư viện biểu đồ.

## Phân quyền

- Admin quản lý toàn bộ dữ liệu, giáo viên và báo cáo.
- Giáo viên chỉ xem/sửa thông tin học sinh thuộc lớp được gán; CRUD lịch và điểm danh buổi học thuộc lớp được gán.
- Giáo viên không xem được điểm, học phí và báo cáo.
- Backend kiểm tra session và phân quyền; frontend không phải ranh giới bảo mật.
- Học sinh rút rồi nhập lại tạo đợt ghi danh mới. Chuyên cần kiểm tra hiệu lực đợt học ở ngày buổi học.

## Giới hạn

- Một máy, SQLite, không đồng bộ đám mây.
- Không lịch lặp, gửi tin, xuất PDF hoặc kế toán đầy đủ.
- Sao lưu là thao tác thủ công.
