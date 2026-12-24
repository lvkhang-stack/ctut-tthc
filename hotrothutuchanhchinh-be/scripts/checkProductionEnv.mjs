import 'dotenv/config';
import mongoose from 'mongoose';
import config from '../src/config/index.js';
import { evaluateRuntimeEnv } from '../src/config/envValidator.js';

const strictProd = process.argv.includes('--strict') || config.nodeEnv === 'production';
const checkDb = process.argv.includes('--check-db');

const evalCfg = strictProd ? { ...config, nodeEnv: 'production' } : config;
const { errors, warnings, summary } = evaluateRuntimeEnv(evalCfg);

console.log('=== KIỂM TRA SẴN SÀNG TRIỂN KHAI (PM_TTHC2 BACKEND) ===');
console.log(`Môi trường kiểm tra : ${evalCfg.nodeEnv}${strictProd ? ' (strict)' : ''}`);
console.log(`Admin Portal URL    : ${summary.adminPortalUrl}`);
console.log(`Student Portal URL  : ${summary.studentPortalUrl}`);
console.log(
  `Lưu trữ tệp         : ${
    summary.cloudinaryReady
      ? 'OK (Cloudinary)'
      : summary.storageReady
        ? `OK (Local server: ${config.upload.dir})`
        : 'CHƯA CẤU HÌNH (đặt STORAGE_MODE=local hoặc CLOUDINARY_*)'
  }`,
);
console.log(`Email (Brevo/SMTP)  : ${summary.emailReady ? 'OK' : 'CHƯA CẤU HÌNH'}`);
console.log(`VNPT SmartCA (live) : ${summary.smartCaReady ? 'OK' : 'CHƯA CẤU HÌNH'}`);
console.log(`Ký số giả lập (Mock): ${summary.allowMockSignatures ? 'ĐANG BẬT' : 'ĐÃ KHÓA (an toàn production)'}`);
const demoIds = config.smartCa?.demoUserIds || [];
console.log(
  `SmartCA Demo ID     : ${
    demoIds.length
      ? `ĐANG BẬT (${demoIds.join(', ')}, delay ${Math.round((config.smartCa?.demoDelayMs ?? 10000) / 1000)}s — đặt SMARTCA_DEMO_USER_IDS=off khi vận hành chính thức)`
      : 'ĐÃ TẮT'
  }`,
);
console.log(`LibreOffice (PDF)   : ${summary.libreOfficeReady ? 'OK' : 'CHƯA CÀI'}`);
console.log('');

if (errors.length) {
  console.error('❌ LỖI BẮT BUỘC PHẢI SỬA:');
  for (const err of errors) console.error(`   - ${err}`);
  console.log('');
}

if (warnings.length) {
  console.warn('⚠️  CẢNH BÁO / TÍCH HỢP CHƯA ĐỦ:');
  for (const warn of warnings) console.warn(`   - ${warn}`);
  console.log('');
}

if (checkDb && config.mongoUri) {
  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
    console.log('✅ Kết nối MongoDB: THÀNH CÔNG');
    await mongoose.disconnect();
  } catch (err) {
    console.error(`❌ Kết nối MongoDB THẤT BẠI: ${err.message}`);
    process.exit(1);
  }
}

if (errors.length > 0) {
  process.exit(1);
}

console.log(
  warnings.length === 0
    ? '✅ Hệ thống ĐẠT 100% điều kiện triển khai production.'
    : '⚠️  Đạt cấu hình tối thiểu; nên bổ sung các mục cảnh báo trên trước khi go-live.',
);
