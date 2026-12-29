// [SHARED-BE] API dùng chung admin portal + student FE (hotrothutuchanhchinh-fe)
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import config from '../../config/index.js';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import ImageModule from 'docxtemplater-image-module-free';
import GeneratedFile from './GeneratedFile.model.js';
import LoaiDon from '../importForms/LoaiDon.model.js';
import User from '../users/user.model.js';
import * as workflowService from '../workflows/workflow.service.js';
import * as studentProgressService from '../workflows/studentProgress.service.js';
import { isCloudinaryConfigured } from '../../config/cloudinary.js';
import { getUploadSubdir } from '../../shared/storage/localMediaStorage.js';
import {
  findGeneratedFileByReference,
  readStoredFileBuffer,
  uploadPrivateRawFile,
} from '../../shared/storage/privateRawStorage.js';
import { assertCanViewSubmission, loadSubmissionViewer } from '../workflows/submissionAccess.js';
import { userCanViewSubmission } from '../workflows/workflowScope.js';
import { normalizeDocxForPdfExport } from './docxPdfNormalize.js';
import {
  assignSignatureCaptionFields,
  injectSignatureCaptionPlaceholders,
  injectRenderedSignatureCaptions,
  tightenDatePlaceholdersInTemplate,
} from './signatureCaption.js';
import {
  buildContentHash,
  getTemplateBuffer,
  storePreviewPdf,
  takePreviewPdfIfMatch,
} from './previewCache.js';
import { convertDocxToPdfBuffer, convertDocxBufferToPdf, warmLibreOffice } from './pdfConvert.js';
import { ForbiddenError, ValidationError } from '../../shared/errors/AppError.js';
import { assertNvqsEligibilityOrThrow, resolveNvqsEligibilityKind } from '../../shared/utils/nvqsEligibility.js';
import {
  applyStemDerivedFields,
  assertStemEligibilityOrThrow,
  isStemEvidenceRequired,
  resolveStemLoanKind,
} from '../../shared/utils/stemLoan.js';
import { getStemLoanConfig } from '../settings/settings.service.js';
import {
  applyVayVonDerivedFields,
  requiresFinanceTuitionConfirmation,
} from '../../shared/utils/vayVonFields.js';
import { getMyStudentProfile } from '../users/studentProfile.service.js';

export { warmLibreOffice };

const respondConvertError = (res, err) => {
  if (res.headersSent) return undefined;
  const status = err?.statusCode && Number.isFinite(err.statusCode) ? err.statusCode : 500;
  if (status >= 500) {
    console.error('[ConvertFile Error]', err);
  }
  return res.status(status).json({
    success: false,
    message: err?.message || 'Lỗi xử lý đơn',
    code: err?.code,
  });
};

/** Mẫu đã ngừng hoạt động vẫn hiện bên sinh viên nhưng không nộp được. */
const assertLoaiDonOpen = (loaiDon) => {
  if (loaiDon?.isActive === false) {
    throw new ForbiddenError('Biểu mẫu này đang tạm ngưng hoạt động. Sinh viên chưa thể nộp hồ sơ.');
  }
};

/** Chặn nộp / xem trước sai loại đơn NVQS theo mốc tốt nghiệp dự kiến */
const enforceNvqsEligibility = async (req, loaiDon) => {
  if (!loaiDon || !resolveNvqsEligibilityKind(loaiDon)) return;
  if (!req.user?.id) {
    throw new ForbiddenError('Vui lòng đăng nhập để nộp hồ sơ tạm hoãn NVQS.');
  }
  const profile = await getMyStudentProfile(req.user.id);
  assertNvqsEligibilityOrThrow(loaiDon, profile);
};

/** Kiểm tra điều kiện Vay vốn STEM (17 ngành + học lực) và trả về hồ sơ + cấu hình nếu là đơn STEM */
const enforceStemEligibility = async (req, loaiDon, fields, { requireEvidence = false } = {}) => {
  if (!loaiDon || !resolveStemLoanKind(loaiDon)) return null;
  if (!req.user?.id) {
    throw new ForbiddenError('Vui lòng đăng nhập để nộp hồ sơ vay vốn STEM.');
  }
  const [profile, stemConfig] = await Promise.all([
    getMyStudentProfile(req.user.id),
    getStemLoanConfig(),
  ]);
  const majorCheck = assertStemEligibilityOrThrow(loaiDon, profile, fields);

  if (requireEvidence && isStemEvidenceRequired({ kind: majorCheck.kind, studyYearNumber: majorCheck.studyYearNumber })) {
    const evidenceFiles = req.files?.MINH_CHUNG || [];
    if (!evidenceFiles.length) {
      throw new ValidationError(
        'Sinh viên năm nhất vay vốn STEM bắt buộc tải lên tệp minh chứng kết quả học tập 3 năm THPT (học bạ / bảng điểm, định dạng PDF hoặc ảnh).',
      );
    }
  }

  return { profile, stemConfig, majorCheck };
};

const ALLOWED_ATTACHMENT_MIME = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const persistEvidenceAttachments = async (req, submissionTag) => {
  const uploaded = req.files?.MINH_CHUNG || [];
  if (!uploaded.length) return [];

  const saved = [];
  const attachDir = path.resolve(process.cwd(), config.upload.dir || './uploads', 'attachments');
  await fs.promises.mkdir(attachDir, { recursive: true });

  for (let idx = 0; idx < uploaded.length; idx += 1) {
    const file = uploaded[idx];
    const mime = String(file.mimetype || '').toLowerCase();
    const extFromName = path.extname(file.originalname || '').toLowerCase();
    const validMime = ALLOWED_ATTACHMENT_MIME.has(mime);
    const validExt = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'].includes(extFromName);
    if (!validMime && !validExt) {
      throw new ValidationError('Tệp minh chứng chỉ hỗ trợ định dạng PDF hoặc ảnh (JPG, PNG, WEBP).');
    }

    const ext = validExt
      ? extFromName
      : mime === 'application/pdf'
        ? '.pdf'
        : mime === 'image/png'
          ? '.png'
          : mime === 'image/webp'
            ? '.webp'
            : '.jpg';
    const rawName = Buffer.from(file.originalname || `minh-chung-${idx + 1}${ext}`, 'latin1').toString('utf8');
    const cleanName = rawName.includes('\uFFFD') ? file.originalname || `minh-chung-${idx + 1}${ext}` : rawName;

    let fileUrl;
    if (isCloudinaryConfigured()) {
      const up = await uploadPrivateRawFile(file.path, {
        folder: 'generated-files/attachments',
        publicId: `att-${submissionTag}-${idx + 1}`,
        format: ext.replace('.', ''),
      });
      fileUrl = up.secure_url;
    } else {
      const targetPath = path.join(attachDir, `att-${submissionTag}-${idx + 1}${ext}`);
      await fs.promises.copyFile(file.path, targetPath);
      fileUrl = targetPath.replace(/\\/g, '/');
    }

    saved.push({
      fileName: cleanName,
      mimeType: mime || (ext === '.pdf' ? 'application/pdf' : 'image/jpeg'),
      fileUrl,
      size: file.size || 0,
      label: 'Minh chứng học tập',
      uploadedAt: new Date(),
    });
  }

  return saved;
};

