import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import XLSX from 'xlsx';
import config from '../../config/index.js';
import { ROLES } from '../../config/roles.js';
import { isCloudinaryConfigured } from '../../config/cloudinary.js';
import { uploadPrivateRawFile } from '../../shared/storage/privateRawStorage.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors/AppError.js';
import {
  applyVayVonDerivedFields,
  formatVndDots,
  parseFinanceVndInput,
  requiresFinanceTuitionConfirmation,
  resolveEnrollmentYear,
} from '../../shared/utils/vayVonFields.js';
import GeneratedFile from '../convertFileAndSubmit/GeneratedFile.model.js';
import LoaiDon from '../importForms/LoaiDon.model.js';
import Signature from '../signatures/signature.model.js';
import SinhVien from '../organization/models/sinhVien.model.js';
import { getMyStudentProfile } from '../users/studentProfile.service.js';
import { getStemLoanConfig } from '../settings/settings.service.js';
import { writeAuditLog } from '../auditLogs/auditLog.service.js';
import { renderSubmissionFieldsToPdfBuffer } from '../convertFileAndSubmit/convertFileAndSubmit.controller.js';
import * as workflowRepository from './workflow.repository.js';
import { getCurrentStepDef } from './engines/workflowEngine.js';
import { isSubmissionInApproverScope, userCanHandleWorkflowStep } from './workflowScope.js';
import User from '../users/user.model.js';

const STAFF_SCOPE_SELECT =
  'email fullName role khoaId boMonId lopId giangVienId studentId sinhVienId isActive department faculty';

const TUITION_MANAGER_ROLES = new Set([
  ROLES.ADMIN,
  ROLES.PHONG_ASSISTANT,
  ROLES.DEPARTMENT_HEAD,
  ROLES.DEPUTY_DEPARTMENT_HEAD,
]);

const normHeader = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const formatVnDate = (value) => {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(value.trim())) {
    return value.trim();
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(d);
  const dd = parts.find((p) => p.type === 'day')?.value || '';
  const mm = parts.find((p) => p.type === 'month')?.value || '';
  const yyyy = parts.find((p) => p.type === 'year')?.value || '';
  return dd && mm && yyyy ? `${dd}/${mm}/${yyyy}` : '';
};

