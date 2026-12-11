# Kế hoạch nâng cấp frontend — Sổ lớp

**Mục tiêu:** rút ngắn thao tác hằng ngày (điểm danh, thu tiền) từ "mỗi học sinh một hộp thoại" xuống "một màn hình một lần lưu", đồng thời dọn nền mã để thêm màn mới mà không vỡ màn cũ.

**Hiện trạng (đo ngày 2026-12-05):**

| Hạng mục | Số liệu |
|---|---|
| Bundle production | 1 file JS 249 kB (77 kB gzip), 1 file CSS 9,75 kB |
| Thành phần | 21 file `.jsx`, 1 file CSS viết gộp một dòng |
| Test | 16 test frontend (chỉ hàm thuần: csv, formValues, http, dialogFocus, config) |
| Chưa có | router, lớp dữ liệu/cache, TypeScript, ESLint/Prettier, error boundary, test component |
| Điểm mạnh cần giữ | theme "sổ lớp" có design token, focus trap trong dialog, skip-link, responsive tới 460px, chặn công thức CSV |

## Quyết định kiến trúc

1. **Giữ `ResourcePage` cho thực thể đơn giản** (học sinh, lớp, lịch, giáo viên), nhưng **tách Chuyên cần và Học phí thành màn riêng**. Nguyên nhân gốc của UX điểm danh kém chính là việc ép mọi nghiệp vụ vào một form CRUD chung: chọn "buổi học" bằng dropdown, mỗi học sinh một lần lưu, bảng không có cột ngày.
2. **Router thật thay hash thủ công** để filter nằm trên URL (`#/attendance?class=1&session=5`), chia tách mã theo route và back/forward hoạt động đúng.
3. **Thêm lớp cache dữ liệu (TanStack Query)** thay `reload()` đang gọi lại cả danh sách chính lẫn 2–4 danh sách lựa chọn sau mỗi thao tác.
4. **Không thêm thư viện UI** (Ant/MUI/Tailwind): theme hiện tại đã đẹp, nhẹ và có token; nhập thư viện sẽ phải viết lại toàn bộ CSS và tăng bundle.

---

## Giai đoạn 0 — Nền & vệ sinh mã (S)

**Mục tiêu:** làm mã dễ đọc trước khi thêm màn mới; không đổi hành vi người dùng.

- [x] Tách `lib/config.js` (đang trộn schema, nhãn, format, nav, ngày tháng) thành:
  - `lib/schema.js` — định nghĩa field/cột của từng resource
  - `lib/format.js` — `show`, `formatDateTime`, `optionLabel`, `statusNames`
  - `lib/nav.js` — `adminNav`, `teacherNav`, `titles`
- [x] Đưa `App.css` từ 1 dòng gộp về định dạng đọc được; tách `tokens.css` (biến màu/typo) khỏi `layout.css` và `components.css`.
- [x] Thêm ESLint (flat config, `react-hooks`) + Prettier + script `npm run lint`, `npm run format`.
- [x] Thêm `ErrorBoundary` bọc `<AppShell>`: lỗi render hiện màn "Đã xảy ra lỗi" + nút tải lại, thay vì trắng trang.
- [x] Thay `notice` đơn lẻ bằng hàng đợi thông báo (`useToasts`): hiện nhiều thông báo, tự ẩn sau 4 giây, `aria-live="polite"`.
- [x] Sửa lỗi nhỏ đã phát hiện: `LoginPage` không bắt lỗi trong `submit` (unhandled rejection); `error` không được xoá khi mở lại trang đăng nhập.

**File chạm:** `src/lib/*`, `src/App.css`, `src/App.jsx`, `src/features/auth/LoginPage.jsx`, `src/components/AppShell.jsx`, `.eslintrc`/`eslint.config.js`.

**Nghiệm thu:** `npm run lint` sạch, `npm test` vẫn 16/16, giao diện không đổi pixel nào.

---

## Giai đoạn 1 — Luồng nghiệp vụ lõi (L)

**Mục tiêu:** điểm danh một lớp trong ≤ 3 thao tác; thu tiền một tháng trong ≤ 2 thao tác.

