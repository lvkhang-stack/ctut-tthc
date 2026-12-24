import crypto from 'crypto';
import DocumentNumberCounter from './documentNumberCounter.model.js';
import GeneratedFile from '../convertFileAndSubmit/GeneratedFile.model.js';
import LoaiDon from '../importForms/LoaiDon.model.js';
import Signature from '../signatures/signature.model.js';
import { getStudentPortalUrl } from '../../config/clientUrls.js';
import { readStoredFileBuffer } from '../../shared/storage/privateRawStorage.js';
import { resolveStemLoanKind } from '../../shared/utils/stemLoan.js';
import { resolveNvqsEligibilityKind } from '../../shared/utils/nvqsEligibility.js';
import { buildStructuredSubmissionFileName } from '../../shared/utils/submissionFileName.js';
import { ROLE_LABELS } from '../../config/roles.js';
import { NotFoundError, ValidationError } from '../../shared/errors/AppError.js';

const normalizeText = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export const sanitizeDocumentCode = (raw) =>
  String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9_-]+/g, '')
    .slice(0, 20);

/**
 * Suy diễn mã viết tắt Z mặc định cho loại văn bản nếu chưa cấu hình thủ công.
 * Ví dụ: XNSV, NVQS, NVQSTH, STEM1, STEM2.
 */
export const resolveDocumentCode = (loaiDon = null, fallbackName = '') => {
  const configured = sanitizeDocumentCode(loaiDon?.maVietTat);
  if (configured) return configured;

  const stemKind = loaiDon ? resolveStemLoanKind(loaiDon) : null;
  if (stemKind === 'stem_first') return 'STEM1';
  if (stemKind === 'stem_annual') return 'STEM2';

  const nvqsKind = loaiDon ? resolveNvqsEligibilityKind(loaiDon) : null;
  if (nvqsKind === 'nvqs_after_grad') return 'NVQSTH';
  if (nvqsKind === 'nvqs_before_grad') return 'NVQS';

  const blob = normalizeText(
    [loaiDon?.tenDon, loaiDon?.templateFile, fallbackName].filter(Boolean).join(' '),
  );
  if (blob.includes('stem') && (blob.includes('phu luc 2') || blob.includes('hang nam'))) {
    return 'STEM2';
  }
  if (blob.includes('stem')) return 'STEM1';
  if (blob.includes('nghia vu quan su') || blob.includes('nvqs')) {
    return blob.includes('tre') ? 'NVQSTH' : 'NVQS';
  }
  if (
    blob.includes('xac nhan') &&
    (blob.includes('sinh vien') || blob.includes('tinh trang hoc tap') || blob.includes('qd 50') || blob.includes('vay von'))
  ) {
    return 'XNSV';
  }

  const words = normalizeText(loaiDon?.tenDon || fallbackName)
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const initials = words
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 8);
  return sanitizeDocumentCode(initials) || 'VB';
};

/** Năm theo múi giờ Việt Nam (GMT+7) để reset STT chuẩn 01/01 – 31/12 */
export const getVietnamYear = (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date);
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  const vn = new Date(safe.getTime() + 7 * 60 * 60 * 1000);
  return vn.getUTCFullYear();
};

/** Định dạng số văn bản chuẩn CTUT: X.Y – Z (VD: 1.2027 – XNSV) */
export const formatDocumentNumber = ({ seq, year, code }) => {
  const cleanCode = sanitizeDocumentCode(code) || 'VB';
  return `${Number(seq)}.${Number(year)} – ${cleanCode}`;
};

export const buildPublicVerifyUrl = (verifyToken) => {
  const base = String(getStudentPortalUrl() || 'http://localhost:5174').replace(/\/+$/, '');
  return `${base}/verify/${encodeURIComponent(String(verifyToken || '').trim())}`;
};

/**
 * Cấp số văn bản X.Y – Z và mã QR tra cứu cho hồ sơ (idempotent — gọi lại khi retry ký số sẽ giữ nguyên số đã cấp).
 */
