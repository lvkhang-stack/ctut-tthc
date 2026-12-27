import LoaiDon from './LoaiDon.model.js';
import { parsePagination, buildPaginationMeta } from '../../shared/utils/pagination.js';
import path from 'path';
import { cloudinary, isCloudinaryConfigured } from '../../config/cloudinary.js';
import { saveLocalDocxTemplate } from '../../shared/storage/localMediaStorage.js';
import fs from 'fs';
import axios from 'axios';
import mammoth from 'mammoth';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import { buildChatbotIndex } from '../chatbot/procedureIndexer.js';
import {
  buildExcelTemplateBuffer,
  importSubmissionsFromExcel,
} from './bulkFormImport.service.js';
import {
  executeBulkIssue,
  getBulkIssueFilters,
  previewBulkIssueTargets,
} from './bulkIssue.service.js';
import { resolveNvqsEligibilityKind } from '../../shared/utils/nvqsEligibility.js';
import { resolveStemLoanKind } from '../../shared/utils/stemLoan.js';
import {
  resolveDocumentCode,
  sanitizeDocumentCode,
} from '../documentNumbers/documentNumber.service.js';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const hasVietnamese = (s) => /[À-ỹĐđ]/.test(s || '');
const looksMojibake = (s) =>
  /Ä|Æ |Ã.|Â.|â€|â€™|á»|táº|giá»|thá»|Máº|ĐÆ|»|°|¬|ÃĐ|Ã»|Ãº/.test(s || '');

const decodeUploadFileName = (name) => {
  if (!name || typeof name !== 'string') return 'mau-bieu-mau';
  const tryLatin1ToUtf8 = (raw) => {
    try {
      const decoded = Buffer.from(raw, 'latin1').toString('utf8');
      if (decoded.includes('\uFFFD')) return null;
      return decoded;
    } catch {
      return null;
    }
  };
  if (looksMojibake(name) || !hasVietnamese(name)) {
    const once = tryLatin1ToUtf8(name);
    if (once && hasVietnamese(once) && !looksMojibake(once)) return once;
    if (once && looksMojibake(once)) {
      const twice = tryLatin1ToUtf8(once);
      if (twice && hasVietnamese(twice) && !looksMojibake(twice)) return twice;
    }
  }
  return name;
};

const fixTenDonDisplay = (tenDon) => decodeUploadFileName(tenDon);