const ALLOWED_MIME = new Set([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/pdf',
]);

/** Payload ký sinh viên gửi kèm generate (hỗ trợ cả ký tay & ký số VNPT SmartCA) */
const parseStudentSignaturePayload = (body = {}) => {
  if (!body.signature) return null;
  try {
    const raw = typeof body.signature === 'string' ? JSON.parse(body.signature) : body.signature;
    if (!raw) return null;
    if (raw.provider === 'smartca' || raw.provider === 'smartca_vnpt') {
      if (!config.studentDigitalSignature?.enabled) {
        throw new ValidationError(
          'Chức năng ký số VNPT SmartCA cho sinh viên đang tắt trên hệ thống. Vui lòng dùng ký tay.',
        );
      }
      return {
        provider: 'smartca_vnpt',
        smartCaUserId: String(raw.smartCaUserId || raw.smartCaUsername || '').trim(),
        stampImageUrl: raw.stampImageUrl || '',
        placement: raw.placement || null,
        visualAlreadyEmbedded: Boolean(raw.visualAlreadyEmbedded),
      };
    }
    if (raw.provider !== 'handwritten') return null;
    return {
      provider: 'handwritten',
      stampImageUrl: raw.stampImageUrl || '',
      placement: raw.placement || null,
      visualAlreadyEmbedded: Boolean(raw.visualAlreadyEmbedded),
    };
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    return null;
  }
};

const stripStoredPrefix = (fileName = '') => fileName.replace(/^\d+_/, '');

const resolveTemplateUrl = (body = {}) => body.url || body.templateFile;

const resolveLoaiDonFromBody = async (body = {}) => {
  if (body.loaiDonId) {
    return LoaiDon.findById(body.loaiDonId);
  }
  const templateUrl = resolveTemplateUrl(body);
  if (templateUrl) {
    return LoaiDon.findOne({ templateFile: templateUrl });
  }
  return null;
};

const resolveSubmitterUserId = async (req) => {
  if (req.user?.id) return req.user.id;
  return null;
};

const getSafeDownloadName = async (fileUrl) => {
  const generated = await GeneratedFile.findOne({ duongDanFile: fileUrl }).select(
    'originalFileName tenDon fileMimeType',
  );
  if (generated) {
    const ext =
      path.extname(generated.originalFileName || '') ||
      (generated.fileMimeType === 'application/pdf' ? '.pdf' : '.docx');
    return generated.originalFileName || `${generated.tenDon || 'tai-lieu'}${ext}`;
  }
  return stripStoredPrefix(path.basename(fileUrl || 'tai-lieu'));
};

