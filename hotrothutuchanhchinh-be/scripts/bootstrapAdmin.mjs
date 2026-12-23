import 'dotenv/config';
import mongoose from 'mongoose';
import config from '../src/config/index.js';
import User from '../src/modules/users/user.model.js';
import Quyen, { QUYEN_CATALOG } from '../src/modules/organization/models/quyen.model.js';
import { hashPassword } from '../src/shared/utils/hashPassword.js';
import { ROLES } from '../src/config/roles.js';

/**
 * Khởi tạo dữ liệu nền tối thiểu cho môi trường PRODUCTION:
 * 1. Danh mục quyền (QUYEN_CATALOG)
 * 2. Duy nhất 1 tài khoản Quản trị viên (Admin) lấy từ BOOTSTRAP_ADMIN_EMAIL & BOOTSTRAP_ADMIN_PASSWORD
 * Không tạo tài khoản demo sinh viên/cán bộ nào.
 */
const run = async () => {
  const adminEmail = String(process.env.BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = String(process.env.BOOTSTRAP_ADMIN_PASSWORD || '');
  const adminName = String(process.env.BOOTSTRAP_ADMIN_NAME || 'Quản trị viên Hệ thống').trim();

  if (!config.mongoUri) {
    throw new Error('Thiếu MONGO_URI trong biến môi trường.');
  }
  if (!adminEmail || !adminEmail.includes('@')) {
    throw new Error('Vui lòng khai báo BOOTSTRAP_ADMIN_EMAIL hợp lệ (VD: admintthc@ctuet.edu.vn).');
  }
  if (adminPassword.length < 10) {
    throw new Error('BOOTSTRAP_ADMIN_PASSWORD ở production phải dài tối thiểu 10 ký tự.');
  }

  await mongoose.connect(config.mongoUri);
  console.log('[Bootstrap] Đã kết nối MongoDB');

  for (const q of QUYEN_CATALOG) {
    await Quyen.findOneAndUpdate({ code: q.code }, { ...q, isActive: true }, { upsert: true });
  }
  console.log(`[Bootstrap] Đã đồng bộ ${QUYEN_CATALOG.length} danh mục quyền hệ thống`);

  const existing = await User.findOne({ email: adminEmail });
  if (existing) {
    console.log(`[Bootstrap] Tài khoản ${adminEmail} đã tồn tại — bỏ qua tạo mới.`);
  } else {
    await User.create({
      email: adminEmail,
      password: await hashPassword(adminPassword),
      fullName: adminName,
      role: ROLES.ADMIN,
      department: 'Phòng Quản trị hệ thống',
      isActive: true,
      mustChangePassword: true,
    });
    console.log(`[Bootstrap] Đã tạo tài khoản Admin: ${adminEmail} (yêu cầu đổi mật khẩu lần đầu)`);
  }

  await mongoose.disconnect();
  console.log('[Bootstrap] Hoàn tất.');
};

run().catch((err) => {
  console.error('[Bootstrap] Thất bại:', err.message);
  process.exit(1);
});
