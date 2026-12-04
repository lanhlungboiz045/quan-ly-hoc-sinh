# Quản lý học sinh

Web cục bộ cho một giáo viên quản lý danh sách học sinh lớp dạy thêm.

## Yêu cầu

- Node.js 22.12+ (hoặc bản Node tương thích Vite 5).

## Chạy ứng dụng

```powershell
npm install
```

Mở hai terminal:

```powershell
npm run dev:server
```

```powershell
npm run dev:client
```

Mở `http://localhost:5173`. Dữ liệu lưu cục bộ tại `server/data.sqlite`.

## Kiểm tra

```powershell
npm test
```

```powershell
npm run build
```

MVP gồm danh sách, tìm kiếm, thêm, sửa và xóa học sinh. Họ tên là trường bắt buộc.
