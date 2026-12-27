/**
 * Nghiệp vụ Vay vốn STEM theo Quyết định số 29/2025/QĐ-TTg
 * và Thông báo số 125/TB-ĐHKTCN ngày 04/9/2025 của Trường ĐH Kỹ thuật - Công nghệ Cần Thơ (CTUT).
 */
import { ForbiddenError, ValidationError } from '../errors/AppError.js';
import { resolveKhoaYear, resolveScheduleFromStudent } from './nvqsBangMa.js';

export const CHECKED_MARK = '☑';
export const EMPTY_MARK = '☐';
/** Dữ liệu không được điền để khoảng trống (không điền dấu '/') */
export const EMPTY_FIELD_VALUE = '';
export const EMPTY_FIELD_SLASH = '';
export const DEFAULT_STEM_TUITION_VND = 1_800_000;

const normText = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '');

/** 10 nhóm lĩnh vực STEM trên Phụ lục 1 (QĐ 29/2025/QĐ-TTg) */
export const STEM_FIELD_TICK_KEYS = {
  KHOA_HOC_SU_SONG: 'TICK_STEM_KHOA_HOC_SU_SONG',
  KHOA_HOC_TU_NHIEN: 'TICK_STEM_KHOA_HOC_TU_NHIEN',
  MAY_TINH_CNTT: 'TICK_STEM_MAY_TINH_CNTT',
  CONG_NGHE_KY_THUAT: 'TICK_STEM_CONG_NGHE_KY_THUAT',
  KY_THUAT: 'TICK_STEM_KY_THUAT',
  KIEN_TRUC_XAY_DUNG: 'TICK_STEM_KIEN_TRUC_XAY_DUNG',
  SAN_XUAT_CHE_BIEN: 'TICK_STEM_SAN_XUAT_CHE_BIEN',
  TOAN_THONG_KE: 'TICK_STEM_TOAN_THONG_KE',
  CONG_NGHE_TAI_CHINH: 'TICK_STEM_CONG_NGHE_TAI_CHINH',
  THEN_CHOT_KHAC: 'TICK_STEM_THEN_CHOT_KHAC',
};

/** 17 ngành STEM thuộc đối tượng vay vốn tại CTUT (Mục I Thông báo 125/TB-ĐHKTCN) */
export const STEM_MAJORS_CTUT = [
  { maNganh: '7480101', tenNganh: 'Khoa học máy tính', fieldKey: 'MAY_TINH_CNTT', fieldLabel: 'Máy tính và công nghệ thông tin' },
  { maNganh: '7480103', tenNganh: 'Kỹ thuật phần mềm', fieldKey: 'MAY_TINH_CNTT', fieldLabel: 'Máy tính và công nghệ thông tin' },
  { maNganh: '7460108', tenNganh: 'Khoa học dữ liệu', fieldKey: 'TOAN_THONG_KE', fieldLabel: 'Toán và thống kê' },
  { maNganh: '7480201', tenNganh: 'Công nghệ thông tin', fieldKey: 'MAY_TINH_CNTT', fieldLabel: 'Máy tính và công nghệ thông tin' },
  { maNganh: '7480104', tenNganh: 'Hệ thống thông tin', fieldKey: 'MAY_TINH_CNTT', fieldLabel: 'Máy tính và công nghệ thông tin' },
  { maNganh: '7420201', tenNganh: 'Công nghệ sinh học', fieldKey: 'KHOA_HOC_SU_SONG', fieldLabel: 'Khoa học sự sống' },
  { maNganh: '7540101', tenNganh: 'Công nghệ thực phẩm', fieldKey: 'SAN_XUAT_CHE_BIEN', fieldLabel: 'Sản xuất và chế biến' },
  { maNganh: '7510401', tenNganh: 'Công nghệ kỹ thuật hóa học', fieldKey: 'CONG_NGHE_KY_THUAT', fieldLabel: 'Công nghệ kỹ thuật' },
  { maNganh: '7510102', tenNganh: 'Công nghệ kỹ thuật công trình xây dựng', fieldKey: 'CONG_NGHE_KY_THUAT', fieldLabel: 'Công nghệ kỹ thuật' },
  { maNganh: '7580302', tenNganh: 'Quản lý xây dựng', fieldKey: 'KIEN_TRUC_XAY_DUNG', fieldLabel: 'Kiến trúc và xây dựng' },
  { maNganh: '7510403', tenNganh: 'Công nghệ kỹ thuật năng lượng', fieldKey: 'CONG_NGHE_KY_THUAT', fieldLabel: 'Công nghệ kỹ thuật' },
  { maNganh: '7510301', tenNganh: 'Công nghệ kỹ thuật điện, điện tử', fieldKey: 'CONG_NGHE_KY_THUAT', fieldLabel: 'Công nghệ kỹ thuật' },
  { maNganh: '7510303', tenNganh: 'Công nghệ kỹ thuật điều khiển và tự động hóa', fieldKey: 'CONG_NGHE_KY_THUAT', fieldLabel: 'Công nghệ kỹ thuật' },
  { maNganh: '7510203', tenNganh: 'Công nghệ kỹ thuật cơ điện tử', fieldKey: 'CONG_NGHE_KY_THUAT', fieldLabel: 'Công nghệ kỹ thuật' },
  { maNganh: '7510605', tenNganh: 'Logistics và quản lý chuỗi cung ứng', fieldKey: 'CONG_NGHE_KY_THUAT', fieldLabel: 'Công nghệ kỹ thuật' },
  { maNganh: '7510601', tenNganh: 'Quản lý công nghiệp', fieldKey: 'CONG_NGHE_KY_THUAT', fieldLabel: 'Công nghệ kỹ thuật' },
  { maNganh: '7520118', tenNganh: 'Kỹ thuật hệ thống công nghiệp', fieldKey: 'KY_THUAT', fieldLabel: 'Kỹ thuật' },
];

