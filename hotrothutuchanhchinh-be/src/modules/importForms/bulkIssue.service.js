import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import ImageModule from 'docxtemplater-image-module-free';
import LoaiDon from './LoaiDon.model.js';
import GeneratedFile from '../convertFileAndSubmit/GeneratedFile.model.js';
import SinhVien from '../organization/models/sinhVien.model.js';
import Khoa from '../organization/models/khoa.model.js';
import Lop from '../organization/models/lop.model.js';
import User from '../users/user.model.js';
import { Workflow } from '../workflows/workflow.model.js';
import { syncUserFromSinhVien } from '../organization/orgUserSync.service.js';
import * as workflowService from '../workflows/workflow.service.js';
import * as workflowEmail from '../workflows/workflowEmail.service.js';
import { getCurrentStepDef } from '../workflows/engines/workflowEngine.js';
import { ROLE_LABELS } from '../../config/roles.js';
import { formatConciseStepLabel } from '../../shared/utils/unitDisplay.js';
import { isCloudinaryConfigured } from '../../config/cloudinary.js';
import { getUploadSubdir } from '../../shared/storage/localMediaStorage.js';
import { uploadPrivateRawBuffer } from '../../shared/storage/privateRawStorage.js';
import { normalizeDocxForPdfExport } from '../convertFileAndSubmit/docxPdfNormalize.js';
import {
  assignSignatureCaptionFields,
  injectSignatureCaptionPlaceholders,
  injectRenderedSignatureCaptions,
  tightenDatePlaceholdersInTemplate,
} from '../convertFileAndSubmit/signatureCaption.js';
import { getTemplateBuffer } from '../convertFileAndSubmit/previewCache.js';
import {
  convertDocxBatchToPdfBuffers,
  getPdfConverterInfo,
} from '../convertFileAndSubmit/pdfConvert.js';
import {
  findNganhMeta,
  resolveKhoaYear,
  resolveScheduleFromStudent,
  resolveTrinhDoFromNganh,
} from '../../shared/utils/nvqsBangMa.js';
import {
  evaluateNvqsEligibility,
  resolveNvqsEligibilityKind,
} from '../../shared/utils/nvqsEligibility.js';
import {
  applyVayVonDerivedFields,
  parseFinanceVndInput,
} from '../../shared/utils/vayVonFields.js';
import { getStemLoanConfig } from '../settings/settings.service.js';
import { buildAccentInsensitiveOrFilter } from '../../shared/utils/vietnameseSearch.js';
import { writeAuditLog } from '../auditLogs/auditLog.service.js';
import { NotFoundError, ValidationError } from '../../shared/errors/AppError.js';

export const MAX_BULK_ISSUE_STUDENTS = 200;
const RENDER_CONCURRENCY = 8;
const CREATE_CONCURRENCY = 8;

/** 1x1 transparent PNG fallback nếu mẫu có tag ảnh {%...} nhưng cấp đồng loạt không cần chữ ký SV */
const TRANSPARENT_1PX_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

const GENDER_LABELS = {
  male: 'Nam',
  female: 'Nữ',
  other: 'Khác',
};

