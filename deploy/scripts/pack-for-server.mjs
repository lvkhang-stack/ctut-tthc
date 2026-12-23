#!/usr/bin/env node
/**
 * Đóng gói mã nguồn sạch để đưa lên Server Linux (Ubuntu + Nginx + PM2).
 * Tự động loại bỏ node_modules, .env local, dữ liệu MongoDB local, temp/tmp, .git, dist cũ.
 *
 * Cách chạy từ thư mục gốc source/:
 *   node deploy/scripts/pack-for-server.mjs
 */
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const RELEASE_DIR = path.join(PROJECT_ROOT, 'release');

const now = new Date();
const pad2 = (n) => String(n).padStart(2, '0');
const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}_${pad2(now.getHours())}${pad2(now.getMinutes())}`;
const outRel = `release/pm_tthc2_server_${stamp}.tar.gz`;
const outFile = path.join(PROJECT_ROOT, outRel);

const INCLUDE_ENTRIES = [
  'deploy',
  'DEPLOY_GUIDE.md',
  'hotrothutuchanhchinh-be',
  'hotrothutuchanhchinh-admin',
  'hotrothutuchanhchinh-fe',
];

const EXCLUDE_PATTERNS = [
  '**/node_modules',
  'node_modules',
  '**/.git',
  '.git',
  '**/.env',
  '**/.env.local',
  '**/.env.production',
  '**/.local-mongo-data',
  '**/dist',
  '**/temp',
  '**/tmp',
  '**/coverage',
  '**/logs',
  'hotrothutuchanhchinh-be/uploads/submissions/*',
  'hotrothutuchanhchinh-be/uploads/signatures/*',
  'hotrothutuchanhchinh-be/uploads/generated/*',
  'hotrothutuchanhchinh-be/uploads/attachments/*',
  'hotrothutuchanhchinh-be/uploads/avatars/*',
  'hotrothutuchanhchinh-be/uploads/signature-images/*',
  'hotrothutuchanhchinh-be/uploads/temp/*',
  'hotrothutuchanhchinh-be/uploads/tmp/*',
];

fs.mkdirSync(RELEASE_DIR, { recursive: true });

for (const entry of INCLUDE_ENTRIES) {
  if (!fs.existsSync(path.join(PROJECT_ROOT, entry))) {
    console.error(`❌ Thiếu thư mục/tệp bắt buộc: ${entry}`);
    process.exit(1);
  }
}

const tarArgs = ['-czf', outRel];
for (const pat of EXCLUDE_PATTERNS) {
  tarArgs.push('--exclude', pat);
}
tarArgs.push(...INCLUDE_ENTRIES);

console.log('Đang đóng gói bản triển khai server (loại bỏ node_modules, .env local, dữ liệu test)...');
execFileSync('tar', tarArgs, { cwd: PROJECT_ROOT, stdio: 'inherit' });

const stat = fs.statSync(outFile);
const mb = (stat.size / (1024 * 1024)).toFixed(2);
console.log('');
console.log(`✅ Đã tạo gói triển khai: ${outFile} (${mb} MB)`);
console.log('Các tệp mẫu .docx trong hotrothutuchanhchinh-be/uploads/word-templates/ đã được đóng gói kèm.');
console.log('Lệnh tải lên server Ubuntu:');
console.log(`  scp "${outFile}" ubuntu@<IP_SERVER>:/tmp/pm_tthc2.tar.gz`);
