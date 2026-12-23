import mongoose from 'mongoose';
import config from '../../config/index.js';
import SystemSetting from './systemSetting.model.js';
import { ValidationError } from '../../shared/errors/AppError.js';
import { DEFAULT_STEM_TUITION_VND } from '../../shared/utils/stemLoan.js';
import { getAdminPortalUrl, getClientUrls, getStudentPortalUrl } from '../../config/clientUrls.js';
import { evaluateRuntimeEnv } from '../../config/envValidator.js';
import { getPdfConverterInfo } from '../convertFileAndSubmit/pdfConvert.js';

const maskEmail = (value = '') => {
  const email = String(value || '').trim();
  if (!email || !email.includes('@')) return '';
  const [local, domain] = email.split('@');
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
};

const getEmailStatus = () => {
  const brevoConfigured = Boolean(config.brevo.apiKey);
  const smtpConfigured = Boolean(config.smtp.host && config.smtp.user && config.smtp.pass);

  if (brevoConfigured) {
    return {
      configured: true,
      provider: 'brevo',
      from: maskEmail(config.brevo.senderEmail || config.smtp.from || config.smtp.user),
      label: 'Brevo HTTP API',
    };
  }

  if (smtpConfigured) {
    return {
      configured: true,
      provider: 'smtp',
      from: maskEmail(config.smtp.from || config.smtp.user),
      label: `SMTP (${config.smtp.host || 'custom'})`,
    };
  }

  return {
    configured: false,
    provider: 'none',
    from: '',
    label: 'Chưa cấu hình',
  };
};

const getMongoStatus = () => {
  const state = mongoose.connection.readyState;
  const connected = state === 1;
  let host = '';
  try {
    host = mongoose.connection.host || '';
  } catch {
    host = '';
  }

  return {
    connected,
    readyState: state,
    host: connected ? host : '',
    label: connected ? 'Đã kết nối' : 'Mất kết nối',
  };
};

export const getOverview = async () => {
  const email = getEmailStatus();
  const googleConfigured = Boolean(config.google.clientId);
  const cloudinaryConfigured = Boolean(
    config.cloudinary.cloudName && config.cloudinary.apiKey && config.cloudinary.apiSecret,
  );
  const explicitLocalStorage = config.upload.storageMode === 'local';
  const caConfigured = Boolean(
    (config.smartCa?.clientId && config.smartCa?.clientSecret) ||
      (config.ca.apiUrl && config.ca.apiKey),
  );
  const pdfConverter = getPdfConverterInfo();
  const envCheck = evaluateRuntimeEnv(config);

  return {
    system: {
      status: 'ok',
      version: config.appVersion,
      nodeEnv: config.nodeEnv,
      serverTime: new Date().toISOString(),
      allowMockSignatures: Boolean(config.allowMockSignatures),
    },
    database: getMongoStatus(),
    portals: {
      adminPortalUrl: getAdminPortalUrl(),
      studentPortalUrl: getStudentPortalUrl(),
      clientUrls: getClientUrls(),
    },
    integrations: {
      email,
      google: {
        configured: googleConfigured,
        label: googleConfigured ? 'Đã cấu hình Client ID' : 'Chưa cấu hình',
      },
      cloudinary: {
        configured: cloudinaryConfigured || explicitLocalStorage,
        cloudName: cloudinaryConfigured
          ? config.cloudinary.cloudName
          : explicitLocalStorage
            ? config.upload.dir
            : '',
        label: cloudinaryConfigured
          ? 'Cloudinary (Cloud storage)'
          : explicitLocalStorage
            ? 'Lưu trữ cục bộ trên server Linux'
            : 'Chưa khai báo STORAGE_MODE=local hoặc Cloudinary',
      },
      ca: {
        configured: caConfigured,
        mode: caConfigured ? 'live' : config.allowMockSignatures ? 'mock' : 'disabled',
        provider: caConfigured ? 'VNPT SmartCA' : '',
        apiBase: caConfigured ? config.smartCa.apiBase : '',
        label: caConfigured
          ? 'VNPT SmartCA (live)'
          : config.allowMockSignatures
            ? 'Mock (chưa cấu hình SMARTCA_*)'
            : 'Đã khóa ký mock ở production (chưa cấu hình SMARTCA_*)',
      },
      libreOffice: {
        available: pdfConverter.available,
        engine: pdfConverter.engine,
        command: pdfConverter.command,
        label: pdfConverter.label,
      },
    },
    readiness: {
      errors: envCheck.errors,
      warnings: envCheck.warnings,
    },
    upload: {
      maxFileSize: config.upload.maxFileSize,
      maxFileSizeMb: Math.round((config.upload.maxFileSize / (1024 * 1024)) * 10) / 10,
    },
  };
};

