#!/usr/bin/env bash
# ==============================================================================
# Script triển khai / cập nhật ứng dụng trên Server Linux (Mô hình B: Nginx + PM2)
# Cách chạy từ thư mục gốc /var/www/tthc:
#   bash deploy/scripts/deploy-update.sh
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$PROJECT_ROOT"

echo "=== 1. Cài đặt & kiểm tra Backend ==="
cd "$PROJECT_ROOT/hotrothutuchanhchinh-be"
if [ ! -f ".env" ]; then
  echo "❌ Thiếu hotrothutuchanhchinh-be/.env — hãy copy từ .env.example và điền thông tin thật."
  exit 1
fi
npm ci --omit=dev
npm run check:prod -- --strict --check-db

# Đồng bộ các file mẫu Word gốc vào thư mục UPLOAD_DIR bền vững (không ghi đè file đã chỉnh trên server)
UPLOAD_DIR_CFG="$(grep -E '^UPLOAD_DIR=' .env | tail -n 1 | cut -d= -f2- | tr -d '\r' || true)"
if [ -n "$UPLOAD_DIR_CFG" ] && [ -d "$PROJECT_ROOT/hotrothutuchanhchinh-be/uploads/word-templates" ]; then
  mkdir -p "$UPLOAD_DIR_CFG/word-templates"
  cp -n "$PROJECT_ROOT/hotrothutuchanhchinh-be/uploads/word-templates/"*.docx "$UPLOAD_DIR_CFG/word-templates/" 2>/dev/null || true
fi

echo "=== 2. Build Cổng Sinh viên (Student Portal) ==="
cd "$PROJECT_ROOT/hotrothutuchanhchinh-fe"
if [ ! -f ".env" ]; then
  echo "VITE_API_BASE_URL=/api/v1" > .env
fi
npm ci
npm run build

echo "=== 3. Build Cổng Quản trị (Admin Portal) ==="
cd "$PROJECT_ROOT/hotrothutuchanhchinh-admin"
if [ ! -f ".env" ]; then
  printf "VITE_API_BASE_URL=/api/v1\nVITE_BASE_PATH=/\nVITE_APP_NAME=PM_TTHC2\n" > .env
fi
npm ci
npm run build

echo "=== 4. Khởi động / Reload Backend qua PM2 ==="
cd "$PROJECT_ROOT"
pm2 startOrReload deploy/ecosystem.config.cjs --update-env
pm2 save

echo "=== 5. Kiểm tra sức khỏe Backend ==="
sleep 2
curl -fsS http://127.0.0.1:5000/api/v1/health
echo ""
echo "✅ Triển khai hoàn tất! Kiểm tra Nginx nếu vừa đổi file cấu hình: sudo nginx -t && sudo systemctl reload nginx"