const normalizeKey = (value) =>
  String(value || '')
    .replace(/^%/, '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

const formatDateDisplay = (value) => {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

const toMonthYearDisplay = (value) => {
  if (!value) return '';
  const s = String(value).trim();
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) return `${dmy[2].padStart(2, '0')}/${dmy[3]}`;
  const my = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (my) return `${my[1].padStart(2, '0')}/${my[2]}`;
  const iso = s.match(/^(\d{4})-(\d{2})/);
  if (iso) return `${iso[2]}/${iso[1]}`;
  return s;
};

const splitHoTen = (fullName) => {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return { ho: '', ten: '' };
  if (parts.length === 1) return { ho: '', ten: parts[0] };
  return {
    ho: parts.slice(0, -1).join(' '),
    ten: parts[parts.length - 1],
  };
};

export const getCurrentAcademicYear = (now = new Date()) => {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  return m >= 8 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
};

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

const calcSoThangHoc = (nhapHoc, raTruong) => {
  const start = monthIndex(nhapHoc);
  const end = monthIndex(raTruong);
  if (start == null || end == null || end < start) return '';
  return String(end - start);
};

/**
 * Tự động ánh xạ toàn bộ thông tin từ hồ sơ `SinhVien` + bảng mã NVQS + giá trị chung (overrides)
 * vào đúng các placeholder của mẫu `LoaiDon`.
 */
const getVietnamDateParts = (value = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(value instanceof Date ? value : new Date(value));
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  return { day: get('day'), month: get('month'), year: get('year') };
};

export const buildStudentPlaceholderFields = (
  loaiDon,
  sv = {},
  commonFields = {},
  now = new Date(),
  stemConfig = null,
) => {
  const khoaName = sv.khoaId?.name || sv.khoaName || '';
  const boMonName = sv.boMonId?.name || sv.boMonName || '';
  const lopName = sv.lopHoc || sv.lopId?.name || sv.lopName || '';
  const nganh = sv.nganh || '';
  const loaiHinh = sv.loaiHinhDaoTao || 'Chính quy';
  const trinhDo = resolveTrinhDoFromNganh(nganh) || sv.trinhDo || '';
  const nganhMeta = findNganhMeta(nganh);
  const schedule = resolveScheduleFromStudent({
    nganh,
    khoaHoc: sv.khoaHoc,
    trinhDo,
    loaiHinhDaoTao: loaiHinh,
  });

  const dateOfBirthDisplay = sv.dateOfBirthDisplay || formatDateDisplay(sv.dateOfBirth);
  const ngayCapCCCDDisplay = sv.ngayCapCCCDDisplay || formatDateDisplay(sv.ngayCapCCCD);
  const ngayVaoTruongDisplay = sv.ngayVaoTruongDisplay || formatDateDisplay(sv.ngayVaoTruong);
  const thoiGianNhapHoc = schedule?.thoiGianNhapHoc || toMonthYearDisplay(ngayVaoTruongDisplay);
  const thoiGianTotNghiep = schedule?.thoiGianTotNghiep || '';
  const soThangHoc =
    (schedule?.soThang ? String(schedule.soThang) : '') ||
    calcSoThangHoc(thoiGianNhapHoc, thoiGianTotNghiep);
  const startMonthIdx = monthIndex(thoiGianNhapHoc);
  const nowMonthIdx = now.getFullYear() * 12 + (now.getMonth() + 1);
  const soThangDaHoc =
    startMonthIdx != null && nowMonthIdx >= startMonthIdx
      ? String(Math.max(1, nowMonthIdx - startMonthIdx))
      : '';
  const { ho, ten } = splitHoTen(sv.fullName);
  const genderDisplay = GENDER_LABELS[sv.gender] || sv.genderDisplay || '';

  const vnDate = getVietnamDateParts(now);
  const dayStr = vnDate.day;
  const monthStr = vnDate.month;
  const yearStr = vnDate.year;
  const todayDisplay = `${dayStr}/${monthStr}/${yearStr}`;

  const valueMap = {
    MSSV: sv.maSV,
    MA_SV: sv.maSV,
    MASV: sv.maSV,
    STUDENT_ID: sv.maSV,
    MA_SINH_VIEN: sv.maSV,
    MA_SO_SINH_VIEN: sv.maSV,

    HO_TEN: sv.fullName,
    HOTEN: sv.fullName,
    HO_VA_TEN: sv.fullName,
    TEN_SINH_VIEN: sv.fullName,
    FULL_NAME: sv.fullName,
    HO_TEN_IN_HOA: String(sv.fullName || '').toLocaleUpperCase('vi-VN'),
    HO: ho,
    TEN: ten,

    NGAY_SINH: dateOfBirthDisplay,
    NGAYSINH: dateOfBirthDisplay,
    DATE_OF_BIRTH: dateOfBirthDisplay,
    NGAY_THANG_NAM_SINH: dateOfBirthDisplay,

    NOI_SINH: sv.noiSinh,
    NOISINH: sv.noiSinh,

    HO_KHAU_THUONG_TRU: sv.diaChiThuongTru,
    HOKHAU: sv.diaChiThuongTru,
    DIA_CHI_THUONG_TRU: sv.diaChiThuongTru,
    HKTT: sv.diaChiThuongTru,

    DIA_CHI: sv.diaChiLienHe || sv.diaChiThuongTru,
    DIA_CHI_LIEN_HE: sv.diaChiLienHe,
    DIA_CHI_HIEN_TAI: sv.diaChiLienHe,
    ADDRESS: sv.diaChiLienHe,

    LOP: lopName,
    LOP_HOC: lopName,
    TEN_LOP: lopName,

    KHOA: khoaName,
    TEN_KHOA: khoaName,

    BO_MON: boMonName,
    TEN_BO_MON: boMonName,

    NGANH: nganh,
    TEN_NGANH: nganh,
    MA_NGANH: nganhMeta?.maNganh || '',
    CHUYEN_NGANH: sv.chuyenNganh,

    KHOA_HOC: sv.khoaHoc,
    NIEN_KHOA: sv.nienKhoa,

    NGAY_NHAP_HOC: ngayVaoTruongDisplay,
    NGAY_VAO_TRUONG: ngayVaoTruongDisplay,
    THOI_GIAN_NHAP_HOC: thoiGianNhapHoc,
    THOI_GIAN_TOT_NGHIEP: thoiGianTotNghiep,
    THOI_GIAN_DAO_TAO: schedule?.thoiGianDaoTao || '',
    SO_THANG_HOC: soThangHoc,
    SO_THANG_HOC_TAI_TRUONG: soThangHoc,
    SO_THANG_DA_HOC: soThangDaHoc,
    SO_THANG_BAO_LUU: 'không có',

    CCCD: sv.soCCCD,
    SO_CCCD: sv.soCCCD,
    CMND: sv.soCCCD,
    SO_CMND: sv.soCCCD,
    NGAY_CAP_CCCD: ngayCapCCCDDisplay,
    NOI_CAP: sv.noiCapCCCD,
    NOI_CAP_CCCD: sv.noiCapCCCD,

    SDT: sv.phone,
    DIEN_THOAI: sv.phone,
    SO_DIEN_THOAI: sv.phone,
    PHONE: sv.phone,
    EMAIL: sv.email,

    GIOI_TINH: genderDisplay,
    GENDER: genderDisplay,
    DAN_TOC: sv.danToc,
    TON_GIAO: sv.tonGiao,
    QUOC_TICH: sv.quocTich || 'Việt Nam',
    KHU_VUC: sv.khuVuc,

    CO_SO: sv.coSo,
    DIEN_DAO_TAO: sv.dienDaoTao,
    LOAI_HINH_DAO_TAO: loaiHinh,
    HE_DAO_TAO: sv.dienDaoTao || 'Đại học',
    TRINH_DO: trinhDo,
    NAM_HOC: getCurrentAcademicYear(now),
    MA_HO_SO: sv.maHoSo,

    TEN_NGAN_HANG: sv.tenNganHang,
    TEN_CHI_NHANH: sv.tenChiNhanh,
    TEN_CHU_TAI_KHOAN: sv.tenChuTaiKhoan,
    SO_TAI_KHOAN: sv.soTaiKhoan,
    STK: sv.soTaiKhoan,

    HO_TEN_CHA: sv.hoTenCha,
    NAM_SINH_CHA: sv.namSinhCha,
    NGHE_NGHIEP_CHA: sv.ngheNgiepCha,
    SDT_CHA: sv.sdtCha,
    HO_TEN_ME: sv.hoTenMe,
    NAM_SINH_ME: sv.namSinhMe,
    NGHE_NGHIEP_ME: sv.ngheNgiepMe,
    SDT_ME: sv.sdtMe,

    NGAY_LAM_DON: dayStr,
    THANG_LAM_DON: monthStr,
    NAM_LAM_DON: yearStr,
    NGAY_HIEN_TAI: todayDisplay,
    NGAY_NAY: todayDisplay,
    NGAY_GUI_DON: todayDisplay,
    THANG_HIEN_TAI: monthStr,
    NAM_HIEN_TAI: yearStr,
  };

  // Chuẩn hóa overrides từ admin (vd: NAM_HOC, NGAY_LAM_DON, THANG_LAM_DON, NAM_LAM_DON)
  const normalizedOverrides = {};
  for (const [k, v] of Object.entries(commonFields || {})) {
    const trimmedVal = String(v ?? '').trim();
    if (!trimmedVal) continue;
    normalizedOverrides[k] = trimmedVal;
    normalizedOverrides[normalizeKey(k)] = trimmedVal;
  }

  const fields = {};
  const chiTiet = Array.isArray(loaiDon?.chiTiet) ? loaiDon.chiTiet : [];
  for (const item of chiTiet) {
    const rawKey = String(item?.placeHolder || '').trim();
    if (!rawKey) continue;
    const normKey = normalizeKey(rawKey);

    if (rawKey.startsWith('%') || normKey === 'TEN_NGUOI_KY') {
      fields[rawKey] = '';
      continue;
    }

    if (normalizedOverrides[rawKey] !== undefined) {
      fields[rawKey] = normalizedOverrides[rawKey];
      continue;
    }
    if (normalizedOverrides[normKey] !== undefined) {
      fields[rawKey] = normalizedOverrides[normKey];
      continue;
    }

    const fromProfile = valueMap[normKey] ?? valueMap[normalizeKey(item?.moTa)];
    fields[rawKey] = fromProfile !== undefined && fromProfile !== null ? String(fromProfile).trim() : '';
  }

  // Giữ thêm các trường chuẩn nếu template dùng trực tiếp
  if (!fields.HO_TEN && sv.fullName) fields.HO_TEN = sv.fullName;
  if (!fields.MSSV && sv.maSV) fields.MSSV = sv.maSV;

  const overrideMonthly = parseFinanceVndInput(fields.HOC_PHI_THANG);
  const overrideTotal = parseFinanceVndInput(fields.TONG_HOC_PHI_DA_NOP);
  const confirmedTuition =
    overrideMonthly != null && !Number.isNaN(overrideMonthly) && overrideMonthly > 0 &&
    overrideTotal != null && !Number.isNaN(overrideTotal) && overrideTotal >= 0
      ? { monthlyFee: overrideMonthly, totalPaidFee: overrideTotal }
      : null;

  const derived = applyVayVonDerivedFields(fields, {
    studentProfile: sv,
    stemConfig,
    confirmedTuition,
  });
  assignSignatureCaptionFields(derived, {
    user: { fullName: sv.fullName || '', studentId: sv.maSV || '' },
  });
  return derived;
};

const COMMON_EDITABLE_KEYS = new Set([
  'NAM_HOC',
  'NGAY_LAM_DON',
  'THANG_LAM_DON',
  'NAM_LAM_DON',
  'SO_CONG_VAN',
  'SO_GIAY_XAC_NHAN',
]);

/**
 * Lấy danh sách bộ lọc (mẫu đơn, khóa học, khoa, lớp, ngành, trạng thái) cho màn hình Cấp đồng loạt.
 */
export const getBulkIssueFilters = async () => {
  const [loaiDons, workflows, khoaHocsRaw, khoas, lops, nganhsRaw, statusesRaw] = await Promise.all([
    LoaiDon.find({ isActive: { $ne: false } })
      .select('tenDon description eligibility chiTiet templateFile originalFileName createdAt')
      .sort({ createdAt: -1 })
      .lean(),
    Workflow.find({ isActive: { $ne: false } })
      .select('loaiDonId name steps')
      .lean(),
    SinhVien.distinct('khoaHoc', { isActive: true, khoaHoc: { $nin: ['', null] } }),
    Khoa.find({ isActive: true }).select('name code').sort({ name: 1 }).lean(),
    Lop.find({ isActive: true }).select('name code khoaId academicYear').sort({ name: 1 }).lean(),
    SinhVien.distinct('nganh', { isActive: true, nganh: { $nin: ['', null] } }),
    SinhVien.distinct('status', { isActive: true, status: { $nin: ['', null] } }),
  ]);

  const workflowByLoaiDonId = new Map();
  for (const wf of workflows) {
    if (wf.loaiDonId) {
      const stepsList = Array.isArray(wf.steps)
        ? [...wf.steps]
            .sort((a, b) => (Number(a.stepOrder) || 0) - (Number(b.stepOrder) || 0))
            .map((s, idx) => ({
              stepOrder: Number(s.stepOrder) || idx + 1,
              stepName: s.stepName || ROLE_LABELS[s.role] || s.role,
              role: s.role,
              requiresSignature: Boolean(s.requiresSignature),
            }))
        : [];
      workflowByLoaiDonId.set(String(wf.loaiDonId), {
        _id: wf._id,
        name: wf.name,
        stepsCount: stepsList.length,
        steps: stepsList,
      });
    }
  }

  const khoaHocs = khoaHocsRaw
    .map((k) => String(k || '').trim())
    .filter(Boolean)
    .sort((a, b) => {
      const ya = resolveKhoaYear(a) || 0;
      const yb = resolveKhoaYear(b) || 0;
      if (ya !== yb) return yb - ya;
      return b.localeCompare(a, 'vi');
    });

  const nganhs = nganhsRaw
    .map((n) => String(n || '').trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'vi'));

  const statuses = statusesRaw
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'vi'));

  const now = new Date();
  const vnNow = getVietnamDateParts(now);
  const defaultCommonValues = {
    NAM_HOC: getCurrentAcademicYear(now),
    NGAY_LAM_DON: vnNow.day,
    THANG_LAM_DON: vnNow.month,
    NAM_LAM_DON: vnNow.year,
  };

  const forms = loaiDons.map((ld) => {
    const eligibility = ld.eligibility || resolveNvqsEligibilityKind(ld) || null;
    const wf = workflowByLoaiDonId.get(String(ld._id)) || null;
    const editableCommonFields = (Array.isArray(ld.chiTiet) ? ld.chiTiet : [])
      .filter((item) => COMMON_EDITABLE_KEYS.has(normalizeKey(item.placeHolder)))
      .map((item) => ({
        placeHolder: item.placeHolder,
        moTa: item.moTa || item.placeHolder,
        defaultValue: defaultCommonValues[normalizeKey(item.placeHolder)] || '',
      }));

    return {
      _id: ld._id,
      tenDon: ld.tenDon,
      description: ld.description || '',
      eligibility,
      isNvqs: Boolean(eligibility),
      hasTemplate: Boolean(ld.templateFile),
      hasWorkflow: Boolean(wf),
      workflowName: wf?.name || '',
      stepsCount: wf?.stepsCount || 0,
      workflowSteps: wf?.steps || [],
      editableCommonFields,
    };
  });

  return {
    loaiDons: forms,
    khoaHocs,
    khoas,
    lops,
    nganhs,
    statuses,
    defaultAcademicYear: getCurrentAcademicYear(now),
    maxBatchSize: MAX_BULK_ISSUE_STUDENTS,
    converter: getPdfConverterInfo(),
  };
};