export const findStemMajorMeta = (nganhNameOrCode) => {
  const raw = String(nganhNameOrCode || '').trim();
  if (!raw) return null;
  const codeOnly = raw.replace(/\D/g, '');
  if (codeOnly.length === 7) {
    const byCode = STEM_MAJORS_CTUT.find((m) => m.maNganh === codeOnly);
    if (byCode) return byCode;
  }
  const key = normText(raw);
  if (!key) return null;
  const exact = STEM_MAJORS_CTUT.find((m) => normText(m.tenNganh) === key);
  if (exact) return exact;
  return (
    STEM_MAJORS_CTUT.find(
      (m) => key.includes(normText(m.tenNganh)) || normText(m.tenNganh).includes(key),
    ) || null
  );
};

/**
 * Nhận diện loại biểu mẫu Vay vốn STEM:
 * - 'stem_first': Phụ lục 1 (vay lần đầu)
 * - 'stem_annual': Phụ lục 2 (tờ khai hằng năm / vay từ lần thứ hai)
 * - null: không phải biểu mẫu Vay vốn STEM
 */
export const resolveStemLoanKind = (loaiDon = {}) => {
  const placeholders = Array.isArray(loaiDon?.chiTiet)
    ? loaiDon.chiTiet.map((item) => String(item?.placeHolder || '').replace(/^%/, '').trim())
    : [];

  if (placeholders.some((p) => p.startsWith('TICK_STEM_'))) return 'stem_first';
  if (placeholders.some((p) => p.startsWith('TICK_DOI_NGANH_'))) return 'stem_annual';

  const blob = normText(
    [loaiDon.tenDon, loaiDon.templateFile, loaiDon.originalFileName, loaiDon.description]
      .filter(Boolean)
      .join(' '),
  );
  const isStem =
    blob.includes('stem') ||
    blob.includes('qd292025') ||
    blob.includes('292025qdttg') ||
    blob.includes('quyetdinh292025');
  if (!isStem) return null;

  if (
    blob.includes('phuluc2') ||
    blob.includes('hangnam') ||
    blob.includes('lanthu2') ||
    blob.includes('lanthuhai')
  ) {
    return 'stem_annual';
  }
  return 'stem_first';
};

const YEAR_LABELS = {
  1: 'Nhất',
  2: 'Hai',
  3: 'Ba',
  4: 'Tư',
  5: 'Năm',
  6: 'Sáu',
};