### 1.1 Màn điểm danh theo buổi (`features/attendance/AttendanceSessionPage.jsx`)

- [x] Chọn lớp + buổi (mặc định buổi gần nhất chưa điểm danh), hiển thị `Thứ 4 · 10/12 · 19:00`.
- [x] Bảng sĩ số hiệu lực của buổi: mỗi dòng 4 nút trạng thái (Có mặt / Vắng / Trễ / Có phép), chọn nhanh bằng phím `1–4`, dòng hiện tại có viền.
- [x] Nút **"Tất cả có mặt"** rồi sửa ngoại lệ — đúng cách giáo viên làm thực tế.
- [x] Một nút **Lưu** gửi cả buổi; hiện số đã điểm danh / sĩ số; cảnh báo khi còn học sinh chưa đánh dấu.
- [x] Hiển thị học sinh vừa rút lớp giữa kỳ đúng theo ngày hiệu lực (đã có logic backend).

**Hợp đồng API cần thêm (backend, ~30 dòng):** `PUT /api/attendance/session/:scheduleId` nhận `{ records: [{ enrollment_id, status, note }] }`, upsert trong một transaction, trả về danh sách đã lưu.

### 1.2 Màn học phí (`features/payments/PaymentsPage.jsx`)

- [x] Bảng theo tháng + lớp, cột: học sinh, đến hạn, đã thu, còn nợ, trạng thái; tổng dòng cuối.
- [x] Nút **"Tạo hoá đơn tháng"**: sinh cho mọi học sinh đang theo học, `due = classes.monthly_fee_vnd`, bỏ qua hoá đơn đã tồn tại.
- [x] **Thu tiền nhanh**: dialog nhập số tiền (mặc định = số còn nợ), ngày thu, ghi chú → cập nhật `PARTIAL`/`PAID`.
- [x] In biên lai bằng `@media print` (không cần PDF server).

**Hợp đồng API cần thêm:** `POST /api/payments/generate` `{ class_id, billing_month }` (bỏ qua bản ghi trùng, trả về số tạo mới/bỏ qua).

### 1.3 Thanh lọc dùng chung (`components/FilterBar.jsx`)

- [x] Lọc theo lớp / tháng / trạng thái cho Chuyên cần, Điểm, Học phí, Học sinh.
  *(Đã có: Chuyên cần chọn buổi, Học phí lọc tháng + lớp kèm "Bỏ lọc lớp", Tổng quan chọn tháng. Điểm và Học sinh vẫn dùng `ResourcePage` — lọc sẽ gắn vào `DataTable` ở GĐ2 thay vì làm hai lần.)*
- [x] Đồng bộ lên URL, nút "Xoá lọc", nhớ lựa chọn trong `sessionStorage`.
  *(Đã đồng bộ URL qua `lib/hashRoute.js` — F5 và back/forward giữ nguyên lựa chọn. Bỏ `sessionStorage` vì URL đã đủ và chia sẻ được link.)*

**Nghiệm thu:** điểm danh 30 học sinh < 60 giây; thu tiền tháng cho lớp 30 học sinh < 90 giây; mọi filter sống sót khi F5.

---

## Giai đoạn 2 — Điều hướng & lớp dữ liệu (M)

- [x] Thay `initialView`/`hashchange` bằng `react-router-dom` (`createHashRouter`), route lồng trong `AppShell`, `lazy()` từng màn. Dự báo giảm bundle 40–50% ban đầu không đạt; số đo thật ở bên dưới.
  *(Đã xong ở GĐ2.1. `createHashRouter` + `lazy()` từng màn, route lồng trong `AppShell` thông qua `<Outlet/>`; phân quyền kiểm tra trong nhánh render con. Chi tiết bundle thật ở mục "Đo lại bundle" bên dưới — lazy route một mình **không** đạt mục tiêu, cần tách vendor.)*