export const ensureDocumentNumberAndVerifyToken = async (
  fileDocOrId,
  { loaiDon = null, issuedAt = new Date() } = {},
) => {
  const file =
    fileDocOrId && typeof fileDocOrId === 'object' && typeof fileDocOrId.save === 'function'
      ? fileDocOrId
      : await GeneratedFile.findById(fileDocOrId?._id || fileDocOrId);

  if (!file) {
    throw new NotFoundError('Không tìm thấy hồ sơ để cấp số văn bản');
  }

  if (file.documentNumber && file.verifyToken) {
    return {
      documentNumber: file.documentNumber,
      seq: file.documentNumberSeq,
      year: file.documentNumberYear,
      code: file.documentNumberCode,
      issuedAt: file.issuedAt || issuedAt,
      verifyToken: file.verifyToken,
      verifyUrl: buildPublicVerifyUrl(file.verifyToken),
      alreadyIssued: true,
    };
  }

  const form = loaiDon || (file.loaiDonId ? await LoaiDon.findById(file.loaiDonId).lean() : null);
  const effectiveIssuedAt = file.issuedAt || issuedAt || new Date();
  const year = getVietnamYear(effectiveIssuedAt);
  const code = resolveDocumentCode(form, file.tenDon);

  let documentNumber = file.documentNumber;
  let seq = file.documentNumberSeq;
  let finalYear = file.documentNumberYear || year;
  let finalCode = file.documentNumberCode || code;

  if (!documentNumber) {
    const counter = await DocumentNumberCounter.findOneAndUpdate(
      { year, code },
      { $inc: { seq: 1 } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    seq = counter.seq;
    finalYear = year;
    finalCode = code;
    documentNumber = formatDocumentNumber({ seq, year: finalYear, code: finalCode });
  }

  const verifyToken = file.verifyToken || crypto.randomBytes(16).toString('hex');

  file.documentNumber = documentNumber;
  file.documentNumberSeq = seq;
  file.documentNumberYear = finalYear;
  file.documentNumberCode = finalCode;
  file.issuedAt = effectiveIssuedAt;
  file.verifyToken = verifyToken;
  await file.save();

  return {
    documentNumber,
    seq,
    year: finalYear,
    code: finalCode,
    issuedAt: effectiveIssuedAt,
    verifyToken,
    verifyUrl: buildPublicVerifyUrl(verifyToken),
    alreadyIssued: false,
  };
};

/**
 * Tra cứu Sổ quản lý số văn bản (Admin, Chuyên viên phòng, Trưởng/Phó phòng, Ban Giám hiệu).
 */
export const listDocumentNumbers = async ({
  year,
  code,
  search,
  status,
  page = 1,
  limit = 20,
} = {}) => {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 20));

  const query = {
    documentNumber: { $ne: null },
  };
  if (year && Number.isFinite(Number(year))) {
    query.documentNumberYear = Number(year);
  }
  if (code && String(code).trim()) {
    query.documentNumberCode = sanitizeDocumentCode(code);
  }
  if (status && String(status).trim() && status !== 'all') {
    query.trangThai = String(status).trim();
  }

  const trimmedSearch = String(search || '').trim();
  if (trimmedSearch) {
    const escaped = trimmedSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    query.$or = [
      { documentNumber: regex },
      { tenDon: regex },
      { tenNguoiGui: regex },
      { documentNumberCode: regex },
    ];
  }

  const [total, items, counters, distinctYears, distinctCodes] = await Promise.all([
    GeneratedFile.countDocuments(query),
    GeneratedFile.find(query)
      .sort({ documentNumberYear: -1, issuedAt: -1, documentNumberSeq: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .populate({
        path: 'submittedBy',
        select: 'fullName email studentId lopId sinhVienId',
        populate: [
          { path: 'lopId', select: 'name code' },
          { path: 'sinhVienId', select: 'lopHoc maSV' },
        ],
      })
      .populate('loaiDonId', 'tenDon maVietTat validityDays')
      .populate({
        path: 'workflowInstanceId',
        select: 'status completedAt steps',
        populate: { path: 'steps.handledBy', select: 'fullName role email' },
      })
      .lean(),
    DocumentNumberCounter.find(
      year && Number.isFinite(Number(year)) ? { year: Number(year) } : {},
    )
      .sort({ year: -1, code: 1 })
      .lean(),
    GeneratedFile.distinct('documentNumberYear', { documentNumber: { $ne: null } }),
    GeneratedFile.distinct('documentNumberCode', { documentNumber: { $ne: null } }),
  ]);

  const rows = items.map((item) => {
    const wf = item.workflowInstanceId;
    const signedSteps = (wf?.steps || []).filter((s) => s.action === 'signed' || s.action === 'hand_signed');
    const lastSignerStep = signedSteps[signedSteps.length - 1] || null;
    const student = item.submittedBy || {};
    const studentCode = student.studentId || student.sinhVienId?.maSV || '';
    const studentClass = student.sinhVienId?.lopHoc || student.lopId?.name || '';
    return {
      _id: String(item._id),
      submissionCode: String(item._id).slice(-6).toUpperCase(),
      documentNumber: item.documentNumber,
      seq: item.documentNumberSeq,
      year: item.documentNumberYear,
      code: item.documentNumberCode,
      formName: item.tenDon || item.loaiDonId?.tenDon || '',
      studentName: item.tenNguoiGui || student.fullName || '',
      studentCode,
      studentClass,
      trangThai: item.trangThai,
      issuedAt: item.issuedAt || wf?.completedAt || item.updatedAt,
      fileUrl: item.duongDanFile,
      verifyToken: item.verifyToken || null,
      verifyUrl: item.verifyToken ? buildPublicVerifyUrl(item.verifyToken) : null,
      signedByName: lastSignerStep?.handledBy?.fullName || '',
      signedByRole: lastSignerStep?.handledBy?.role
        ? ROLE_LABELS[lastSignerStep.handledBy.role] || lastSignerStep.handledBy.role
        : '',
    };
  });

  return {
    items: rows,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit) || 1,
    },
    summary: {
      counters,
      years: distinctYears.filter(Boolean).sort((a, b) => b - a),
      codes: distinctCodes.filter(Boolean).sort(),
    },
  };
};

