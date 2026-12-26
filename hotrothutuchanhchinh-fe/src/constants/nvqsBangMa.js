/**
 * Bãng mã ngành / thời gian đào tạo (theo file Bãng mã.xlsx)
 * Dùng autofill đơn tạm hoãn NVQS.
 */

const norm = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '');

/** Ngành → trình độ (Cử nhân | Kỹ sư) */
export const NGANH_TRINH_DO = [
  { maNganh: '7380101', tenNganh: 'Luật', trinhDo: 'Cử nhân' },
  { maNganh: '7340101', tenNganh: 'Quản trị kinh doanh', trinhDo: 'Cử nhân' },
  { maNganh: '7340301', tenNganh: 'Kế toán', trinhDo: 'Cử nhân' },
  { maNganh: '7340201', tenNganh: 'Tài chính - Ngân hàng', trinhDo: 'Cử nhân' },
  { maNganh: '7420201', tenNganh: 'Công nghệ sinh học', trinhDo: 'Kỹ sư' },
  { maNganh: '7580302', tenNganh: 'Quản lý xây dựng', trinhDo: 'Kỹ sư' },
  { maNganh: '7510605', tenNganh: 'Logistics và quản lý chuỗi cung ứng', trinhDo: 'Kỹ sư' },
  { maNganh: '7510102', tenNganh: 'Công nghệ kỹ thuật công trình xây dựng', trinhDo: 'Kỹ sư' },
  { maNganh: '7510401', tenNganh: 'Công nghệ kỹ thuật hóa học', trinhDo: 'Kỹ sư' },
  { maNganh: '7510301', tenNganh: 'Công nghệ kỹ thuật điện, điện tử', trinhDo: 'Kỹ sư' },
  { maNganh: '7510303', tenNganh: 'Công nghệ kỹ thuật điều khiển và tự động hóa', trinhDo: 'Kỹ sư' },
  { maNganh: '7510601', tenNganh: 'Quản lý công nghiệp', trinhDo: 'Kỹ sư' },
  { maNganh: '7510203', tenNganh: 'Công nghệ kỹ thuật cơ điện tử', trinhDo: 'Kỹ sư' },
  { maNganh: '7510403', tenNganh: 'Công nghệ kỹ thuật năng lượng', trinhDo: 'Kỹ sư' },
  { maNganh: '7480201', tenNganh: 'Công nghệ thông tin', trinhDo: 'Kỹ sư' },
  { maNganh: '7480104', tenNganh: 'Hệ thống thông tin', trinhDo: 'Kỹ sư' },
  { maNganh: '7480101', tenNganh: 'Khoa học máy tính', trinhDo: 'Kỹ sư' },
  { maNganh: '7480103', tenNganh: 'Kỹ thuật phần mềm', trinhDo: 'Kỹ sư' },
  { maNganh: '7460108', tenNganh: 'Khoa học dữ liệu', trinhDo: 'Kỹ sư' },
  { maNganh: '7540101', tenNganh: 'Công nghệ thực phẩm', trinhDo: 'Kỹ sư' },
  { maNganh: '7520118', tenNganh: 'Kỹ thuật hệ thống công nghiệp', trinhDo: 'Kỹ sư' },
  { maNganh: '7220201', tenNganh: 'Ngôn ngữ Anh', trinhDo: 'Cử nhân' },
];

export const NGANH_OPTIONS = NGANH_TRINH_DO.map((item) => item.tenNganh);
export const TRINH_DO_OPTIONS = ['Cử nhân', 'Kỹ sư'];
export const LOAI_HINH_DAO_TAO_OPTIONS = ['Chính quy', 'Vừa làm vừa học'];

