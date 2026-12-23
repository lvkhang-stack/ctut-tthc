import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import config from '../../config/index.js';

export const PUBLIC_MEDIA_CATEGORIES = new Set(['avatars', 'signature-images']);
const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]+$/;

const MIME_TO_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

export const getUploadRoot = () =>
  path.resolve(process.cwd(), config.upload?.dir || './uploads');

export const getUploadSubdir = (...segments) => path.join(getUploadRoot(), ...segments);

const sanitizeBaseName = (raw, fallback = 'file') =>
  String(raw || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 80) || fallback;

/** Lưu file mẫu .docx xuống ổ đĩa cục bộ (<UPLOAD_DIR>/word-templates). */
export const saveLocalDocxTemplate = async (buffer, originalName = 'template.docx') => {
  const dir = path.join(getUploadRoot(), 'word-templates');
  await fs.promises.mkdir(dir, { recursive: true });

  const safeBase = sanitizeBaseName(path.parse(originalName).name, 'template');
  const suffix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const fileName = `${safeBase}-${suffix}.docx`;
  const fullPath = path.join(dir, fileName);

  await fs.promises.writeFile(fullPath, buffer);
  return {
    filePath: fullPath.replace(/\\/g, '/'),
    publicId: `local:word-templates/${fileName}`,
  };
};

const resolveImageExtension = (mimeType, originalName) => {
  const fromMime = MIME_TO_EXT[String(mimeType || '').toLowerCase()];
  if (fromMime) return fromMime;
  const fromName = path.extname(String(originalName || '')).toLowerCase();
  if (ALLOWED_IMAGE_EXTS.has(fromName)) return fromName;
  return '.png';
};

/** Lưu ảnh đại diện / ảnh chữ ký xuống ổ đĩa cục bộ và trả URL tương đối `/api/v1/media/...`. */
export const saveLocalPublicMedia = async (
  buffer,
  { category, prefix = 'media', mimeType = '', originalName = '' },
) => {
  if (!PUBLIC_MEDIA_CATEGORIES.has(category)) {
    throw new Error(`Danh mục media không hợp lệ: ${category}`);
  }

  const dir = path.join(getUploadRoot(), category);
  await fs.promises.mkdir(dir, { recursive: true });

  const safePrefix = sanitizeBaseName(prefix, 'media');
  const ext = resolveImageExtension(mimeType, originalName);
  const fileName = `${safePrefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  const fullPath = path.join(dir, fileName);

  await fs.promises.writeFile(fullPath, buffer);
  return {
    url: `/api/v1/media/${category}/${fileName}`,
    publicId: `local:${category}/${fileName}`,
    filePath: fullPath.replace(/\\/g, '/'),
  };
};

/** Chuyển `/api/v1/media/<category>/<filename>` thành đường dẫn file hợp lệ trên đĩa (chống path traversal). */
export const resolveLocalMediaPath = (urlOrPath) => {
  const raw = String(urlOrPath || '').trim().split('?')[0];
  if (!raw) return null;

  const match = raw.match(/(?:^|\/)api\/v1\/media\/([a-z0-9-]+)\/([^/]+)$/i);
  if (!match) return null;

  const [, category, rawName] = match;
  if (!PUBLIC_MEDIA_CATEGORIES.has(category)) return null;

  let fileName;
  try {
    fileName = decodeURIComponent(rawName);
  } catch {
    return null;
  }
  if (
    !SAFE_FILENAME_RE.test(fileName) ||
    fileName.startsWith('.') ||
    fileName.includes('..') ||
    fileName.includes('/') ||
    fileName.includes('\\')
  ) {
    return null;
  }

  const categoryRoot = path.resolve(getUploadRoot(), category);
  const resolved = path.resolve(categoryRoot, fileName);
  if (!resolved.startsWith(`${categoryRoot}${path.sep}`)) return null;
  return resolved;
};

/** Xoá file media cục bộ theo publicId dạng `local:<category>/<filename>`. */
export const deleteLocalPublicMedia = async (publicId) => {
  const raw = String(publicId || '').trim();
  if (!raw.startsWith('local:')) return false;

  const rel = raw.slice('local:'.length);
  const parts = rel.split('/');
  if (parts.length !== 2) return false;
  const [category, fileName] = parts;
  if (!PUBLIC_MEDIA_CATEGORIES.has(category) || !SAFE_FILENAME_RE.test(fileName)) {
    return false;
  }

  const categoryRoot = path.resolve(getUploadRoot(), category);
  const resolved = path.resolve(categoryRoot, fileName);
  if (!resolved.startsWith(`${categoryRoot}${path.sep}`)) return false;

  try {
    await fs.promises.unlink(resolved);
    return true;
  } catch {
    return false;
  }
};
