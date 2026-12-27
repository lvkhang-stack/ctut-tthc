/**
 * Nghiệp vụ Vay vốn STEM (QĐ 29/2025/QĐ-TTg & Thông báo 125/TB-ĐHKTCN — CTUT)
 * Đồng bộ 1-1 với Backend `src/shared/utils/stemLoan.js`.
 */
import { resolveKhoaYear, resolveTrainingSchedule, resolveTrinhDoFromNganh } from './nvqsBangMa';

export const CHECKED_MARK = '☑';
export const EMPTY_MARK = '☐';
export const EMPTY_FIELD_VALUE = '';
export const EMPTY_FIELD_SLASH = '';
export const DEFAULT_STEM_TUITION_VND = 1_800_000;

export const isStemEvidenceRequired = ({ kind, studyYearNumber } = {}) =>
  kind === 'stem_first' && (Number(studyYearNumber) || 1) === 1;

const normText = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '');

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

/**
 * Xếp loại kết quả học tập cấp THPT theo quy định Bộ GD&ĐT:
 * - Thông tư 22/2021/TT-BGDĐT (CT GDPT 2018 — áp dụng toàn bộ THPT từ khóa tốt nghiệp 2025):
 *   4 mức: Tốt, Khá, Đạt, Chưa đạt → đạt Điều kiện 1 gồm: Tốt, Khá
 * - Thông tư 58/2011/TT-BGDĐT & 26/2020 (CT cũ 2006 — thí sinh tự do khóa trước):
 *   5 mức: Giỏi, Khá, Trung bình, Yếu, Kém → đạt Điều kiện 1 gồm: Giỏi, Khá
 */
export const STEM_THPT_CURRICULA = {
  gdpt2018: {
    key: 'gdpt2018',
    label: 'CT GDPT 2018 (TT 22/2021)',
    shortLabel: 'CT GDPT 2018',
    eligibleRanks: ['Tốt', 'Khá'],
    allRanks: ['Tốt', 'Khá', 'Đạt', 'Chưa đạt'],
  },
  ct2006: {
    key: 'ct2006',
    label: 'CT cũ 2006 (TT 58/2011)',
    shortLabel: 'CT cũ 2006',
    eligibleRanks: ['Giỏi', 'Khá'],
    allRanks: ['Giỏi', 'Khá', 'Trung bình', 'Yếu', 'Kém'],
  },
};

export const STEM_THPT_RANK_GROUPS = [
  {
    label: 'CT GDPT 2018 (Thông tư 22/2021)',
    options: [
      { value: 'Tốt', label: 'Tốt' },
      { value: 'Khá', label: 'Khá' },
    ],
  },
  {
    label: 'CT cũ 2006 (Thông tư 58/2011)',
    options: [
      { value: 'Giỏi', label: 'Giỏi' },
      { value: 'Khá', label: 'Khá' },
    ],
  },
];

export const STEM_THPT_RANK_OPTIONS = ['Tốt', 'Giỏi', 'Khá'];

/** Quy đổi xếp loại tương đương khi người học chuyển chương trình THPT */
export const mapThptRankToCurriculum = (value, targetCurriculum) => {
  const n = normText(value);
  if (!n) return '';
  if (targetCurriculum === 'gdpt2018') {
    if (n === 'tot' || n === 'gioi' || n === 'xuatsac') return 'Tốt';
    if (n === 'kha') return 'Khá';
    return '';
  }
  if (targetCurriculum === 'ct2006') {
    if (n === 'gioi' || n === 'tot' || n === 'xuatsac') return 'Giỏi';
    if (n === 'kha') return 'Khá';
    return '';
  }
  return value;
};

/** Phát hiện trường hợp chọn lẫn lộn Tốt (TT 22/2021) và Giỏi (TT 58/2011) trên cùng 1 học bạ */
export const hasMixedThptCurricula = (ranks = []) => {
  const norms = ranks.map((r) => normText(r)).filter(Boolean);
  return norms.includes('tot') && norms.includes('gioi');
};