const buildSinhVienFilterQuery = ({
  khoaHoc,
  gender,
  khoaId,
  lopId,
  nganh,
  status,
  search,
} = {}) => {
  const query = { isActive: true };

  if (khoaHoc && String(khoaHoc).trim() && String(khoaHoc).trim() !== 'all') {
    const escaped = String(khoaHoc).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    query.khoaHoc = { $regex: `^${escaped}$`, $options: 'i' };
  }

  const normalizedGender = String(gender || '').trim().toLowerCase();
  if (['male', 'female', 'other'].includes(normalizedGender)) {
    query.gender = normalizedGender;
  }

  if (khoaId && String(khoaId).trim() && String(khoaId).trim() !== 'all') {
    query.khoaId = String(khoaId).trim();
  }

  if (lopId && String(lopId).trim() && String(lopId).trim() !== 'all') {
    query.lopId = String(lopId).trim();
  }

  if (nganh && String(nganh).trim() && String(nganh).trim() !== 'all') {
    query.nganh = String(nganh).trim();
  }

  if (status && String(status).trim() && String(status).trim() !== 'all') {
    query.status = String(status).trim();
  }

  if (search && String(search).trim()) {
    const searchFilter = buildAccentInsensitiveOrFilter(
      ['maSV', 'fullName', 'email', 'lopHoc', 'nganh'],
      String(search).trim(),
    );
    if (searchFilter?.$or) {
      query.$or = searchFilter.$or;
    }
  }

  return query;
};