/** Nhãn tiếng Việt cho placeholder phổ biến (NVQS + đơn thường). */
const PLACEHOLDER_LABELS = {
  HO_TEN: 'Họ và tên sinh viên',
  HO_TEN_IN_HOA: 'Họ và tên người học (in hoa)',
  GIOI_TINH: 'Giới tính',
  NGAY_SINH: 'Ngày, tháng, năm sinh',
  CCCD: 'Số CMND/CCCD',
  NOI_CAP_CCCD: 'Nơi cấp CCCD',
  NOI_CAP: 'Nơi cấp CCCD',
  KHOA: 'Khoa',
  NGANH: 'Ngành đào tạo',
  MSSV: 'Mã số sinh viên',
  KHOA_HOC: 'Khóa học',
  LOP: 'Lớp',
  LOAI_HINH_DAO_TAO: 'Loại hình đào tạo',
  THOI_GIAN_DAO_TAO: 'Thời gian đào tạo',
  TRINH_DO: 'Trình độ đào tạo',
  NAM_HOC: 'Năm học',
  THOI_GIAN_NHAP_HOC: 'Thời gian nhập học',
  THOI_GIAN_TOT_NGHIEP: 'Dự kiến thời gian tốt nghiệp',
  NGAY_LAM_DON: 'Ngày làm đơn',
  THANG_LAM_DON: 'Tháng làm đơn',
  NAM_LAM_DON: 'Năm làm đơn',
  TEN_NGUOI_KY: 'Tên người ký (cán bộ)',
  '%CHU_KY_SV': 'Chữ ký sinh viên',
  CHU_KY_SV: 'Chữ ký sinh viên',
  // Vay vốn STEM (QĐ 29/2025/QĐ-TTg - Thông báo 125/TB-ĐHKTCN)
  HE_DAO_TAO: 'Hệ đào tạo',
  MA_NGANH: 'Mã ngành',
  NAM_THU: 'Đang học năm thứ',
  SO_THANG_HOC: 'Thời gian học tại trường (tháng)',
  SO_THANG_DA_HOC: 'Thời gian đã học tại trường (tháng)',
  SO_THANG_BAO_LUU: 'Thời gian nghỉ học tạm thời / bảo lưu (tháng)',
  DON_VI_CONG_TAC: 'Đơn vị công tác (nếu có)',
  XEP_LOAI_LOP_10: 'Xếp loại học lực lớp 10',
  XEP_LOAI_LOP_11: 'Xếp loại học lực lớp 11',
  XEP_LOAI_LOP_12: 'Xếp loại học lực lớp 12',
  DIEM_TOAN_12: 'Điểm TB môn Toán lớp 12',
  DIEM_LY_12: 'Điểm TB môn Vật lí lớp 12',
  DIEM_HOA_12: 'Điểm TB môn Hóa học lớp 12',
  DIEM_SINH_12: 'Điểm TB môn Sinh học lớp 12',
  DIEM_TB_NAM_TRUOC: 'Điểm TB các môn năm học liền kề trước',
  XEP_LOAI_NAM_TRUOC: 'Xếp loại năm học liền kề trước',
  HOC_PHI_THANG: 'Học phí theo quy định (đồng/tháng)',
  HO_TRO_TAI_CHINH: 'Hỗ trợ tài chính của nhà trường (đồng/tháng)',
  HOC_BONG: 'Học bổng (đồng/tháng)',
  MIEN_GIAM_KHAC: 'Miễn giảm khác (đồng/tháng)',
  HOC_PHI_CON_LAI: 'Học phí còn phải đóng (đồng/tháng)',
  NGANH_THAY_DOI: 'Ngành thay đổi (nếu có)',
  MA_NGANH_THAY_DOI: 'Mã ngành thay đổi (nếu có)',
  TICK_STEM_KHOA_HOC_SU_SONG: 'Ô đánh dấu Khoa học sự sống',
  TICK_STEM_KHOA_HOC_TU_NHIEN: 'Ô đánh dấu Khoa học tự nhiên',
  TICK_STEM_MAY_TINH_CNTT: 'Ô đánh dấu Máy tính và CNTT',
  TICK_STEM_CONG_NGHE_KY_THUAT: 'Ô đánh dấu Công nghệ kỹ thuật',
  TICK_STEM_KY_THUAT: 'Ô đánh dấu Kỹ thuật',
  TICK_STEM_KIEN_TRUC_XAY_DUNG: 'Ô đánh dấu Kiến trúc và xây dựng',
  TICK_STEM_SAN_XUAT_CHE_BIEN: 'Ô đánh dấu Sản xuất và chế biến',
  TICK_STEM_TOAN_THONG_KE: 'Ô đánh dấu Toán và thống kê',
  TICK_STEM_CONG_NGHE_TAI_CHINH: 'Ô đánh dấu Công nghệ tài chính',
  TICK_STEM_THEN_CHOT_KHAC: 'Ô đánh dấu Ngành công nghệ then chốt khác',
  TICK_DOI_NGANH_CO: 'Ô đánh dấu Có thay đổi ngành học',
  TICK_DOI_NGANH_KHONG: 'Ô đánh dấu Không thay đổi ngành học',
  TICK_DOI_NGANH_STEM_CO: 'Ô đánh dấu Ngành mới thuộc danh mục STEM',
  TICK_DOI_NGANH_STEM_KHONG: 'Ô đánh dấu Ngành mới không thuộc STEM',
  // QĐ 50/2026/QĐ-TTg — Giấy xác nhận tình trạng học tập
  SDT: 'Số điện thoại',
  NGAY_CAP_CCCD: 'Ngày cấp CCCD',
  TONG_HOC_PHI_DA_NOP: 'Tổng học phí đã nộp trong khóa học (đồng)',
  TRANG_THAI_KHAC: 'Trạng thái học tập khác (nếu có)',
  TICK_NAM: 'Ô đánh dấu Nam',
  TICK_NU: 'Ô đánh dấu Nữ',
  TICK_DANG_HOC: 'Ô đánh dấu Đang theo học',
  TICK_BAO_LUU: 'Ô đánh dấu Nghỉ học tạm thời',
  TICK_TRANG_THAI_KHAC: 'Ô đánh dấu Trạng thái khác',
};

