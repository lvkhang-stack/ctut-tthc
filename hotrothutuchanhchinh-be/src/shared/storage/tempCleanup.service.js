import fs from 'fs/promises';
import path from 'path';
import { getUploadSubdir } from './localMediaStorage.js';

const DEFAULT_MAX_AGE_MS = 6 * 60 * 60 * 1000; // 6 giờ
const DEFAULT_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 giờ

const pruneDirectory = async (dirPath, cutoffMs) => {
  let removed = 0;
  let entries;
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch {
    return 0;
  }

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    try {
      const stat = await fs.stat(fullPath);
      if (entry.isDirectory()) {
        // Thư mục con preview-cache giữ lại thư mục gốc, chỉ dọn file quá hạn bên trong
        if (entry.name === 'preview-cache') {
          removed += await pruneDirectory(fullPath, cutoffMs);
          continue;
        }
        if (stat.mtimeMs < cutoffMs) {
          await fs.rm(fullPath, { recursive: true, force: true });
          removed += 1;
        } else {
          removed += await pruneDirectory(fullPath, cutoffMs);
        }
      } else if (stat.mtimeMs < cutoffMs) {
        await fs.unlink(fullPath);
        removed += 1;
      }
    } catch {
      // Bỏ qua file đang được tiến trình khác sử dụng hoặc vừa bị xóa
    }
  }
  return removed;
};

/**
 * Dọn các tệp/thư mục tạm cũ hơn `maxAgeMs` trong `UPLOAD_DIR/temp`, `UPLOAD_DIR/tmp` và `<cwd>/temp`.
 * Tuyệt đối không chạm vào các thư mục dữ liệu bền vững (submissions, generated, signatures, attachments...).
 */
export const cleanupStaleTempFiles = async ({
  maxAgeMs = DEFAULT_MAX_AGE_MS,
  dirs = null,
} = {}) => {
  const cutoffMs = Date.now() - Math.max(1000, Number(maxAgeMs) || DEFAULT_MAX_AGE_MS);
  const targetDirs = dirs || [
    getUploadSubdir('temp'),
    getUploadSubdir('tmp'),
    path.resolve(process.cwd(), 'temp'),
  ];
  const uniqueDirs = [...new Set(targetDirs.map((d) => path.resolve(d)))];

  let totalRemoved = 0;
  for (const dir of uniqueDirs) {
    totalRemoved += await pruneDirectory(dir, cutoffMs);
  }
  return { removed: totalRemoved, dirsScanned: uniqueDirs.length };
};

let cleanupTimer = null;
let initialTimer = null;

export const startTempCleanupScheduler = ({
  maxAgeMs = DEFAULT_MAX_AGE_MS,
  intervalMs = DEFAULT_INTERVAL_MS,
} = {}) => {
  if (cleanupTimer) return;

  const runOnce = async () => {
    try {
      const { removed } = await cleanupStaleTempFiles({ maxAgeMs });
      if (removed > 0) {
        console.log(`[TempCleanup] Đã dọn ${removed} tệp/thư mục tạm quá hạn.`);
      }
    } catch (err) {
      console.warn('[TempCleanup] Lỗi khi dọn tệp tạm:', err?.message || err);
    }
  };

  initialTimer = setTimeout(() => void runOnce(), 30_000);
  initialTimer.unref();

  cleanupTimer = setInterval(() => void runOnce(), intervalMs);
  cleanupTimer.unref();
};