/** Quy tắc thời gian đào tạo theo trình độ + hệ */
const TRAINING_RULES = [
  {
    trinhDo: 'Cử nhân',
    he: 'Chính quy',
    thoiGianDaoTao: '3 năm 8 tháng',
    soThang: 44,
    nhapHocMonth: 9,
    raTruongMonth: 5,
    raTruongYearOffset: 4,
  },
  {
    trinhDo: 'Kỹ sư',
    he: 'Chính quy',
    thoiGianDaoTao: '4 năm 4 tháng',
    soThang: 52,
    nhapHocMonth: 9,
    raTruongMonth: 1,
    raTruongYearOffset: 5,
  },
  {
    trinhDo: 'Cử nhân',
    he: 'Vừa làm vừa học',
    thoiGianDaoTao: '4 năm 5 tháng',
    soThang: 53,
    nhapHocMonth: 9,
    raTruongMonth: 2,
    raTruongYearOffset: 5,
  },
  {
    trinhDo: 'Kỹ sư',
    he: 'Vừa làm vừa học',
    thoiGianDaoTao: '5 năm',
    soThang: 60,
    nhapHocMonth: 9,
    raTruongMonth: 9,
    raTruongYearOffset: 5,
  },
];

const normalizeHeDaoTao = (value) => {
  const key = norm(value);
  if (!key) return '';
  if (key.includes('vlvh') || key.includes('vualamvuahoc')) return 'Vừa làm vừa học';
  if (key.includes('chinhquy')) return 'Chính quy';
  return String(value || '').trim();
};

const normalizeTrinhDo = (value) => {
  const key = norm(value);
  if (!key) return '';
  if (key.includes('kysu') || key.includes('engineer')) return 'Kỹ sư';
  if (key.includes('cunhan') || key.includes('bachelor')) return 'Cử nhân';
  // Hồ sơ cũ ghi "Đại học" → không map được chính xác
  return String(value || '').trim();
};

/** Khóa học: "2022" | "K22" | "Khóa 2022" → 2022 */
export const resolveKhoaYear = (value) => {
  const text = String(value || '').trim();
  if (!text) return null;
  const full = text.match(/(20\d{2})/);
  if (full) return Number(full[1]);
  const short = text.match(/^k?\s*(\d{2})$/i);
  if (short) return 2000 + Number(short[1]);
  return null;
};

export const findNganhMeta = (nganhName) => {
  const key = norm(nganhName);
  if (!key) return null;
  const exact = NGANH_TRINH_DO.find((item) => norm(item.tenNganh) === key);
  if (exact) return exact;
  // Khớp chứa tên (vd. hồ sơ ghi tắt)
  return (
    NGANH_TRINH_DO.find(
      (item) => key.includes(norm(item.tenNganh)) || norm(item.tenNganh).includes(key),
    ) || null
  );
};

export const resolveTrinhDoFromNganh = (nganhName) => findNganhMeta(nganhName)?.trinhDo || '';

const findTrainingRule = (trinhDo, loaiHinh) => {
  const td = normalizeTrinhDo(trinhDo);
  const he = normalizeHeDaoTao(loaiHinh) || 'Chính quy';
  return (
    TRAINING_RULES.find((rule) => rule.trinhDo === td && rule.he === he) || null
  );
};

const padMonth = (month) => String(month).padStart(2, '0');

/**
 * Tính thời gian ĐT / nhập học / tốt nghiệp từ khóa + trình độ + hệ.
 * @returns {{ thoiGianDaoTao, thoiGianNhapHoc, thoiGianTotNghiep, soThang } | null}
 */
export const resolveTrainingSchedule = ({ khoaHoc, trinhDo, loaiHinhDaoTao } = {}) => {
  const year = resolveKhoaYear(khoaHoc);
  const rule = findTrainingRule(trinhDo, loaiHinhDaoTao);
  if (!year || !rule) return null;

  return {
    thoiGianDaoTao: rule.thoiGianDaoTao,
    soThang: rule.soThang,
    thoiGianNhapHoc: `${padMonth(rule.nhapHocMonth)}/${year}`,
    thoiGianTotNghiep: `${padMonth(rule.raTruongMonth)}/${year + rule.raTruongYearOffset}`,
  };
};

/**
 * Áp bảng mã lên object formData (chỉ ghi đè các key đang có trong form / forceKeys).
 */