const fixOriginalFileName = (originalFileName, tenDon) => {
  const ext = path.extname(originalFileName || '') || '.docx';
  const cleanTenDon = fixTenDonDisplay(tenDon);
  const fixed = decodeUploadFileName(originalFileName);
  if (
    cleanTenDon &&
    (looksMojibake(originalFileName || '') ||
      looksMojibake(fixed) ||
      (!hasVietnamese(fixed) && hasVietnamese(cleanTenDon)))
  ) {
    return cleanTenDon.endsWith(ext) ? cleanTenDon : `${cleanTenDon}${ext}`;
  }
  return fixed || `${cleanTenDon || 'mau-bieu-mau'}${ext}`;
};

const normalizeLoaiDon = (item) => {
  const obj = item.toObject ? item.toObject() : item;
  const tenDon = fixTenDonDisplay(obj.tenDon);
  const eligibility = obj.eligibility || resolveNvqsEligibilityKind({ ...obj, tenDon }) || null;
  const stemLoanKind = resolveStemLoanKind({ ...obj, tenDon });
  const maVietTat = resolveDocumentCode({ ...obj, tenDon }, tenDon);
  const validityDays =
    typeof obj.validityDays === 'number' && Number.isFinite(obj.validityDays) && obj.validityDays >= 0
      ? obj.validityDays
      : 60;
  return {
    ...obj,
    tenDon,
    originalFileName: fixOriginalFileName(obj.originalFileName, tenDon),
    eligibility,
    stemLoanKind,
    maVietTat,
    validityDays,
  };
};

const uploadDocxToCloudinary = (buffer, originalName) =>
  new Promise((resolve, reject) => {
    const safeBase =
      path
        .parse(originalName)
        .name.normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\w\-]+/g, '_')
        .replace(/_+/g, '_')
        .slice(0, 80) || 'template';
    const stream = cloudinary.uploader.upload_stream(
      {
        resource_type: 'raw',
        folder: 'word-templates',
        public_id: `${safeBase}-${Date.now()}`,
        format: 'docx',
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      },
    );
    stream.end(buffer);
  });

const getCloudinaryPublicIdFromUrl = (url) => {
  if (!url || typeof url !== 'string') return null;
  const match = url.match(/\/upload\/(?:v\d+\/)?(.+?)(?:\.[^/.]+)?$/);
  return match ? match[1] : null;
};

const isRemoteUrl = (value) => /^https?:\/\//i.test(String(value || ''));

const cleanupTempFile = async (filePath) => {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch {
    // ignore
  }
};

/** Đọc placeholder {Ho_Ten} từ buffer DOCX */
const extractPlaceholdersFromBuffer = async (buffer) => {
  const result = await mammoth.extractRawText({ buffer });
  const matches = result.value.match(/\{([^}]+)\}/g) || [];
  const fields = [
    ...new Set(
      matches
        .map((item) => item.replace(/[{}]/g, '').trim())
        .filter(Boolean),
    ),
  ];
  return fields;
};

const buildChiTiet = (fields) =>
  fields.map((item) => ({
    moTa: PLACEHOLDER_LABELS[item] || item,
    placeHolder: item,
  }));

