# Thiết kế MVP danh sách học sinh

## Mục đích
Giúp một giáo viên quản lý danh sách học sinh lớp dạy thêm trên máy cục bộ, thay cho ghi chép thủ công.

## Mục tiêu
- Xem danh sách học sinh.
- Thêm, sửa, xóa học sinh.
- Tìm theo họ tên hoặc số điện thoại phụ huynh.
- Lưu dữ liệu bền vững trong SQLite.

## Không làm trong MVP
- Tài khoản, phân quyền, nhiều giáo viên.
- Nhiều lớp, điểm danh, học phí, báo cáo.
- Triển khai Internet hay đồng bộ thiết bị.

## Ràng buộc
- Một giáo viên dùng trên một máy.
- Giao diện tiếng Việt.
- Không thêm thư viện ngoài React, Express, trình điều khiển SQLite cần thiết.

## Các hướng đã cân nhắc
1. Python + Flask + SQLite: ít thành phần, nhưng không hợp stack người dùng chọn.
2. React + Express + SQLite: tách giao diện/API rõ, dễ mở rộng sau MVP. **Được chọn.**
3. Cloud database + đăng nhập: hỗ trợ nhiều thiết bị nhưng tăng vận hành và bảo mật, không hợp MVP.

## Kiến trúc được chọn
- `client/`: React, một màn hình danh sách và biểu mẫu.
- `server/`: Express REST API.
- `server/data.sqlite`: cơ sở dữ liệu cục bộ.
- `students` gồm: `id`, `full_name`, `date_of_birth`, `parent_phone`, `address`, `notes`, `created_at`.

## API
- `GET /api/students?q=`: lấy danh sách, lọc theo tên hoặc số điện thoại.
- `POST /api/students`: tạo học sinh.
- `PUT /api/students/:id`: cập nhật học sinh.
- `DELETE /api/students/:id`: xóa học sinh.

## Giao diện
```
Quản lý học sinh                         [Thêm học sinh]
[Tìm theo tên hoặc số điện thoại........................]

Họ tên | Ngày sinh | SĐT phụ huynh | Địa chỉ | Thao tác
...    | ...       | ...            | ...     | Sửa  Xóa
```
- Form mở trong hộp thoại, bắt buộc họ tên.
- Xóa yêu cầu xác nhận.
- Hiển thị lỗi API và trạng thái danh sách rỗng.

## Kiểm thử
- Test API độc lập dùng cơ sở dữ liệu tạm: tạo, tìm, sửa, xóa.
- Chạy build React để kiểm tra giao diện biên dịch được.

## Còn mở
- Ngày sinh, số điện thoại, địa chỉ, ghi chú là tùy chọn; họ tên là bắt buộc.
- Dữ liệu cục bộ chưa có sao lưu tự động; bổ sung khi cần bảo vệ dữ liệu thật.
