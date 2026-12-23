# Hướng dẫn Triển khai Thực tế — Server Linux (Nginx + PM2, Không Docker)

Hệ thống **PM_TTHC2** (Hỗ trợ Thủ tục Hành chính & Ký số — Phòng CTCT-QLSV-KN, Trường ĐH Kỹ thuật - Công nghệ Cần Thơ) được chuẩn hóa triển khai trực tiếp trên **Server Linux (Ubuntu 22.04 / 24.04 LTS)** theo **Mô hình B: Nginx + PM2 + MongoDB + LibreOffice**.

```text
Người dùng / Cán bộ / Đơn vị ngoài quét mã QR (HTTPS 443)
        │
     [Nginx]  (SSL + Security Headers + Gzip + timeout 360s cho SmartCA 5 phút)
     ├── / và /verify/:token          → Static: hotrothutuchanhchinh-fe/dist (Cổng SV + Trang QR công khai)
     ├── /admin/ hoặc admin-tthc.*    → Static: hotrothutuchanhchinh-admin/dist (Cổng Quản trị & Cán bộ)
     └── /api/                        → proxy_pass http://127.0.0.1:5000 (PM2: tthc-backend)
                                                │
                                  ┌─────────────┼─────────────┐
                                  ▼             ▼             ▼
                             [MongoDB]    [LibreOffice]  [VNPT SmartCA]
                           (Dữ liệu +     (DOCX→PDF +    (PAdES sp769 +
                            Sổ số VB)      Font NĐ 30)    Ký lô 1 lệnh)
```

---

## 1. Yêu cầu Server & Thông tin cần chuẩn bị trước

### Cấu hình máy chủ tối thiểu
- **OS:** Ubuntu 22.04 LTS hoặc 24.04 LTS (64-bit)
- **CPU / RAM / Disk:** Tối thiểu 2 vCPU, 4 GB RAM (để LibreOffice chuyển PDF mượt), 50 GB SSD (lưu hồ sơ PDF ký số và bản backup 14 ngày).
- **Firewall:** Mở inbound `80/443` (Nginx); mở outbound `443` tới `gwsca.vnpt.vn` / `rmgateway.vnptit.vn` (VNPT SmartCA), Google OAuth và máy chủ Email (SMTP/Brevo).

### Bảng biến môi trường bắt buộc trong `hotrothutuchanhchinh-be/.env`
| Nhóm | Biến môi trường | Ghi chú |
|---|---|---|
| **DB** | `MONGO_URI` | MongoDB cục bộ có xác thực (VD: `mongodb://tthc_user:...@127.0.0.1:27017/tthc_db?authSource=tthc_db`) |
| **JWT** | `JWT_SECRET`, `JWT_REFRESH_SECRET` | Tối thiểu 32 ký tự ngẫu nhiên, **2 chuỗi khác nhau** |
| **Domain & QR** | `CLIENT_URL`, `ADMIN_PORTAL_URL`, `STUDENT_PORTAL_URL` | **Quan trọng:** `STUDENT_PORTAL_URL` được nhúng trực tiếp vào **Mã QR** trên PDF (`/verify/<token>`). Phải điền đúng domain HTTPS thật trước khi ký ban hành! |
| **Lưu tệp** | `STORAGE_MODE=local`, `UPLOAD_DIR=/var/www/tthc/data/uploads` | Đặt ngoài thư mục mã nguồn để cập nhật code không mất hồ sơ PDF đã ký |
| **VNPT SmartCA** | `SMARTCA_API_BASE`, `SMARTCA_CLIENT_ID`, `SMARTCA_CLIENT_SECRET`, `SMARTCA_MOBILE_CODE`, `ALLOW_MOCK_SIGNATURES=false`, `SMARTCA_SIGN_POLL_TIMEOUT_MS=300000` | Thông số đối tác `sp769` thật; khóa ký giả lập (`false`) |
| **Email** | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` *(hoặc `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`)* | Phục vụ quên mật khẩu và thông báo tiến độ / từ chối hồ sơ |
| **Google OAuth** | `GOOGLE_CLIENT_ID` (BE) & `VITE_GOOGLE_CLIENT_ID` (FE/Admin) | Khai báo Authorized JavaScript Origins là domain HTTPS thật trên Google Cloud Console |
| **Admin đầu tiên** | `BOOTSTRAP_ADMIN_EMAIL=admintthc@ctuet.edu.vn`, `BOOTSTRAP_ADMIN_PASSWORD` (>= 10 ký tự) | Chỉ dùng 1 lần cho lệnh `npm run bootstrap:admin` |

---

## 2. Đóng gói mã nguồn từ máy Windows local lên Server

Trên máy Windows (tại thư mục `source/`), chạy 1 lệnh để tạo gói nén sạch (tự động loại bỏ `node_modules`, `.env` local, `.local-mongo-data`, `temp/` để không lộ bí mật và nhẹ chỉ vài MB):

```powershell
node deploy/scripts/pack-for-server.mjs
```

File đầu ra nằm ở `release/pm_tthc2_server_YYYYMMDD.tar.gz`. Gửi file này lên máy chủ Ubuntu bằng `scp`:

```powershell
scp release/pm_tthc2_server_*.tar.gz ubuntu@IP_SERVER:/tmp/pm_tthc2.tar.gz
```

---

## 3. Quy trình cài đặt trên Server Ubuntu (từng bước)

### Bước 1: Giải nén vào `/var/www/tthc` & cài đặt môi trường nền (chạy 1 lần)
```bash
sudo mkdir -p /var/www/tthc
sudo chown -R $USER:$USER /var/www/tthc
tar -xzf /tmp/pm_tthc2.tar.gz -C /var/www/tthc