/**
 * Kiểm tra & trả thông tin xác thực công khai qua mã QR (KHÔNG yêu cầu đăng nhập).
 * Không tiết lộ dữ liệu nhạy cảm (CCCD, SĐT, địa chỉ).
 */
export const getPublicVerificationByToken = async (rawToken) => {
  const token = String(rawToken || '').trim();
  if (!token || !/^[a-f0-9]{16,64}$/i.test(token)) {
    throw new NotFoundError('Mã xác thực văn bản không hợp lệ hoặc không tồn tại');
  }

  const file = await GeneratedFile.findOne({ verifyToken: token })
    .populate({
      path: 'submittedBy',
      select: 'fullName studentId lopId sinhVienId',
      populate: [
        { path: 'lopId', select: 'name code' },
        { path: 'sinhVienId', select: 'lopHoc maSV' },
      ],
    })
    .populate('loaiDonId', 'tenDon maVietTat validityDays')
    .lean();

  if (!file) {
    throw new NotFoundError('Không tìm thấy văn bản tương ứng với mã QR này');
  }

  const signatures = await Signature.find({
    generatedFileId: file._id,
    status: { $in: ['signed', 'verified'] },
  })
    .sort({ stepOrder: 1, signedAt: 1 })
    .populate('signedBy', 'fullName role')
    .lean();

  const student = file.submittedBy || {};
  const studentCode = student.studentId || student.sinhVienId?.maSV || '';
  const studentClass = student.sinhVienId?.lopHoc || student.lopId?.name || '';
  const isApproved = file.trangThai === 'da_duyet';
  const validityDays =
    typeof file.loaiDonId?.validityDays === 'number' ? file.loaiDonId.validityDays : 60;
  const issuedAt = file.issuedAt || file.updatedAt || file.createdAt;
  const expiresAt =
    validityDays > 0 && issuedAt
      ? new Date(new Date(issuedAt).getTime() + validityDays * 24 * 60 * 60 * 1000)
      : null;

  return {
    valid: isApproved,
    trangThai: file.trangThai,
    documentNumber: file.documentNumber || null,
    documentNumberCode: file.documentNumberCode || null,
    submissionCode: String(file._id).slice(-6).toUpperCase(),
    formName: file.tenDon || file.loaiDonId?.tenDon || 'Văn bản xác nhận điện tử',
    studentName: file.tenNguoiGui || student.fullName || '',
    studentCode,
    studentClass,
    issuedAt,
    expiresAt,
    validityDays,
    issuerUnit: 'Trường Đại học Kỹ thuật - Công nghệ Cần Thơ',
    managingDepartment: 'Phòng Công tác chính trị - Quản lý sinh viên - Khởi nghiệp',
    signers: signatures
      .filter((sig) => sig.signedBy?.role !== 'student')
      .map((sig) => ({
        fullName: sig.signedBy?.fullName || '',
        roleLabel: ROLE_LABELS[sig.signedBy?.role] || sig.signedBy?.role || '',
        signatureType:
          sig.provider === 'handwritten'
            ? 'Ký tay điện tử'
            : sig.signatureType === 'initial'
              ? 'Ký nháy'
              : 'Ký số chính thức',
        providerLabel:
          sig.meta?.providerLabel ||
          (sig.provider === 'smartca_vnpt'
            ? 'VNPT SmartCA'
            : sig.provider === 'handwritten'
              ? 'Chữ ký tay'
              : sig.provider === 'usb_token'
                ? 'USB Token'
                : sig.provider),
        padesEmbedded: Boolean(sig.meta?.padesEmbedded),
        signedAt: sig.signedAt || sig.createdAt,
      })),
    pdfPath: `/api/v1/public/verify/${encodeURIComponent(token)}/pdf`,
    downloadPath: `/api/v1/public/verify/${encodeURIComponent(token)}/pdf?download=1`,
  };
};

export const getPublicVerifiedPdf = async (rawToken) => {
  const token = String(rawToken || '').trim();
  if (!token || !/^[a-f0-9]{16,64}$/i.test(token)) {
    throw new NotFoundError('Mã xác thực văn bản không hợp lệ');
  }

  const file = await GeneratedFile.findOne({ verifyToken: token })
    .populate('submittedBy', 'fullName studentId maSV')
    .lean();

  if (!file) {
    throw new NotFoundError('Không tìm thấy văn bản tương ứng với mã QR này');
  }
  if (file.trangThai !== 'da_duyet') {
    throw new ValidationError('Văn bản này chưa được ban hành hoàn tất hoặc đã bị hủy/thu hồi.');
  }

  const buffer = await readStoredFileBuffer(file.duongDanFile);
  const student = file.submittedBy || {};
  const fileName = buildStructuredSubmissionFileName({
    studentCode: student.studentId || student.maSV || '',
    studentName: file.tenNguoiGui || student.fullName || '',
    formName: file.documentNumber ? `${file.documentNumber}_${file.tenDon || ''}` : file.tenDon || 'VanBan',
    submissionCode: String(file._id).slice(-6).toUpperCase(),
    ext: 'pdf',
  });

  return { buffer, fileName };
};