/**
 * Xem trước danh sách sinh viên khớp bộ lọc (Khóa học, Giới tính Nam/Nữ, Khoa, Lớp, Ngành...)
 * kèm kiểm tra trùng hồ sơ và điều kiện NVQS.
 */
export const previewBulkIssueTargets = async (filters = {}) => {
  const {
    loaiDonId,
    skipExisting = true,
    checkNvqsEligibility = true,
    limit = 500,
  } = filters;

  if (!loaiDonId) {
    throw new ValidationError('Vui lòng chọn biểu mẫu cần cấp đồng loạt');
  }

  const loaiDon = await LoaiDon.findById(loaiDonId).lean();
  if (!loaiDon || loaiDon.isActive === false) {
    throw new NotFoundError('Không tìm thấy biểu mẫu đang hoạt động');
  }

  const eligibilityKind = loaiDon.eligibility || resolveNvqsEligibilityKind(loaiDon) || null;
  const isNvqs = Boolean(eligibilityKind);

  const query = buildSinhVienFilterQuery(filters);
  const cappedLimit = Math.min(Math.max(Number(limit) || 500, 1), 1000);

  const [totalMatched, studentsRaw] = await Promise.all([
    SinhVien.countDocuments(query),
    SinhVien.find(query)
      .populate('khoaId', 'name code')
      .populate('boMonId', 'name code')
      .populate('lopId', 'name code')
      .sort({ khoaHoc: -1, maSV: 1 })
      .limit(cappedLimit)
      .lean(),
  ]);

  // Tìm User tương ứng để kiểm tra sinh viên đã có hồ sơ cùng loại chưa
  const userIds = studentsRaw.map((s) => s.userId).filter(Boolean);
  const emails = studentsRaw
    .map((s) => String(s.email || '').trim().toLowerCase())
    .filter(Boolean);
  const maSVs = studentsRaw.map((s) => String(s.maSV || '').trim().toUpperCase()).filter(Boolean);

  const userOr = [];
  if (userIds.length) userOr.push({ _id: { $in: userIds } });
  if (emails.length) userOr.push({ email: { $in: emails } });
  if (maSVs.length) userOr.push({ studentId: { $in: maSVs } });

  const linkedUsers = userOr.length
    ? await User.find({ role: 'student', $or: userOr })
        .select('_id email studentId sinhVienId')
        .lean()
    : [];

  const userIdBySvId = new Map();
  const userByEmail = new Map();
  const userByMssv = new Map();
  for (const u of linkedUsers) {
    if (u.sinhVienId) userIdBySvId.set(String(u.sinhVienId), String(u._id));
    if (u.email) userByEmail.set(String(u.email).trim().toLowerCase(), String(u._id));
    if (u.studentId) userByMssv.set(String(u.studentId).trim().toUpperCase(), String(u._id));
  }

  const resolvedUserIds = new Set();
  const svUserIdMap = new Map();
  for (const sv of studentsRaw) {
    const uid =
      (sv.userId ? String(sv.userId) : '') ||
      userIdBySvId.get(String(sv._id)) ||
      userByMssv.get(String(sv.maSV || '').trim().toUpperCase()) ||
      userByEmail.get(String(sv.email || '').trim().toLowerCase()) ||
      '';
    if (uid) {
      svUserIdMap.set(String(sv._id), uid);
      resolvedUserIds.add(uid);
    }
  }

  const existingByUserId = new Map();
  if (resolvedUserIds.size > 0) {
    const existingDocs = await GeneratedFile.find({
      loaiDonId: loaiDon._id,
      submittedBy: { $in: [...resolvedUserIds] },
      trangThai: { $in: ['cho_duyet', 'da_duyet', 'tre_han'] },
    })
      .select('submittedBy trangThai createdAt')
      .sort({ createdAt: -1 })
      .lean();

    for (const doc of existingDocs) {
      const uid = String(doc.submittedBy);
      if (!existingByUserId.has(uid)) {
        existingByUserId.set(uid, doc);
      }
    }
  }

  let eligibleCount = 0;
  let skippedExistingCount = 0;
  let skippedIneligibleCount = 0;

  const students = studentsRaw.map((sv) => {
    const uid = svUserIdMap.get(String(sv._id)) || '';
    const existing = uid ? existingByUserId.get(uid) : null;
    const alreadyIssued = Boolean(existing);

    let nvqsCheck = { allowed: true, message: '', thoiGianTotNghiep: '' };
    if (isNvqs && checkNvqsEligibility) {
      nvqsCheck = evaluateNvqsEligibility(loaiDon, sv);
    }

    const willSkipExisting = Boolean(skipExisting && alreadyIssued);
    const willSkipIneligible = Boolean(isNvqs && checkNvqsEligibility && !nvqsCheck.allowed);
    const selectable = !willSkipExisting && !willSkipIneligible;

    if (willSkipExisting) skippedExistingCount += 1;
    else if (willSkipIneligible) skippedIneligibleCount += 1;
    else eligibleCount += 1;

    return {
      _id: sv._id,
      maSV: sv.maSV,
      fullName: sv.fullName,
      gender: sv.gender || '',
      genderDisplay: GENDER_LABELS[sv.gender] || 'Chưa cập nhật',
      khoaHoc: sv.khoaHoc || '',
      khoaName: sv.khoaId?.name || '',
      lopName: sv.lopHoc || sv.lopId?.name || '',
      nganh: sv.nganh || '',
      status: sv.status || '',
      email: sv.email || '',
      thoiGianTotNghiep: nvqsCheck.thoiGianTotNghiep || '',
      alreadyIssued,
      existingStatus: existing?.trangThai || '',
      existingCreatedAt: existing?.createdAt || null,
      eligible: nvqsCheck.allowed,
      ineligibleReason: nvqsCheck.allowed ? '' : nvqsCheck.message,
      selectable,
    };
  });

  return {
    loaiDon: {
      _id: loaiDon._id,
      tenDon: loaiDon.tenDon,
      isNvqs,
      eligibility: eligibilityKind,
    },
    totalMatched,
    loadedCount: students.length,
    eligibleCount,
    skippedExistingCount,
    skippedIneligibleCount,
    maxBatchSize: MAX_BULK_ISSUE_STUDENTS,
    students,
  };
};