cd /var/www/tthc
# Cài Node 22 LTS, PM2, Nginx, LibreOffice, font Times New Roman + DejaVu/Symbola (ô tích ☑/☐):
# (Thêm --with-mongodb nếu muốn cài luôn MongoDB 7 trên chính máy chủ này)
sudo bash deploy/scripts/setup-ubuntu-server.sh --with-mongodb
```

### Bước 2: Tạo file `.env` chuẩn Production
```bash
# 1. Backend
cp hotrothutuchanhchinh-be/.env.example hotrothutuchanhchinh-be/.env
# Sinh 2 khóa JWT ngẫu nhiên:
node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(48).toString('hex'))"
node -e "console.log('JWT_REFRESH_SECRET=' + require('crypto').randomBytes(48).toString('hex'))"
nano hotrothutuchanhchinh-be/.env

# 2. Student Portal (đặt VITE_SHOW_PRIVACY_LINK=true khi chạy chính thức)
cp hotrothutuchanhchinh-fe/.env.example hotrothutuchanhchinh-fe/.env
nano hotrothutuchanhchinh-fe/.env

# 3. Admin Portal (nếu chạy chung 1 domain tại /admin thì đổi VITE_BASE_PATH=/admin/)
cp hotrothutuchanhchinh-admin/.env.example hotrothutuchanhchinh-admin/.env
nano hotrothutuchanhchinh-admin/.env
```

### Bước 3: Build & Khởi chạy ứng dụng
```bash
cd /var/www/tthc
bash deploy/scripts/deploy-update.sh
```
Script `deploy-update.sh` tự động thực hiện toàn bộ:
1. Cài dependency production cho Backend (`npm ci --omit=dev`).
2. Chạy kiểm tra an toàn môi trường & kết nối DB (`npm run check:prod -- --strict --check-db`).
3. Đồng bộ các mẫu `.docx` chuẩn vào `$UPLOAD_DIR/word-templates/` (không ghi đè file đã chỉnh).
4. Build Cổng Sinh viên (`hotrothutuchanhchinh-fe/dist`) và Cổng Quản trị (`hotrothutuchanhchinh-admin/dist`).
5. Khởi chạy Backend qua PM2 (`tthc-backend`, 1 instance fork mode) và kiểm tra `/api/v1/health`.

Sau khi Backend chạy lần đầu, hệ thống tự động đồng bộ **20 đơn vị chính thức của CTUT** (8 Phòng, 4 Trung tâm, 8 Khoa). Tiếp theo tạo tài khoản Admin đầu tiên *(chỉ chạy 1 lần trên DB mới, KHÔNG chạy `npm run seed`)*:

```bash
cd /var/www/tthc/hotrothutuchanhchinh-be
npm run bootstrap:admin