const STEM_LOAN_CONFIG_KEY = 'stem_loan_config';
const SUPPORT_CONTACT_CONFIG_KEY = 'support_contact_config';

export const DEFAULT_SUPPORT_CONTACT = Object.freeze({
  unitFull: 'Phòng Công tác Chính trị - Quản lý sinh viên - Khởi nghiệp',
  unitShort: 'Phòng CTCT - QLSV - KN',
  university: 'Trường Đại học Kỹ thuật - Công nghệ Cần Thơ',
  email: 'ctct-qlsv@ctuet.edu.vn',
  phone: '(0292) 389 8167',
  address: '256 Nguyễn Văn Cừ, P. An Hòa, Q. Ninh Kiều, TP. Cần Thơ',
  workingHours: 'Thứ 2 - Thứ 6 (Sáng: 07:00 - 11:30 | Chiều: 13:30 - 17:00)',
  studentForgotPasswordNote:
    'Sinh viên ưu tiên chọn "Đăng nhập bằng Google" bằng tài khoản @student.ctuet.edu.vn đã được trường cấp. Trường hợp cần hỗ trợ cấp lại mật khẩu, vui lòng liên hệ trực tiếp Phòng Công tác Chính trị - Quản lý sinh viên - Khởi nghiệp.',
});

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const getSupportContactConfig = async () => {
  const fallback = {
    ...DEFAULT_SUPPORT_CONTACT,
    updatedAt: null,
    updatedBy: null,
  };

  try {
    const doc = await SystemSetting.findOne({ key: SUPPORT_CONTACT_CONFIG_KEY })
      .populate('updatedBy', 'fullName')
      .lean();
    if (!doc?.value || typeof doc.value !== 'object') return fallback;
    const v = doc.value;
    return {
      unitFull: String(v.unitFull || fallback.unitFull).trim(),
      unitShort: String(v.unitShort || fallback.unitShort).trim(),
      university: String(v.university || fallback.university).trim(),
      email: String(v.email ?? fallback.email).trim(),
      phone: String(v.phone ?? fallback.phone).trim(),
      address: String(v.address ?? fallback.address).trim(),
      workingHours: String(v.workingHours ?? fallback.workingHours).trim(),
      studentForgotPasswordNote: String(
        v.studentForgotPasswordNote ?? fallback.studentForgotPasswordNote,
      ).trim(),
      updatedAt: doc.updatedAt || null,
      updatedBy: doc.updatedBy ? { fullName: doc.updatedBy.fullName || '' } : null,
    };
  } catch {
    return fallback;
  }
};

