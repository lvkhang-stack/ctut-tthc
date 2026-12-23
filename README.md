# ctut-tthc

Hệ thống Hỗ trợ Thủ tục Hành chính & Ký số — Phòng Công tác chính trị - Quản lý sinh viên - Khởi nghiệp, Trường Đại học Kỹ thuật - Công nghệ Cần Thơ (CTUT).

## Cấu trúc mã nguồn

- `hotrothutuchanhchinh-be/` — Backend API (Node.js 22, Express, MongoDB, LibreOffice DOCX → PDF, VNPT SmartCA PAdES, Cấp số văn bản `X.Y – Z` & Xác thực QR công khai `/verify/:token`)
- `hotrothutuchanhchinh-admin/` — Cổng Quản trị & Cán bộ (React, TypeScript, Ant Design, Vite)
- `hotrothutuchanhchinh-fe/` — Cổng Dịch vụ Sinh viên & Trang xác thực QR công khai (React, Vite)
- `deploy/` — Script cài đặt Ubuntu Server (`setup-ubuntu-server.sh`), cập nhật 1 lệnh (`deploy-update.sh`), sao lưu hằng ngày (`backup-mongodb.sh`), cấu hình PM2 & Nginx
- `DEPLOY_GUIDE.md` — Hướng dẫn triển khai chi tiết trên Server Ubuntu (Mô hình B: Nginx + PM2 + MongoDB + LibreOffice, không Docker)

## Triển khai nhanh trên Server Ubuntu

```bash
sudo mkdir -p /var/www/tthc
sudo chown -R $USER:$USER /var/www/tthc
git clone https://github.com/lvkhang-stack/ctut-tthc.git /var/www/tthc

cd /var/www/tthc
sudo bash deploy/scripts/setup-ubuntu-server.sh --with-mongodb
# Tạo 3 file .env từ .env.example (xem DEPLOY_GUIDE.md)
bash deploy/scripts/deploy-update.sh
```

Cập nhật phiên bản mới về sau:

```bash
cd /var/www/tthc && git pull && bash deploy/scripts/deploy-update.sh
```