- [x] Thêm TanStack Query: `queryKey` theo resource + filter, `invalidateQueries` sau khi lưu/xoá thay `reload()` gọi lại tất cả; `staleTime` cho danh sách lựa chọn (lớp, giáo viên).
  *(GĐ2.2: Tổng quan, Chuyên cần, Học phí và ResourcePage dùng query/cache; danh sách chính fresh 30 giây, lựa chọn 5 phút. Invalidation theo phụ thuộc trong `lib/queries.js`. Mỗi phiên đăng nhập có QueryClient riêng, huỷ query/xoá cache khi đăng xuất hoặc 401.)*
- [x] Cập nhật lạc quan cho điểm danh và đổi trạng thái: bảng đổi ngay, rollback nếu API lỗi.
  *(Nháp điểm danh tách cache, giữ nháp khi API lỗi; ghép response PUT rồi xoá nháp khi lưu thành công. Toggle snapshot/rollback; thu tiền không optimistic và không tự retry mutation. Buổi trước/Sau chỉ duyệt trong lớp đang chọn theo quyết định của người dùng.)*
- [ ] Viết `components/DataTable.jsx` thay `ResourceTable`: cấu hình cột, sắp xếp, sticky header, phân trang client (50 dòng/trang), trạng thái rỗng có CTA.
- [ ] Bật TypeScript theo kiểu tăng dần: `checkJs` + JSDoc cho `lib/` và `api/` trước, sau đó đổi `.jsx` → `.tsx` theo từng feature; định nghĩa type cho response API dùng chung với backend.

**Nghiệm thu:** mỗi route tải riêng (kiểm trong Network), không còn `reload()` toàn cục, `tsc --noEmit` sạch.

**GĐ2.2 đã kiểm chứng (2026-12-06):** `npm run verify` sạch, 38 test backend + 41 frontend. Trình duyệt trên DB tạm: điều hướng cùng lớp; lưu điểm danh không đổi dữ liệu vẫn về Đã lưu; lỗi lưu giữ nháp và rollback; thu tiền không GET lại lớp; toggle lạc quan/rollback; thêm/xoá Điểm không GET lại enrollment lựa chọn; gán giáo viên; đổi admin→giáo viên trong cùng SPA không lẫn cache; mobile 375px không tràn, không lỗi render. TypeScript/DataTable chưa triển khai.

### Đo lại bundle sau GĐ2.1–2.2

| Bản build | Entry raw | Entry gzip |
|---|---|---|
| Mốc trước nâng cấp | 249 kB | 77 kB |
| GĐ2.1 (router + lazy) | 327 kB | 104 kB |
| GĐ2.2 (thêm Query) | khoảng 359 kB | khoảng 114 kB |

**Đính chính số liệu:** 104 kB gzip đã nhỏ hơn 150 kB; nhận định trước đó "không đạt <150 kB" là sai. Mục tiêu thực sự trong Definition of Done là giảm ít nhất 30% so với 77 kB, và mục tiêu đó **chưa đạt**. React/Router/Query vẫn nằm trong entry; các số React 222 kB và Router 94 kB trước đó là đo thử tách vendor, không phải các chunk riêng của build hiện tại.

`manualChunks` chỉ thay cách chia file, không tự giảm tổng JS tải màn đầu. Chưa thay cấu hình build ở GĐ2.2; cần tối ưu dựa trên tổng JS tải màn đầu, không tuyên bố giảm dung lượng chỉ vì entry nhỏ hơn.

---

## Giai đoạn 3 — Giao diện, mobile, in ấn (M)

- [ ] Bổ sung design token còn thiếu (khoảng cách, bán kính, đổ bóng, cỡ chữ) và **dark mode** theo `prefers-color-scheme`; kiểm tương phản AA cho chữ trên nền `--wash`.
- [ ] Skeleton cho bảng và thẻ số liệu thay dòng "Đang tải…".
- [ ] Mobile < 640px: bảng chuyển thành danh sách thẻ (mỗi dòng là một card có nhãn), bỏ cuộn ngang 620px.
- [ ] Gộp "Báo cáo" vào "Tổng quan" (đang trùng hệt nhau) và thêm biểu đồ doanh thu 6 tháng + tỷ lệ chuyên cần theo lớp.
  *(Đã gộp: nav chỉ còn "Tổng quan" có chọn tháng; hash `#reports` cũ tự chuyển về `#overview`. Còn lại: biểu đồ.)*
