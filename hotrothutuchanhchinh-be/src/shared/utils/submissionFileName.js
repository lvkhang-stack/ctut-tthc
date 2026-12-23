const removeVietnameseDiacritics = (value = '') =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');

const toSafeToken = (value = '', maxLen = 40) => {
  const ascii = removeVietnameseDiacritics(value)
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');
  return ascii.slice(0, maxLen).replace(/_+$/g, '');
};

const toTitleCaseToken = (value = '', maxLen = 40) => {
  const words = removeVietnameseDiacritics(value)
    .trim()
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
  return words.join('_').slice(0, maxLen).replace(/_+$/g, '');
};

export const shortenFormSlug = (formName = '') => {
  const raw = removeVietnameseDiacritics(formName).toLowerCase();
  if (!raw.trim()) return 'Ho_So';

  if (raw.includes('50/2026') || raw.includes('tinh trang hoc tap')) {
    return 'Xac_nhan_hoc_tap_QD50';
  }
  if ((raw.includes('nghia vu quan su') || raw.includes('nvqs')) && (raw.includes('tre han') || raw.includes('gia han'))) {
    return 'NVQS_Tre_han';
  }
  if (raw.includes('nghia vu quan su') || raw.includes('nvqs')) {
    return 'Xac_nhan_NVQS';
  }
  if (raw.includes('stem') && (raw.includes('phu luc 1') || raw.includes('lan dau'))) {
    return 'Vay_von_STEM_PL1';
  }
  if (raw.includes('stem') && (raw.includes('phu luc 2') || raw.includes('tu nam'))) {
    return 'Vay_von_STEM_PL2';
  }
  if (raw.includes('vay von')) {
    return 'Xac_nhan_vay_von';
  }
  return toSafeToken(formName, 36) || 'Ho_So';
};

/**
 * Đặt tên file PDF hồ sơ theo cấu trúc chuẩn dễ tra cứu & tương thích mọi hệ điều hành:
 * `{MSSV}_{Ho_Ten_SV}_{Loai_Don}_{MaHoSo}.pdf`
 * VD: `CNDD26110045_Cao_Quoc_Thinh_Xac_nhan_hoc_tap_QD50_3A4475.pdf`
 */
export const buildStructuredSubmissionFileName = ({
  studentCode = '',
  studentName = '',
  formName = '',
  submissionCode = '',
  ext = 'pdf',
} = {}) => {
  const mssv = toSafeToken(studentCode, 24).toUpperCase();
  const hoTen = toTitleCaseToken(studentName, 36);
  const formSlug = shortenFormSlug(formName);
  const code = toSafeToken(submissionCode, 12).toUpperCase();
  const safeExt = toSafeToken(ext, 8).toLowerCase() || 'pdf';

  const parts = [mssv, hoTen, formSlug, code].filter(Boolean);
  const base = parts.length ? parts.join('_') : 'Ho_So';
  return `${base}.${safeExt}`;
};

const pad2 = (n) => String(n).padStart(2, '0');

const formatTimestampVN = (dateInput = new Date()) => {
  const d = new Date(dateInput);
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  // Dùng múi giờ Việt Nam (UTC+7) ổn định trên cả server Linux UTC lẫn Windows local
  const vn = new Date(valid.getTime() + 7 * 60 * 60 * 1000);
  const y = vn.getUTCFullYear();
  const m = pad2(vn.getUTCMonth() + 1);
  const day = pad2(vn.getUTCDate());
  const hh = pad2(vn.getUTCHours());
  const mm = pad2(vn.getUTCMinutes());
  const ss = pad2(vn.getUTCSeconds());
  return `${y}${m}${day}_${hh}${mm}${ss}`;
};

/**
 * Đặt tên file ZIP tải đồng loạt theo cấu trúc chuẩn:
 * `Lo_Ky_So_{Loai_Don}_{YYYYMMDD}_{HHmmss}_{N}HS.zip`
 */
export const buildBatchZipFileName = ({
  prefix = 'Lo_Ky_So',
  formName = '',
  count = 0,
  timestamp = new Date(),
} = {}) => {
  const safePrefix = toSafeToken(prefix, 24) || 'Lo_Ky_So';
  const formSlug = formName ? shortenFormSlug(formName) : '';
  const ts = formatTimestampVN(timestamp);
  const countTag = `${Math.max(1, Number(count) || 1)}HS`;
  return [safePrefix, formSlug, ts, countTag].filter(Boolean).join('_') + '.zip';
};
