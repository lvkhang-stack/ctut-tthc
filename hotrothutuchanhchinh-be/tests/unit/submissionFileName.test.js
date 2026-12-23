import {
  buildBatchZipFileName,
  buildStructuredSubmissionFileName,
} from '../../src/shared/utils/submissionFileName.js';

describe('submissionFileName', () => {
  test('đặt tên file PDF chuẩn cấu trúc MSSV_HoTen_LoaiDon_MaHoSo.pdf không dấu', () => {
    expect(
      buildStructuredSubmissionFileName({
        studentCode: 'CNDD26110045',
        studentName: 'CAO QUỐC THỊNH',
        formName: 'Giấy xác nhận tình trạng học tập của sinh viên (QĐ 50/2026/QĐ-TTg)',
        submissionCode: '3a4475',
      }),
    ).toBe('CNDD26110045_Cao_Quoc_Thinh_Xac_nhan_hoc_tap_QD50_3A4475.pdf');

    expect(
      buildStructuredSubmissionFileName({
        studentCode: '2100885',
        studentName: 'Lê Vĩ Khang',
        formName: 'Giấy xác nhận sinh viên (Tạm hoãn Nghĩa vụ quân sự - Trễ hạn)',
        submissionCode: '9f12aa',
      }),
    ).toBe('2100885_Le_Vi_Khang_NVQS_Tre_han_9F12AA.pdf');
  });

  test('vẫn đặt tên gọn gàng khi thiếu MSSV', () => {
    expect(
      buildStructuredSubmissionFileName({
        studentName: 'Nguyễn Thị Yên Chi',
        formName: 'Tờ khai vay vốn STEM lần đầu - Phụ lục 1',
        submissionCode: '7D98EB',
      }),
    ).toBe('Nguyen_Thi_Yen_Chi_Vay_von_STEM_PL1_7D98EB.pdf');
  });

  test('đặt tên file ZIP lô ký theo giờ Việt Nam UTC+7 và số lượng hồ sơ', () => {
    const ts = new Date('2026-12-17T01:36:50.000Z'); // 08:36:50 giờ VN
    expect(
      buildBatchZipFileName({
        prefix: 'Lo_Ky_So',
        formName: 'Giấy xác nhận tình trạng học tập của sinh viên (QĐ 50/2026/QĐ-TTg)',
        count: 2,
        timestamp: ts,
      }),
    ).toBe('Lo_Ky_So_Xac_nhan_hoc_tap_QD50_20261217_083650_2HS.zip');
  });
});
