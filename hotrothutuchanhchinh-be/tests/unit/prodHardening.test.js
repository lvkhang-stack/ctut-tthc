import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { authIdentityKey } from '../../src/shared/middlewares/rateLimiter.js';
import { cleanupStaleTempFiles } from '../../src/shared/storage/tempCleanup.service.js';
import { getUploadRoot, getUploadSubdir } from '../../src/shared/storage/localMediaStorage.js';

describe('Production hardening — rate-limit NAT, temp cleanup & UPLOAD_DIR', () => {
  test('authIdentityKey tách bucket cho 2 sinh viên dùng chung 1 IP NAT trường', () => {
    const keyGen = authIdentityKey('login');
    const k1 = keyGen({ ip: '113.161.50.10', body: { email: ' SV1@student.ctuet.edu.vn ' } });
    const k2 = keyGen({ ip: '113.161.50.10', body: { email: 'sv2@student.ctuet.edu.vn' } });
    const k1Dup = keyGen({ ip: '113.161.50.10', body: { email: 'sv1@student.ctuet.edu.vn' } });

    expect(k1).not.toBe(k2);
    expect(k1).toBe(k1Dup);
    expect(k1).toBe('login:113.161.50.10:sv1@student.ctuet.edu.vn');
  });

  test('getUploadSubdir luôn nằm bên trong getUploadRoot()', () => {
    const root = getUploadRoot();
    const genDir = getUploadSubdir('generated');
    expect(genDir.startsWith(root)).toBe(true);
    expect(path.basename(genDir)).toBe('generated');
  });

  test('cleanupStaleTempFiles chỉ xóa file/thư mục quá hạn, giữ nguyên file mới và thư mục preview-cache', async () => {
    const sandboxDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tthc-temp-clean-'));
    try {
      const oldFile = path.join(sandboxDir, 'orphan.docx');
      const freshFile = path.join(sandboxDir, 'active.docx');
      const oldSubDir = path.join(sandboxDir, 'bulk_issue_old');
      const previewCacheDir = path.join(sandboxDir, 'preview-cache');
      const oldCachedPdf = path.join(previewCacheDir, 'stale.pdf');

      await fs.mkdir(oldSubDir, { recursive: true });
      await fs.mkdir(previewCacheDir, { recursive: true });
      await fs.writeFile(oldFile, 'old');
      await fs.writeFile(freshFile, 'fresh');
      await fs.writeFile(path.join(oldSubDir, 'a.docx'), 'old-in-dir');
      await fs.writeFile(oldCachedPdf, 'stale-pdf');

      const oldTime = new Date(Date.now() - 10 * 60 * 60 * 1000); // 10 giờ trước
      await fs.utimes(oldFile, oldTime, oldTime);
      await fs.utimes(oldSubDir, oldTime, oldTime);
      await fs.utimes(oldCachedPdf, oldTime, oldTime);

      const res = await cleanupStaleTempFiles({
        maxAgeMs: 6 * 60 * 60 * 1000,
        dirs: [sandboxDir],
      });

      expect(res.removed).toBe(3);

      const exists = async (p) =>
        fs
          .access(p)
          .then(() => true)
          .catch(() => false);

      expect(await exists(oldFile)).toBe(false);
      expect(await exists(oldSubDir)).toBe(false);
      expect(await exists(oldCachedPdf)).toBe(false);
      expect(await exists(freshFile)).toBe(true);
      expect(await exists(previewCacheDir)).toBe(true);
    } finally {
      await fs.rm(sandboxDir, { recursive: true, force: true });
    }
  });
});
