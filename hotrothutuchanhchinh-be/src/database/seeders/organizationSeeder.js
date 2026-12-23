import Khoa from '../../modules/organization/models/khoa.model.js';
import BoMon from '../../modules/organization/models/boMon.model.js';
import Lop from '../../modules/organization/models/lop.model.js';
import SinhVien from '../../modules/organization/models/sinhVien.model.js';
import User from '../../modules/users/user.model.js';
import Quyen, { QUYEN_CATALOG } from '../../modules/organization/models/quyen.model.js';
import { migrateAssistantInternalCodes } from '../scripts/migrateAssistantCodes.js';
import { syncCtutOrganizationCatalog } from '../../modules/organization/ctutCatalogSync.service.js';

const DEMO_STUDENT_EMAIL = 'sinhvien@student.ctuet.edu.vn';
const DEMO_STUDENT_CODE = 'SV20260001';

const ensureDemoSinhVien = async () => {
  const existingSv = await SinhVien.findOne({
    $or: [{ email: DEMO_STUDENT_EMAIL }, { maSV: DEMO_STUDENT_CODE }],
  });
  const demoUser = await User.findOne({ email: DEMO_STUDENT_EMAIL });

  if (existingSv) {
    if (demoUser && (!demoUser.sinhVienId || !existingSv.userId)) {
      await Promise.all([
        SinhVien.updateOne({ _id: existingSv._id }, { $set: { userId: demoUser._id } }),
        User.updateOne(
          { _id: demoUser._id },
          {
            $set: {
              sinhVienId: existingSv._id,
              studentId: existingSv.maSV,
              khoaId: existingSv.khoaId,
              boMonId: existingSv.boMonId,
              lopId: existingSv.lopId,
            },
          },
        ),
      ]);
    }
    return;
  }

  const lop =
    (await Lop.findOne({ code: 'DH22TIN01' })) || (await Lop.findOne({ isActive: true }));
  if (!lop) return;

  const sv = await SinhVien.create({
    maSV: DEMO_STUDENT_CODE,
    maHoSo: 'HS20260001',
    fullName: 'Nguyễn Văn An',
    gender: 'male',
    status: 'Đang học',
    ngayVaoTruong: new Date('2022-09-05T00:00:00.000Z'),
    lopHoc: lop.name || 'DH22TIN01',
    coSo: '1',
    dienDaoTao: 'Đại học',
    loaiHinhDaoTao: 'Chính quy',
    nganh: 'Khoa học máy tính',
    chuyenNganh: 'Khoa học máy tính',
    khoaHoc: 'K22',
    nienKhoa: '2022 - 2026',
    dateOfBirth: new Date('2004-05-15T00:00:00.000Z'),
    danToc: 'Kinh',
    tonGiao: 'Không',
    quocTich: 'Việt Nam',
    khuVuc: 'KV2',
    soCCCD: '092204001234',
    ngayCapCCCD: new Date('2021-06-20T00:00:00.000Z'),
    noiCapCCCD: 'CỤC TRƯỞNG CỤC CẢNH SÁT QUẢN LÝ HÀNH CHÍNH VỀ TRẬT TỰ XÃ HỘI',
    email: DEMO_STUDENT_EMAIL,
    phone: '0912345678',
    noiSinh: 'TP. Cần Thơ',
    diaChiThuongTru: '256 Nguyễn Văn Cừ, P. An Hòa, Q. Ninh Kiều, TP. Cần Thơ',
    diaChiLienHe: '256 Nguyễn Văn Cừ, P. An Hòa, Q. Ninh Kiều, TP. Cần Thơ',
    nguyenQuan: 'Ninh Kiều, TP. Cần Thơ',
    tenTinh: 'TP. Cần Thơ',
    tenHuyen: 'Quận Ninh Kiều',
    phuongXa: 'Phường An Hòa',
    tenNganHang: 'Vietcombank',
    tenChiNhanh: 'Chi nhánh Cần Thơ',
    tenChuTaiKhoan: 'NGUYEN VAN AN',
    soTaiKhoan: '1023456789',
    hoTenCha: 'Nguyễn Văn Bình',
    namSinhCha: '1976',
    ngheNgiepCha: 'Kỹ sư',
    sdtCha: '0909111222',
    hoTenMe: 'Trần Thị Hoa',
    namSinhMe: '1979',
    ngheNgiepMe: 'Giáo viên',
    sdtMe: '0909333444',
    khoaId: lop.khoaId,
    boMonId: lop.boMonId,
    lopId: lop._id,
    userId: demoUser?._id || null,
    isActive: true,
  });

  if (demoUser) {
    await User.updateOne(
      { _id: demoUser._id },
      {
        $set: {
          sinhVienId: sv._id,
          studentId: sv.maSV,
          phone: sv.phone,
          gender: sv.gender,
          dateOfBirth: sv.dateOfBirth,
          address: sv.diaChiLienHe,
          khoaId: sv.khoaId,
          boMonId: sv.boMonId,
          lopId: sv.lopId,
        },
      },
    );
  }
  console.log(`[Seeder] Created demo SinhVien record: ${sv.maSV} (${sv.email})`);
};

export const seedOrganization = async () => {
  await migrateAssistantInternalCodes();

  for (const q of QUYEN_CATALOG) {
    await Quyen.findOneAndUpdate({ code: q.code }, { ...q, isActive: true }, { upsert: true });
  }

  // Đổi key nhóm cũ ban_lanh_dao → ban_giam_hieu
  await Quyen.updateMany({ group: 'ban_lanh_dao' }, { $set: { group: 'ban_giam_hieu' } });

  // Luôn đảm bảo đủ 8 Phòng chức năng + 4 Trung tâm + 8 Khoa chuyên môn chuẩn CTUT
  await syncCtutOrganizationCatalog();

  const boMonCnt = await BoMon.countDocuments();
  if (boMonCnt > 0) {
    console.log('[Seeder] Organization already exists, synced official CTUT units');
    await ensureDemoSinhVien();
    return;
  }

  const cntt =
    (await Khoa.findOne({ code: 'CNTT' })) ||
    (await Khoa.create({
      code: 'CNTT',
      name: 'Khoa Công nghệ thông tin',
      website: 'http://khoacntt.ctuet.edu.vn/',
      description: 'http://khoacntt.ctuet.edu.vn/',
    }));

  const khmt = await BoMon.create({
    code: 'KHMT',
    name: 'Bộ môn Khoa học Máy tính',
    khoaId: cntt._id,
  });

  const htvt = await BoMon.create({
    code: 'HTVT',
    name: 'Bộ môn Hệ thống Thông tin',
    khoaId: cntt._id,
  });

  await Lop.create({
    code: 'DH22TIN01',
    name: 'DH22TIN01',
    khoaId: cntt._id,
    boMonId: khmt._id,
    academicYear: '2022',
  });

  await Lop.create({
    code: 'DH22TIN02',
    name: 'DH22TIN02',
    khoaId: cntt._id,
    boMonId: htvt._id,
    academicYear: '2022',
  });

  await ensureDemoSinhVien();
  console.log(`[Seeder] Organization demo data seeded (2 khoa, 2 bộ môn, 2 lớp, ${QUYEN_CATALOG.length} quyền)`);
};