const prepareTemplateBuffer = async (templateUrl) => {
  const templateBuffer = await getTemplateBuffer(templateUrl);
  let prepared = injectSignatureCaptionPlaceholders(Buffer.from(templateBuffer));
  prepared = tightenDatePlaceholdersInTemplate(prepared);
  return prepared;
};

const buildDocxtemplater = (buffer) => {
  const zip = new PizZip(buffer);
  const imageModule = new ImageModule({
    centered: true,
    getImage(tagValue) {
      if (!tagValue || typeof tagValue !== 'string' || !fs.existsSync(tagValue)) {
        return TRANSPARENT_1PX_PNG;
      }
      return fs.readFileSync(tagValue);
    },
    getSize(imgBuffer) {
      if (imgBuffer === TRANSPARENT_1PX_PNG) return [1, 1];
      return [96, 52];
    },
  });
  return new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    modules: [imageModule],
    nullGetter: () => '',
  });
};

const renderDocxFromPreparedTemplate = (preparedTemplate, renderFields) => {
  const doc = buildDocxtemplater(Buffer.from(preparedTemplate));
  doc.render(renderFields);
  let docxBuffer = doc.getZip().generate({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 1 },
  });
  docxBuffer = injectRenderedSignatureCaptions(docxBuffer, renderFields);
  return normalizeDocxForPdfExport(docxBuffer);
};