const setDownloadHeaders = (res, contentType, fileName, disposition = 'attachment') => {
  const asciiFileName = String(fileName || 'tai-lieu')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '_')
    .replace(/"/g, '');
  res.setHeader('Content-Type', contentType);
  res.setHeader(
    'Content-Disposition',
    `${disposition}; filename="${asciiFileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
  );
};

const isPdfBuffer = (buffer) =>
  Boolean(buffer?.length >= 4 && Buffer.from(buffer.slice(0, 4)).toString() === '%PDF');

const ensurePdfBuffer = async (buffer, sourceUrl = '') => {
  if (isPdfBuffer(buffer)) return { buffer, isPdf: true };
  const lower = String(sourceUrl || '').toLowerCase();
  const looksDocx =
    lower.includes('.docx') ||
    (buffer?.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b);
  if (!looksDocx) return { buffer, isPdf: false };

  let docxBuffer = buffer;
  try {
    docxBuffer = normalizeDocxForPdfExport(buffer);
  } catch (err) {
    console.warn('[view-file] normalize DOCX bỏ qua:', err?.message || err);
  }

  const pdf = await convertDocxBufferToPdf(docxBuffer);
  if (pdf && isPdfBuffer(pdf)) return { buffer: pdf, isPdf: true };
  return { buffer, isPdf: false };
};

async function cleanupTempFile(filePath) {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch {
    // ignore
  }
}

/** Gán file upload chữ ký phụ huynh / sinh viên vào fields docxtemplater. */
const assignUploadedSignatureFields = (req, fields) => {
  const uploadedFiles = req.files || {};
  const signatureFields = ['CHU_KY_PH', 'CHU_KY_SV'];

  return signatureFields.flatMap((fieldName) => {
    const file = uploadedFiles[fieldName]?.[0];
    if (!file?.path) return [];
    fields[fieldName] = file.path;
    return [file.path];
  });
};

/** Lưu bền vững ảnh chữ ký upload (nếu có) để có thể tái tạo PDF sau khi P.KH-TC cập nhật học phí */
const persistUploadedSignatureFiles = async (req, submissionTag) => {
  const uploadedFiles = req.files || {};
  const signatureFields = ['CHU_KY_PH', 'CHU_KY_SV'];
  const saved = {};
  const sigDir = path.resolve(process.cwd(), config.upload.dir || './uploads', 'signatures');

  for (const fieldName of signatureFields) {
    const file = uploadedFiles[fieldName]?.[0];
    if (!file?.path) continue;
    const ext = path.extname(file.originalname || file.path || '.png').toLowerCase() || '.png';
    if (isCloudinaryConfigured()) {
      const up = await uploadPrivateRawFile(file.path, {
        folder: 'generated-files/signatures',
        publicId: `sig-${fieldName.toLowerCase()}-${submissionTag}`,
        format: ext.replace('.', ''),
      });
      saved[fieldName] = up.secure_url;
    } else {
      await fs.promises.mkdir(sigDir, { recursive: true });
      const targetPath = path.join(sigDir, `sig-${fieldName.toLowerCase()}-${submissionTag}${ext}`);
      await fs.promises.copyFile(file.path, targetPath);
      saved[fieldName] = targetPath.replace(/\\/g, '/');
    }
  }

  return Object.keys(saved).length ? saved : null;
};

/**
 * Tái tạo PDF từ mẫu Word gốc + tập trường dữ liệu (dùng lại đúng pipeline chuẩn hóa & ký tay như nộp đơn).
 */
export const renderSubmissionFieldsToPdfBuffer = async ({
  templateUrl,
  fields = {},
  savedSignatureFiles = null,
}) => {
  const tempDir = path.join(process.cwd(), 'temp');
  await fs.promises.mkdir(tempDir, { recursive: true });
  const id = `rebuild_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const docxPath = path.join(tempDir, `${id}.docx`);
  const tempSigFiles = [];
  const allowedImagePaths = new Set();

  try {
    const renderFields = { ...fields };
    if (savedSignatureFiles && typeof savedSignatureFiles === 'object') {
      for (const fieldName of ['CHU_KY_PH', 'CHU_KY_SV']) {
        const ref = savedSignatureFiles[fieldName];
        if (!ref) continue;
        const buf = await readStoredFileBuffer(ref);
        if (!buf?.length) continue;
        const sigTempPath = path.join(tempDir, `${id}_${fieldName}.png`);
        await fs.promises.writeFile(sigTempPath, buf);
        tempSigFiles.push(sigTempPath);
        allowedImagePaths.add(path.resolve(sigTempPath));
        renderFields[fieldName] = sigTempPath;
      }
    }

    const templateBuffer = await getTemplateBuffer(templateUrl);
    const doc = prepareDocxtemplater(templateBuffer, renderFields, {}, allowedImagePaths);
    doc.render(renderFields);

    let docxBuffer = doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' });
    docxBuffer = injectRenderedSignatureCaptions(docxBuffer, renderFields);
    const normalizedDocx = await writeNormalizedDocx(docxBuffer, docxPath);

    let pdfBuffer = await convertDocxToPdfBuffer(docxPath, tempDir, normalizedDocx);
    if (!pdfBuffer) {
      await fs.promises.writeFile(docxPath, docxBuffer);
      pdfBuffer = await convertDocxToPdfBuffer(docxPath, tempDir, docxBuffer);
    }
    if (!pdfBuffer) {
      throw new Error(
        'Không thể tái tạo bản PDF từ mẫu Word. Kiểm tra LibreOffice trên máy chủ.',
      );
    }
    return pdfBuffer;
  } finally {
    await Promise.allSettled([cleanupTempFile(docxPath), ...tempSigFiles.map(cleanupTempFile)]);
  }
};

const TRANSPARENT_1X1_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

/** Đọc kích thước PNG (từ IHDR) để căn tỷ lệ ảnh chữ ký tay / tem ký số không bị méo */
const readPngDimensions = (buf) => {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null;
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (!width || !height) return null;
  return { width, height };
};

const buildDocxtemplater = (buffer, allowedImagePaths = new Set()) => {
  const zip = new PizZip(buffer);
  const imageModule = new ImageModule({
    // Canh giữa ảnh chữ ký trong ô — thẳng hàng với "Người làm đơn" / "NGƯỜI HỌC".
    centered: true,
    getImage(tagValue) {
      if (!tagValue || typeof tagValue !== 'string') return TRANSPARENT_1X1_PNG;
      const resolved = path.resolve(tagValue);
      if (!allowedImagePaths.has(resolved)) {
        throw new ForbiddenError('Đường dẫn ảnh chữ ký không hợp lệ');
      }
      return fs.readFileSync(resolved);
    },
    getSize(img, tagValue) {
      if (!tagValue || typeof tagValue !== 'string') return [1, 1];
      const dims = readPngDimensions(img);
      if (!dims) return [110, 52];
      // Tem chữ ký số rộng ngang (VD: 560x200) → hiển thị rộng rõ nét; chữ ký tay → gọn 120x54
      const isDigitalBadge = dims.width >= 440 && dims.width / dims.height >= 2.2;
      const maxW = isDigitalBadge ? 215 : 120;
      const maxH = isDigitalBadge ? 78 : 54;
      const scale = Math.min(maxW / dims.width, maxH / dims.height);
      return [Math.max(24, Math.round(dims.width * scale)), Math.max(16, Math.round(dims.height * scale))];
    },
  });
  return new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    modules: [imageModule],
    nullGetter: () => '',
  });
};

/** Chuẩn bị fields + inject caption dưới {%CHU_KY_*} rồi tạo Docxtemplater. */
const prepareDocxtemplater = (templateBuffer, fields, req, allowedImagePaths = new Set()) => {
  assignSignatureCaptionFields(fields, req);
  let prepared = injectSignatureCaptionPlaceholders(Buffer.from(templateBuffer));
  prepared = tightenDatePlaceholdersInTemplate(prepared);
  return buildDocxtemplater(prepared, allowedImagePaths);
};

const writeNormalizedDocx = async (docxBuffer, docxPath) => {
  const normalized = normalizeDocxForPdfExport(docxBuffer);
  await fs.promises.writeFile(docxPath, normalized);
  return normalized;
};

const DATE_FIELD_KEYS = [
  'NGAY_SINH',
  'NGAY_CAP_CCCD',
  'NGAY_BD',
  'NGAY_KT',
  'NGAY_BAT_DAU',
  'NGAY_KET_THUC',
  'NGAY_HET_HAN',
];

const parseStrictDdMmYyyy = (raw) => {
  const s = String(raw || '').trim();
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return { day, month, year, date: d };
};