# Bật PM2 tự khởi động cùng Linux sau mỗi lần reboot server:
pm2 startup
pm2 install pm2-logrotate
```

### Bước 4: Cấu hình Nginx & Chứng chỉ HTTPS
Chọn **1 trong 2** mẫu tùy tên miền trường cấp:
- **2 subdomain (khuyên dùng):** `tthc.ctuet.edu.vn` & `admin-tthc.ctuet.edu.vn`
  ```bash
  sudo cp /var/www/tthc/deploy/nginx/tthc-2subdomains.conf /etc/nginx/sites-available/tthc.conf
  ```
- **1 domain duy nhất:** `tthc.ctuet.edu.vn` & `tthc.ctuet.edu.vn/admin` *(nhớ đặt `VITE_BASE_PATH=/admin/` trong `.env` Admin trước khi build)*
  ```bash
  sudo cp /var/www/tthc/deploy/nginx/tthc-single-domain.conf /etc/nginx/sites-available/tthc.conf
  ```

Chỉnh đúng tên miền trong `/etc/nginx/sites-available/tthc.conf`, kích hoạt và gắn SSL:
```bash
sudo ln -sf /etc/nginx/sites-available/tthc.conf /etc/nginx/sites-enabled/tthc.conf
sudo nginx -t && sudo systemctl reload nginx

# Cấp SSL Let's Encrypt:
sudo certbot --nginx -d tthc.ctuet.edu.vn -d admin-tthc.ctuet.edu.vn
```

### Bước 5: Lập lịch sao lưu hằng ngày (MongoDB + thư mục `uploads/`)
```bash
chmod +x /var/www/tthc/deploy/scripts/backup-mongodb.sh
crontab -e
# Sao lưu lúc 02:00 sáng mỗi ngày, giữ 14 ngày gần nhất:
0 2 * * * MONGO_URI="mongodb://tthc_user:MAT_KHAU@127.0.0.1:27017/tthc_db?authSource=tthc_db" UPLOADS_DIR="/var/www/tthc/data/uploads" /var/www/tthc/deploy/scripts/backup-mongodb.sh >> /var/log/tthc-backup.log 2>&1
```

---

## 4. Checklist nghiệm thu trước khi mở cho Sinh viên

1. **Trạng thái hệ thống:** Đăng nhập Admin (`admintthc@ctuet.edu.vn`) → **Cài đặt hệ thống** → toàn bộ thẻ *Cơ sở dữ liệu*, *Lưu trữ tệp*, *Email*, *VNPT SmartCA (live)*, *LibreOffice* báo **OK**.
2. **Kiểm tra chuyển PDF trên LibreOffice Linux:** Mở thử và bấm **Xem trước PDF** đủ **5 mẫu** (*STEM Phụ lục 1*, *STEM Phụ lục 2*, *QĐ 50/2026*, *NVQS*, *NVQS trễ hạn*) — xác nhận font Times New Roman đẹp, ô tích `☑ / ☐` sắc nét, không bị tràn trang.
3. **Thiết lập 4 tài khoản thật & Chữ ký số:**
   - Tạo đủ 3 tài khoản cán bộ thật (`nvkiet@ctuet.edu.vn`, `nchieu@ctuet.edu.vn`, `ntychi@ctuet.edu.vn`), gắn CCCD SmartCA & ảnh chữ ký nền trong suốt `.png` cho Trưởng phòng và Phó Hiệu trưởng.
   - Kiểm tra cấu hình **Mã VB (`Z`)**, **Hiệu lực (60 ngày)** ở *Mẫu Word gốc* và **Quy trình 3 bước (SLA 1 / 1 / 2 ngày)** ở *Quản lý quy trình*.
4. **Nghiệm thu ký số 2 bước + Số văn bản + Mã QR:**
   - Thử 1 hồ sơ chạy đủ: SV nộp → Chuyên viên duyệt → Trưởng phòng ký nháy VNPT SmartCA → Phó Hiệu trưởng ký số chính thức VNPT SmartCA.
   - Kiểm tra PDF kết quả: có khung **`Số: 1.202x – Z` + Mã QR** ở góc dưới trái; quét QR trên điện thoại mở được trang `/verify/<token>` không cần đăng nhập và tải được bản PDF gốc; đưa file PDF lên **`https://neac.gov.vn`** xác nhận cả 2 chữ ký số đều **"Hợp lệ — Tài liệu không bị thay đổi"**.
5. **Cập nhật phiên bản về sau:** Giải nén bản mới vào `/var/www/tthc` và chạy duy nhất `bash /var/www/tthc/deploy/scripts/deploy-update.sh`.