const mapPool = async (items, concurrency, worker) => {
  const list = items || [];
  const results = new Array(list.length);
  let next = 0;
  const limit = Math.max(1, Math.min(concurrency || 1, list.length || 1));

  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (true) {
        const index = next;
        next += 1;
        if (index >= list.length) return;
        results[index] = await worker(list[index], index);
      }
    }),
  );

  return results;
};

/**
 * Cấp đồng loạt hồ sơ cho danh sách `SinhVien` đã chọn (ví dụ: Tân sinh viên K26 giới tính Nam cho giấy xác nhận NVQS).
 * - Tự động điền toàn bộ placeholder từ hồ sơ SV + bảng mã NVQS
 * - Tự động tạo / liên kết tài khoản `User` sinh viên để SV thấy ngay trên Cổng sinh viên
 * - Chuyển DOCX → PDF theo lô (LibreOffice trên Linux hoặc MS Word COM trên Windows local)
 * - Khởi tạo WorkflowInstance ở bước đầu để lãnh đạo có thể ký số đồng loạt 1 lần trên VNPT SmartCA!
 */
export const executeBulkIssue = async ({
  loaiDonId,
  studentIds = [],
  commonFields = {},
  skipExisting = true,
  checkNvqsEligibility = true,
  actor,
  auditContext = {},
}) => {
  if (!loaiDonId) {
    throw new ValidationError('Vui lòng chọn biểu mẫu cần cấp');
  }

  const uniqueIds = [
    ...new Set((studentIds || []).map((id) => String(id || '').trim()).filter(Boolean)),
  ];
  if (!uniqueIds.length) {
    throw new ValidationError('Vui lòng chọn ít nhất một sinh viên để cấp đồng loạt');
  }
  if (uniqueIds.length > MAX_BULK_ISSUE_STUDENTS) {
    throw new ValidationError(
      `Mỗi đợt cấp đồng loạt tối đa ${MAX_BULK_ISSUE_STUDENTS} sinh viên (đang chọn ${uniqueIds.length}). Hãy lọc theo lớp/khoa hoặc chia nhỏ đợt.`,
    );
  }

  const loaiDon = await LoaiDon.findById(loaiDonId).lean();
  if (!loaiDon || loaiDon.isActive === false) {
    throw new NotFoundError('Không tìm thấy biểu mẫu đang hoạt động');
  }
  if (!loaiDon.templateFile) {
    throw new ValidationError('Biểu mẫu chưa có tệp Word (.docx) gốc');
  }

  const isNvqs = Boolean(loaiDon.eligibility || resolveNvqsEligibilityKind(loaiDon));

  const [preparedTemplate, cachedWorkflow, students] = await Promise.all([
    prepareTemplateBuffer(loaiDon.templateFile),
    workflowService.resolveWorkflowForLoaiDon(loaiDon._id).catch(() => null),
    SinhVien.find({ _id: { $in: uniqueIds }, isActive: true })
      .populate('khoaId', 'name code')
      .populate('boMonId', 'name code')
      .populate('lopId', 'name code')
      .sort({ maSV: 1 }),
  ]);

  if (!students.length) {
    throw new ValidationError('Không tìm thấy sinh viên hợp lệ trong danh sách đã chọn');
  }

  const created = [];
  const skipped = [];
  const failed = [];

  // 1) Đồng bộ tài khoản User cho từng SV và kiểm tra điều kiện / trùng lặp
  const readyForRender = [];
  const syncedUserBySvId = new Map();

  await mapPool(students, 6, async (sv) => {
    try {
      if (isNvqs && checkNvqsEligibility) {
        const check = evaluateNvqsEligibility(loaiDon, sv);
        if (!check.allowed) {
          skipped.push({
            sinhVienId: String(sv._id),
            maSV: sv.maSV,
            fullName: sv.fullName,
            reason: check.message || 'Không đủ điều kiện NVQS',
          });
          return;
        }
      }

      let studentUser = sv.userId ? await User.findById(sv.userId) : null;
      if (!studentUser) {
        studentUser = await syncUserFromSinhVien(sv);
      }
      if (!studentUser) {
        throw new ValidationError('Không tạo/liên kết được tài khoản đăng nhập cho sinh viên');
      }
      syncedUserBySvId.set(String(sv._id), studentUser);
    } catch (err) {
      failed.push({
        sinhVienId: String(sv._id),
        maSV: sv.maSV,
        fullName: sv.fullName,
        message: err?.message || 'Đồng bộ tài khoản sinh viên thất bại',
      });
    }
  });

  // Kiểm tra hồ sơ đã tồn tại trong 1 query
  const existingUserIds = new Set();
  if (skipExisting && syncedUserBySvId.size > 0) {
    const existingDocs = await GeneratedFile.find({
      loaiDonId: loaiDon._id,
      submittedBy: { $in: [...syncedUserBySvId.values()].map((u) => u._id) },
      trangThai: { $in: ['cho_duyet', 'da_duyet', 'tre_han'] },
    })
      .select('submittedBy')
      .lean();
    for (const doc of existingDocs) {
      existingUserIds.add(String(doc.submittedBy));
    }
  }

  const now = new Date();
  for (const sv of students) {
    const studentUser = syncedUserBySvId.get(String(sv._id));
    if (!studentUser) continue;

    if (skipExisting && existingUserIds.has(String(studentUser._id))) {
      skipped.push({
        sinhVienId: String(sv._id),
        maSV: sv.maSV,
        fullName: sv.fullName,
        reason: 'Đã có hồ sơ cùng loại đang chờ duyệt hoặc đã duyệt',
      });
      continue;
    }

    readyForRender.push({ sv, studentUser });
  }

  if (!readyForRender.length) {
    return {
      loaiDonId: String(loaiDon._id),
      formName: loaiDon.tenDon,
      total: uniqueIds.length,
      createdCount: 0,
      skippedCount: skipped.length,
      failedCount: failed.length,
      pdfGeneratedCount: 0,
      created,
      skipped,
      failed,
    };
  }

  // 2) Render toàn bộ DOCX song song vào thư mục tạm
  const tempDir = getUploadSubdir(
    'temp',
    `bulk_issue_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
  );
  await fs.promises.mkdir(tempDir, { recursive: true });

  const stemConfig = await getStemLoanConfig().catch(() => null);
  const renderedItems = [];
  try {
    await mapPool(readyForRender, RENDER_CONCURRENCY, async ({ sv, studentUser }) => {
      try {
        const renderFields = buildStudentPlaceholderFields(
          loaiDon,
          sv,
          commonFields,
          now,
          stemConfig,
        );
        const docxBuffer = renderDocxFromPreparedTemplate(preparedTemplate, renderFields);
        const tag = `${sv.maSV}_${crypto.randomBytes(3).toString('hex')}`;
        const docxPath = path.join(tempDir, `${tag}.docx`);
        await fs.promises.writeFile(docxPath, docxBuffer);
        renderedItems.push({ sv, studentUser, tag, docxPath, docxBuffer });
      } catch (err) {
        failed.push({
          sinhVienId: String(sv._id),
          maSV: sv.maSV,
          fullName: sv.fullName,
          message: err?.message || 'Lỗi điền mẫu Word',
        });
      }
    });

    // 3) Chuyển lô DOCX → PDF (LibreOffice trên Linux hoặc MS Word COM trên Windows local)
    const pdfByDocxPath = await convertDocxBatchToPdfBuffers(
      renderedItems.map((item) => item.docxPath),
      tempDir,
      15,
    );

    const keepDir = getUploadSubdir('generated');
    if (!isCloudinaryConfigured()) {
      await fs.promises.mkdir(keepDir, { recursive: true });
    }

    let pdfGeneratedCount = 0;

  // 4) Lưu file, tạo GeneratedFile và khởi tạo WorkflowInstance
  //    Nếu Bước 1 là bước Chuyên viên phòng rà soát (không ký số) và có Bước 2,
  //    tự động ghi nhận hoàn tất Bước 1 và trình thẳng lô lên Bước 2 (Trưởng phòng → Ban Giám hiệu).
  const bulkBatchId = `BULK-ISSUE-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const batchHandledAt = new Date();
  const autoAdvanceInfo = cachedWorkflow
    ? workflowService.resolveBulkIssueAutoAdvance(cachedWorkflow, actor)
    : null;
  const workflowRouting = autoAdvanceInfo
    ? {
        autoAdvancedFirstStep: Boolean(autoAdvanceInfo.shouldAutoAdvance),
        completedStepName: autoAdvanceInfo.completedStep
          ? formatConciseStepLabel(
              autoAdvanceInfo.completedStep,
              ROLE_LABELS[autoAdvanceInfo.completedStep.role] || autoAdvanceInfo.completedStep.role,
            )
          : null,
        nextStepOrder: autoAdvanceInfo.nextStepOrder,
        nextStepName: autoAdvanceInfo.nextStep
          ? formatConciseStepLabel(
              autoAdvanceInfo.nextStep,
              ROLE_LABELS[autoAdvanceInfo.nextStep.role] || autoAdvanceInfo.nextStep.role,
            )
          : null,
        nextStepRole: autoAdvanceInfo.nextStep?.role || null,
      }
    : null;

    const suppressPerItemStaffNotify = renderedItems.length > 1;
    let firstCreatedFile = null;

    await mapPool(renderedItems, CREATE_CONCURRENCY, async (item) => {
      try {
        const pdfBuffer = pdfByDocxPath.get(path.resolve(item.docxPath)) || null;
        const isPdf = Boolean(pdfBuffer);
        if (isPdf) pdfGeneratedCount += 1;

        const finalBuffer = isPdf ? pdfBuffer : item.docxBuffer;
        const finalExtension = isPdf ? '.pdf' : '.docx';
        const finalMimeType = isPdf
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

        let duongDanFile;
        if (isCloudinaryConfigured()) {
          const uploadRes = await uploadPrivateRawBuffer(finalBuffer, {
            folder: 'generated-files',
            publicId: `issue-${item.tag}`,
            format: isPdf ? 'pdf' : 'docx',
          });
          duongDanFile = uploadRes.secure_url;
        } else {
          const localPath = path.join(keepDir, `issue_${Date.now()}_${item.tag}${finalExtension}`);
          await fs.promises.writeFile(localPath, finalBuffer);
          duongDanFile = localPath.replace(/\\/g, '/');
        }

        const safeTenDon = String(loaiDon.tenDon || 'don').trim();
        const originalFileName = `${safeTenDon}_${item.sv.maSV}${finalExtension}`;

        const newFile = await GeneratedFile.create({
          tenDon: safeTenDon,
          tenNguoiGui: item.sv.fullName || item.studentUser.fullName || 'Sinh viên',
          duongDanFile,
          trangThai: 'cho_duyet',
          submittedBy: item.studentUser._id,
          loaiDonId: loaiDon._id,
          sourceType: 'generated',
          originalFileName,
          fileMimeType: finalMimeType,
          batchId: bulkBatchId,
          issuedBy: actor?.id || actor?._id || null,
        });
        if (!firstCreatedFile) firstCreatedFile = newFile;

        await workflowService.startWorkflowForGeneratedFile(newFile._id, item.studentUser._id, {
          workflow: cachedWorkflow || undefined,
          generatedFile: newFile,
          loaiDonId: loaiDon._id,
          skipOrgSync: true,
          isBulkIssued: true,
          autoApproveFirstStepBy: actor || null,
          autoApproveComment: 'Chuyên viên phòng đã rà soát danh sách và lập đợt cấp đồng loạt',
          batchId: bulkBatchId,
          issuedBy: actor?.id || actor?._id || null,
          handledAt: batchHandledAt,
          suppressStaffNotifications: suppressPerItemStaffNotify,
        });

        created.push({
          generatedFileId: String(newFile._id),
          submissionCode: String(newFile._id).slice(-6).toUpperCase(),
          sinhVienId: String(item.sv._id),
          maSV: item.sv.maSV,
          fullName: item.sv.fullName,
          format: isPdf ? 'pdf' : 'docx',
        });
      } catch (err) {
        failed.push({
          sinhVienId: String(item.sv._id),
          maSV: item.sv.maSV,
          fullName: item.sv.fullName,
          message: err?.message || 'Lưu hồ sơ hoặc khởi tạo quy trình thất bại',
        });
      }
    });

    if (suppressPerItemStaffNotify && created.length > 0 && firstCreatedFile && cachedWorkflow) {
      const targetStepOrder = autoAdvanceInfo?.shouldAutoAdvance
        ? autoAdvanceInfo.nextStepOrder
        : 1;
      const targetStep =
        getCurrentStepDef(cachedWorkflow, targetStepOrder) || getCurrentStepDef(cachedWorkflow, 1);
      if (targetStep) {
        workflowEmail.queueBatchSubmitted({
          sampleFile: firstCreatedFile,
          activeStep: targetStep,
          formName: loaiDon.tenDon,
          count: created.length,
          actor,
        });
      }
    }

    if (actor?.id && created.length > 0) {
      await writeAuditLog({
        userId: actor.id,
        action: 'submission.bulk_issued',
        entityType: 'LoaiDon',
        entityId: loaiDon._id,
        metadata: {
          formName: loaiDon.tenDon,
          batchId: bulkBatchId,
          requestedCount: uniqueIds.length,
          createdCount: created.length,
          skippedCount: skipped.length,
          failedCount: failed.length,
          pdfGeneratedCount,
          workflowRouting,
        },
        ipAddress: auditContext.ipAddress,
        userAgent: auditContext.userAgent,
      });
    }

    return {
      loaiDonId: String(loaiDon._id),
      formName: loaiDon.tenDon,
      batchId: bulkBatchId,
      workflowRouting,
      total: uniqueIds.length,
      createdCount: created.length,
      skippedCount: skipped.length,
      failedCount: failed.length,
      pdfGeneratedCount,
      created,
      skipped,
      failed,
    };
  } finally {
    await fs.promises.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
};
