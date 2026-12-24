// ☑/☐ — ô vuông + dấu ✓ kiểu mẫu (cột tick riêng canh thẳng).
const CHECKED_MARK = '☑';
const EMPTY_MARK = '☐';

const monthIndex = (value) => {
  const raw = String(value || '').trim();
  const dmy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) return Number(dmy[3]) * 12 + Number(dmy[2]);
  const my = raw.match(/^(\d{1,2})\/(\d{4})$/);
  if (my) return Number(my[2]) * 12 + Number(my[1]);
  const iso = raw.match(/^(\d{4})-(\d{2})/);
  if (iso) return Number(iso[1]) * 12 + Number(iso[2]);
  return null;
};

export const calcSoThangHoc = (nhapHoc, raTruong) => {
  const start = monthIndex(nhapHoc);
  const end = monthIndex(raTruong);
  if (start == null || end == null || end < start) return '';
  return String(end - start);
};

const normVi = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');

const DEFAULT_QD50_COURSE_MONTHS = 52;

const formatVndDots = (amount) => {
  const num = Math.max(0, Math.round(Number(amount) || 0));
  return String(num).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

const parseMoneyDigits = (value) => {
  const digits = String(value ?? '').replace(/[^\d]/g, '');
  return digits ? Number(digits) : 0;
};

/** Chuẩn hóa Khóa về năm vào trường 4 chữ số (VD: K26 hoặc nhập học 09/2026 → 2026). */
export const resolveEnrollmentYear = (khoaHoc, startRaw = '') => {
  const startMatch = String(startRaw || '').match(/(19|20)\d{2}/);
  if (startMatch) return startMatch[0];
  const raw = String(khoaHoc || '').trim();
  if (!raw) return '';
  const year4 = raw.match(/(19|20)\d{2}/);
  if (year4) return year4[0];
  const shortK = raw.match(/^k?\s*(\d{2})$/i);
  if (shortK) return `20${shortK[1]}`;
  return raw;
};

/** Chuẩn hóa thời gian nghỉ học tạm thời QĐ 50: trống/0/"/" → "không có", số → "<n> tháng". */
export const formatQd50LeaveTime = (value) => {
  const raw = String(value ?? '').trim();
  const normalized = normVi(raw);
  if (!raw || raw === '/' || raw === '0' || normalized === 'khong co' || normalized === 'khong') {
    return 'không có';
  }
  if (/^\d+$/.test(raw)) {
    return `${Number(raw)} tháng`;
  }
  return raw;
};

/**
 * Bổ sung trường suy ra cho đơn vay vốn cũ & mẫu QĐ 50/2026/QĐ-TTg trước khi render Word.
 * - SO_THANG_HOC từ nhập học → ra trường
 * - QĐ 50: TICK_NAM / TICK_NU từ giới tính; TICK_DANG_HOC / TICK_BAO_LUU / TICK_TRANG_THAI_KHAC
 *   từ trạng thái học tập; HOC_PHI_THANG theo cấu hình Phòng; TONG_HOC_PHI_DA_NOP tính theo
 *   ngày nhập học & thời gian toàn khóa 52 tháng; tự đánh dấu "/" cho mục bỏ trống.
 * - Mẫu vay vốn cũ: Thuộc diện miễn giảm + mồ côi.
 */
export const applyVayVonDerivedFields = (
  fields = {},
  { studentProfile = null, stemConfig = null, now = new Date() } = {},
) => {
  const next = { ...fields };
  const nhap = next.THOI_GIAN_NHAP_HOC || next.NGAY_NHAP_HOC || '';
  const ra = next.THOI_GIAN_TOT_NGHIEP || next.THOI_GIAN_RA_TRUONG || next.NAM_RA || '';
  const months = calcSoThangHoc(nhap, ra);
  if (months) next.SO_THANG_HOC = months;

  if (next.TEN_NGUOI_KY == null || next.TEN_NGUOI_KY === undefined) {
    next.TEN_NGUOI_KY = '';
  }

  const ho = String(next.HO || '').trim();
  const ten = String(next.TEN || '').trim();
  const fullName = [ho, ten].filter(Boolean).join(' ') || String(next.HO_TEN || '').trim();
  if (fullName) next.HO_TEN_IN_HOA = fullName.toLocaleUpperCase('vi-VN');

  // ── QĐ 50/2026/QĐ-TTg: Tick giới tính Nam / Nữ ──
  if ('TICK_NAM' in next || 'TICK_NU' in next) {
    const g = normVi(next.GIOI_TINH || studentProfile?.gender || studentProfile?.genderDisplay || '');
    if (g === 'male' || g === 'nam') {
      next.TICK_NAM = CHECKED_MARK;
      next.TICK_NU = EMPTY_MARK;
    } else if (g === 'female' || g === 'nu') {
      next.TICK_NAM = EMPTY_MARK;
      next.TICK_NU = CHECKED_MARK;
    } else {
      if (!next.TICK_NAM) next.TICK_NAM = EMPTY_MARK;
      if (!next.TICK_NU) next.TICK_NU = EMPTY_MARK;
    }
  }

  // ── QĐ 50/2026/QĐ-TTg: Tick Trạng thái học tập (mục không điền để khoảng trống) ──
  if ('TICK_DANG_HOC' in next || 'TICK_BAO_LUU' in next || 'TICK_TRANG_THAI_KHAC' in next) {
    const statusKey = normVi(next.TRANG_THAI_HOC_TAP || studentProfile?.status || 'dang theo hoc').replace(/[^a-z0-9]/g, '');
    const customOther = String(next.TRANG_THAI_KHAC || '').trim();

    if (statusKey.includes('baoluu') || statusKey.includes('nghi')) {
      next.TICK_DANG_HOC = EMPTY_MARK;
      next.TICK_BAO_LUU = CHECKED_MARK;
      next.TICK_TRANG_THAI_KHAC = EMPTY_MARK;
      next.TRANG_THAI_KHAC = '';
    } else if (statusKey.includes('khac') || (customOther && customOther !== '/' && !statusKey.includes('dang'))) {
      next.TICK_DANG_HOC = EMPTY_MARK;
      next.TICK_BAO_LUU = EMPTY_MARK;
      next.TICK_TRANG_THAI_KHAC = CHECKED_MARK;
      next.TRANG_THAI_KHAC = customOther === '/' ? '' : customOther;
    } else {
      next.TICK_DANG_HOC = CHECKED_MARK;
      next.TICK_BAO_LUU = EMPTY_MARK;
      next.TICK_TRANG_THAI_KHAC = EMPTY_MARK;
      next.TRANG_THAI_KHAC = '';
    }

    if ('SO_THANG_BAO_LUU' in next) {
      next.SO_THANG_BAO_LUU = formatQd50LeaveTime(next.SO_THANG_BAO_LUU);
    }

    // QĐ 50: Học phí/tháng (do Phòng cập nhật) & Tổng học phí đã nộp (dựa trên ngày nhập học, tối đa 52 tháng)
    const configuredMonthly = Number(stemConfig?.defaultTuitionPerMonth || 0);
    const monthlyFee = configuredMonthly > 0 ? Math.round(configuredMonthly) : parseMoneyDigits(next.HOC_PHI_THANG);
    if ('HOC_PHI_THANG' in next && monthlyFee > 0) {
      next.HOC_PHI_THANG = formatVndDots(monthlyFee);
    }

    const startRaw =
      studentProfile?.ngayVaoTruongDisplay ||
      studentProfile?.ngayVaoTruong ||
      next.THOI_GIAN_NHAP_HOC ||
      next.NGAY_NHAP_HOC ||
      '';

    // QĐ 50: Khóa ghi theo năm vào trường (VD: 2026 thay vì K26)
    if ('KHOA_HOC' in next) {
      const enrollmentYear = resolveEnrollmentYear(next.KHOA_HOC || studentProfile?.khoaHoc, startRaw);
      if (enrollmentYear) next.KHOA_HOC = enrollmentYear;
    }

    const maxCourseMonths = Math.max(
      12,
      Number(String(next.SO_THANG_HOC || '').replace(/\D/g, '')) || DEFAULT_QD50_COURSE_MONTHS,
    );
    const startIdx = monthIndex(startRaw);
    const nowIdx = now.getFullYear() * 12 + (now.getMonth() + 1);
    const elapsedMonths =
      startIdx != null && nowIdx >= startIdx
        ? Math.min(maxCourseMonths, Math.max(1, nowIdx - startIdx))
        : Math.min(
            maxCourseMonths,
            Math.max(0, Number(String(next.SO_THANG_DA_HOC || '').replace(/\D/g, '')) || 0),
          );

    if ('SO_THANG_DA_HOC' in next && elapsedMonths > 0) {
      next.SO_THANG_DA_HOC = String(elapsedMonths);
    }

    if ('TONG_HOC_PHI_DA_NOP' in next && monthlyFee > 0 && elapsedMonths > 0) {
      const leaveRaw = String(next.SO_THANG_BAO_LUU || '').trim();
      const leadDigits = leaveRaw.match(/^(\d{1,2})\b/);
      const leaveMonths =
        leaveRaw && leaveRaw !== '/' && normVi(leaveRaw) !== 'khong co' && leadDigits
          ? Math.min(60, Math.max(0, Number(leadDigits[1]) || 0))
          : 0;
      const effectiveMonths = Math.max(0, Math.min(maxCourseMonths, elapsedMonths - leaveMonths));
      next.TONG_HOC_PHI_DA_NOP = formatVndDots(monthlyFee * effectiveMonths);
    }

    // Tránh lặp "Khoa: Khoa Điện - Điện tử" trên mẫu QĐ 50 (vì nhãn mẫu đã có chữ "Khoa:")
    if (typeof next.KHOA === 'string' && /^khoa\s+/i.test(next.KHOA.trim())) {
      next.KHOA = next.KHOA.trim().replace(/^khoa\s+/i, '');
    }

    // Tránh lặp "Hệ đào tạo: Chính quy" khi đã có dòng riêng "Loại hình đào tạo: Chính quy"
    if (
      'HE_DAO_TAO' in next &&
      (!String(next.HE_DAO_TAO || '').trim() ||
        /^chính\s*quy$|^vừa\s*làm/i.test(String(next.HE_DAO_TAO).trim()))
    ) {
      next.HE_DAO_TAO = studentProfile?.dienDaoTao || 'Đại học';
    }
  }

  // Chỉ áp dụng các trường tick miễn giảm & mồ côi khi là đơn vay vốn cũ
  const hasVayVonHints =
    'THUOC_DOI_TUONG' in next ||
    'MIEN_GIAM_HOC_PHI' in next ||
    'DIEN_MIEN_GIAM' in next ||
    'TICK_KHONG_MIEN_GIAM' in next ||
    'TICK_MO_COI' in next ||
    'HOC_PHI_TRUNG_BINH' in next;

  if (hasVayVonHints) {
    const dien = normVi(next.DIEN_MIEN_GIAM || next.MIEN_GIAM_HOC_PHI || '');

    if (dien.includes('mien') && !dien.includes('khong') && !dien.includes('giam')) {
      next.TICK_KHONG_MIEN_GIAM = EMPTY_MARK;
      next.TICK_GIAM_HOC_PHI = EMPTY_MARK;
      next.TICK_MIEN_HOC_PHI = CHECKED_MARK;
    } else if (dien.includes('giam') && !dien.includes('khong')) {
      next.TICK_KHONG_MIEN_GIAM = EMPTY_MARK;
      next.TICK_GIAM_HOC_PHI = CHECKED_MARK;
      next.TICK_MIEN_HOC_PHI = EMPTY_MARK;
    } else {
      next.TICK_KHONG_MIEN_GIAM = CHECKED_MARK;
      next.TICK_GIAM_HOC_PHI = EMPTY_MARK;
      next.TICK_MIEN_HOC_PHI = EMPTY_MARK;
    }

    const doiTuong = normVi(next.THUOC_DOI_TUONG || '');
    const isFullOrphan = doiTuong === 'ca hai';
    next.TICK_MO_COI = isFullOrphan ? CHECKED_MARK : EMPTY_MARK;
    next.TICK_KHONG_MO_COI = isFullOrphan ? EMPTY_MARK : CHECKED_MARK;
  }

  return next;
};
