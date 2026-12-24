/**
 * Nạp tự động 5 biểu mẫu chính thức của Trường ĐH Kỹ thuật - Công nghệ Cần Thơ (CTUT)
 * kèm quy trình 3 bước chuẩn:
 *   Bước 1: Chuyên viên phòng CTCT-QLSV-KN (duyệt, SLA 1 ngày)
 *   Bước 2: Trưởng phòng CTCT-QLSV-KN (ký nháy, SLA 1 ngày)
 *   Bước 3: Phó Hiệu trưởng (ký số chính thức + cấp số X.Y - Z + mã QR, SLA 2 ngày)
 *
 * Chạy an toàn nhiều lần (idempotent — không tạo trùng lặp):
 *   npm run seed:official-forms
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import mammoth from 'mammoth';
import config from '../src/config/index.js';
import LoaiDon from '../src/modules/importForms/LoaiDon.model.js';
import { Workflow } from '../src/modules/workflows/workflow.model.js';
import { DEFAULT_WORKFLOW_STEPS } from '../src/modules/workflows/workflow.constants.js';
import { getUploadRoot } from '../src/shared/storage/localMediaStorage.js';
import { ensureLoaiDonIndexed } from '../src/modules/chatbot/procedureIndexer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoTemplatesDir = path.resolve(__dirname, '../uploads/word-templates');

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
  HE_DAO_TAO: 'Hệ đào tạo',
  MA_NGANH: 'Mã ngành',
  NAM_THU: 'Đang học năm thứ',
  SO_THANG_HOC: 'Thời gian học tại trường (tháng)',
  SO_THANG_DA_HOC: 'Thời gian đã học tại trường (tháng)',
  SO_THANG_BAO_LUU: 'Thời gian nghỉ học tạm thời / bảo lưu',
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

const OFFICIAL_FORMS = [
  {
    tenDon: 'Giấy xác nhận tạm hoãn NVQS',
    fileName: 'NVQS_CTUT_2026.docx',
    originalFileName: 'Giay_xac_nhan_tam_hoan_NVQS.docx',
    maVietTat: 'NVQS',
    validityDays: 60,
    eligibility: 'nvqs_before_grad',
    description:
      'Giấy xác nhận tạm hoãn nghĩa vụ quân sự dành cho sinh viên đang theo học trong thời gian đào tạo chuẩn.',
  },
  {
    tenDon: 'Giấy xác nhận tạm hoãn NVQS (trễ hạn)',
    fileName: 'NVQS_Trehan_CTUT_2026.docx',
    originalFileName: 'Giay_xac_nhan_tam_hoan_NVQS_tre_han.docx',
    maVietTat: 'NVQSTH',
    validityDays: 60,
    eligibility: 'nvqs_after_grad',
    description:
      'Giấy xác nhận dành cho sinh viên đã quá thời gian đào tạo chuẩn, đang học bổ sung học phần tích lũy để xét tốt nghiệp.',
  },
  {
    tenDon: 'Giấy xác nhận tình trạng học tập của sinh viên (QĐ 50/2026/QĐ-TTg)',
    fileName: 'QD50_Xac_nhan_tinh_trang_hoc_tap_2026.docx',
    originalFileName: 'Giay_xac_nhan_tinh_trang_hoc_tap_QD50_2026.docx',
    maVietTat: 'XNSV',
    validityDays: 60,
    eligibility: null,
    description:
      'Giấy xác nhận tình trạng học tập của sinh viên phục vụ vay vốn tín dụng theo Quyết định 50/2026/QĐ-TTg.',
  },
  {
    tenDon: 'Vay vốn STEM lần đầu - Phụ lục 1',
    fileName: 'Mau_Vay_von_STEM_Phu_luc_1_Lan_dau-1797089467533-241dde3b.docx',
    originalFileName: 'Mau_Vay_von_STEM_Phu_luc_1_Lan_dau.docx',
    maVietTat: 'STEM1',
    validityDays: 60,
    eligibility: null,
    description:
      'Tờ khai xác nhận thông tin vay vốn học tập các ngành STEM lần đầu theo Quyết định 29/2025/QĐ-TTg (Phụ lục 1).',
  },
  {
    tenDon: 'Vay vốn STEM hàng năm - Phụ lục 2',
    fileName: 'Mau_Vay_von_STEM_Phu_luc_2_Hang_nam-1797089467763-bef738a3.docx',
    originalFileName: 'Mau_Vay_von_STEM_Phu_luc_2_Hang_nam.docx',
    maVietTat: 'STEM2',
    validityDays: 60,
    eligibility: null,
    description:
      'Tờ khai xác nhận thông tin vay vốn học tập các ngành STEM hàng năm (từ năm thứ hai trở đi) theo Quyết định 29/2025/QĐ-TTg (Phụ lục 2).',
  },
];

const extractPlaceholders = async (buffer) => {
  const result = await mammoth.extractRawText({ buffer });
  const matches = result.value.match(/\{([^}]+)\}/g) || [];
  return [
    ...new Set(
      matches
        .map((item) => item.replace(/[{}]/g, '').trim())
        .filter(Boolean),
    ),
  ];
};

const run = async () => {
  if (!config.mongoUri) {
    console.error('❌ Thiếu MONGO_URI trong .env');
    process.exit(1);
  }

  await mongoose.connect(config.mongoUri);
  console.log('[SeedForms] Đã kết nối MongoDB');

  const targetTemplatesDir = path.join(getUploadRoot(), 'word-templates');
  await fs.promises.mkdir(targetTemplatesDir, { recursive: true });

  for (const item of OFFICIAL_FORMS) {
    const destPath = path.join(targetTemplatesDir, item.fileName);
    const repoPath = path.join(repoTemplatesDir, item.fileName);

    if (!fs.existsSync(destPath)) {
      if (fs.existsSync(repoPath)) {
        await fs.promises.copyFile(repoPath, destPath);
      } else {
        console.error(`❌ Không tìm thấy tệp mẫu: ${item.fileName}`);
        continue;
      }
    }

    const buffer = await fs.promises.readFile(destPath);
    const placeholders = await extractPlaceholders(buffer);
    const chiTiet = placeholders.map((ph) => ({
      moTa: PLACEHOLDER_LABELS[ph] || ph,
      placeHolder: ph,
    }));

    const templateFile = destPath.replace(/\\/g, '/');

    let loaiDon = await LoaiDon.findOne({
      $or: [{ maVietTat: item.maVietTat }, { tenDon: item.tenDon }],
    });

    if (loaiDon) {
      loaiDon.tenDon = item.tenDon;
      loaiDon.templateFile = templateFile;
      loaiDon.sourceType = 'imported_word';
      loaiDon.originalFileName = item.originalFileName;
      loaiDon.description = item.description;
      loaiDon.maVietTat = item.maVietTat;
      loaiDon.validityDays = item.validityDays;
      loaiDon.eligibility = item.eligibility;
      loaiDon.chiTiet = chiTiet;
      loaiDon.isActive = true;
      await loaiDon.save();
    } else {
      loaiDon = await LoaiDon.create({
        tenDon: item.tenDon,
        templateFile,
        sourceType: 'imported_word',
        originalFileName: item.originalFileName,
        description: item.description,
        maVietTat: item.maVietTat,
        validityDays: item.validityDays,
        eligibility: item.eligibility,
        chiTiet,
        isActive: true,
      });
    }

    const steps = DEFAULT_WORKFLOW_STEPS.map((s) => ({ ...s }));
    const wfName = `Quy trình — ${item.tenDon}`;
    let workflow =
      (loaiDon.workflowId ? await Workflow.findById(loaiDon.workflowId) : null) ||
      (await Workflow.findOne({ loaiDonId: loaiDon._id }));

    if (workflow) {
      workflow.name = wfName;
      workflow.loaiDonId = loaiDon._id;
      workflow.isDefault = false;
      workflow.isActive = true;
      workflow.steps = steps;
      await workflow.save();
    } else {
      workflow = await Workflow.create({
        name: wfName,
        loaiDonId: loaiDon._id,
        isDefault: false,
        isActive: true,
        steps,
      });
    }

    if (String(loaiDon.workflowId || '') !== String(workflow._id)) {
      loaiDon.workflowId = workflow._id;
      await loaiDon.save();
    }

    await ensureLoaiDonIndexed(loaiDon);

    console.log(
      `✅ [${item.maVietTat}] ${item.tenDon} — ${chiTiet.length} trường, quy trình 3 bước (${workflow._id})`,
    );
  }

  await mongoose.disconnect();
  console.log('[SeedForms] Hoàn tất nạp 5 biểu mẫu chính thức & quy trình 3 bước!');
};

run().catch((err) => {
  console.error('[SeedForms] Lỗi:', err);
  process.exit(1);
});