/** Tính năm học hiện tại của sinh viên (1..6) từ khóa học / ngày nhập học. */
export const computeStudentStudyYear = (studentProfile = {}, now = new Date()) => {
  const enrollYear =
    resolveKhoaYear(studentProfile.khoaHoc) ||
    resolveKhoaYear(studentProfile.ngayVaoTruongDisplay || studentProfile.ngayVaoTruong) ||
    resolveKhoaYear(studentProfile.nienKhoa);

  if (!enrollYear) return { yearNumber: 1, yearLabel: 'Nhất' };

  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  // Năm học mới bắt đầu từ tháng 8–9
  const academicStartYear = currentMonth >= 8 ? currentYear : currentYear - 1;
  const yearNumber = Math.max(1, Math.min(6, academicStartYear - enrollYear + 1));
  return {
    yearNumber,
    yearLabel: YEAR_LABELS[yearNumber] || String(yearNumber),
  };
};

/** Số tháng đã học tính từ tháng nhập học đến thời điểm hiện tại. */
export const computeMonthsStudied = (studentProfile = {}, now = new Date()) => {
  const schedule = resolveScheduleFromStudent(studentProfile);
  const nhap = schedule?.thoiGianNhapHoc || studentProfile.ngayVaoTruongDisplay || '';
  const match = String(nhap).match(/(\d{1,2})\/(\d{4})$/);
  if (!match) return '';
  const startMonth = Number(match[1]);
  const startYear = Number(match[2]);
  const diff = (now.getFullYear() - startYear) * 12 + (now.getMonth() + 1 - startMonth);
  if (diff < 0) return '0';
  return String(Math.min(diff, 72));
};

/** Chuẩn hóa chuỗi tiền VNĐ ('1.800.000', '500000', 'không có') → số nguyên >= 0 */
export const parseVndAmount = (value) => {
  const raw = String(value ?? '').trim();
  if (!raw) return 0;
  const key = normText(raw);
  if (!key || key === 'khongco' || key === 'khong' || key === '0' || key === 'none') {
    return 0;
  }
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return 0;
  const amount = Number(digits);
  return Number.isFinite(amount) && amount >= 0 ? amount : 0;
};

export const formatVndAmount = (amount) => {
  const num = Math.max(0, Math.round(Number(amount) || 0));
  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

/** Khoảng trắng rộng (non-breaking spaces) để không bị Word/LibreOffice gom sát vào đơn vị phía sau */
const BLANK_INLINE_GAP = '\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0';

const formatOptionalSupportVnd = (value) => {
  const raw = String(value ?? '').trim();
  if (!raw || raw === '/') return BLANK_INLINE_GAP;
  const amount = parseVndAmount(raw);
  if (amount > 0) return formatVndAmount(amount);
  return BLANK_INLINE_GAP;
};

/** Xác định có bắt buộc tải lên minh chứng học tập hay không (SV năm nhất nộp Phụ lục 1). */
export const isStemEvidenceRequired = ({ kind, studyYearNumber } = {}) =>
  kind === 'stem_first' && (Number(studyYearNumber) || 1) === 1;

const fillEmptyWithBlank = (value) => {
  const trimmed = String(value ?? '').trim();
  if (!trimmed || trimmed === '/') return EMPTY_FIELD_VALUE;
  return trimmed;
};

export const computeRemainingTuition = ({
  hocPhiThang,
  hoTroTaiChinh,
  hocBong,
  mienGiamKhac,
} = {}) => {
  const gross = parseVndAmount(hocPhiThang);
  const deduct =
    parseVndAmount(hoTroTaiChinh) +
    parseVndAmount(hocBong) +
    parseVndAmount(mienGiamKhac);
  return Math.max(0, gross - deduct);
};

const isRankAtLeastKha = (value) => {
  const key = normText(value);
  return ['kha', 'gioi', 'xuatsac', 'tot'].includes(key);
};

const isRankAtLeastGioi = (value) => {
  const key = normText(value);
  return ['gioi', 'xuatsac'].includes(key);
};

const parseScore = (value) => {
  const raw = String(value ?? '').trim().replace(',', '.');
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 10) return NaN;
  return n;
};

