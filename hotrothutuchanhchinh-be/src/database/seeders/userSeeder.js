import User from '../../modules/users/user.model.js';
import Khoa from '../../modules/organization/models/khoa.model.js';
import { hashPassword } from '../../shared/utils/hashPassword.js';
import { ROLES } from '../../config/roles.js';

const ADVISOR_EMAIL = process.env.SEED_ADVISOR_EMAIL || 'advisor@ctut.edu.vn';
const FACULTY_MANAGER_EMAIL = process.env.SEED_FACULTY_MANAGER_EMAIL || 'manager@ctut.edu.vn';
const PRINCIPAL_EMAIL = process.env.SEED_PRINCIPAL_EMAIL || 'principal@ctut.edu.vn';
const DEPARTMENT_CHAIR_EMAIL = process.env.SEED_DEPARTMENT_CHAIR_EMAIL || 'truongbomon@ctut.edu.vn';
const LEGACY_ASSISTANT_EMAIL = process.env.SEED_ASSISTANT_EMAIL || 'assistant@ctut.edu.vn';
const STUDENT_AFFAIRS_EMAIL = process.env.SEED_STUDENT_AFFAIRS_EMAIL || 'ctsv@ctut.edu.vn';
const OFFICE_STAFF_EMAIL = process.env.SEED_OFFICE_STAFF_EMAIL || 'staff@ctut.edu.vn';
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || 'admintthc@ctuet.edu.vn';

const LEGACY_EMAIL_MAP = [
  ['sinhvien@tthc.edu.vn', 'sinhvien@student.ctuet.edu.vn'],
  ['advisor@tthc.edu.vn', ADVISOR_EMAIL],
  ['assistant@tthc.edu.vn', LEGACY_ASSISTANT_EMAIL],
  ['manager@tthc.edu.vn', FACULTY_MANAGER_EMAIL],
  ['ctsv@tthc.edu.vn', STUDENT_AFFAIRS_EMAIL],
  ['principal@tthc.edu.vn', PRINCIPAL_EMAIL],
  ['staff@tthc.edu.vn', OFFICE_STAFF_EMAIL],
  ['admin@tthc.local', ADMIN_EMAIL],
  // From previous @ctut.edu.vn / gmail convention
  ['sinhvien@ctut.edu.vn', 'sinhvien@student.ctuet.edu.vn'],
  ['advisor@ctut.edu.vn', ADVISOR_EMAIL],
  ['assistant@ctut.edu.vn', LEGACY_ASSISTANT_EMAIL],
  ['manager@ctut.edu.vn', FACULTY_MANAGER_EMAIL],
  ['ctsv@ctut.edu.vn', STUDENT_AFFAIRS_EMAIL],
  ['principal@ctut.edu.vn', PRINCIPAL_EMAIL],
  ['staff@ctut.edu.vn', OFFICE_STAFF_EMAIL],
  ['admin.ctut@gmail.com', ADMIN_EMAIL],
  ['admin@ctut.edu.vn', ADMIN_EMAIL],
  ['phohieutruong@ctut.edu.vn', 'ntychi@ctuet.edu.vn'],
  ['truongphong.ctsv@ctut.edu.vn', 'nchieu@ctuet.edu.vn'],
  ['troly.phong.ctsv@ctut.edu.vn', 'nvkiet@ctuet.edu.vn'],
  ['troly.phong@ctut.edu.vn', 'nvkiet@ctuet.edu.vn'],
];

const DEMO_USERS = [
  {
    email: 'sinhvien@student.ctuet.edu.vn',
    password: 'Student@123',
    fullName: 'Nguyễn Văn An',
    role: ROLES.STUDENT,
    studentId: 'SV20260001',
    faculty: 'Khoa Công nghệ thông tin',
  },
  {
    email: 'nchieu@ctuet.edu.vn',
    password: 'Pmtthc@123',
    fullName: 'Nguyễn Chí Hiếu',
    role: ROLES.DEPARTMENT_HEAD,
    department: 'Phòng Công tác chính trị - Quản lý sinh viên - Khởi nghiệp',
  },
  {
    email: 'ntychi@ctuet.edu.vn',
    password: 'Pmtthc@123',
    fullName: 'Nguyễn Thị Yên Chi',
    role: ROLES.VICE_PRINCIPAL,
    department: 'Ban Giám hiệu',
  },
  {
    email: ADMIN_EMAIL,
    password: 'Admin@123',
    fullName: 'Quản trị viên Hệ thống',
    role: ROLES.ADMIN,
    department: 'Phòng Quản trị hệ thống',
  },
  {
    email: 'nvkiet@ctuet.edu.vn',
    password: 'Pmtthc@123',
    fullName: 'Nguyễn Văn Kiệt',
    role: ROLES.PHONG_ASSISTANT,
    department: 'Phòng Công tác chính trị - Quản lý sinh viên - Khởi nghiệp',
  },
];

const migrateLegacyEmails = async () => {
  for (const [oldEmail, newEmail] of LEGACY_EMAIL_MAP) {
    if (oldEmail === newEmail) continue;
    const existingNew = await User.findOne({ email: newEmail });
    if (existingNew) {
      const oldDoc = await User.findOne({ email: oldEmail });
      if (oldDoc) {
        await User.deleteOne({ _id: oldDoc._id });
        console.log(`[Seeder] Removed duplicate legacy email: ${oldEmail} (kept ${newEmail})`);
      }
      continue;
    }
    const updated = await User.updateOne({ email: oldEmail }, { $set: { email: newEmail } });
    if (updated.modifiedCount > 0) {
      console.log(`[Seeder] Migrated email: ${oldEmail} → ${newEmail}`);
    }
  }
};

export const seedUsers = async () => {
  await migrateLegacyEmails();

  let created = 0;
  let skipped = 0;

  for (const userData of DEMO_USERS) {
    const exists = await User.findOne({ email: userData.email });
    if (exists) {
      skipped++;
      continue;
    }

    const { password, ...rest } = userData;
    const payload = {
      ...rest,
      password: await hashPassword(password),
      isActive: true,
    };

    if (
      payload.role === ROLES.KHOA_ASSISTANT ||
      payload.role === ROLES.FACULTY_MANAGER ||
      payload.role === ROLES.DEPUTY_FACULTY_MANAGER
    ) {
      if (!payload.khoaId && payload.faculty) {
        const khoa = await Khoa.findOne({
          name: { $regex: `^${String(payload.faculty).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
        }).select('_id name');
        if (khoa) {
          payload.khoaId = khoa._id;
          payload.faculty = khoa.name;
        }
      }
    }

    await User.create(payload);
    created++;
    console.log(`[Seeder] Created user: ${userData.email}`);
  }

  // Bổ sung khoaId cho trợ lý khoa demo nếu thiếu (seed lần sau / DB cũ)
  const facultyAssistants = await User.find({
    role: ROLES.KHOA_ASSISTANT,
    $or: [{ khoaId: null }, { khoaId: { $exists: false } }],
    faculty: { $ne: '' },
  }).select('_id faculty');
  for (const u of facultyAssistants) {
    const escaped = String(u.faculty).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const khoa = await Khoa.findOne({
      name: { $regex: `^${escaped}$`, $options: 'i' },
    }).select('_id name');
    if (khoa) {
      await User.updateOne(
        { _id: u._id },
        { $set: { khoaId: khoa._id, faculty: khoa.name } },
      );
      console.log(`[Seeder] Linked khoaId for assistant ${u._id}`);
    }
  }

  console.log(`[Seeder] Users — created: ${created}, skipped: ${skipped}`);
};
