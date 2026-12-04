# Sổ lớp – Quản lý lớp học thêm

Ứng dụng tiếng Việt chạy cục bộ trên một máy, dùng SQLite để quản lý tài khoản Giáo viên, học sinh, lớp, lịch học, chuyên cần, điểm, học phí và báo cáo.

## Yêu cầu

- Node.js 22.12 trở lên.
- Không cần Internet khi vận hành ứng dụng. Cần mạng khi cài dependency lần đầu.

## Cài đặt

    npm install

## Tạo tài khoản quản trị viên đầu tiên

Đặt thông tin qua biến môi trường trong PowerShell rồi chạy lệnh seed. Không có tài khoản/mật khẩu mặc định.

    $env:INITIAL_ADMIN_USERNAME = "quanly"
    $env:INITIAL_ADMIN_PASSWORD = "thay-bang-mat-khau-rieng-it-nhat-12-ky-tu"
    $env:INITIAL_ADMIN_NAME = "Quản lý trung tâm"
    npm run seed:admin --workspace server
    Remove-Item Env:INITIAL_ADMIN_USERNAME, Env:INITIAL_ADMIN_PASSWORD, Env:INITIAL_ADMIN_NAME

Seed thất bại nếu thiếu username/password hoặc username đã tồn tại. Mật khẩu được băm bằng scrypt với salt ngẫu nhiên; lệnh không in mật khẩu ra màn hình.

## Chạy phát triển

Mở hai terminal:

    npm run dev:server

    npm run dev:client

Mở http://localhost:5173. Vite chuyển tiếp /api tới Express trên cổng 3001. Cổng API có thể đổi bằng biến PORT.

## Chạy máy chủ

    npm start

Build giao diện trước bằng npm run build. Phục vụ thư mục client/dist qua HTTPS khi triển khai production; cookie phiên sẽ có thuộc tính Secure khi request dùng HTTPS.

## Dữ liệu và sao lưu

SQLite lưu tại server/data.sqlite. Để sao lưu hoặc khôi phục thủ công, dừng máy chủ trước rồi sao chép file này. Không sao chép nóng file database khi SQLite đang chạy/WAL còn mở.

## Kiểm tra

    npm test
    npm run build

Test API dùng HTTP loopback cục bộ. Nếu môi trường phát triển chặn loopback, cho phép tiến trình test kết nối tới 127.0.0.1.

## Phân quyền

- Admin quản lý toàn bộ dữ liệu và báo cáo.
- Giáo viên chỉ xem/sửa thông tin cơ bản học sinh có enrollment active trong lớp được gán; chỉ CRUD lịch thuộc lớp được gán.
- API kiểm tra quyền từ session và SQLite; role không lấy từ dữ liệu client.
- Một học sinh rút rồi nhập lại lớp sẽ có đợt ghi danh mới. Điểm danh kiểm tra lớp và hiệu lực đợt ghi danh vào ngày học.
- Lịch tạo theo từng buổi; không hỗ trợ lịch lặp, đồng bộ đám mây, gửi tin, xuất file hay kế toán.
