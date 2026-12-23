import {
  buildCtutStudentEmail,
  sinhVienRowFields,
  toRowMap,
} from '../../src/modules/organization/importRowUtils.js';

describe('CTUT student Excel import mapping & email generation', () => {
  test('buildCtutStudentEmail follows CTUT convention', () => {
    expect(buildCtutStudentEmail('Lê Vĩ Khang', '2100885')).toBe(
      'lvkhang2100885@student.ctuet.edu.vn',
    );
    expect(buildCtutStudentEmail('Cao Tấn Duy', '2101269')).toBe(
      'ctduy2101269@student.ctuet.edu.vn',
    );
    expect(buildCtutStudentEmail('Đào Lê Công Khánh Duy', '2100419')).toBe(
      'dlckduy2100419@student.ctuet.edu.vn',
    );
  });

  test('sinhVienRowFields parses CTUT school export columns (Họ/Tên, Mã sinh viên, HKTT, VLVH, no Email)', () => {
    const row = {
      STT: 1,
      'Mã sinh viên': 2100885,
      'Họ': 'Lê Vĩ',
      'Tên': 'Khang',
      'Giới tính': 'Nam',
      'Ngày sinh': '15/05/2003',
      'Nơi sinh': 'Thành phố Cần Thơ',
      'Lớp': 'Công nghệ thông tin 2021 - VLVH',
      'Điện thoại': '0949068911',
      CCCD: '092203001234',
      'Ngày cấp': '14/05/2021',
      'Nơi cấp': 'Cục cảnh sát quản lý hành chính về trật tự xã hội',
      'HKTT tỉnh': 'Thành phố Cần Thơ',
      'HKTT phường xã': 'Phường An Hòa',
      'Trạng thái': 'Đang học',
      'Mã lớp': 'CNTT2151',
      'Ngày nhập học': '17/09/2021',
      'Năm vào': '2021',
      'Khóa học': '2021',
      'Hệ đào tạo': 'Đại học chính quy',
      'Loại hình ĐT': 'VLVH',
      Khoa: 'Khoa Công nghệ thông tin',
      Ngành: 'Công nghệ thông tin',
      'Chuyên ngành': 'Công nghệ thông tin',
    };

    const f = sinhVienRowFields(toRowMap(row));
    expect(f.maSV).toBe('2100885');
    expect(f.fullName).toBe('Lê Vĩ Khang');
    expect(f.email).toBe('lvkhang2100885@student.ctuet.edu.vn');
    expect(f.lopCode).toBe('CNTT2151');
    expect(f.lopHoc).toBe('Công nghệ thông tin 2021 - VLVH');
    expect(f.khoaToChuc).toBe('Khoa Công nghệ thông tin');
    expect(f.khoaHoc).toBe('K21');
    expect(f.academicYearForLop).toBe('2021');
    expect(f.loaiHinhDaoTao).toBe('Vừa làm vừa học');
    expect(f.dienDaoTao).toBe('Đại học chính quy');
    expect(f.tenTinh).toBe('Thành phố Cần Thơ');
    expect(f.phuongXa).toBe('Phường An Hòa');
    expect(f.diaChiThuongTru).toBe('Phường An Hòa, Thành phố Cần Thơ');
    expect(f.dateOfBirth?.toISOString().slice(0, 10)).toBe('2003-05-15');
  });
});