/** Kiểm tra điều kiện ngành STEM theo Mục I Thông báo 125/TB-ĐHKTCN */
export const evaluateStemMajorEligibility = (loaiDon, studentProfile, now = new Date()) => {
  const kind = resolveStemLoanKind(loaiDon);
  if (!kind) {
    return { kind: null, allowed: true, majorMeta: null, studyYearNumber: null, studyYearLabel: '', message: '' };
  }

  const nganh = String(studentProfile?.nganh || studentProfile?.chuyenNganh || '').trim();
  const majorMeta = findStemMajorMeta(nganh);
  const { yearNumber, yearLabel } = computeStudentStudyYear(studentProfile, now);

  if (!nganh) {
    return {
      kind,
      allowed: false,
      majorMeta: null,
      studyYearNumber: yearNumber,
      studyYearLabel: yearLabel,
      message:
        'Hồ sơ sinh viên chưa có thông tin Ngành đào tạo nên chưa thể xác minh điều kiện vay vốn STEM (Thông báo 125/TB-ĐHKTCN). Vui lòng liên hệ Phòng CTCT - QLSV - Khởi nghiệp để cập nhật hồ sơ.',
    };
  }

  if (!majorMeta) {
    return {
      kind,
      allowed: false,
      majorMeta: null,
      studyYearNumber: yearNumber,
      studyYearLabel: yearLabel,
      message: `Ngành "${nganh}" không thuộc danh mục 17 ngành đào tạo STEM được hỗ trợ vay vốn theo Quyết định 29/2025/QĐ-TTg và Thông báo 125/TB-ĐHKTCN của Trường.`,
    };
  }

  // Phụ lục 2 (Tờ khai hằng năm): mở cho sinh viên từ năm 2 trở lên (tích xác nhận đã vay lần đầu).
  // Không khóa cứng theo lịch sử Phụ lục 1 trên hệ thống để hỗ trợ cả SV đã vay bằng bản giấy trước đó.
  if (kind === 'stem_annual') {
    if (yearNumber <= 1) {
      return {
        kind,
        allowed: false,
        majorMeta,
        studyYearNumber: yearNumber,
        studyYearLabel: yearLabel,
        message:
          'Sinh viên năm nhất là đối tượng vay vốn STEM lần đầu. Vui lòng sử dụng mẫu Phụ lục 1 (Tờ khai vay vốn STEM lần đầu) thay vì Phụ lục 2.',
      };
    }
    return {
      kind,
      allowed: true,
      majorMeta,
      studyYearNumber: yearNumber,
      studyYearLabel: yearLabel,
      requiresFirstLoanConfirmation: studentProfile?.hasApprovedStemFirstLoan !== true,
      hasPreviousApprovedFirstLoan: Boolean(studentProfile?.hasApprovedStemFirstLoan),
      lastApprovedStemFirstLoanAt: studentProfile?.lastApprovedStemFirstLoanAt || null,
      message: '',
    };
  }

  return {
    kind,
    allowed: true,
    majorMeta,
    studyYearNumber: yearNumber,
    studyYearLabel: yearLabel,
    hasPreviousApprovedFirstLoan: Boolean(studentProfile?.hasApprovedStemFirstLoan),
    lastApprovedStemFirstLoanAt: studentProfile?.lastApprovedStemFirstLoanAt || null,
    message: '',
  };
};

/** Phát hiện chọn lẫn lộn Tốt (TT 22/2021) và Giỏi (TT 58/2011) trên cùng một học bạ THPT */
export const hasMixedThptCurricula = (ranks = []) => {
  const norms = ranks.map((r) => normText(r)).filter(Boolean);
  return norms.includes('tot') && norms.includes('gioi');
};