export const updateSupportContactConfig = async (payload = {}, userId = null) => {
  const unitFull = String(payload.unitFull || '').trim().slice(0, 200);
  if (!unitFull) {
    throw new ValidationError('Vui lòng nhập tên đơn vị đầy đủ');
  }

  const unitShort = String(payload.unitShort || DEFAULT_SUPPORT_CONTACT.unitShort)
    .trim()
    .slice(0, 80);
  const university = String(payload.university || DEFAULT_SUPPORT_CONTACT.university)
    .trim()
    .slice(0, 200);
  const email = String(payload.email || '').trim().slice(0, 120);
  if (email && !SIMPLE_EMAIL_RE.test(email)) {
    throw new ValidationError('Email hỗ trợ không đúng định dạng');
  }

  const phone = String(payload.phone || '').trim().slice(0, 60);
  const address = String(payload.address || '').trim().slice(0, 300);
  const workingHours = String(payload.workingHours || '').trim().slice(0, 200);
  const studentForgotPasswordNote = String(payload.studentForgotPasswordNote || '')
    .trim()
    .slice(0, 600);

  await SystemSetting.findOneAndUpdate(
    { key: SUPPORT_CONTACT_CONFIG_KEY },
    {
      $set: {
        value: {
          unitFull,
          unitShort,
          university,
          email,
          phone,
          address,
          workingHours,
          studentForgotPasswordNote,
        },
        updatedBy: userId || null,
      },
    },
    { upsert: true, new: true },
  );

  return getSupportContactConfig();
};

const currentAcademicYearLabel = () => {
  const now = new Date();
  const y = now.getFullYear();
  return now.getMonth() + 1 >= 8 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
};

export const getStemLoanConfig = async () => {
  const currentYear = currentAcademicYearLabel();
  const fallback = {
    academicYear: currentYear,
    currentAcademicYear: currentYear,
    needsAnnualUpdate: false,
    defaultTuitionPerMonth: DEFAULT_STEM_TUITION_VND,
    allowStudentEditTuition: false,
    note: '',
    updatedAt: null,
  };

  try {
    const doc = await SystemSetting.findOne({ key: STEM_LOAN_CONFIG_KEY })
      .populate('updatedBy', 'fullName email')
      .lean();
    if (!doc?.value || typeof doc.value !== 'object') return fallback;
    const rawTuition = Number(doc.value.defaultTuitionPerMonth);
    const savedYear = String(doc.value.academicYear || fallback.academicYear).trim();
    return {
      academicYear: savedYear,
      currentAcademicYear: currentYear,
      needsAnnualUpdate: savedYear !== currentYear,
      defaultTuitionPerMonth:
        Number.isFinite(rawTuition) && rawTuition >= 0
          ? Math.round(rawTuition)
          : DEFAULT_STEM_TUITION_VND,
      allowStudentEditTuition: doc.value.allowStudentEditTuition !== false,
      note: String(doc.value.note || '').trim(),
      updatedAt: doc.updatedAt || null,
      updatedBy: doc.updatedBy
        ? { fullName: doc.updatedBy.fullName || '', email: doc.updatedBy.email || '' }
        : null,
    };
  } catch {
    return fallback;
  }
};

export const updateStemLoanConfig = async (payload = {}, userId = null) => {
  const rawAmount = Number(String(payload.defaultTuitionPerMonth ?? '').replace(/[^\d]/g, ''));
  if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 50_000_000) {
    throw new ValidationError('Mức học phí mặc định phải nằm trong khoảng 1 đến 50.000.000 đồng/tháng');
  }

  const academicYear = String(payload.academicYear || currentAcademicYearLabel()).trim().slice(0, 30);
  if (!academicYear) {
    throw new ValidationError('Vui lòng nhập năm học áp dụng (ví dụ: 2026-2027)');
  }

  const allowStudentEditTuition = payload.allowStudentEditTuition !== false;
  const note = String(payload.note || '').trim().slice(0, 500);

  await SystemSetting.findOneAndUpdate(
    { key: STEM_LOAN_CONFIG_KEY },
    {
      $set: {
        value: {
          academicYear,
          defaultTuitionPerMonth: Math.round(rawAmount),
          allowStudentEditTuition,
          note,
        },
        updatedBy: userId || null,
      },
    },
    { upsert: true, new: true },
  );

  return getStemLoanConfig();
};