/** Xếp loại học lực bậc Đại học (Thông tư 08/2021/TT-BGDĐT) */
export const STEM_UNI_RANK_OPTIONS = ['Xuất sắc', 'Giỏi', 'Khá', 'Trung bình', 'Yếu', 'Kém'];

export const isThptRankEligible = (value) => ['tot', 'gioi', 'kha', 'xuatsac'].includes(normText(value));
export const isUniRankEligible = (value) => ['xuatsac', 'gioi'].includes(normText(value));

export const STEM_Y1_THPT_RANK_FIELDS = new Set([
  'XEP_LOAI_LOP_10',
  'XEP_LOAI_LOP_11',
  'XEP_LOAI_LOP_12',
]);

export const STEM_Y1_GRADE12_SCORE_FIELDS = new Set([
  'DIEM_TOAN_12',
  'DIEM_LY_12',
  'DIEM_HOA_12',
  'DIEM_SINH_12',
]);

export const STEM_YEAR1_FIELDS = new Set([
  ...STEM_Y1_THPT_RANK_FIELDS,
  ...STEM_Y1_GRADE12_SCORE_FIELDS,
]);

export const STEM_YEAR2_PLUS_FIELDS = new Set([
  'DIEM_TB_NAM_TRUOC',
  'XEP_LOAI_NAM_TRUOC',
]);

export const STEM_TUITION_INPUT_FIELDS = new Set([
  'HOC_PHI_THANG',
  'HO_TRO_TAI_CHINH',
  'HOC_BONG',
  'MIEN_GIAM_KHAC',
]);

export const STEM_SCORE_FIELDS = new Set([
  'DIEM_TOAN_12',
  'DIEM_LY_12',
  'DIEM_HOA_12',
  'DIEM_SINH_12',
  'DIEM_TB_NAM_TRUOC',
]);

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