class LoaiDonController {
  /** Admin upload mẫu Word — parse placeholder {field} như feature/Forms */
  async import(req, res) {
    const tempPath = req.file?.path;
    try {
      if (!req.file) {
        return res.status(400).json({ success: false, message: 'Vui lòng chọn file Word' });
      }
      const uploadedExt = path.extname(req.file.originalname || '').toLowerCase();
      const isAllowedMime =
        !req.file.mimetype ||
        req.file.mimetype === DOCX_MIME ||
        req.file.mimetype === 'application/octet-stream';
      if (!isAllowedMime || (uploadedExt && uploadedExt !== '.docx')) {
        await cleanupTempFile(tempPath);
        return res.status(400).json({ success: false, message: 'Chỉ hỗ trợ file DOCX' });
      }

      const buffer = await fs.promises.readFile(tempPath);
      if (!buffer || buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
        await cleanupTempFile(tempPath);
        return res.status(400).json({ success: false, message: 'File tải lên không đúng định dạng DOCX hợp lệ' });
      }
      const bodyTenDon =
        typeof req.body?.tenDon === 'string' && req.body.tenDon.trim()
          ? req.body.tenDon.trim()
          : '';
      let originalName = decodeUploadFileName(req.file.originalname);
      if (looksMojibake(originalName) && bodyTenDon) {
        const ext = path.extname(req.file.originalname || '') || '.docx';
        originalName = bodyTenDon.endsWith(ext) ? bodyTenDon : `${bodyTenDon}${ext}`;
      }
      const tenDon = bodyTenDon || path.parse(originalName).name;
      const description =
        typeof req.body?.description === 'string' ? req.body.description.trim() : '';

      let storedTemplatePath;
      let storedPublicId;
      if (isCloudinaryConfigured()) {
        const uploadResult = await uploadDocxToCloudinary(buffer, originalName);
        storedTemplatePath = uploadResult.secure_url;
        storedPublicId = uploadResult.public_id;
      } else {
        const savedLocal = await saveLocalDocxTemplate(buffer, originalName);
        storedTemplatePath = savedLocal.filePath;
        storedPublicId = savedLocal.publicId;
      }
      const fields = await extractPlaceholdersFromBuffer(buffer);

      const loaiDon = await LoaiDon.create({
        tenDon,
        templateFile: storedTemplatePath,
        sourceType: 'imported_word',
        originalFileName: originalName,
        description: description || undefined,
        chiTiet: buildChiTiet(fields),
      });

      try {
        loaiDon.chatbotIndex = await buildChatbotIndex(loaiDon.toObject(), { buffer });
        await loaiDon.save();
      } catch (indexErr) {
        console.warn('[LoaiDon] chatbot auto-index failed:', indexErr.message);
      }

      await cleanupTempFile(tempPath);

      return res.json({
        success: true,
        data: loaiDon,
        url: storedTemplatePath,
        public_id: storedPublicId,
        message: 'Import biểu mẫu thành công',
      });
    } catch (error) {
      await cleanupTempFile(tempPath);
      return res.status(500).json({ success: false, message: error.message });
    }
  }

  /** Tải mẫu Word gốc */
  async downloadTemplate(req, res) {
    try {
      const loaiDon = await LoaiDon.findById(req.params.id);
      if (!loaiDon) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy mẫu' });
      }
      if (!loaiDon.templateFile) {
        return res.status(404).json({ success: false, message: 'Không có file mẫu' });
      }

      const filename = fixOriginalFileName(
        loaiDon.originalFileName,
        fixTenDonDisplay(loaiDon.tenDon),
      );

      if (isRemoteUrl(loaiDon.templateFile)) {
        const response = await axios.get(loaiDon.templateFile, {
          responseType: 'arraybuffer',
          timeout: 60000,
        });
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        );
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
        return res.send(Buffer.from(response.data));
      }