const getVietnamSystemDateParts = (now = new Date()) => {
  const vn = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const dd = String(vn.getUTCDate()).padStart(2, '0');
  const mm = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = String(vn.getUTCFullYear());
  return { dd, mm, yyyy, dmy: `${dd}/${mm}/${yyyy}` };
};

const normalizeAndValidateSubmissionFields = (fields = {}) => {
  const next = { ...fields };
  const currentYear = new Date().getFullYear();

  // Khóa cứng ngày làm đơn theo ngày hệ thống (UTC+7 Việt Nam) — không cho sửa từ client
  const sys = getVietnamSystemDateParts();
  const hasSplitSubmissionDate = 'THANG_LAM_DON' in next || 'NAM_LAM_DON' in next;
  if ('NGAY_LAM_DON' in next) {
    next.NGAY_LAM_DON = hasSplitSubmissionDate ? sys.dd : sys.dmy;
  }
  if ('THANG_LAM_DON' in next) next.THANG_LAM_DON = sys.mm;
  if ('NAM_LAM_DON' in next) next.NAM_LAM_DON = sys.yyyy;
  if ('NGAY_HIEN_TAI' in next) next.NGAY_HIEN_TAI = sys.dmy;
  if ('THANG_HIEN_TAI' in next) next.THANG_HIEN_TAI = sys.mm;
  if ('NAM_HIEN_TAI' in next) next.NAM_HIEN_TAI = sys.yyyy;
  if ('NGAY_NAY' in next) next.NGAY_NAY = sys.dmy;
  if ('NGAY_GUI_DON' in next) next.NGAY_GUI_DON = sys.dmy;

  // Chuẩn hóa ngày ISO (YYYY-MM-DD) sang dd/mm/yyyy
  for (const key of DATE_FIELD_KEYS) {
    if (!(key in next)) continue;
    const raw = String(next[key] ?? '').trim();
    if (!raw) continue;
    const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (iso) {
      next[key] = `${iso[3]}/${iso[2]}/${iso[1]}`;
    }
  }

  if (String(next.NGAY_SINH || '').trim()) {
    const parsed = parseStrictDdMmYyyy(next.NGAY_SINH);
    if (!parsed || parsed.year < 1950 || parsed.year > currentYear - 15) {
      throw new ValidationError(
        `Ngày sinh không hợp lệ (định dạng dd/mm/yyyy, năm sinh từ 1950 đến ${currentYear - 15}).`,
      );
    }
  }

  if (String(next.NGAY_CAP_CCCD || '').trim()) {
    const parsed = parseStrictDdMmYyyy(next.NGAY_CAP_CCCD);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);
    if (!parsed || parsed.year < 1990 || parsed.date > todayEnd) {
      throw new ValidationError('Ngày cấp CCCD không hợp lệ (định dạng dd/mm/yyyy và không vượt quá ngày hiện tại).');
    }
  }

  if (String(next.CCCD || '').trim() && !/^(\d{9}|\d{12})$/.test(String(next.CCCD).trim())) {
    throw new ValidationError('Số CMND/CCCD phải gồm đúng 9 hoặc 12 chữ số.');
  }

  for (const phoneKey of ['SDT', 'SO_DIEN_THOAI', 'SDT_PHU_HUYNH']) {
    const val = String(next[phoneKey] || '').trim();
    if (val && !/^0\d{9}$/.test(val)) {
      throw new ValidationError('Số điện thoại phải gồm đúng 10 chữ số và bắt đầu bằng số 0.');
    }
  }

  if (String(next.TRANG_THAI_HOC_TAP || '').trim().toLowerCase() === 'khac') {
    const other = String(next.TRANG_THAI_KHAC || '').trim();
    if (!other || other === '/') {
      throw new ValidationError('Vui lòng ghi rõ trạng thái học tập khác.');
    }
  }

  return next;
};

const stripMetaFields = (body = {}) => {
  const {
    url: _url,
    templateFile: _templateFile,
    loaiDonId: _loaiDonId,
    previewId: _previewId,
    signature: _signature,
    CHU_KY_SV: _chuKySv,
    CHU_KY_PH: _chuKyPh,
    ...fields
  } = body;
  return normalizeAndValidateSubmissionFields(fields);
};

const applyQd50ServerConfigIfNeeded = async (fields, req) => {
  const needsQd50Ctx = 'TICK_DANG_HOC' in fields || 'TONG_HOC_PHI_DA_NOP' in fields;
  if (!needsQd50Ctx) {
    return applyVayVonDerivedFields(fields);
  }
  const [stemConfig, studentProfile] = await Promise.all([
    getStemLoanConfig().catch(() => null),
    req.user?.id && req.user?.role === 'student'
      ? getMyStudentProfile(req.user.id).catch(() => null)
      : Promise.resolve(null),
  ]);
  return applyVayVonDerivedFields(fields, { studentProfile, stemConfig });
};