export const applyBangMaToFormData = (formData = {}, options = {}) => {
  const { forceKeys = null, onlyExisting = true } = options;
  const next = { ...formData };
  const has = (key) =>
    forceKeys
      ? forceKeys.includes(key)
      : !onlyExisting || Object.prototype.hasOwnProperty.call(formData, key);

  const nganh = next.NGANH || next.TEN_NGANH || '';
  const trinhDoFromNganh = resolveTrinhDoFromNganh(nganh);
  if (trinhDoFromNganh && has('TRINH_DO')) {
    next.TRINH_DO = trinhDoFromNganh;
  }

  if (has('LOAI_HINH_DAO_TAO') && next.LOAI_HINH_DAO_TAO) {
    next.LOAI_HINH_DAO_TAO = normalizeHeDaoTao(next.LOAI_HINH_DAO_TAO) || next.LOAI_HINH_DAO_TAO;
  }

  const schedule = resolveTrainingSchedule({
    khoaHoc: next.KHOA_HOC,
    trinhDo: next.TRINH_DO || trinhDoFromNganh,
    loaiHinhDaoTao: next.LOAI_HINH_DAO_TAO || next.HE_DAO_TAO || 'Chính quy',
  });

  if (schedule) {
    if (has('THOI_GIAN_DAO_TAO')) next.THOI_GIAN_DAO_TAO = schedule.thoiGianDaoTao;
    if (has('THOI_GIAN_NHAP_HOC')) next.THOI_GIAN_NHAP_HOC = schedule.thoiGianNhapHoc;
    if (has('THOI_GIAN_TOT_NGHIEP')) next.THOI_GIAN_TOT_NGHIEP = schedule.thoiGianTotNghiep;
  }

  return next;
};

/** Các field do bảng mã suy ra — ưu tiên khóa/readonly trên UI đơn NVQS */
export const BANG_MA_DERIVED_FIELDS = new Set([
  'TRINH_DO',
  'THOI_GIAN_DAO_TAO',
  'THOI_GIAN_NHAP_HOC',
  'THOI_GIAN_TOT_NGHIEP',
]);

/** Ngày làm đơn / ngày hệ thống — luôn khóa cứng theo ngày hiện tại của hệ thống */
export const SYSTEM_DATE_LOCKED_FIELDS = new Set([
  'NGAY_LAM_DON',
  'THANG_LAM_DON',
  'NAM_LAM_DON',
  'NGAY_HIEN_TAI',
  'THANG_HIEN_TAI',
  'NAM_HIEN_TAI',
  'NGAY_NAY',
  'NGAY_GUI_DON',
]);

/** Field lấy từ hồ sơ / hệ thống — khóa nếu đã có sẵn trong hồ sơ SV (tự mở cho nhập nếu hồ sơ còn trống) */
export const PROFILE_LOCKED_FIELDS = new Set([
  'HO_TEN',
  'MSSV',
  'NGAY_SINH',
  'GIOI_TINH',
  'CCCD',
  'NGAY_CAP_CCCD',
  'NOI_CAP_CCCD',
  'NOI_CAP',
  'LOP',
  'KHOA',
  'EMAIL',
  'NGAY_NHAP_HOC',
  'THOI_GIAN_RA_TRUONG',
  'NGANH',
  'TEN_NGANH',
  'TRINH_DO',
  'KHOA_HOC',
  'LOAI_HINH_DAO_TAO',
  'HE_DAO_TAO',
  'NAM_HOC',
  'THOI_GIAN_DAO_TAO',
  'THOI_GIAN_NHAP_HOC',
  'THOI_GIAN_TOT_NGHIEP',
  'HO',
  'TEN',
  'SO_THANG_HOC',
  'MA_NGANH',
  'NAM_THU',
]);

export const BANG_MA_TRIGGER_FIELDS = new Set([
  'NGANH',
  'TEN_NGANH',
  'KHOA_HOC',
  'LOAI_HINH_DAO_TAO',
  'HE_DAO_TAO',
  'TRINH_DO',
]);