/** Kiểm tra điều kiện học lực / thay đổi ngành khi sinh viên preview hoặc nộp đơn STEM */
export const validateStemAcademicEligibility = ({ kind, studyYearNumber, fields = {} }) => {
  if (!kind) return { valid: true, message: '' };

  if (kind === 'stem_first') {
    const yearNum = Number(studyYearNumber) || 1;
    if (yearNum === 1) {
      const mode = String(fields.STEM_Y1_CONDITION || '').trim();
      const r10 = String(fields.XEP_LOAI_LOP_10 || '').trim();
      const r11 = String(fields.XEP_LOAI_LOP_11 || '').trim();
      const r12 = String(fields.XEP_LOAI_LOP_12 || '').trim();
      const mixedCurricula = hasMixedThptCurricula([r10, r11, r12]);
      const allThreeKha =
        Boolean(r10 && r11 && r12) &&
        !mixedCurricula &&
        isRankAtLeastKha(r10) &&
        isRankAtLeastKha(r11) &&
        isRankAtLeastKha(r12);

      const scoreEntries = [
        { key: 'DIEM_TOAN_12', label: 'Toán', val: parseScore(fields.DIEM_TOAN_12) },
        { key: 'DIEM_LY_12', label: 'Vật lí', val: parseScore(fields.DIEM_LY_12) },
        { key: 'DIEM_HOA_12', label: 'Hóa học', val: parseScore(fields.DIEM_HOA_12) },
        { key: 'DIEM_SINH_12', label: 'Sinh học', val: parseScore(fields.DIEM_SINH_12) },
      ];
      if (scoreEntries.some((s) => Number.isNaN(s.val))) {
        return {
          valid: false,
          message: 'Điểm trung bình các môn lớp 12 phải là số hợp lệ từ 0 đến 10.',
        };
      }
      const mathScore = scoreEntries[0].val;
      const providedScores = scoreEntries.filter((s) => s.val !== null);
      const hasValidSubjectSet = mathScore !== null && providedScores.length >= 2;
      const avgScores = hasValidSubjectSet
        ? providedScores.reduce((sum, s) => sum + s.val, 0) / providedScores.length
        : null;
      const meetsScoreRule = avgScores !== null && avgScores >= 8.0;

      if (mode === 'thpt_rank') {
        if (mixedCurricula) {
          return {
            valid: false,
            message:
              'Không thể chọn đồng thời xếp loại «Tốt» (CT GDPT 2018) và «Giỏi» (CT cũ 2006) trên cùng một học bạ THPT.',
          };
        }
        if (!allThreeKha) {
          return {
            valid: false,
            message:
              'Theo Mục 2a — Điều kiện 1 (Thông báo 125/TB-ĐHKTCN): cần chọn đủ xếp loại học lực cả 3 năm THPT (lớp 10, 11, 12) đạt từ mức Khá trở lên.',
          };
        }
        return { valid: true, message: '' };
      }

      if (mode === 'grade12_scores') {
        if (!hasValidSubjectSet) {
          return {
            valid: false,
            message:
              'Theo Mục 2a — Điều kiện 2 (Thông báo 125/TB-ĐHKTCN): vui lòng nhập điểm trung bình lớp 12 môn Toán và các môn học trong tổ hợp (Vật lí, Hóa học, Sinh học — tối thiểu 2 môn).',
          };
        }
        if (!meetsScoreRule) {
          return {
            valid: false,
            message: `Điểm trung bình ${providedScores.length} môn lớp 12 (${providedScores.map((s) => s.label).join(', ')}) hiện tại là ${avgScores.toFixed(2)} (yêu cầu đạt từ 8,00 điểm trở lên).`,
          };
        }
        return { valid: true, message: '' };
      }

      if (!allThreeKha && !meetsScoreRule) {
        return {
          valid: false,
          message:
            'Chưa đáp ứng điều kiện vay vốn STEM đối với sinh viên năm nhất (Thông báo 125/TB-ĐHKTCN): cần đạt xếp loại học lực cả 3 năm THPT từ Khá trở lên, HOẶC điểm trung bình lớp 12 của các môn Toán, Vật lí, Hóa học, Sinh học đạt từ 8,0 điểm trở lên.',
        };
      }
      return { valid: true, message: '' };
    }

    // Sinh viên từ năm hai trở đi (Mục 2b Phụ lục 1, QĐ 29/2025/QĐ-TTg)
    const prevRank = String(fields.XEP_LOAI_NAM_TRUOC || '').trim();
    const prevScoreRaw = String(fields.DIEM_TB_NAM_TRUOC || '').trim();
    if (!prevScoreRaw) {
      return {
        valid: false,
        message:
          'Vui lòng nhập điểm trung bình các môn năm học liền kề trước (theo Mục 2b Phụ lục 1, QĐ 29/2025/QĐ-TTg).',
      };
    }
    const prevScore = parseScore(prevScoreRaw);
    if (Number.isNaN(prevScore)) {
      return {
        valid: false,
        message: 'Điểm trung bình năm học liền kề trước phải là số hợp lệ từ 0 đến 10.',
      };
    }
    if (!prevRank || !isRankAtLeastGioi(prevRank)) {
      return {
        valid: false,
        message:
          'Chưa đáp ứng điều kiện vay vốn STEM đối với sinh viên từ năm thứ hai trở đi (Thông báo 125/TB-ĐHKTCN): kết quả học tập trung bình các môn năm học liền kề trước phải đạt từ loại Giỏi trở lên.',
      };
    }
    return { valid: true, message: '' };
  }

  if (kind === 'stem_annual') {
    const changed = normText(fields.DOI_NGANH || '') === 'co';
    if (changed) {
      const newMajor = String(fields.NGANH_THAY_DOI || fields.MA_NGANH_THAY_DOI || '').trim();
      const matched = findStemMajorMeta(newMajor);
      if (!matched) {
        return {
          valid: false,
          message:
            'Ngành đào tạo thay đổi không thuộc danh mục 17 ngành STEM theo QĐ 29/2025/QĐ-TTg nên không đủ điều kiện tiếp tục vay vốn STEM.',
        };
      }
    }
    return { valid: true, message: '' };
  }

  return { valid: true, message: '' };
};