class ConvertFileAndSubmitController {
  /** [STUDENT-FE] Preview đơn đã điền placeholder trên web */
  previewFile = async (req, res) => {
    let tempImagePaths = [];
    let docxPath = null;
    let pdfPath = null;
    try {
      let fields = stripMetaFields(req.body);
      fields = await applyQd50ServerConfigIfNeeded(fields, req);
      tempImagePaths = [
        ...assignUploadedSignatureFields(req, fields),
        ...(req.files?.MINH_CHUNG || []).map((f) => f.path).filter(Boolean),
      ];
      const allowedImagePaths = new Set(
        assignUploadedSignatureFields(req, fields).map((p) => path.resolve(p)),
      );

      const loaiDon = await resolveLoaiDonFromBody(req.body);
      if (!loaiDon?.templateFile) {
        await Promise.allSettled(tempImagePaths.map(cleanupTempFile));
        return res.status(404).json({ success: false, message: 'Không tìm thấy biểu mẫu hợp lệ' });
      }
      const templateUrl = loaiDon.templateFile;
      assertLoaiDonOpen(loaiDon);
      await enforceNvqsEligibility(req, loaiDon);
      const stemCtx = await enforceStemEligibility(req, loaiDon, fields, { requireEvidence: false });
      if (stemCtx) {
        Object.assign(
          fields,
          applyStemDerivedFields(fields, {
            loaiDon,
            studentProfile: stemCtx.profile,
            stemConfig: stemCtx.stemConfig,
          }),
        );
      }
      const templateBuffer = await getTemplateBuffer(templateUrl);
      const doc = prepareDocxtemplater(templateBuffer, fields, req, allowedImagePaths);

      doc.render(fields);

      let docxBuffer = doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' });
      docxBuffer = injectRenderedSignatureCaptions(docxBuffer, fields);
      const tempDir = path.join(process.cwd(), 'temp');
      await fs.promises.mkdir(tempDir, { recursive: true });

      const id = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      docxPath = path.join(tempDir, `preview-${id}.docx`);
      pdfPath = path.join(tempDir, `preview-${id}.pdf`);
      const normalizedDocx = await writeNormalizedDocx(docxBuffer, docxPath);

      let finalPdfBuffer = await convertDocxToPdfBuffer(docxPath, tempDir, normalizedDocx);
      if (!finalPdfBuffer) {
        // Fallback: thử chuyển trực tiếp bản DOCX gốc chưa qua bộ chuẩn hóa LibreOffice
        await fs.promises.writeFile(docxPath, docxBuffer);
        finalPdfBuffer = await convertDocxToPdfBuffer(docxPath, tempDir, docxBuffer);
      }
      if (!finalPdfBuffer) {
        throw new Error(
          'Không thể chuyển DOCX sang PDF. Kiểm tra Microsoft Word (Windows local) hoặc LibreOffice (server Linux).',
        );
      }
      await fs.promises.writeFile(pdfPath, finalPdfBuffer);

      const contentHash = await buildContentHash(fields, {
        loaiDonId: loaiDon._id,
        templateUrl,
        allowedFilePaths: allowedImagePaths,
      });
      const previewId = await storePreviewPdf({
        pdfBuffer: finalPdfBuffer,
        contentHash,
        loaiDonId: loaiDon?._id || req.body.loaiDonId,
        userId: req.user?.id,
        templateUrl,
      });

      await Promise.allSettled([
        ...tempImagePaths.map(cleanupTempFile),
        cleanupTempFile(docxPath),
        cleanupTempFile(pdfPath),
      ]);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="preview.pdf"');
      res.setHeader('X-Preview-Id', previewId);
      res.setHeader('Access-Control-Expose-Headers', 'X-Preview-Id');
      return res.send(finalPdfBuffer);
    } catch (err) {
      await Promise.allSettled([
        ...tempImagePaths.map(cleanupTempFile),
        cleanupTempFile(docxPath),
        cleanupTempFile(pdfPath),
      ]);
      if (!res.headersSent) {
        return respondConvertError(res, err);
      }
      return undefined;
    }
  };