const normText = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '');

/** @returns {'nvqs_before_grad' | 'nvqs_after_grad' | null} */
export const resolveNvqsEligibilityKind = (loaiDon = {}) => {
  if (loaiDon.eligibility === 'nvqs_before_grad' || loaiDon.eligibility === 'nvqs_after_grad') {
    return loaiDon.eligibility;
  }

  const blob = normText(
    [loaiDon.tenDon, loaiDon.templateFile, loaiDon.originalFileName, loaiDon.description]
      .filter(Boolean)
      .join(' '),
  );

  const isNvqs =
    blob.includes('nvqs') ||
    blob.includes('tamhoan') ||
    blob.includes('nghiavuquansu');

  if (!isNvqs) return null;

  if (blob.includes('trehan') || blob.includes('quahan')) {
    return 'nvqs_after_grad';
  }

  return 'nvqs_before_grad';
};

export const endOfMonthFromMmYyyy = (value) => {
  const match = String(value || '')
    .trim()
    .match(/^(\d{1,2})\/(\d{4})$/);
  if (!match) return null;
  const month = Number(match[1]);
  const year = Number(match[2]);
  if (!month || month < 1 || month > 12 || !year) return null;
  return new Date(year, month, 0, 23, 59, 59, 999);
};

export const isPastExpectedGraduation = (thoiGianTotNghiep, now = new Date()) => {
  const end = endOfMonthFromMmYyyy(thoiGianTotNghiep);
  if (!end) return null;
  return now.getTime() > end.getTime();
};

export const resolveScheduleFromProfile = (profile = {}) => {
  const nganh = profile.nganh || '';
  const trinhDo = resolveTrinhDoFromNganh(nganh) || profile.trinhDo || '';
  return resolveTrainingSchedule({
    khoaHoc: profile.khoaHoc,
    trinhDo,
    loaiHinhDaoTao: profile.loaiHinhDaoTao || 'Chính quy',
  });
};

/**
 * Kiểm tra SV có được dùng loại đơn NVQS này không.
 */
export const evaluateNvqsEligibility = (loaiDon, profile, now = new Date()) => {
  const kind = resolveNvqsEligibilityKind(loaiDon);
  if (!kind) {
    return { kind: null, allowed: true, pastGraduation: null, thoiGianTotNghiep: '', message: '' };
  }

  const schedule = resolveScheduleFromProfile(profile || {});
  if (!schedule?.thoiGianTotNghiep) {
    return {
      kind,
      allowed: false,
      pastGraduation: null,
      thoiGianTotNghiep: '',
      message:
        'Không xác định được thời gian dự kiến tốt nghiệp từ hồ sơ (ngành / khóa / loại hình). Vui lòng cập nhật hồ sơ trước khi nộp hồ sơ NVQS.',
    };
  }

  const past = isPastExpectedGraduation(schedule.thoiGianTotNghiep, now);
  const milestone = schedule.thoiGianTotNghiep;

  if (kind === 'nvqs_after_grad') {
    if (past) {
      return { kind, allowed: true, pastGraduation: true, thoiGianTotNghiep: milestone, message: '' };
    }
    return {
      kind,
      allowed: false,
      pastGraduation: false,
      thoiGianTotNghiep: milestone,
      message: `Bạn chưa quá thời gian dự kiến tốt nghiệp (${milestone}). Hãy dùng mẫu Giấy xác nhận tạm hoãn NVQS (không phải mẫu trễ hạn).`,
    };
  }

  if (!past) {
    return { kind, allowed: true, pastGraduation: false, thoiGianTotNghiep: milestone, message: '' };
  }

  return {
    kind,
    allowed: false,
    pastGraduation: true,
    thoiGianTotNghiep: milestone,
    message: `Bạn đã quá thời gian dự kiến tốt nghiệp (${milestone}). Hãy dùng mẫu Giấy xác nhận tạm hoãn NVQS trễ hạn.`,
  };
};