const formatVnDateTime = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value || '';
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}`;
};

const formatVnFileStamp = (now = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
};

/** Chặn duyệt hồ sơ nếu biểu mẫu yêu cầu xác nhận học phí từ Phòng KH-TC nhưng chưa cập nhật */
export const assertTuitionReadyForApproval = (file) => {
  if (!file?.tuitionVerification?.required) return;
  if (file.tuitionVerification.status === 'updated') return;
  const code = String(file._id || '').slice(-6).toUpperCase();
  throw new ValidationError(
    `Hồ sơ ${code} đang chờ Phòng KH-TC cập nhật học phí. Vui lòng xuất/nhập Excel học phí hoặc bấm «Cập nhật học phí» trước khi duyệt.`,
  );
};

const assertCanManageTuition = (user) => {
  if (!user || !TUITION_MANAGER_ROLES.has(user.role)) {
    throw new ForbiddenError('Bạn không có quyền xuất hoặc cập nhật học phí xác nhận từ Phòng KH-TC.');
  }
};

const loadEligibleTuitionEntriesForUser = async (userLike) => {
  const userId = userLike?.id || userLike?._id;
  if (!userId) return [];
  const staff = await User.findById(userId).select(STAFF_SCOPE_SELECT);
  if (!staff || staff.isActive === false) return [];
  assertCanManageTuition(staff);

  const instances = await workflowRepository.findActiveInstances();
  const entries = [];
  const loaiDonCache = new Map();

  for (const instance of instances) {
    const file = instance.generatedFileId;
    if (!file || !['cho_duyet', 'tre_han'].includes(file.trangThai)) continue;

    // Nhận diện cả hồ sơ mới (đã đánh dấu tuitionVerification.required) lẫn hồ sơ cũ thuộc loại đơn có TONG_HOC_PHI_DA_NOP
    let required = Boolean(file.tuitionVerification?.required);
    if (!required && file.loaiDonId) {
      const ldKey = String(file.loaiDonId._id || file.loaiDonId);
      if (!loaiDonCache.has(ldKey)) {
        const ld = await LoaiDon.findById(ldKey).select('chiTiet').lean();
        loaiDonCache.set(ldKey, requiresFinanceTuitionConfirmation(ld));
      }
      required = Boolean(loaiDonCache.get(ldKey));
    }
    if (!required) continue;

    if (staff.role !== ROLES.ADMIN) {
      const workflow = instance.workflowId || (await workflowRepository.findWorkflowById(instance.workflowId));
      if (!workflow) continue;
      const currentStep = getCurrentStepDef(workflow, instance.currentStepOrder);
      if (!currentStep) continue;
      if (!(await userCanHandleWorkflowStep(staff, currentStep, file))) continue;
      if (!(await isSubmissionInApproverScope(staff, file, currentStep))) continue;
    }

    entries.push({ instance, file });
  }

  return entries;
};

const buildStudentInfoLookup = async (files) => {
  const sinhVienIds = [];
  const userIds = [];
  const studentCodes = [];

  for (const file of files) {
    const sub = file?.submittedBy;
    if (sub?.sinhVienId) sinhVienIds.push(sub.sinhVienId);
    if (sub?._id) userIds.push(sub._id);
    if (sub?.studentId) studentCodes.push(String(sub.studentId).trim().toUpperCase());
    if (file?.formDataSnapshot?.MSSV) {
      studentCodes.push(String(file.formDataSnapshot.MSSV).trim().toUpperCase());
    }
  }

  const orClauses = [];
  if (sinhVienIds.length) orClauses.push({ _id: { $in: sinhVienIds } });
  if (userIds.length) orClauses.push({ userId: { $in: userIds } });
  if (studentCodes.length) orClauses.push({ maSV: { $in: [...new Set(studentCodes)] } });

  const svDocs = orClauses.length
    ? await SinhVien.find({ $or: orClauses })
        .populate('khoaId', 'name code')
        .populate('boMonId', 'name code')
        .populate('lopId', 'name code khoaHoc')
        .lean()
    : [];

  const byId = new Map();
  const byUserId = new Map();
  const byMaSV = new Map();

  for (const sv of svDocs) {
    byId.set(String(sv._id), sv);
    if (sv.userId) byUserId.set(String(sv.userId), sv);
    if (sv.maSV) byMaSV.set(String(sv.maSV).trim().toUpperCase(), sv);
  }

  return (file) => {
    const sub = file?.submittedBy;
    const snap = file?.formDataSnapshot || {};
    const sv =
      (sub?.sinhVienId && byId.get(String(sub.sinhVienId))) ||
      (sub?._id && byUserId.get(String(sub._id))) ||
      (sub?.studentId && byMaSV.get(String(sub.studentId).trim().toUpperCase())) ||
      (snap.MSSV && byMaSV.get(String(snap.MSSV).trim().toUpperCase())) ||
      null;

    const maSV = sv?.maSV || sub?.studentId || snap.MSSV || '';
    const fullName = sv?.fullName || file?.tenNguoiGui || sub?.fullName || snap.HO_TEN || '';
    const dateOfBirth = formatVnDate(sv?.dateOfBirth) || String(snap.NGAY_SINH || '').trim();
    const lop = sv?.lopId?.name || sv?.lopHoc || String(snap.LOP || '').trim();
    const nganh = sv?.nganh || sv?.boMonId?.name || String(snap.NGANH || '').trim();
    const khoa = sv?.khoaId?.name || String(snap.KHOA || '').trim();
    const khoaHoc =
      resolveEnrollmentYear(
        sv?.khoaHoc || sv?.lopId?.khoaHoc || snap.KHOA_HOC,
        sv?.ngayVaoTruong || snap.THOI_GIAN_NHAP_HOC || '',
      ) ||
      sv?.khoaHoc ||
      String(snap.KHOA_HOC || '').trim();

    return { maSV, fullName, dateOfBirth, lop, nganh, khoa, khoaHoc };
  };
};

const rebuildFieldsForLegacySubmission = async (file, loaiDon, studentProfile) => {
  const existing = file?.formDataSnapshot && typeof file.formDataSnapshot === 'object'
    ? { ...file.formDataSnapshot }
    : {};
  if (Object.keys(existing).length > 0) {
    return existing;
  }

  // Fallback nhẹ cho hồ sơ nộp trước bản cập nhật này (chưa có formDataSnapshot)
  const fields = {};
  for (const item of loaiDon?.chiTiet || []) {
    if (item?.placeHolder) fields[item.placeHolder] = '';
  }
  if (studentProfile) {
    const p = studentProfile;
    const setIf = (k, v) => {
      if (k in fields && v != null && String(v).trim()) fields[k] = String(v).trim();
    };
    setIf('HO_TEN', p.fullName || file.tenNguoiGui);
    setIf('NGAY_SINH', p.dateOfBirthDisplay);
    setIf('GIOI_TINH', p.genderDisplay);
    setIf('CCCD', p.soCCCD);
    setIf('NGAY_CAP_CCCD', p.ngayCapCCCDDisplay);
    setIf('NOI_CAP_CCCD', p.noiCapCCCD);
    setIf('NGANH', p.nganh);
    setIf('HE_DAO_TAO', p.dienDaoTao || 'Đại học');
    setIf('LOAI_HINH_DAO_TAO', p.loaiHinhDaoTao || 'Chính quy');
    setIf('KHOA_HOC', p.khoaHoc);
    setIf('LOP', p.lopHoc || p.lop?.name);
    setIf('MSSV', p.maSV);
    setIf('SDT', p.phone);
    setIf('KHOA', p.khoa?.name);
    setIf('THOI_GIAN_NHAP_HOC', p.ngayVaoTruongDisplay);
    setIf('THOI_GIAN_TOT_NGHIEP', p.thoiGianTotNghiepDuKien);
    setIf('TRANG_THAI_HOC_TAP', p.status || 'dang_hoc');
  }
  const created = new Date(file.createdAt || Date.now());
  const vn = new Date(created.getTime() + 7 * 60 * 60 * 1000);
  if ('NGAY_LAM_DON' in fields) {
    fields.NGAY_LAM_DON = 'THANG_LAM_DON' in fields
      ? String(vn.getUTCDate()).padStart(2, '0')
      : formatVnDate(created);
  }
  if ('THANG_LAM_DON' in fields) fields.THANG_LAM_DON = String(vn.getUTCMonth() + 1).padStart(2, '0');
  if ('NAM_LAM_DON' in fields) fields.NAM_LAM_DON = String(vn.getUTCFullYear());
  return fields;
};

/**
 * Cập nhật 2 số liệu học phí do Phòng KH-TC xác nhận cho 1 hồ sơ và tự động tái tạo bản PDF mới.
 */
export const updateSubmissionTuition = async (
  fileId,
  { monthlyFee: rawMonthly, totalPaidFee: rawTotal, user, source = 'manual', auditContext = {} },
) => {
  assertCanManageTuition(user);

  const monthlyFee = parseFinanceVndInput(rawMonthly);
  const totalPaidFee = parseFinanceVndInput(rawTotal);

  if (monthlyFee === null || Number.isNaN(monthlyFee) || monthlyFee <= 0) {
    throw new ValidationError('Số tiền học phí phải nộp (đồng/tháng) phải là số nguyên dương hợp lệ.');
  }
  if (totalPaidFee === null || Number.isNaN(totalPaidFee) || totalPaidFee < 0) {
    throw new ValidationError('Tổng học phí HSSV đã nộp trong khóa học (đồng) phải là số hợp lệ (≥ 0).');
  }

  const file = await GeneratedFile.findById(fileId);
  if (!file) {
    throw new NotFoundError('Không tìm thấy hồ sơ.');
  }
  if (!['cho_duyet', 'tre_han'].includes(file.trangThai)) {
    throw new ValidationError('Chỉ có thể cập nhật học phí cho hồ sơ đang chờ xử lý.');
  }

  const loaiDon = file.loaiDonId ? await LoaiDon.findById(file.loaiDonId) : null;
  if (!loaiDon?.templateFile) {
    throw new NotFoundError('Không tìm thấy biểu mẫu Word gốc để tái tạo bản PDF.');
  }

  const isTuitionForm =
    Boolean(file.tuitionVerification?.required) || requiresFinanceTuitionConfirmation(loaiDon);
  if (!isTuitionForm) {
    throw new ValidationError('Biểu mẫu này không thuộc nhóm cần xác nhận học phí từ Phòng KH-TC.');
  }

  // Không ghi đè PDF nếu đã có cán bộ ký số / ký tay lên tài liệu
  const staffSigCount = await Signature.countDocuments({
    generatedFileId: file._id,
    signerRole: { $ne: ROLES.STUDENT },
  });
  if (staffSigCount > 0) {
    throw new ValidationError(
      'Hồ sơ đã có chữ ký của cán bộ, không thể thay đổi số liệu học phí và tái tạo lại PDF.',
    );
  }

  // Kiểm tra phạm vi xử lý đối với tài khoản không phải Admin
  if (user.role !== ROLES.ADMIN) {
    const staff = await User.findById(user.id || user._id).select(STAFF_SCOPE_SELECT);
    const instance = await workflowRepository.findInstanceByGeneratedFile(file._id);
    const workflow = instance?.workflowId || (instance && (await workflowRepository.findWorkflowById(instance.workflowId)));
    const currentStep = workflow ? getCurrentStepDef(workflow, instance.currentStepOrder) : null;
    if (
      !staff ||
      !instance ||
      !currentStep ||
      !(await userCanHandleWorkflowStep(staff, currentStep, instance.generatedFileId)) ||
      !(await isSubmissionInApproverScope(staff, instance.generatedFileId, currentStep))
    ) {
      throw new ForbiddenError('Hồ sơ này không nằm trong bước hoặc phạm vi xử lý của bạn.');
    }
  }

  const [studentProfile, stemConfig] = await Promise.all([
    file.submittedBy ? getMyStudentProfile(file.submittedBy).catch(() => null) : Promise.resolve(null),
    getStemLoanConfig().catch(() => null),
  ]);

  const baseFields = await rebuildFieldsForLegacySubmission(file, loaiDon, studentProfile);
  const derivedFields = applyVayVonDerivedFields(baseFields, {
    studentProfile,
    stemConfig,
    confirmedTuition: { monthlyFee, totalPaidFee },
    now: file.createdAt ? new Date(file.createdAt) : new Date(),
  });

  const pdfBuffer = await renderSubmissionFieldsToPdfBuffer({
    templateUrl: loaiDon.templateFile,
    fields: derivedFields,
    savedSignatureFiles: file.savedSignatureFiles || null,
  });

  const idTag = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  let newFileUrl = '';
  if (isCloudinaryConfigured()) {
    const tempDir = path.join(process.cwd(), 'temp');
    await fs.promises.mkdir(tempDir, { recursive: true });
    const tempPdf = path.join(tempDir, `tuition-${idTag}.pdf`);
    try {
      await fs.promises.writeFile(tempPdf, pdfBuffer);
      const uploaded = await uploadPrivateRawFile(tempPdf, {
        folder: 'generated-files',
        publicId: `generated-tuition-${idTag}`,
        format: 'pdf',
      });
      newFileUrl = uploaded.secure_url;
    } finally {
      await fs.promises.unlink(tempPdf).catch(() => {});
    }
  } else {
    const keepDir = path.resolve(process.cwd(), config.upload.dir || './uploads', 'submissions');
    await fs.promises.mkdir(keepDir, { recursive: true });
    const persistedPath = path.join(keepDir, `generated-tuition-${idTag}.pdf`);
    await fs.promises.writeFile(persistedPath, pdfBuffer);
    newFileUrl = persistedPath.replace(/\\/g, '/');
  }

  const monthlyFeeText = formatVndDots(monthlyFee);
  const totalPaidFeeText = formatVndDots(totalPaidFee);
  const now = new Date();

  file.duongDanFile = newFileUrl;
  file.fileMimeType = 'application/pdf';
  file.formDataSnapshot = derivedFields;
  file.tuitionVerification = {
    required: true,
    status: 'updated',
    monthlyFee,
    totalPaidFee,
    monthlyFeeText,
    totalPaidFeeText,
    exportedAt: file.tuitionVerification?.exportedAt || null,
    updatedAt: now,
    updatedBy: user.id || user._id || null,
    source: source === 'excel' ? 'excel' : 'manual',
  };
  await file.save();

  void writeAuditLog({
    userId: user.id || user._id || null,
    action: 'workflow.tuition_updated',
    entityType: 'GeneratedFile',
    entityId: file._id,
    metadata: {
      submissionCode: String(file._id).slice(-6).toUpperCase(),
      monthlyFee,
      totalPaidFee,
      source: source === 'excel' ? 'excel' : 'manual',
    },
    ...auditContext,
  });

  return {
    submissionId: String(file._id),
    submissionCode: String(file._id).slice(-6).toUpperCase(),
    fileUrl: file.duongDanFile,
    tuitionStatus: 'updated',
    tuitionMonthlyFee: monthlyFee,
    tuitionTotalPaidFee: totalPaidFee,
    tuitionMonthlyFeeText: monthlyFeeText,
    tuitionTotalPaidFeeText: totalPaidFeeText,
    tuitionUpdatedAt: now.toISOString(),
  };
};

const EXCEL_HEADERS = [
  'STT',
  'Mã hồ sơ',
  'MSSV',
  'Họ và tên',
  'Ngày sinh',
  'Lớp',
  'Ngành',
  'Khoa',
  'Khóa học',
  'Tên biểu mẫu',
  'Ngày nộp',
  'Số tiền học phí phải nộp (đồng/tháng)',
  'Tổng học phí HSSV đã nộp trong khóa học (đồng)',
];

/**
 * Xuất file Excel danh sách sinh viên có yêu cầu biểu mẫu cần Phòng KH-TC xác nhận học phí.
 */
export const exportTuitionExcelForFinance = async (
  user,
  { submissionIds = [], onlyPendingTuition = false } = {},
) => {
  const entries = await loadEligibleTuitionEntriesForUser(user);
  const idFilter = Array.isArray(submissionIds) && submissionIds.length > 0
    ? new Set(submissionIds.map((id) => String(id)))
    : null;

  let filtered = entries.filter(({ file }) => {
    if (idFilter && !idFilter.has(String(file._id))) return false;
    if (onlyPendingTuition && file.tuitionVerification?.status === 'updated') return false;
    return true;
  });

  if (filtered.length === 0) {
    throw new ValidationError(
      'Không có hồ sơ nào cần gửi Phòng KH-TC xác nhận học phí trong danh sách hiện tại.',
    );
  }

  // Sắp xếp theo thời gian nộp tăng dần để dễ đối chiếu trên Google Sheets
  filtered = filtered.sort(
    (a, b) => new Date(a.file.createdAt || 0).getTime() - new Date(b.file.createdAt || 0).getTime(),
  );

  const getStudentInfo = await buildStudentInfoLookup(filtered.map((e) => e.file));

  const rows = [EXCEL_HEADERS];
  const exportedIds = [];

  filtered.forEach(({ file }, idx) => {
    const info = getStudentInfo(file);
    const code = String(file._id).slice(-6).toUpperCase();
    const monthly =
      file.tuitionVerification?.status === 'updated' && file.tuitionVerification?.monthlyFee != null
        ? file.tuitionVerification.monthlyFeeText || formatVndDots(file.tuitionVerification.monthlyFee)
        : '';
    const totalPaid =
      file.tuitionVerification?.status === 'updated' && file.tuitionVerification?.totalPaidFee != null
        ? file.tuitionVerification.totalPaidFeeText || formatVndDots(file.tuitionVerification.totalPaidFee)
        : '';

    exportedIds.push(file._id);
    rows.push([
      idx + 1,
      code,
      info.maSV,
      info.fullName,
      info.dateOfBirth,
      info.lop,
      info.nganh,
      info.khoa,
      info.khoaHoc,
      file.tenDon || '',
      formatVnDateTime(file.createdAt),
      monthly,
      totalPaid,
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 },  // STT
    { wch: 12 }, // Mã hồ sơ
    { wch: 16 }, // MSSV
    { wch: 26 }, // Họ và tên
    { wch: 14 }, // Ngày sinh
    { wch: 15 }, // Lớp
    { wch: 28 }, // Ngành
    { wch: 28 }, // Khoa
    { wch: 11 }, // Khóa học
    { wch: 44 }, // Tên biểu mẫu
    { wch: 18 }, // Ngày nộp
    { wch: 36 }, // Học phí/tháng
    { wch: 42 }, // Tổng học phí đã nộp
  ];

  // Khóa định dạng Text (@) cho các cột mã, MSSV, ngày sinh, khóa học để Excel/Google Sheets không đổi định dạng
  const textColIndices = [1, 2, 4, 8, 10];
  for (let r = 1; r < rows.length; r += 1) {
    for (const c of textColIndices) {
      const addr = XLSX.utils.encode_cell({ r, c });
      if (ws[addr]) {
        ws[addr].t = 's';
        ws[addr].z = '@';
      }
    }
  }

  const guideRows = [
    ['HƯỚNG DẪN CẬP NHẬT HỌC PHÍ PHỐI HỢP PHÒNG KH-TC'],
    ['1. Phòng KH-TC chỉ cần điền số liệu vào 2 cột cuối trên sheet «DS_XacNhan_HocPhi»:'],
    ['   - Cột L: Số tiền học phí phải nộp (đồng/tháng) — VD: 1800000 hoặc 1.800.000'],
    ['   - Cột M: Tổng học phí HSSV đã nộp trong khóa học (đồng) — VD: 27000000 hoặc 27.000.000'],
    ['2. Không thay đổi nội dung cột «Mã hồ sơ» và «MSSV» để hệ thống tự đối khớp chính xác.'],
    ['3. Những sinh viên chưa có số liệu có thể để trống cả 2 cột học phí — hệ thống sẽ tự bỏ qua và giữ trạng thái chờ.'],
    ['4. Sau khi điền xong trên Google Sheets, Chuyên viên P.CTCT-QLSV-KN tải tệp Excel (.xlsx) xuống và nhập lại vào hệ thống.'],
  ];
  const wsGuide = XLSX.utils.aoa_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 96 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'DS_XacNhan_HocPhi');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Huong_dan');

  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  // Đánh dấu thời điểm đã xuất gửi Phòng KH-TC
  if (exportedIds.length) {
    await GeneratedFile.updateMany(
      { _id: { $in: exportedIds } },
      { $set: { 'tuitionVerification.exportedAt': new Date(), 'tuitionVerification.required': true } },
    );
  }

  return {
    buffer,
    fileName: `DS_XacNhan_HocPhi_PKHTC_${formatVnFileStamp()}.xlsx`,
    exportedCount: exportedIds.length,
  };
};

const detectColumnsFromHeader = (headerRow = []) => {
  const map = {
    submissionCode: -1,
    maSV: -1,
    fullName: -1,
    formName: -1,
    monthlyFee: -1,
    totalPaidFee: -1,
  };

  headerRow.forEach((cell, idx) => {
    const h = normHeader(cell);
    if (!h) return;
    if (map.submissionCode === -1 && (h === 'ma ho so' || h.includes('ma ho so') || h === 'ma don')) {
      map.submissionCode = idx;
    } else if (map.maSV === -1 && (h === 'mssv' || h === 'ma sv' || h === 'ma sinh vien')) {
      map.maSV = idx;
    } else if (map.fullName === -1 && (h === 'ho va ten' || h === 'ho ten' || h === 'sinh vien')) {
      map.fullName = idx;
    } else if (map.formName === -1 && (h.includes('bieu mau') || h.includes('ten don') || h.includes('loai ho so'))) {
      map.formName = idx;
    } else if (
      map.monthlyFee === -1 &&
      ((h.includes('hoc phi') && (h.includes('thang') || h.includes('phai nop'))) || h === 'hoc phi thang')
    ) {
      map.monthlyFee = idx;
    } else if (
      map.totalPaidFee === -1 &&
      (h.includes('tong hoc phi') || (h.includes('hoc phi') && h.includes('da nop')))
    ) {
      map.totalPaidFee = idx;
    }
  });

  return map;
};

/**
 * Nhập file Excel đã điền từ Phòng KH-TC (tải từ Google Sheets), đối khớp từng hồ sơ và tự động tái tạo PDF chuẩn.
 */
export const importTuitionExcelFromFinance = async (user, fileBuffer, auditContext = {}) => {
  assertCanManageTuition(user);

  if (!fileBuffer?.length) {
    throw new ValidationError('Tệp Excel trống hoặc không hợp lệ.');
  }

  let workbook;
  try {
    workbook = XLSX.read(fileBuffer, { type: 'buffer', raw: true });
  } catch {
    throw new ValidationError('Không đọc được tệp Excel. Vui lòng dùng định dạng .xlsx, .xls hoặc .csv.');
  }

  const sheetNames = workbook.SheetNames || [];
  if (!sheetNames.length) {
    throw new ValidationError('Tệp Excel không có trang tính nào.');
  }

  // Tìm sheet dữ liệu (ưu tiên DS_XacNhan_HocPhi hoặc sheet đầu tiên có đủ tiêu đề)
  let targetRows = null;
  let headerIdx = -1;
  let colMap = null;

  const orderedNames = [
    ...sheetNames.filter((n) => normHeader(n).includes('hoc phi') || normHeader(n).includes('xac nhan')),
    ...sheetNames.filter((n) => !normHeader(n).includes('hoc phi') && !normHeader(n).includes('xac nhan')),
  ];

  for (const name of orderedNames) {
    const sheet = workbook.Sheets[name];
    const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', blankrows: false });
    const scanLimit = Math.min(10, aoa.length);
    for (let i = 0; i < scanLimit; i += 1) {
      const detected = detectColumnsFromHeader(aoa[i]);
      if (
        (detected.submissionCode !== -1 || detected.maSV !== -1) &&
        detected.monthlyFee !== -1 &&
        detected.totalPaidFee !== -1
      ) {
        targetRows = aoa;
        headerIdx = i;
        colMap = detected;
        break;
      }
    }
    if (targetRows) break;
  }

  if (!targetRows || !colMap) {
    throw new ValidationError(
      'Không tìm thấy đúng các cột bắt buộc («Mã hồ sơ» hoặc «MSSV», «Số tiền học phí phải nộp (đồng/tháng)», «Tổng học phí HSSV đã nộp trong khóa học (đồng)»). Vui lòng dùng đúng mẫu Excel xuất từ hệ thống.',
    );
  }

  const entries = await loadEligibleTuitionEntriesForUser(user);
  const getStudentInfo = await buildStudentInfoLookup(entries.map((e) => e.file));

  const byCode = new Map();
  const byStudentAndForm = new Map();
  const byStudentList = new Map();

  for (const { file } of entries) {
    const code = String(file._id).slice(-6).toUpperCase();
    byCode.set(code, file);
    const info = getStudentInfo(file);
    const maSVKey = String(info.maSV || '').trim().toUpperCase();
    if (maSVKey) {
      const list = byStudentList.get(maSVKey) || [];
      list.push(file);
      byStudentList.set(maSVKey, list);
      byStudentAndForm.set(`${maSVKey}::${normHeader(file.tenDon)}`, file);
    }
  }

  const updated = [];
  const skipped = [];
  const errors = [];

  for (let i = headerIdx + 1; i < targetRows.length; i += 1) {
    const row = targetRows[i] || [];
    const excelRowNum = i + 1;

    const rawCode = colMap.submissionCode !== -1 ? String(row[colMap.submissionCode] ?? '').trim().toUpperCase() : '';
    const rawMaSV = colMap.maSV !== -1 ? String(row[colMap.maSV] ?? '').trim().toUpperCase() : '';
    const rawName = colMap.fullName !== -1 ? String(row[colMap.fullName] ?? '').trim() : '';
    const rawForm = colMap.formName !== -1 ? String(row[colMap.formName] ?? '').trim() : '';
    const rawMonthly = row[colMap.monthlyFee];
    const rawTotal = row[colMap.totalPaidFee];

    const isRowCompletelyEmpty = !rawCode && !rawMaSV && !rawName && String(rawMonthly ?? '').trim() === '' && String(rawTotal ?? '').trim() === '';
    if (isRowCompletelyEmpty) continue;

    const monthlyVal = parseFinanceVndInput(rawMonthly);
    const totalVal = parseFinanceVndInput(rawTotal);

    // Chị Hạnh Xuân chưa điền dòng này → bỏ qua nhẹ nhàng (không báo lỗi)
    if (monthlyVal === null && totalVal === null) {
      skipped.push({
        row: excelRowNum,
        submissionCode: rawCode,
        maSV: rawMaSV,
        fullName: rawName,
        reason: 'Chưa điền số liệu học phí',
      });
      continue;
    }

    if (monthlyVal === null || Number.isNaN(monthlyVal) || monthlyVal <= 0) {
      errors.push({
        row: excelRowNum,
        submissionCode: rawCode,
        maSV: rawMaSV,
        fullName: rawName,
        reason: 'Thiếu hoặc sai định dạng «Số tiền học phí phải nộp (đồng/tháng)»',
      });
      continue;
    }

    if (totalVal === null || Number.isNaN(totalVal) || totalVal < 0) {
      errors.push({
        row: excelRowNum,
        submissionCode: rawCode,
        maSV: rawMaSV,
        fullName: rawName,
        reason: 'Thiếu hoặc sai định dạng «Tổng học phí HSSV đã nộp trong khóa học (đồng)»',
      });
      continue;
    }

    let matchedFile = rawCode ? byCode.get(rawCode) : null;
    if (!matchedFile && rawMaSV && rawForm) {
      matchedFile = byStudentAndForm.get(`${rawMaSV}::${normHeader(rawForm)}`) || null;
    }
    if (!matchedFile && rawMaSV) {
      const candidates = byStudentList.get(rawMaSV) || [];
      if (candidates.length === 1) {
        matchedFile = candidates[0];
      } else if (candidates.length > 1) {
        errors.push({
          row: excelRowNum,
          submissionCode: rawCode,
          maSV: rawMaSV,
          fullName: rawName,
          reason: `Sinh viên ${rawMaSV} có nhiều hồ sơ đang chờ — vui lòng giữ nguyên cột «Mã hồ sơ» để đối khớp chính xác`,
        });
        continue;
      }
    }

    if (!matchedFile) {
      errors.push({
        row: excelRowNum,
        submissionCode: rawCode,
        maSV: rawMaSV,
        fullName: rawName,
        reason: 'Không tìm thấy hồ sơ đang chờ tương ứng (có thể đã được duyệt, bị hủy hoặc sai Mã hồ sơ/MSSV)',
      });
      continue;
    }

    try {
      const res = await updateSubmissionTuition(matchedFile._id, {
        monthlyFee: monthlyVal,
        totalPaidFee: totalVal,
        user,
        source: 'excel',
        auditContext,
      });
      updated.push({
        row: excelRowNum,
        ...res,
        maSV: rawMaSV,
        fullName: matchedFile.tenNguoiGui || rawName,
      });
    } catch (err) {
      errors.push({
        row: excelRowNum,
        submissionCode: rawCode || String(matchedFile._id).slice(-6).toUpperCase(),
        maSV: rawMaSV,
        fullName: matchedFile.tenNguoiGui || rawName,
        reason: err?.message || 'Lỗi khi tái tạo PDF cho hồ sơ này',
      });
    }
  }

  return {
    updatedCount: updated.length,
    skippedCount: skipped.length,
    errorCount: errors.length,
    updated,
    skipped,
    errors,
  };
};
