#!/usr/bin/env bash
# ==============================================================================
# Cài đặt môi trường chuẩn cho Server Ubuntu 22.04/24.04 (Mô hình B: Nginx + PM2)
# Cách chạy (chỉ chạy 1 lần khi dựng server mới):
#   sudo bash deploy/scripts/setup-ubuntu-server.sh
#   (Thêm --with-mongodb nếu muốn cài luôn MongoDB 7 trên máy này)
# ==============================================================================
set -euo pipefail

WITH_MONGO=false
for arg in "$@"; do
  if [ "$arg" = "--with-mongodb" ]; then WITH_MONGO=true; fi
done

if [ "${EUID:-$(id -u)}" -ne 0 ]; then
  echo "Vui lòng chạy bằng quyền sudo: sudo bash $0"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

echo "=== 1. Cập nhật gói hệ thống & cài công cụ nền ==="
apt-get update
apt-get install -y --no-install-recommends \
  curl gnupg ca-certificates git build-essential ufw nginx certbot python3-certbot-nginx

echo "=== 2. Cài Node.js 22 LTS & PM2 (tương thích Vite 8 & Backend) ==="
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
npm install -g pm2

echo "=== 3. Cài LibreOffice & Font tiếng Việt + Ký hiệu ☑/☐ chuẩn Nghị định 30/2020 ==="
apt-get install -y --no-install-recommends \
  libreoffice-writer \
  libreoffice-common \
  fontconfig \
  fonts-dejavu \
  fonts-dejavu-core \
  fonts-liberation \
  fonts-liberation2 \
  fonts-noto-core \
  fonts-noto-ui-core

# Cài thêm font ký hiệu Symbola / Noto Symbols cho ô tích ☑/☐ (mẫu Vay vốn STEM & QĐ 50)
apt-get install -y --no-install-recommends fonts-symbola || true
apt-get install -y --no-install-recommends fonts-noto-extra || true

# Cài Times New Roman nếu repo multiverse cho phép (không bắt buộc — đã có Liberation Serif tương đương)
echo "ttf-mscorefonts-installer msttcorefonts/accepted-mscorefonts-eula select true" | debconf-set-selections || true
apt-get install -y --no-install-recommends ttf-mscorefonts-installer || echo "Bỏ qua ttf-mscorefonts-installer (dùng Liberation Serif thay thế)"

if [ -f "$PROJECT_ROOT/hotrothutuchanhchinh-be/docker/fonts-ms-compat.conf" ]; then
  cp "$PROJECT_ROOT/hotrothutuchanhchinh-be/docker/fonts-ms-compat.conf" /etc/fonts/conf.d/30-ms-compat.conf
  fc-cache -f -v >/dev/null
  echo "Đã cài fontconfig mapping 30-ms-compat.conf"
fi

if [ "$WITH_MONGO" = true ]; then
  echo "=== 4. Cài MongoDB 7 Community Server ==="
  curl -fsSL https://www.mongodb.org/static/pgp/server-7.0.asc | gpg -o /usr/share/keyrings/mongodb-server-7.0.gpg --dearmor
  CODENAME="$(. /etc/os-release && echo "${VERSION_CODENAME:-jammy}")"
  echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-7.0.gpg ] https://repo.mongodb.org/apt/ubuntu ${CODENAME}/mongodb-org/7.0 multiverse" \
    > /etc/apt/sources.list.d/mongodb-org-7.0.list
  apt-get update
  apt-get install -y mongodb-org
  systemctl enable --now mongod
else
  echo "=== 4. Bỏ qua cài MongoDB (truyền --with-mongodb nếu muốn cài cục bộ) ==="
fi

echo "=== 5. Tạo thư mục dữ liệu bền vững ngoài mã nguồn ==="
mkdir -p /var/www/tthc/data/uploads/submissions \
         /var/www/tthc/data/uploads/generated \
         /var/www/tthc/data/uploads/signatures \
         /var/www/tthc/data/uploads/attachments \
         /var/www/tthc/data/uploads/word-templates \
         /var/www/tthc/data/uploads/avatars \
         /var/www/tthc/data/uploads/signature-images \
         /var/www/tthc/data/uploads/tmp \
         /var/www/tthc/data/uploads/temp \
         /var/www/tthc/logs \
         /var/backups/tthc

echo "=== 6. Kiểm tra phiên bản đã cài ==="
node -v
npm -v
pm2 -v
nginx -v
soffice --version || true

echo ""
echo "✅ Hoàn tất dựng môi trường Ubuntu Server!"
echo "Bước tiếp theo:"
echo "  1. Tạo file .env cho BE, Admin, FE (xem .env.example ở từng thư mục)"
echo "  2. Chạy: bash deploy/scripts/deploy-update.sh"
echo "  3. Tạo Admin đầu tiên (chỉ chạy 1 lần): cd hotrothutuchanhchinh-be && npm run bootstrap:admin"
echo "  4. Copy file Nginx phù hợp (tthc-2subdomains.conf hoặc tthc-single-domain.conf) vào /etc/nginx/sites-available/tthc.conf"
