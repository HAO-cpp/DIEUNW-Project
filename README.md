# DIEUNW - Mạng Xã Hội Học Tập & Kết Nối Học Đường

![Node.js](https://shields.io)
![SQLite](https://shields.io)
![HTML5](https://shields.io)
![CSS3](https://shields.io)
![JavaScript](https://shields.io)

**DIEUNW** là nền tảng web kết nối học sinh, hỗ trợ tự học, thảo luận nhóm, nhắn tin riêng tư và quản lý hoạt động câu lạc bộ trong trường học.

---

## Tính năng nổi bật

* **Không gian Tự học & Học nhóm:** Phân chia tài nguyên và phòng học theo các môn học cụ thể.
* **Trò chuyện & Nhắn tin:** Hỗ trợ phòng chat công khai, nhắn tin trực tiếp và gọi điện trực tuyến.
* **Quản lý Câu lạc bộ (CLB) & Thông báo:** Duyệt yêu cầu lập CLB, phân quyền màu huy hiệu và đăng bài thông báo.
* **Hồ sơ & Thẻ điện tử (E-Card):** Quản lý bạn bè, bài viết cá nhân và E-Card thành viên.
* **Xác thực & Bảo mật:** Đăng ký và khôi phục mật khẩu qua mã OTP email, tự động phân quyền quản trị.
* **Giải trí & Video:** Tích hợp khu vực thư giãn và video học tập.

---

## Công nghệ sử dụng

* **Frontend:** HTML5, CSS3, Vanilla JavaScript (tối ưu hình ảnh định dạng `.avif`).
* **Backend:** Node.js (từ phiên bản `22.13` trở lên).
* **Cơ sở dữ liệu:** 
  * **SQLite (tích hợp sẵn):** Lưu trữ tài khoản, phiên đăng nhập, bạn bè, bài viết, tin nhắn và thông tin CLB.
  * **MockAPI:** Lưu trữ dữ liệu tài nguyên học tập và phòng chat công khai.
* **Dịch vụ Email:** EmailJS (gửi mã xác thực OTP).

---

## Hướng dẫn cài đặt và chạy dự án

### 1. Yêu cầu hệ thống
* Cài đặt **Node.js phiên bản 22.13 trở lên** (dự án sử dụng module `node:sqlite` tích hợp sẵn nên không cần cài đặt thêm thư viện ngoài qua `npm install`).

### 2. Khởi chạy trên máy cá nhân

```bash
git clone https://github.com
cd DIEUNW-Project
npm start
```

Mở trình duyệt và truy cập địa chỉ: `http://127.0.0.1:4173`

> **Lưu ý:** Ở lần chạy đầu tiên, hệ thống sẽ tự động khởi tạo tệp cơ sở dữ liệu tại `data/dieunw.sqlite`. Hãy sao lưu tệp này định kỳ để giữ lại dữ liệu người dùng và bài viết.

---

## Cấu hình biến môi trường

Khi triển khai lên môi trường thực tế hoặc thay đổi dịch vụ gửi mail, cấu hình các biến môi trường sau:

* `EMAILJS_SERVICE_ID`, `EMAILJS_TEMPLATE_ID`, `EMAILJS_PUBLIC_KEY`: Thông tin cấu hình dịch vụ gửi mã OTP qua EmailJS.
* `COOKIE_SECURE`: Đặt giá trị bằng `1` khi triển khai qua giao thức `HTTPS`.
* `NODE_ENV`: Đặt giá trị bằng `production` khi đưa ứng dụng lên môi trường chạy thật (tắt chế độ trả về mã OTP trực tiếp qua API).

---

## Kiểm thử & Phân quyền

* **Chạy kiểm thử:** Sử dụng lệnh `npm test` để chạy các kịch bản kiểm thử tự động trong thư mục `tests/`.
* **Tài khoản Quản trị viên (Admin):** Email `k18th.hao2802@nqd.edu.vn` được mặc định cấp quyền quản trị khi server khởi động. Quản trị viên có quyền thêm danh sách email của trường và xét duyệt yêu cầu tạo câu lạc bộ mới.

---

## Cấu trúc thư mục chính

* `data/`: Chứa tệp cơ sở dữ liệu `dieunw.sqlite`.
* `tests/`: Chứa các tệp mã nguồn kiểm thử tự động.
* `server.js`: Tệp khởi chạy máy chủ backend và xử lý API.
* `package.json`: Khai báo thông tin dự án và các câu lệnh thực thi (`start`, `test`).
* Các tệp giao diện và xử lý chức năng: `index.html`, `tu-hoc.html`, `hoc-nhom.html`, `tro-chuyen.html`, `messages.html`, `clubs.html`, `announcements.html`, `profile.html` cùng các tệp `.js` và `.css` tương ứng.
