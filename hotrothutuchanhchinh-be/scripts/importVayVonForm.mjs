/**
 * Import Giấy xác nhận vay vốn + gắn quy trình giống tạm hoãn NVQS.
 *   node scripts/buildVayVonTemplate.mjs
 *   node scripts/importVayVonForm.mjs --confirm
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import mammoth from 'mammoth';
import { v2 as cloudinary } from 'cloudinary';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const confirm = process.argv.includes('--confirm');
const templatePath = path.resolve(
  __dirname,
  '../../client/public/mau-word/Giay_xac_nhan_vay_von.docx',
);

const PLACEHOLDER_LABELS = {
  HO: 'Họ đệm',
  TEN: 'Tên',
  NGAY_SINH: 'Ngày, tháng, năm sinh',
  GIOI_TINH: 'Giới tính',
  MSSV: 'Mã số sinh viên',
  CCCD: 'Số CMND/CCCD',
  NGAY_CAP_CCCD: 'Ngày cấp CCCD',
  NOI_CAP: 'Nơi cấp CCCD',
  NGANH: 'Ngành học',
  KHOA_HOC: 'Khóa',
  LOAI_HINH_DAO_TAO: 'Loại hình đào tạo',
  LOP: 'Lớp',
  KHOA: 'Khoa',
  THOI_GIAN_NHAP_HOC: 'Thời gian nhập học',
  THOI_GIAN_TOT_NGHIEP: 'Thời gian ra trường',
  SO_THANG_HOC: 'Thời gian học tại trường (tháng)',
  THOI_GIAN_TOT_NGHIEP: 'Thời gian ra trường',
  THUOC_DOI_TUONG: 'Thuộc đối tượng',
  HO_TEN_IN_HOA: 'Họ tên in hoa (tự điền)',
  TEN_NGUOI_KY: 'Tên người ký (cán bộ)',
  TICK_MO_COI: 'Tick mồ côi',
  TICK_KHONG_MO_COI: 'Tick không mồ côi',
  TICK_KHONG_MIEN_GIAM: 'Tick không miễn giảm',
  TICK_GIAM_HOC_PHI: 'Tick giảm học phí',
  TICK_MIEN_HOC_PHI: 'Tick miễn học phí',
  NGAY_LAM_DON: 'Ngày làm đơn',
  THANG_LAM_DON: 'Tháng làm đơn',
  NAM_LAM_DON: 'Năm làm đơn',
};

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const extractFields = async (buffer) => {
  const result = await mammoth.extractRawText({ buffer });
  const matches = result.value.match(/\{([^}]+)\}/g) || [];
  return [...new Set(matches.map((item) => item.replace(/[{}]/g, '').trim()).filter(Boolean))];
};

if (!fs.existsSync(templatePath)) {
  console.error('MISSING_TEMPLATE', templatePath);
  process.exit(1);
}

const buffer = fs.readFileSync(templatePath);
const fields = await extractFields(buffer);
// Trường chọn trên UI sinh viên — không nằm trong Word
if (!fields.includes('THUOC_DOI_TUONG')) fields.push('THUOC_DOI_TUONG');

console.log('FIELDS', fields.join(', '));
if (!confirm) {
  console.log('Dry-run. Thêm --confirm để import Cloudinary + Mongo.');
  process.exit(0);
}

await mongoose.connect(process.env.MONGO_URI);
const loaiDons = mongoose.connection.db.collection('loaidons');
const workflows = mongoose.connection.db.collection('workflows');
const users = mongoose.connection.db.collection('users');

const upload = await new Promise((resolve, reject) => {
  const stream = cloudinary.uploader.upload_stream(
    {
      resource_type: 'raw',
      folder: 'tthc/word-templates',
      public_id: `Giay_xac_nhan_vay_von_${Date.now()}`,
      overwrite: true,
    },
    (err, result) => (err ? reject(err) : resolve(result)),
  );
  stream.end(buffer);
});

const tenDon = 'Giấy xác nhận vay vốn';
const chiTiet = fields.map((ph) => ({
  moTa: PLACEHOLDER_LABELS[ph] || ph,
  placeHolder: ph,
}));

const payload = {
  tenDon,
  templateFile: upload.secure_url,
  sourceType: 'imported_word',
  originalFileName: 'Giay_xac_nhan_vay_von.docx',
  description:
    'Giấy xác nhận sinh viên vay vốn — tự điền hồ sơ; sinh viên chọn thuộc đối tượng mồ côi.',
  chiTiet,
  isActive: true,
  eligibility: null,
  updatedAt: new Date(),
};

let loaiDon = await loaiDons.findOne({
  $or: [
    { tenDon },
    { originalFileName: 'Giay_xac_nhan_vay_von.docx' },
  ],
});

if (loaiDon) {
  await loaiDons.updateOne({ _id: loaiDon._id }, { $set: payload });
  loaiDon = await loaiDons.findOne({ _id: loaiDon._id });
  console.log('UPDATED_LOAIDON', String(loaiDon._id));
} else {
  const inserted = await loaiDons.insertOne({ ...payload, createdAt: new Date() });
  loaiDon = await loaiDons.findOne({ _id: inserted.insertedId });
  console.log('INSERTED_LOAIDON', String(loaiDon._id));
}

const ctct = await users
  .find(
    {
      role: { $in: ['phong_assistant', 'department_head'] },
      department: 'Phòng CTCT-SV',
      isActive: { $ne: false },
    },
    { projection: { role: 1, department: 1 } },
  )
  .toArray();

const department = 'Phòng CTCT-SV';
if (!ctct.some((u) => u.role === 'phong_assistant') || !ctct.some((u) => u.role === 'department_head')) {
  console.warn('WARN: thiếu trợ lý/trưởng phòng CTCT-SV — vẫn gắn quy trình theo department chuẩn');
}

const steps = [
  {
    stepOrder: 1,
    stepName: `Trợ lý phòng — ${department}`,
    role: 'phong_assistant',
    fromRole: 'student',
    assigneeDepartment: department,
    action: 'review',
    isRequired: true,
    allowReject: false,
    allowReturn: true,
    allowSign: false,
    requiresSignature: false,
    returnTo: 'student',
  },
  {
    stepOrder: 2,
    stepName: `Trưởng phòng — ${department}`,
    role: 'department_head',
    fromRole: 'phong_assistant',
    assigneeDepartment: department,
    action: 'approve',
    isRequired: true,
    allowReject: false,
    allowReturn: true,
    allowSign: false,
    requiresSignature: false,
    returnTo: 'previous',
  },
  {
    stepOrder: 3,
    stepName: 'Phó Hiệu trưởng',
    role: 'vice_principal',
    fromRole: 'department_head',
    assigneeDepartment: null,
    action: 'sign',
    isRequired: true,
    allowReject: false,
    allowReturn: true,
    allowSign: true,
    requiresSignature: true,
    returnTo: 'previous',
  },
];

const workflowName = `Quy trình — ${tenDon}`;
let workflowId = loaiDon.workflowId;
if (workflowId) {
  await workflows.updateOne(
    { _id: workflowId },
    {
      $set: {
        name: workflowName,
        steps,
        loaiDonId: loaiDon._id,
        isDefault: false,
        isActive: true,
        updatedAt: new Date(),
      },
    },
  );
} else {
  const owned = await workflows.findOne({ loaiDonId: loaiDon._id });
  if (owned) {
    workflowId = owned._id;
    await workflows.updateOne(
      { _id: owned._id },
      { $set: { name: workflowName, steps, isDefault: false, isActive: true, updatedAt: new Date() } },
    );
  } else {
    const inserted = await workflows.insertOne({
      name: workflowName,
      loaiDonId: loaiDon._id,
      isDefault: false,
      isActive: true,
      steps,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    workflowId = inserted.insertedId;
  }
  await loaiDons.updateOne({ _id: loaiDon._id }, { $set: { workflowId } });
}

console.log('WORKFLOW', String(workflowId));
console.log('TEMPLATE', upload.secure_url);
await mongoose.disconnect();