      if (!fs.existsSync(loaiDon.templateFile)) {
        return res.status(404).json({ success: false, message: 'File mẫu không tồn tại' });
      }
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      );
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
      return res.sendFile(path.resolve(loaiDon.templateFile));
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  }

  async getAll(req, res) {
    try {
      const { page, limit, skip } = parsePagination(req.query);
      const search = String(req.query.search || '').trim();
      const query = {};
      if (search) {
        const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        query.tenDon = { $regex: escaped, $options: 'i' };
      }

      const [data, total] = await Promise.all([
        LoaiDon.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
        LoaiDon.countDocuments(query),
      ]);

      const normalized = data.map((item) => normalizeLoaiDon(item));

      return res.json({
        success: true,
        data: normalized,
        pagination: buildPaginationMeta(total, page, limit),
      });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  }

  async getById(req, res) {
    try {
      const loaiDon = await LoaiDon.findById(req.params.id);
      if (!loaiDon) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy mẫu' });
      }
      const data = normalizeLoaiDon(loaiDon);
      return res.json({ success: true, data });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  }

  async update(req, res) {
    try {
      const { tenDon, description, chiTiet } = req.body;
      const loaiDon = await LoaiDon.findById(req.params.id);
      if (!loaiDon) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy mẫu' });
      }
      if (tenDon !== undefined) {
        const trimmed = String(tenDon).trim();
        if (!trimmed) {
          return res.status(400).json({ success: false, message: 'Tên biểu mẫu không được để trống' });
        }
        loaiDon.tenDon = trimmed;
      }
      if (description !== undefined) loaiDon.description = description;
      if (req.body.isActive !== undefined) {
        loaiDon.isActive = Boolean(req.body.isActive);
      }
      if (req.body.maVietTat !== undefined) {
        loaiDon.maVietTat = sanitizeDocumentCode(req.body.maVietTat);
      }
      if (req.body.validityDays !== undefined) {
        const parsedDays = Number(req.body.validityDays);
        if (Number.isFinite(parsedDays) && parsedDays >= 0 && parsedDays <= 3650) {
          loaiDon.validityDays = Math.round(parsedDays);
        }
      }

      if (Array.isArray(chiTiet)) {
        loaiDon.chiTiet = loaiDon.chiTiet.map((oldItem) => {
          const updatedItem = chiTiet.find(
            (newItem) => newItem._id === oldItem._id.toString(),
          );
          if (updatedItem) {
            return {
              ...oldItem.toObject(),
              moTa: updatedItem.moTa ?? oldItem.moTa,
            };
          }
          return oldItem;
        });
      }

      const nameOrDescChanged = tenDon !== undefined || description !== undefined;
      if (nameOrDescChanged) {
        try {
          loaiDon.chatbotIndex = await buildChatbotIndex(loaiDon.toObject());
        } catch (indexErr) {
          console.warn('[LoaiDon] chatbot re-index failed:', indexErr.message);
        }
      }

      await loaiDon.save();
      return res.json({
        success: true,
        message: 'Cập nhật thành công',
        data: normalizeLoaiDon(loaiDon),
      });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  }

  async delete(req, res) {
    try {
      const loaiDon = await LoaiDon.findById(req.params.id);
      if (!loaiDon) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy mẫu' });
      }
      loaiDon.isActive = false;
      await loaiDon.save();
      return res.json({
        success: true,
        message: 'Đã chuyển mẫu sang ngừng hoạt động',
        data: normalizeLoaiDon(loaiDon),
      });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  }

  previewFile = async (req, res) => {
    try {
      const { loaiDonId, url } = req.body || {};
      if (!loaiDonId && (!url || typeof url !== 'string')) {
        return res.status(400).json({ success: false, message: 'Missing template identifier' });
      }

      // Chỉ cho phép preview template đã đăng ký trong DB (chống SSRF & tránh gửi path tuyệt đối qua WAF).
      const loaiDon = loaiDonId
        ? await LoaiDon.findById(loaiDonId).select('templateFile').lean()
        : await LoaiDon.findOne({ templateFile: url }).select('templateFile').lean();
      if (!loaiDon) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy mẫu biểu mẫu hợp lệ' });
      }

      let rawBuffer;
      if (/^https?:\/\//i.test(loaiDon.templateFile)) {
        const response = await axios.get(loaiDon.templateFile, {
          responseType: 'arraybuffer',
          timeout: 60000,
        });
        rawBuffer = Buffer.from(response.data);
      } else if (fs.existsSync(loaiDon.templateFile)) {
        rawBuffer = await fs.promises.readFile(loaiDon.templateFile);
      } else {
        return res.status(404).json({ success: false, message: 'File mẫu không tồn tại' });
      }

      const zip = new PizZip(rawBuffer);
      const doc = new Docxtemplater(zip);
      const buffer = doc.getZip().generate({ type: 'nodebuffer' });

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      );
      res.setHeader('Content-Disposition', 'inline; filename="output.docx"');
      return res.send(buffer);
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  };

  /** Tải mẫu Excel theo đúng các trường placeHolder của mẫu đơn */
  downloadExcelTemplate = async (req, res) => {
    try {
      const loaiDon = await LoaiDon.findById(req.params.id);
      if (!loaiDon) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy biểu mẫu' });
      }
      const buffer = buildExcelTemplateBuffer(loaiDon);
      const safeName = String(loaiDon.tenDon || 'mau-don')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\w\-]+/g, '_')
        .slice(0, 60);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="import_${safeName || 'mau-don'}.xlsx"`,
      );
      return res.send(buffer);
    } catch (error) {
      const status = error?.statusCode || 500;
      return res.status(status).json({ success: false, message: error.message });
    }
  };

  /** Import Excel → tạo hồ sơ hàng loạt (gán theo MSSV) */
  importSubmissions = async (req, res) => {
    try {
      if (!req.file?.buffer) {
        return res.status(400).json({ success: false, message: 'Vui lòng chọn file Excel' });
      }
      const result = await importSubmissionsFromExcel({
        loaiDonId: req.params.id,
        buffer: req.file.buffer,
        actorUserId: req.user?.id,
      });
      return res.json({
        success: true,
        message:
          result.errors.length === 0
            ? `Đã tạo ${result.success} hồ sơ từ Excel`
            : `Hoàn tất: ${result.success} thành công, ${result.errors.length} lỗi`,
        data: result,
      });
    } catch (error) {
      const status = error?.statusCode || 500;
      return res.status(status).json({ success: false, message: error.message });
    }
  };

  /** Lấy bộ lọc cho màn hình Cấp đơn đồng loạt theo danh sách sinh viên */
  getBulkIssueFilters = async (_req, res) => {
    try {
      const data = await getBulkIssueFilters();
      return res.json({ success: true, data });
    } catch (error) {
      const status = error?.statusCode || 500;
      return res.status(status).json({ success: false, message: error.message });
    }
  };

  /** Xem trước danh sách sinh viên khớp điều kiện (Khóa học, Giới tính Nam/Nữ, Khoa, Lớp...) */
  previewBulkIssue = async (req, res) => {
    try {
      const data = await previewBulkIssueTargets(req.body || {});
      return res.json({ success: true, data });
    } catch (error) {
      const status = error?.statusCode || 500;
      return res.status(status).json({ success: false, message: error.message });
    }
  };

  /** Thực hiện cấp đơn đồng loạt và đẩy sang quy trình chờ ký duyệt */
  executeBulkIssue = async (req, res) => {
    try {
      const result = await executeBulkIssue({
        ...(req.body || {}),
        actor: req.user,
        auditContext: {
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        },
      });
      const routedStepText =
        result.workflowRouting?.autoAdvancedFirstStep && result.workflowRouting?.nextStepName
          ? ` và chuyển thẳng lên bước «${result.workflowRouting.nextStepName}»`
          : '';
      return res.json({
        success: true,
        message:
          result.failedCount === 0
            ? `Đã cấp đồng loạt ${result.createdCount} hồ sơ thành công${routedStepText}`
            : `Hoàn tất: ${result.createdCount} thành công, ${result.skippedCount} bỏ qua, ${result.failedCount} lỗi`,
        data: result,
      });
    } catch (error) {
      const status = error?.statusCode || 500;
      return res.status(status).json({ success: false, message: error.message });
    }
  };
}

export default new LoaiDonController();
