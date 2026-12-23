#!/usr/bin/env bash
# ==============================================================================
# Sao lưu hằng ngày MongoDB + thư mục uploads (giữ 14 ngày gần nhất)
# Cài cron (chạy 02:00 mỗi sáng):
#   0 2 * * * /var/www/tthc/deploy/scripts/backup-mongodb.sh >> /var/log/tthc-backup.log 2>&1
# ==============================================================================
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/tthc}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date +%Y%m%d_%H%M%S)"
MONGO_URI="${MONGO_URI:-mongodb://127.0.0.1:27017/tthc_db}"
UPLOADS_DIR="${UPLOADS_DIR:-/var/www/tthc/data/uploads}"

mkdir -p "$BACKUP_DIR"

echo "[$(date -Iseconds)] Bắt đầu sao lưu MongoDB..."
if command -v mongodump >/dev/null 2>&1; then
  mongodump --uri="$MONGO_URI" --archive="$BACKUP_DIR/mongo_${STAMP}.archive.gz" --gzip
else
  echo "ERROR: Không tìm thấy mongodump. Cài mongodb-database-tools hoặc dùng docker compose exec mongodb mongodump."
  exit 1
fi

if [ -d "$UPLOADS_DIR" ]; then
  echo "[$(date -Iseconds)] Đang nén thư mục uploads (bỏ qua temp/tmp)..."
  tar --exclude='*/temp' --exclude='*/tmp' -czf "$BACKUP_DIR/uploads_${STAMP}.tar.gz" -C "$(dirname "$UPLOADS_DIR")" "$(basename "$UPLOADS_DIR")"
fi

echo "[$(date -Iseconds)] Dọn bản sao lưu cũ hơn ${RETENTION_DAYS} ngày..."
find "$BACKUP_DIR" -type f -mtime +"$RETENTION_DAYS" -delete

echo "[$(date -Iseconds)] Sao lưu hoàn tất tại $BACKUP_DIR"