export const assertStemEligibilityOrThrow = (loaiDon, studentProfile, fields = {}, now = new Date()) => {
  const majorCheck = evaluateStemMajorEligibility(loaiDon, studentProfile, now);
  if (!majorCheck.kind) return majorCheck;
  if (!majorCheck.allowed) {
    throw new ForbiddenError(majorCheck.message);
  }
  const academicCheck = validateStemAcademicEligibility({
    kind: majorCheck.kind,
    studyYearNumber: majorCheck.studyYearNumber,
    fields,
  });
  if (!academicCheck.valid) {
    throw new ValidationError(academicCheck.message);
  }
  return majorCheck;
};

/** Bổ sung toàn bộ trường suy ra / tick checkbox / tính học phí; vùng không điền để khoảng trống */
export const applyStemDerivedFields = (
  fields = {},
  { loaiDon, studentProfile, stemConfig = null, now = new Date() } = {},
) => {
  const kind = resolveStemLoanKind(loaiDon);
  if (!kind) return fields;

  const next = { ...fields };
  const majorCheck = evaluateStemMajorEligibility(loaiDon, studentProfile, now);
  const majorMeta =
    majorCheck.majorMeta ||
    findStemMajorMeta(next.NGANH || next.MA_NGANH || studentProfile?.nganh || '');

  const fullName = String(next.HO_TEN || studentProfile?.fullName || '').trim();
  if (fullName) {
    next.HO_TEN = fullName;
    next.HO_TEN_IN_HOA = fullName.toLocaleUpperCase('vi-VN');
  }

  if (majorMeta) {
    next.MA_NGANH = majorMeta.maNganh;
    if (!String(next.NGANH || '').trim()) next.NGANH = majorMeta.tenNganh;
  }

  if (kind === 'stem_first') {
    for (const [fieldKey, tickKey] of Object.entries(STEM_FIELD_TICK_KEYS)) {
      next[tickKey] = majorMeta?.fieldKey === fieldKey ? CHECKED_MARK : EMPTY_MARK;
    }

    if (!String(next.NAM_THU || '').trim()) {
      next.NAM_THU = majorCheck.studyYearLabel || 'Nhất';
    }
    if (!String(next.HE_DAO_TAO || '').trim()) {
      next.HE_DAO_TAO = studentProfile?.dienDaoTao || 'Đại học';
    }

    // Vùng dữ liệu không điền / không áp dụng theo năm học & nhánh điều kiện → để khoảng trống
    const yearNum = majorCheck.studyYearNumber || 1;
    if (yearNum === 1) {
      const y1Mode = String(next.STEM_Y1_CONDITION || '').trim();
      next.DIEM_TB_NAM_TRUOC = EMPTY_FIELD_VALUE;
      next.XEP_LOAI_NAM_TRUOC = EMPTY_FIELD_VALUE;
      if (y1Mode === 'thpt_rank') {
        next.XEP_LOAI_LOP_10 = fillEmptyWithBlank(next.XEP_LOAI_LOP_10);
        next.XEP_LOAI_LOP_11 = fillEmptyWithBlank(next.XEP_LOAI_LOP_11);
        next.XEP_LOAI_LOP_12 = fillEmptyWithBlank(next.XEP_LOAI_LOP_12);
        next.DIEM_TOAN_12 = EMPTY_FIELD_VALUE;
        next.DIEM_LY_12 = EMPTY_FIELD_VALUE;
        next.DIEM_HOA_12 = EMPTY_FIELD_VALUE;
        next.DIEM_SINH_12 = EMPTY_FIELD_VALUE;
      } else if (y1Mode === 'grade12_scores') {
        next.XEP_LOAI_LOP_10 = EMPTY_FIELD_VALUE;
        next.XEP_LOAI_LOP_11 = EMPTY_FIELD_VALUE;
        next.XEP_LOAI_LOP_12 = EMPTY_FIELD_VALUE;
        next.DIEM_TOAN_12 = fillEmptyWithBlank(next.DIEM_TOAN_12);
        next.DIEM_LY_12 = fillEmptyWithBlank(next.DIEM_LY_12);
        next.DIEM_HOA_12 = fillEmptyWithBlank(next.DIEM_HOA_12);
        next.DIEM_SINH_12 = fillEmptyWithBlank(next.DIEM_SINH_12);
      } else {
        next.XEP_LOAI_LOP_10 = fillEmptyWithBlank(next.XEP_LOAI_LOP_10);
        next.XEP_LOAI_LOP_11 = fillEmptyWithBlank(next.XEP_LOAI_LOP_11);
        next.XEP_LOAI_LOP_12 = fillEmptyWithBlank(next.XEP_LOAI_LOP_12);
        next.DIEM_TOAN_12 = fillEmptyWithBlank(next.DIEM_TOAN_12);
        next.DIEM_LY_12 = fillEmptyWithBlank(next.DIEM_LY_12);
        next.DIEM_HOA_12 = fillEmptyWithBlank(next.DIEM_HOA_12);
        next.DIEM_SINH_12 = fillEmptyWithBlank(next.DIEM_SINH_12);
      }
    } else {
      next.XEP_LOAI_LOP_10 = EMPTY_FIELD_VALUE;
      next.XEP_LOAI_LOP_11 = EMPTY_FIELD_VALUE;
      next.XEP_LOAI_LOP_12 = EMPTY_FIELD_VALUE;
      next.DIEM_TOAN_12 = EMPTY_FIELD_VALUE;
      next.DIEM_LY_12 = EMPTY_FIELD_VALUE;
      next.DIEM_HOA_12 = EMPTY_FIELD_VALUE;
      next.DIEM_SINH_12 = EMPTY_FIELD_VALUE;
      next.DIEM_TB_NAM_TRUOC = fillEmptyWithBlank(next.DIEM_TB_NAM_TRUOC);
      next.XEP_LOAI_NAM_TRUOC = fillEmptyWithBlank(next.XEP_LOAI_NAM_TRUOC);
    }
  }

  if (kind === 'stem_annual') {
    const changed = normText(next.DOI_NGANH || '') === 'co';
    next.TICK_DOI_NGANH_CO = changed ? CHECKED_MARK : EMPTY_MARK;
    next.TICK_DOI_NGANH_KHONG = changed ? EMPTY_MARK : CHECKED_MARK;

    if (changed) {
      const changedMajor = findStemMajorMeta(next.NGANH_THAY_DOI || next.MA_NGANH_THAY_DOI || '');
      next.TICK_DOI_NGANH_STEM_CO = changedMajor ? CHECKED_MARK : EMPTY_MARK;
      next.TICK_DOI_NGANH_STEM_KHONG = changedMajor ? EMPTY_MARK : CHECKED_MARK;
      if (changedMajor) {
        next.NGANH_THAY_DOI = changedMajor.tenNganh;
        next.MA_NGANH_THAY_DOI = changedMajor.maNganh;
      } else {
        next.NGANH_THAY_DOI = fillEmptyWithBlank(next.NGANH_THAY_DOI);
        next.MA_NGANH_THAY_DOI = fillEmptyWithBlank(next.MA_NGANH_THAY_DOI);
      }
    } else {
      next.TICK_DOI_NGANH_STEM_CO = EMPTY_MARK;
      next.TICK_DOI_NGANH_STEM_KHONG = EMPTY_MARK;
      next.NGANH_THAY_DOI = EMPTY_FIELD_VALUE;
      next.MA_NGANH_THAY_DOI = EMPTY_FIELD_VALUE;
    }

    if (!String(next.SO_THANG_DA_HOC || '').trim()) {
      next.SO_THANG_DA_HOC = computeMonthsStudied(studentProfile, now) || EMPTY_FIELD_VALUE;
    }
    const rawBaoLuu = String(next.SO_THANG_BAO_LUU || '').trim();
    const normBaoLuu = normText(rawBaoLuu);
    next.SO_THANG_BAO_LUU =
      !rawBaoLuu || rawBaoLuu === '/' || normBaoLuu === '0' || normBaoLuu === 'khongco' || normBaoLuu === 'khong'
        ? BLANK_INLINE_GAP
        : rawBaoLuu;
  }

  next.DON_VI_CONG_TAC = fillEmptyWithBlank(next.DON_VI_CONG_TAC);

  // Học phí còn phải đóng = Học phí quy định (cập nhật tháng 8 hằng năm) - (Hỗ trợ tài chính + Học bổng + Miễn giảm khác)
  const configuredTuition =
    Number(stemConfig?.defaultTuitionPerMonth) > 0
      ? Math.round(Number(stemConfig.defaultTuitionPerMonth))
      : DEFAULT_STEM_TUITION_VND;
  const allowEditTuition = stemConfig?.allowStudentEditTuition !== false;
  const grossTuition = allowEditTuition
    ? parseVndAmount(next.HOC_PHI_THANG) || configuredTuition
    : configuredTuition;
  const remaining = computeRemainingTuition({
    hocPhiThang: grossTuition,
    hoTroTaiChinh: next.HO_TRO_TAI_CHINH,
    hocBong: next.HOC_BONG,
    mienGiamKhac: next.MIEN_GIAM_KHAC,
  });

  next.HOC_PHI_THANG = formatVndAmount(grossTuition);
  next.HO_TRO_TAI_CHINH = formatOptionalSupportVnd(next.HO_TRO_TAI_CHINH);
  next.HOC_BONG = formatOptionalSupportVnd(next.HOC_BONG);
  next.MIEN_GIAM_KHAC = formatOptionalSupportVnd(next.MIEN_GIAM_KHAC);
  next.HOC_PHI_CON_LAI = formatVndAmount(remaining);

  // Dữ liệu cá nhân/học vụ không điền để khoảng trống (xóa dấu '/' cũ nếu có)
  const blankFallbackKeys = [
    'NGAY_SINH',
    'GIOI_TINH',
    'CCCD',
    'NGAY_CAP_CCCD',
    'NOI_CAP_CCCD',
    'HE_DAO_TAO',
    'LOAI_HINH_DAO_TAO',
    'THOI_GIAN_NHAP_HOC',
    'THOI_GIAN_TOT_NGHIEP',
    'SO_THANG_HOC',
    'NAM_THU',
    'MSSV',
  ];
  for (const key of blankFallbackKeys) {
    if (Object.prototype.hasOwnProperty.call(next, key)) {
      next[key] = fillEmptyWithBlank(next[key]);
    }
  }

  return next;
};
