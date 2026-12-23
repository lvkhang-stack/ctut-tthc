import crypto from 'crypto';
import {
  resolveScheduleFromStudent,
  resolveTrainingSchedule,
  resolveTrinhDoFromNganh,
} from '../../src/shared/utils/nvqsBangMa.js';
import { applyVayVonDerivedFields } from '../../src/shared/utils/vayVonFields.js';
import { verifySignatureValue } from '../../src/modules/signatures/caAdapter.js';

describe('nvqsBangMa — trình độ và lịch đào tạo', () => {
  test('normalizeTrinhDo nhận diện đúng Kỹ sư và Cử nhân (không dính khoảng trắng)', () => {
    const ks = resolveTrainingSchedule({
      khoaHoc: 'K22',
      trinhDo: 'Kỹ sư',
      loaiHinhDaoTao: 'Chính quy',
    });
    expect(ks).not.toBeNull();
    expect(ks.thoiGianDaoTao).toBe('4 năm 4 tháng');
    expect(ks.thoiGianNhapHoc).toBe('09/2022');
    expect(ks.thoiGianTotNghiep).toBe('01/2027');

    const cn = resolveTrainingSchedule({
      khoaHoc: '2023',
      trinhDo: 'Cử nhân',
      loaiHinhDaoTao: 'Chính quy',
    });
    expect(cn).not.toBeNull();
    expect(cn.thoiGianDaoTao).toBe('3 năm 8 tháng');
    expect(cn.thoiGianTotNghiep).toBe('05/2027');
  });

  test('resolveTrinhDoFromNganh và resolveScheduleFromStudent tự suy ra đúng', () => {
    expect(resolveTrinhDoFromNganh('Công nghệ thông tin')).toBe('Kỹ sư');
    expect(resolveTrinhDoFromNganh('Luật')).toBe('Cử nhân');

    const schedule = resolveScheduleFromStudent({
      nganh: 'Công nghệ thông tin',
      khoaHoc: 'K22',
      loaiHinhDaoTao: 'Chính quy',
    });
    expect(schedule).not.toBeNull();
    expect(schedule.thoiGianDaoTao).toBe('4 năm 4 tháng');
    expect(schedule.thoiGianTotNghiep).toBe('01/2027');
  });
});

describe('vayVonFields — không hardcode TICK_KHONG_MIEN_GIAM trên đơn thường và tôn trọng diện miễn giảm', () => {
  test('không chèn TICK_* vào biểu mẫu không phải đơn vay vốn', () => {
    const out = applyVayVonDerivedFields({ HO_TEN: 'Nguyen Van A', LY_DO: 'Xin bao luu' });
    expect(out.TICK_KHONG_MIEN_GIAM).toBeUndefined();
    expect(out.TICK_GIAM_HOC_PHI).toBeUndefined();
  });

  test('chọn đúng ô tick miễn giảm học phí khi có khai báo trên đơn vay vốn', () => {
    const outMien = applyVayVonDerivedFields({
      THUOC_DOI_TUONG: 'Thuộc hộ nghèo',
      DIEN_MIEN_GIAM: 'Miễn học phí',
    });
    expect(outMien.TICK_MIEN_HOC_PHI).toBe('☑');
    expect(outMien.TICK_KHONG_MIEN_GIAM).toBe('☐');

    const outGiam = applyVayVonDerivedFields({
      THUOC_DOI_TUONG: 'Không mồ côi',
      DIEN_MIEN_GIAM: 'Giảm 50% học phí',
    });
    expect(outGiam.TICK_GIAM_HOC_PHI).toBe('☑');
    expect(outGiam.TICK_KHONG_MIEN_GIAM).toBe('☐');
  });
});

describe('caAdapter.verifySignatureValue — phát hiện giả mạo và trạng thái superseded', () => {
  test('phát hiện đúng tài liệu bị thay đổi SHA-256 so với documentHash đã lưu', () => {
    const fakePdf = Buffer.from('%PDF-1.4\n/ByteRange [0 10 20 30]\n/adbe.pkcs7.detached\n%%EOF');
    const realHash = crypto.createHash('sha256').update(fakePdf).digest('hex');

    const ok = verifySignatureValue({
      signatureValue: 'dummy-base64',
      certSerial: 'VNPT-CERT-001',
      documentHash: realHash,
      actualDocumentHash: realHash,
      padesEmbedded: true,
      hasPdfByteRange: true,
      isMock: false,
      status: 'signed',
    });
    expect(ok.valid).toBe(true);
    expect(ok.isMock).toBe(false);

    const tamperedPdf = Buffer.concat([fakePdf, Buffer.from('\nTAMPERED')]);
    const tamperedHash = crypto.createHash('sha256').update(tamperedPdf).digest('hex');
    const bad = verifySignatureValue({
      signatureValue: 'dummy-base64',
      certSerial: 'VNPT-CERT-001',
      documentHash: realHash,
      actualDocumentHash: tamperedHash,
      padesEmbedded: true,
      hasPdfByteRange: true,
      isMock: false,
      status: 'signed',
    });
    expect(bad.valid).toBe(false);
    expect(bad.reason).toMatch(/thay đổi/i);
  });

  test('từ chối chữ ký đã bị superseded (hồ sơ đã trả về nộp lại)', () => {
    const res = verifySignatureValue({
      signatureValue: 'dummy',
      certSerial: 'VNPT-CERT-001',
      documentHash: 'abc',
      status: 'superseded',
    });
    expect(res.valid).toBe(false);
  });
});