export const resolveStemLoanKind = (loaiDon = {}) => {
  if (loaiDon?.stemLoanKind === 'stem_first' || loaiDon?.stemLoanKind === 'stem_annual') {
    return loaiDon.stemLoanKind;
  }
  const placeholders = Array.isArray(loaiDon?.chiTiet)
    ? loaiDon.chiTiet.map((item) => String(item?.placeHolder || '').replace(/^%/, '').trim())
    : [];

  if (placeholders.some((p) => p.startsWith('TICK_STEM_'))) return 'stem_first';
  if (placeholders.some((p) => p.startsWith('TICK_DOI_NGANH_'))) return 'stem_annual';

  const blob = normText(
    [loaiDon?.tenDon, loaiDon?.templateFile, loaiDon?.originalFileName, loaiDon?.description]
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

const YEAR_LABELS = { 1: 'Nhất', 2: 'Hai', 3: 'Ba', 4: 'Tư', 5: 'Năm', 6: 'Sáu' };

export const computeStudentStudyYear = (studentProfile = {}, now = new Date()) => {
  const enrollYear =
    resolveKhoaYear(studentProfile?.khoaHoc) ||
    resolveKhoaYear(studentProfile?.ngayVaoTruongDisplay || studentProfile?.ngayVaoTruong) ||
    resolveKhoaYear(studentProfile?.nienKhoa);

  if (!enrollYear) return { yearNumber: 1, yearLabel: 'Nhất' };

  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const academicStartYear = currentMonth >= 8 ? currentYear : currentYear - 1;
  const yearNumber = Math.max(1, Math.min(6, academicStartYear - enrollYear + 1));
  return { yearNumber, yearLabel: YEAR_LABELS[yearNumber] || String(yearNumber) };
};

export const computeMonthsStudied = (studentProfile = {}, now = new Date()) => {
  const nganh = studentProfile?.nganh || '';
  const trinhDo = resolveTrinhDoFromNganh(nganh) || studentProfile?.trinhDo || '';
  const schedule = resolveTrainingSchedule({
    khoaHoc: studentProfile?.khoaHoc,
    trinhDo,
    loaiHinhDaoTao: studentProfile?.loaiHinhDaoTao || 'Chính quy',
  });
  const nhap = schedule?.thoiGianNhapHoc || studentProfile?.ngayVaoTruongDisplay || '';
  const match = String(nhap).match(/(\d{1,2})\/(\d{4})$/);
  if (!match) return '';
  const startMonth = Number(match[1]);
  const startYear = Number(match[2]);
  const diff = (now.getFullYear() - startYear) * 12 + (now.getMonth() + 1 - startMonth);
  if (diff < 0) return '0';
  return String(Math.min(diff, 72));
};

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

const isRankAtLeastKha = (value) => ['kha', 'gioi', 'xuatsac', 'tot'].includes(normText(value));
const isRankAtLeastGioi = (value) => ['gioi', 'xuatsac'].includes(normText(value));

const parseScore = (value) => {
  const raw = String(value ?? '').trim().replace(',', '.');
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 10) return NaN;
  return n;
};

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
        return { valid: false, message: 'Điểm trung bình các môn lớp 12 phải là số từ 0 đến 10.' };
      }
      const mathScore = scoreEntries[0].val;
      const providedScores = scoreEntries.filter((s) => s.val !== null);
      const hasValidSubjectSet = mathScore !== null && providedScores.length >= 2;
      const avg = hasValidSubjectSet
        ? providedScores.reduce((sum, s) => sum + s.val, 0) / providedScores.length
        : null;

      if (mode === 'thpt_rank') {
        if (mixedCurricula) {
          return {
            valid: false,
            message:
              'Không thể chọn đồng thời «Tốt» (CT GDPT 2018) và «Giỏi» (CT cũ 2006) trên cùng một học bạ THPT.',
          };
        }
        if (!allThreeKha) {
          return {
            valid: false,
            message:
              'Mục 2a — Điều kiện 1: cần chọn đủ xếp loại học lực cả 3 năm THPT (lớp 10, 11, 12) đạt từ mức Khá trở lên.',
          };
        }
        return { valid: true, message: '' };
      }

      if (mode === 'grade12_scores') {
        if (!hasValidSubjectSet) {
          return {
            valid: false,
            message:
              'Mục 2a — Điều kiện 2: vui lòng nhập điểm TB lớp 12 môn Toán và các môn học trong tổ hợp (Vật lí, Hóa học, Sinh học — tối thiểu 2 môn).',
          };
        }
        if (avg < 8.0) {
          return {
            valid: false,
            message: `Điểm trung bình ${providedScores.length} môn lớp 12 (${providedScores.map((s) => s.label).join(', ')}) là ${avg.toFixed(2)} (chưa đạt mức tối thiểu 8,00).`,
          };
        }
        return { valid: true, message: '' };
      }

      if (!allThreeKha && !(avg !== null && avg >= 8.0)) {
        return {
          valid: false,
          message:
            'Chưa đủ điều kiện vay vốn STEM năm nhất (Thông báo 125/TB-ĐHKTCN): cần học lực 3 năm THPT từ Khá trở lên HOẶC điểm TB lớp 12 của các môn Toán, Vật lí, Hóa học, Sinh học đạt từ 8,0 trở lên.',
        };
      }
      return { valid: true, message: '' };
    }

    const prevRank = String(fields.XEP_LOAI_NAM_TRUOC || '').trim();
    const prevScoreRaw = String(fields.DIEM_TB_NAM_TRUOC || '').trim();
    if (!prevScoreRaw) {
      return {
        valid: false,
        field: 'DIEM_TB_NAM_TRUOC',
        message: 'Vui lòng nhập điểm trung bình các môn năm học liền kề trước (theo Mục 2b Phụ lục 1, QĐ 29/2025/QĐ-TTg).',
      };
    }
    if (Number.isNaN(parseScore(prevScoreRaw))) {
      return {
        valid: false,
        field: 'DIEM_TB_NAM_TRUOC',
        message: 'Điểm trung bình năm học liền kề trước phải là số hợp lệ từ 0 đến 10.',
      };
    }
    if (!prevRank || !isRankAtLeastGioi(prevRank)) {
      return {
        valid: false,
        field: 'XEP_LOAI_NAM_TRUOC',
        message:
          'Chưa đủ điều kiện vay vốn STEM từ năm hai trở đi (Thông báo 125/TB-ĐHKTCN): xếp loại học tập năm học liền kề trước phải đạt từ loại Giỏi trở lên.',
      };
    }
    return { valid: true, message: '' };
  }

  if (kind === 'stem_annual') {
    const changed = normText(fields.DOI_NGANH || '') === 'co';
    if (changed) {
      const matched = findStemMajorMeta(fields.NGANH_THAY_DOI || fields.MA_NGANH_THAY_DOI || '');
      if (!matched) {
        return {
          valid: false,
          message: 'Vui lòng chọn ngành đào tạo thay đổi thuộc danh mục 17 ngành STEM theo QĐ 29/2025/QĐ-TTg.',
        };
      }
    }
    return { valid: true, message: '' };
  }

  return { valid: true, message: '' };
};