  /** [STUDENT-FE] Sinh PDF, lưu hồ sơ và khởi chạy quy trình theo mẫu đơn */
  generateFile = async (req, res) => {
    let tempImagePaths = [];
    let docxPath = null;
    let pdfPath = null;
    try {
      const previewId = req.body.previewId || '';
      let fields = stripMetaFields(req.body);
      fields = await applyQd50ServerConfigIfNeeded(fields, req);
      tempImagePaths = [
        ...assignUploadedSignatureFields(req, fields),
        ...(req.files?.MINH_CHUNG || []).map((f) => f.path).filter(Boolean),
      ];
      const allowedImagePaths = new Set(
        assignUploadedSignatureFields(req, fields).map((p) => path.resolve(p)),
      );

      const loaiDon = await resolveLoaiDonFromBody(req.body);
      if (!loaiDon?.templateFile) {
        await Promise.allSettled(tempImagePaths.map(cleanupTempFile));
        return res.status(404).json({ success: false, message: 'Không tìm thấy biểu mẫu hợp lệ' });
      }
      const templateUrl = loaiDon.templateFile;
      assertLoaiDonOpen(loaiDon);
      await enforceNvqsEligibility(req, loaiDon);
      const stemCtx = await enforceStemEligibility(req, loaiDon, fields, { requireEvidence: true });
      if (stemCtx) {
        Object.assign(
          fields,
          applyStemDerivedFields(fields, {
            loaiDon,
            studentProfile: stemCtx.profile,
            stemConfig: stemCtx.stemConfig,
          }),
        );
      }
      const submitterId = await resolveSubmitterUserId(req);
      let returnedFile = null;
      if (submitterId && loaiDon?._id && req.user?.role === 'student') {
        await workflowService.assertNoDuplicateOpenSubmission(submitterId, loaiDon._id, loaiDon);
        returnedFile = await workflowService.findReturnedSubmission(submitterId, loaiDon._id);
      }
      const contentHash = await buildContentHash(fields, {
        loaiDonId: loaiDon._id,
        templateUrl,
        allowedFilePaths: allowedImagePaths,
      });

      const tempDir = path.join(process.cwd(), 'temp');
      await fs.promises.mkdir(tempDir, { recursive: true });
      const id = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      docxPath = path.join(tempDir, `${id}.docx`);
      pdfPath = path.join(tempDir, `${id}.pdf`);

      let finalFilePath = docxPath;
      let finalMimeType =
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      let finalExtension = '.docx';
      let reusedPreview = false;

      const cachedPdf = await takePreviewPdfIfMatch({
        previewId,
        contentHash,
        loaiDonId: loaiDon?._id || req.body.loaiDonId,
        userId: req.user?.id,
        templateUrl,
      });

      if (cachedPdf) {
        await fs.promises.writeFile(pdfPath, cachedPdf);
        finalFilePath = pdfPath;
        finalMimeType = 'application/pdf';
        finalExtension = '.pdf';
        reusedPreview = true;
        console.log(`[Generate] Reused preview PDF ${previewId}`);
      } else {
        const templateBuffer = await getTemplateBuffer(templateUrl);
        const doc = prepareDocxtemplater(templateBuffer, fields, req, allowedImagePaths);

        doc.render(fields);

        let docxBuffer = doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' });
        docxBuffer = injectRenderedSignatureCaptions(docxBuffer, fields);
        const normalizedDocx = await writeNormalizedDocx(docxBuffer, docxPath);

        let pdfBuffer = await convertDocxToPdfBuffer(docxPath, tempDir, normalizedDocx);
        if (!pdfBuffer) {
          await fs.promises.writeFile(docxPath, docxBuffer);
          pdfBuffer = await convertDocxToPdfBuffer(docxPath, tempDir, docxBuffer);
        }
        if (pdfBuffer) {
          await fs.promises.writeFile(pdfPath, pdfBuffer);
          finalFilePath = pdfPath;
          finalMimeType = 'application/pdf';
          finalExtension = '.pdf';
        }
      }

      let duongDanFile = finalFilePath;
      if (isCloudinaryConfigured()) {
        const uploadResult = await uploadPrivateRawFile(finalFilePath, {
          folder: 'generated-files',
          publicId: `generated-${id}`,
          format: finalExtension.replace('.', ''),
        });
        duongDanFile = uploadResult.secure_url;
      } else {
        // Lưu sang thư mục bền vững để cleanupTempFile(docxPath/pdfPath) không xóa mất hồ sơ vừa tạo
        const keepDir = path.resolve(process.cwd(), config.upload.dir || './uploads', 'submissions');
        await fs.promises.mkdir(keepDir, { recursive: true });
        const persistedPath = path.join(keepDir, `generated-${id}${finalExtension}`);
        await fs.promises.copyFile(finalFilePath, persistedPath);
        duongDanFile = persistedPath.replace(/\\/g, '/');
      }

      const signaturePayload = parseStudentSignaturePayload(req.body);
      let stampMeta = null;
      let recordStudentSignature = null;
      const originalFileUrl = duongDanFile;

      if (signaturePayload) {
        const isDigital = signaturePayload.provider === 'smartca_vnpt';
        if (!req.user?.id || req.user.role !== 'student') {
          await Promise.allSettled([
            cleanupTempFile(docxPath),
            cleanupTempFile(pdfPath),
            ...tempImagePaths.map(cleanupTempFile),
          ]);
          return res.status(403).json({
            success: false,
            message: isDigital
              ? 'Cần đăng nhập sinh viên để ký số trên đơn'
              : 'Cần đăng nhập sinh viên để ký tay trên đơn',
          });
        }
        if (finalMimeType !== 'application/pdf') {
          await Promise.allSettled([
            cleanupTempFile(docxPath),
            cleanupTempFile(pdfPath),
            ...tempImagePaths.map(cleanupTempFile),
          ]);
          return res.status(400).json({
            success: false,
            message: isDigital
              ? 'Ký số chỉ áp dụng khi tạo được file PDF'
              : 'Ký tay chỉ áp dụng khi tạo được file PDF',
          });
        }

        const signatureService = await import('../signatures/signature.service.js');
        if (isDigital) {
          recordStudentSignature = signatureService.recordStudentDigitalSignature;
          stampMeta = await signatureService.signStudentDigitalOnSource({
            sourceFileUrl: duongDanFile,
            user: req.user,
            provider: signaturePayload.provider,
            smartCaUserId: signaturePayload.smartCaUserId,
            stampImageUrl: signaturePayload.stampImageUrl,
            placement: signaturePayload.placement,
            visualAlreadyEmbedded: signaturePayload.visualAlreadyEmbedded,
            docTitle: loaiDon?.tenDon || fields.tenDon || '',
          });
        } else {
          recordStudentSignature = signatureService.recordStudentHandwrittenSignature;
          stampMeta = await signatureService.stampStudentHandwrittenOnSource({
            sourceFileUrl: duongDanFile,
            user: req.user,
            stampImageUrl: signaturePayload.stampImageUrl,
            placement: signaturePayload.placement,
          });
        }
        duongDanFile = stampMeta.signedFileUrl;
        finalMimeType = 'application/pdf';
        finalExtension = '.pdf';
      }

      const persistedAttachments = await persistEvidenceAttachments(req, id);
      const needsTuitionConfirm =
        requiresFinanceTuitionConfirmation(loaiDon) || requiresFinanceTuitionConfirmation(fields);
      const savedSignatureFiles = needsTuitionConfirm
        ? await persistUploadedSignatureFiles(req, id)
        : null;
      const cleanFormSnapshot = needsTuitionConfirm
        ? Object.fromEntries(
            Object.entries(fields).filter(
              ([k, v]) =>
                k !== 'CHU_KY_SV' &&
                k !== 'CHU_KY_PH' &&
                (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'),
            ),
          )
        : null;

      const submissionPayload = {
        tenDon: loaiDon?.tenDon || fields.tenDon || '\u0110\u01a1n y\u00eau c\u1ea7u',
        tenNguoiGui: fields.HO_TEN || req.user?.fullName || 'Ng\u01b0\u1eddi n\u1ed9p',
        duongDanFile,
        trangThai: 'cho_duyet',
        submittedBy: submitterId || undefined,
        loaiDonId: loaiDon?._id,
        sourceType: 'generated',
        originalFileName: stampMeta
          ? `${(loaiDon?.tenDon || 'don').replace(/\.[^.]+$/, '')}${signaturePayload?.provider === 'smartca_vnpt' ? '_digital_signed.pdf' : '_hand_signed.pdf'}`
          : `${loaiDon?.tenDon || 'don'}${finalExtension}`,
        fileMimeType: finalMimeType,
        ...(persistedAttachments.length ? { attachments: persistedAttachments } : {}),
        ...(cleanFormSnapshot ? { formDataSnapshot: cleanFormSnapshot } : {}),
        ...(savedSignatureFiles ? { savedSignatureFiles } : {}),
        tuitionVerification: needsTuitionConfirm
          ? {
              required: true,
              status: 'pending',
              monthlyFee: null,
              totalPaidFee: null,
              monthlyFeeText: '',
              totalPaidFeeText: '',
              exportedAt: null,
              updatedAt: null,
              updatedBy: null,
              source: '',
            }
          : {
              required: false,
              status: 'not_required',
              monthlyFee: null,
              totalPaidFee: null,
              monthlyFeeText: '',
              totalPaidFeeText: '',
              exportedAt: null,
              updatedAt: null,
              updatedBy: null,
              source: '',
            },
      };

      let newFile;
      let resumed = false;
      if (returnedFile && submitterId) {
        returnedFile.set(submissionPayload);
        await returnedFile.save();
        newFile = returnedFile;
        resumed = true;
      } else {
        newFile = await GeneratedFile.create(submissionPayload);
      }

      let currentStep = null;
      if (submitterId) {
        const instance = resumed
          ? await workflowService.resumeReturnedSubmission(newFile._id, submitterId)
          : await workflowService.startWorkflowForGeneratedFile(newFile._id, submitterId);
        currentStep = await workflowService.describeCurrentApproverStep(instance);
        if (stampMeta && req.user?.id && recordStudentSignature) {
          await recordStudentSignature({
            generatedFileId: newFile._id,
            workflowInstanceId: instance._id,
            signedBy: req.user.id,
            stampMeta,
            originalFileUrl,
            ipAddress: req.ip,
            userAgent: req.get('user-agent'),
          });
        }
      }

      await Promise.allSettled([
        cleanupTempFile(docxPath),
        cleanupTempFile(pdfPath),
        ...tempImagePaths.map(cleanupTempFile),
      ]);

      return res.status(200).json({
        success: true,
        message: resumed
          ? 'Đã gửi lại hồ sơ. Đơn chuyển tới bước kiểm tra đầu tiên.'
          : reusedPreview
            ? 'Nộp hồ sơ thành công (tái sử dụng bản xem trước)'
            : 'Tạo và lưu file thành công',
        data: {
          ...(typeof newFile.toObject === 'function' ? newFile.toObject() : newFile),
          currentStep,
          ...(stampMeta
            ? {
                signatureSummary: {
                  provider: stampMeta.provider || signaturePayload?.provider || 'handwritten',
                  providerLabel: stampMeta.caResult?.providerLabel || '',
                  certSerial: stampMeta.caResult?.certSerial || '',
                  padesEmbedded: Boolean(stampMeta.padesEmbedded),
                  isMock: Boolean(stampMeta.caResult?.isMock),
                },
              }
            : {}),
        },
        reusedPreview,
      });
    } catch (err) {
      await Promise.allSettled([
        ...tempImagePaths.map(cleanupTempFile),
        cleanupTempFile(docxPath),
        cleanupTempFile(pdfPath),
      ]);
      if (!res.headersSent) {
        return respondConvertError(res, err);
      }
      return undefined;
    }
  };

  /** [STUDENT-FE] Nộp file Word/PDF đã điền offline */
  submitFilled = async (req, res, next) => {
    const tempPath = req.file?.path;
    try {
      const { loaiDonId, tenNguoiGui } = req.body;
      if (!loaiDonId) {
        await cleanupTempFile(tempPath);
        return res.status(400).json({ success: false, message: 'Thiếu loaiDonId' });
      }
      if (!req.file) {
        return res.status(400).json({ success: false, message: 'Vui lòng chọn file đã điền' });
      }
      if (req.file.mimetype && !ALLOWED_MIME.has(req.file.mimetype)) {
        await cleanupTempFile(tempPath);
        return res.status(400).json({
          success: false,
          message: 'Chỉ chấp nhận file .docx hoặc .pdf',
        });
      }

      const loaiDon = await LoaiDon.findById(loaiDonId);
      if (!loaiDon) {
        await cleanupTempFile(tempPath);
        return res.status(404).json({ success: false, message: 'Không tìm thấy mẫu biểu mẫu' });
      }

      assertLoaiDonOpen(loaiDon);
      await enforceNvqsEligibility(req, loaiDon);
      await enforceStemEligibility(req, loaiDon, {}, { requireEvidence: false });
      let returnedFile = null;
      if (req.user?.id && req.user.role === 'student') {
        await workflowService.assertNoDuplicateOpenSubmission(req.user.id, loaiDon._id);
        returnedFile = await workflowService.findReturnedSubmission(req.user.id, loaiDon._id);
      }

      const buffer = await fs.promises.readFile(tempPath);
      const originalName = req.file.originalname || 'don-da-dien.docx';
      const saveDir = getUploadSubdir('submissions');
      await fs.promises.mkdir(saveDir, { recursive: true });

      const storedName = `${Date.now()}_${originalName.replace(/[^\w.\-\s]/gi, '_')}`;
      const filePath = path.join(saveDir, storedName);
      await fs.promises.writeFile(filePath, buffer);

      let duongDanFile = filePath.replace(/\\/g, '/');
      if (isCloudinaryConfigured()) {
        const extension = path.extname(originalName).replace('.', '').toLowerCase() || 'pdf';
        const uploadResult = await uploadPrivateRawFile(filePath, {
          folder: 'generated-files',
          publicId: `submitted-${Date.now()}`,
          format: extension,
        });
        duongDanFile = uploadResult.secure_url;
        await cleanupTempFile(filePath);
      }

      const sender =
        (typeof tenNguoiGui === 'string' && tenNguoiGui.trim()) ||
        req.user?.fullName ||
        'Ng\u01b0\u1eddi n\u1ed9p';

      const submissionPayload = {
        tenDon: loaiDon.tenDon,
        tenNguoiGui: sender,
        duongDanFile,
        trangThai: 'cho_duyet',
        submittedBy: req.user?.id,
        loaiDonId: loaiDon._id,
        sourceType: 'uploaded',
        originalFileName: originalName,
        fileMimeType: req.file.mimetype,
      };

      let file;
      let resumed = false;
      if (returnedFile && req.user?.id) {
        returnedFile.set(submissionPayload);
        await returnedFile.save();
        file = returnedFile;
        resumed = true;
      } else {
        file = await GeneratedFile.create(submissionPayload);
      }

      let currentStep = null;
      if (req.user?.id) {
        const instance = resumed
          ? await workflowService.resumeReturnedSubmission(file._id, req.user.id)
          : await workflowService.startWorkflowForGeneratedFile(file._id, req.user.id);
        currentStep = await workflowService.describeCurrentApproverStep(instance);
      }

      await cleanupTempFile(tempPath);

      return res.status(201).json({
        success: true,
        message: resumed
          ? 'Đã gửi lại hồ sơ. Đơn chuyển tới bước kiểm tra đầu tiên.'
          : 'Nộp hồ sơ thành công',
        data: {
          ...(typeof file.toObject === 'function' ? file.toObject() : file),
          currentStep,
        },
      });
    } catch (error) {
      await cleanupTempFile(tempPath);
      return next(error);
    }
  };

  getAll = async (req, res, next) => {
    try {
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 10));
      const skip = (page - 1) * limit;
      const role = req.user?.role;

      if (role === 'student' || role === 'admin') {
        const filter = role === 'student' ? { submittedBy: req.user.id } : {};
        const [data, total] = await Promise.all([
          GeneratedFile.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
          GeneratedFile.countDocuments(filter),
        ]);
        const responseData =
          role === 'student' ? await studentProgressService.enrichStudentSubmissions(data) : data;
        return res.json({
          success: true,
          data: responseData,
          pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
        });
      }

      const viewer = await loadSubmissionViewer(req.user);
      const all = viewer
        ? await GeneratedFile.find({}).sort({ createdAt: -1 })
        : [];
      const visible = [];
      for (const file of all) {
        if (await userCanViewSubmission(viewer, file)) visible.push(file);
      }
      const data = visible.slice(skip, skip + limit);
      return res.json({
        success: true,
        data,
        pagination: {
          page,
          limit,
          total: visible.length,
          totalPages: Math.ceil(visible.length / limit),
        },
      });
    } catch (error) {
      return next(error);
    }
  };

  getById = async (req, res, next) => {
    try {
      const file = await GeneratedFile.findById(req.params.id);
      if (!file) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy hồ sơ' });
      }

      await assertCanViewSubmission(file, req.user);

      return res.json({ success: true, data: file });
    } catch (error) {
      return next(error);
    }
  };

  getProgress = async (req, res, next) => {
    try {
      const file = await GeneratedFile.findById(req.params.id);
      if (!file) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy hồ sơ' });
      }

      await assertCanViewSubmission(file, req.user);
      const progress = await studentProgressService.buildSubmissionProgress(req.params.id);

      return res.json({ success: true, data: progress });
    } catch (error) {
      return next(error);
    }
  };

  checkCooldown = async (req, res, next) => {
    try {
      if (!req.user?.id || req.user.role !== 'student') {
        return res.json({ success: true, data: { allowed: true, reason: null, message: '' } });
      }
      const data = await workflowService.checkSubmissionCooldown(req.user.id, req.params.loaiDonId);
      return res.json({ success: true, data });
    } catch (error) {
      return next(error);
    }
  };

  cancel = async (req, res, next) => {
    try {
      const result = await workflowService.cancelByStudent(req.params.id, req.user, {
        reason: req.body?.reason,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      return res.json({
        success: true,
        message: result.message || 'Đã hủy hồ sơ thành công',
        data: {
          _id: result.file?._id,
          trangThai: result.file?.trangThai,
          cancelReason: result.file?.cancelReason,
          cancelledAt: result.file?.cancelledAt,
          workflowStatus: result.instance?.status || 'cancelled',
        },
      });
    } catch (error) {
      return next(error);
    }
  };

  viewFile = async (req, res, next) => {
    try {
      const { url, ref, fileId } = req.query;
      let fetchUrl = '';
      if (ref && typeof ref === 'string') {
        try {
          fetchUrl = Buffer.from(ref, 'base64url').toString('utf8');
        } catch {
          return res.status(400).json({ success: false, message: 'Invalid file reference' });
        }
      } else if (url) {
        fetchUrl = String(url);
      }

      if (!fileId && !fetchUrl) {
        return res.status(400).json({ success: false, message: 'Missing file reference' });
      }

      const file = fileId
        ? await GeneratedFile.findById(String(fileId))
        : await findGeneratedFileByReference(fetchUrl);
      if (!file) {
        return res.status(403).json({
          success: false,
          message: 'Tài khoản không có quyền xem tệp hồ sơ này',
        });
      }
      await assertCanViewSubmission(file, req.user);

      const storedPath = file.duongDanFile;
      const downloadName = await getSafeDownloadName(storedPath);
      const buffer = await readStoredFileBuffer(storedPath);

      const converted = await ensurePdfBuffer(buffer, fetchUrl || storedPath);
      if (!converted.isPdf) {
        return next(
          new ValidationError(
            'Chưa có bản PDF để xem. Hệ thống đang chuyển Word → PDF — thử lại sau vài giây. Nếu vẫn lỗi, kiểm tra LibreOffice trên server.',
          ),
        );
      }
      const contentType = 'application/pdf';
      const fileName = String(downloadName || 'tai-lieu').replace(/\.docx$/i, '.pdf');
      setDownloadHeaders(res, contentType, fileName, 'inline');
      return res.send(converted.buffer);
    } catch (error) {
      if (error instanceof ForbiddenError || error instanceof ValidationError) return next(error);
      const msg = String(error?.message || '');
      if (/timeout|ECONNABORTED|ENOTFOUND/i.test(msg)) {
        return next(
          new ValidationError(
            'Không tải được tệp hồ sơ (mạng/kho lưu trữ chậm). Vui lòng thử lại.',
          ),
        );
      }
      return next(
        new ValidationError(msg || 'Không mở được tệp hồ sơ. Thử lại sau.'),
      );
    }
  };

  /** Xem tệp minh chứng đính kèm của hồ sơ (cùng quyền truy cập với viewFile). */
  viewAttachment = async (req, res, next) => {
    try {
      const file = await GeneratedFile.findById(req.params.id);
      if (!file) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy hồ sơ' });
      }
      await assertCanViewSubmission(file, req.user);

      const index = Number(req.params.index);
      const attachments = Array.isArray(file.attachments) ? file.attachments : [];
      if (!Number.isInteger(index) || index < 0 || index >= attachments.length) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy tệp minh chứng' });
      }

      const att = attachments[index];
      const buffer = await readStoredFileBuffer(att.fileUrl);
      const contentType = att.mimeType || 'application/octet-stream';
      setDownloadHeaders(res, contentType, att.fileName || `minh-chung-${index + 1}`, 'inline');
      return res.send(buffer);
    } catch (error) {
      if (error instanceof ForbiddenError || error instanceof ValidationError) return next(error);
      return next(new ValidationError(error?.message || 'Không mở được tệp minh chứng.'));
    }
  };
}

export default new ConvertFileAndSubmitController();