- [ ] Ô nhập tiền VND có định dạng nghìn khi gõ (`500.000`), không dùng `type="number"` trần.
- [ ] In: phiếu thu, danh sách lớp, báo cáo tháng — ẩn sidebar/topbar khi in.

**Nghiệm thu:** Lighthouse Accessibility ≥ 95; không cuộn ngang ở 375px; bản in không có nút và sidebar.

---

## Giai đoạn 4 — Kiểm thử & chất lượng (M)

- [ ] Thêm Testing Library + `jsdom`; test component cho `AttendanceSessionPage`, `PaymentDialog`, `FilterBar`, `DataTable` (khoảng 15 test).
- [ ] Playwright E2E 5 luồng: đăng nhập → thêm học sinh → xếp lớp → điểm danh cả buổi → thu tiền; chạy trên DB tạm.
- [ ] Script `npm run test:e2e` + `npm run verify` (lint + test + build).

**Nghiệm thu:** E2E xanh trên CI cục bộ; mọi bug P0 từng gặp có test hồi quy.

---

## Thứ tự & phụ thuộc

```
GĐ0 (bắt buộc trước) ──► GĐ1 (giá trị cao nhất) ──► GĐ2 ──► GĐ3
                                   └──────────────► GĐ4 (song song từ GĐ1)
```

GĐ1 cần backend thêm 2 endpoint; nếu chưa muốn sửa backend, có thể làm 1.1 bằng cách gọi `PATCH /api/attendance/:id` song song (chậm hơn nhưng vẫn nhanh hơn hiện tại gấp nhiều lần).

## Rủi ro & cách giảm

| Rủi ro | Giảm thiểu |
|---|---|
| Tách `config.js` làm vỡ 8 màn đang dùng chung | Làm ở GĐ0 khi chưa đổi hành vi; giữ re-export tạm từ `config.js`; test hiện có làm lưới an toàn |
| Router mới làm mất deep-link cũ (`#students`) | Viết redirect từ hash cũ sang route mới |
| TanStack Query làm luồng "lưu rồi tải lại" khó đoán | Chỉ áp dụng sau khi GĐ1 xong, bật từng màn, giữ nút tải lại thủ công |
| TypeScript kéo dài vô ích | Chỉ `checkJs` + JSDoc ở GĐ2; chuyển `.tsx` theo feature, không ép toàn bộ |
| Audit GĐ2.2: Vite 5/esbuild có 2 cảnh báo (1 high, 1 moderate) | Lập bước nâng build tool tương thích riêng; không `npm audit fix --force` để tránh nâng major ngoài phạm vi. Không mở dev server ra Internet |
| Sửa CSS gộp một dòng dễ tạo diff khổng lồ | Format lại CSS thành commit riêng, không đổi giá trị |

## Không làm (và vì sao)

- **Next.js/SSR**: ứng dụng một máy, không cần SEO hay render server.
- **Redux/Zustand**: dữ liệu chủ yếu là danh sách từ API; TanStack Query đủ, thêm store là thừa.
- **Đa ngôn ngữ**: giao diện chỉ tiếng Việt, i18n chỉ tăng độ phức tạp.
- **Thư viện UI**: theme hiện tại đã là bản sắc riêng, thay bằng Ant/MUI sẽ mất và phình bundle.
- **PWA/offline**: backend đã chạy cục bộ; service worker chỉ thêm phức tạp cache.

## Definition of Done

- Điểm danh và thu tiền đạt mục tiêu thời gian ở GĐ1.
- `npm run verify` sạch (lint + 43 test hiện có + ~15 test component + E2E).
- Bundle đầu vào giảm ít nhất 30% so với 77 kB gzip hiện tại, phần còn lại tải theo route.
- Không hồi quy các bug P0 đã sửa (múi giờ, PATCH điểm danh, 401).