export const applyStemDerivedFields = (formData = {}, { loaiDon, studentProfile, stemConfig = null } = {}) => {
  const kind = resolveStemLoanKind(loaiDon);
  if (!kind) return formData;

  const next = { ...formData };
  const configuredTuition =
    Number(stemConfig?.defaultTuitionPerMonth) > 0
      ? Math.round(Number(stemConfig.defaultTuitionPerMonth))
      : DEFAULT_STEM_TUITION_VND;
  const allowEdit = stemConfig?.allowStudentEditTuition !== false;
  const gross = allowEdit
    ? parseVndAmount(next.HOC_PHI_THANG) || configuredTuition
    : configuredTuition;
  if (!allowEdit) {
    next.HOC_PHI_THANG = formatVndAmount(configuredTuition);
  }
  const remaining = computeRemainingTuition({
    hocPhiThang: gross,
    hoTroTaiChinh: next.HO_TRO_TAI_CHINH,
    hocBong: next.HOC_BONG,
    mienGiamKhac: next.MIEN_GIAM_KHAC,
  });
  next.HOC_PHI_CON_LAI = formatVndAmount(remaining);

  const majorMeta = findStemMajorMeta(next.NGANH || next.MA_NGANH || studentProfile?.nganh || '');
  if (majorMeta) {
    next.MA_NGANH = majorMeta.maNganh;
  }

  if (kind === 'stem_first') {
    for (const [fieldKey, tickKey] of Object.entries(STEM_FIELD_TICK_KEYS)) {
      next[tickKey] = majorMeta?.fieldKey === fieldKey ? CHECKED_MARK : EMPTY_MARK;
    }
  }

  if (kind === 'stem_annual') {
    const changed = normText(next.DOI_NGANH || '') === 'co';
    next.TICK_DOI_NGANH_CO = changed ? CHECKED_MARK : EMPTY_MARK;
    next.TICK_DOI_NGANH_KHONG = changed ? EMPTY_MARK : CHECKED_MARK;
    if (changed) {
      const matched = findStemMajorMeta(next.NGANH_THAY_DOI || next.MA_NGANH_THAY_DOI || '');
      next.TICK_DOI_NGANH_STEM_CO = matched ? CHECKED_MARK : EMPTY_MARK;
      next.TICK_DOI_NGANH_STEM_KHONG = matched ? EMPTY_MARK : CHECKED_MARK;
      if (matched) {
        next.NGANH_THAY_DOI = matched.tenNganh;
        next.MA_NGANH_THAY_DOI = matched.maNganh;
      }
    } else {
      next.TICK_DOI_NGANH_STEM_CO = EMPTY_MARK;
      next.TICK_DOI_NGANH_STEM_KHONG = EMPTY_MARK;
    }
  }

  return next;
};
