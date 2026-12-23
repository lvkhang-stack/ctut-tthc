import fs from 'fs';
import path from 'path';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import mammoth from 'mammoth';
import { applyVayVonDerivedFields } from '../../src/shared/utils/vayVonFields.js';
import { buildStudentPlaceholderFields } from '../../src/modules/importForms/bulkIssue.service.js';
import { normalizeDocxForPdfExport } from '../../src/modules/convertFileAndSubmit/docxPdfNormalize.js';

describe('QĐ 50/2026/QĐ-TTg & NVQS templates', () => {
  test('applyVayVonDerivedFields suy ra đúng tick giới tính, trạng thái học tập và dấu "/" cho QĐ 50', () => {
    const maleDefault = applyVayVonDerivedFields(
      {
        HO_TEN: 'Nguyễn Minh Quân',
        KHOA_HOC: 'K26',
        THOI_GIAN_NHAP_HOC: '09/2026',
        TICK_NAM: '',
        TICK_NU: '',
        TICK_DANG_HOC: '',
        TICK_BAO_LUU: '',
        TICK_TRANG_THAI_KHAC: '',
        SO_THANG_BAO_LUU: '',
        TRANG_THAI_KHAC: '',
      },
      { studentProfile: { gender: 'male', status: 'Đang theo học', khoaHoc: 'K26' } },
    );
    expect(maleDefault.TICK_NAM).toBe('☑');
    expect(maleDefault.TICK_NU).toBe('☐');
    expect(maleDefault.TICK_DANG_HOC).toBe('☑');
    expect(maleDefault.TICK_BAO_LUU).toBe('☐');
    expect(maleDefault.TICK_TRANG_THAI_KHAC).toBe('☐');
    expect(maleDefault.KHOA_HOC).toBe('2026');
    expect(maleDefault.SO_THANG_BAO_LUU).toBe('không có');
    expect(maleDefault.TRANG_THAI_KHAC).toBe('');

    // Khi FE gửi sẵn TICK_NAM/TICK_NU mà không gửi GIOI_TINH, BE phải giữ nguyên
    const preserved = applyVayVonDerivedFields({
      KHOA_HOC: 'K25',
      TICK_NAM: '☐',
      TICK_NU: '☑',
      TICK_DANG_HOC: '',
      TICK_BAO_LUU: '',
      TICK_TRANG_THAI_KHAC: '',
      TRANG_THAI_HOC_TAP: 'bao_luu',
      SO_THANG_BAO_LUU: '6',
    });
    expect(preserved.TICK_NAM).toBe('☐');
    expect(preserved.TICK_NU).toBe('☑');
    expect(preserved.TICK_DANG_HOC).toBe('☐');
    expect(preserved.TICK_BAO_LUU).toBe('☑');
    expect(preserved.KHOA_HOC).toBe('2025');
    expect(preserved.SO_THANG_BAO_LUU).toBe('6 tháng');
    expect(preserved.TRANG_THAI_KHAC).toBe('');

    // Trạng thái Khác
    const otherStatus = applyVayVonDerivedFields({
      TICK_DANG_HOC: '',
      TICK_BAO_LUU: '',
      TICK_TRANG_THAI_KHAC: '',
      TRANG_THAI_HOC_TAP: 'khac',
      TRANG_THAI_KHAC: 'Chờ xét tốt nghiệp',
    });
    expect(otherStatus.TICK_TRANG_THAI_KHAC).toBe('☑');
    expect(otherStatus.TRANG_THAI_KHAC).toBe('Chờ xét tốt nghiệp');

    // Kiểm chứng tính Tổng học phí theo ngày nhập học & trần toàn khóa 52 tháng
    const k26Calc = applyVayVonDerivedFields(
      {
        TICK_DANG_HOC: '',
        THOI_GIAN_NHAP_HOC: '09/2026',
        SO_THANG_DA_HOC: '',
        SO_THANG_BAO_LUU: '',
        HOC_PHI_THANG: '',
        TONG_HOC_PHI_DA_NOP: '',
      },
      {
        stemConfig: { defaultTuitionPerMonth: 1800000 },
        now: new Date('2026-12-15T00:00:00Z'),
      },
    );
    expect(k26Calc.HOC_PHI_THANG).toBe('1.800.000');
    expect(k26Calc.SO_THANG_DA_HOC).toBe('3');
    expect(k26Calc.TONG_HOC_PHI_DA_NOP).toBe('5.400.000');

    // Sinh viên khóa cũ (> 52 tháng): giới hạn tối đa đúng 52 tháng toàn khóa
    const capped52 = applyVayVonDerivedFields(
      {
        TICK_DANG_HOC: '',
        THOI_GIAN_NHAP_HOC: '09/2020',
        SO_THANG_DA_HOC: '',
        SO_THANG_BAO_LUU: '',
        HOC_PHI_THANG: '',
        TONG_HOC_PHI_DA_NOP: '',
      },
      {
        stemConfig: { defaultTuitionPerMonth: 1800000 },
        now: new Date('2026-12-15T00:00:00Z'),
      },
    );
    expect(capped52.SO_THANG_DA_HOC).toBe('52');
    expect(capped52.TONG_HOC_PHI_DA_NOP).toBe('93.600.000');

    // Không lặp "Hệ đào tạo: Chính quy" khi đã có dòng "Loại hình đào tạo: Chính quy"
    const heDaoTaoFix = applyVayVonDerivedFields({
      TICK_DANG_HOC: '',
      HE_DAO_TAO: 'Chính quy',
      LOAI_HINH_DAO_TAO: 'Chính quy',
      KHOA: 'Khoa Điện - Điện tử',
    });
    expect(heDaoTaoFix.HE_DAO_TAO).toBe('Đại học');
    expect(heDaoTaoFix.KHOA).toBe('Điện - Điện tử');
  });

  test('3 file mẫu Word mới (NVQS, NVQS trễ hạn, QĐ 50) render sạch 100% không còn thẻ {PLACEHOLDER}', async () => {
    const templateDir = path.resolve(process.cwd(), 'uploads', 'word-templates');
    const files = [
      'NVQS_CTUT_2026.docx',
      'NVQS_Trehan_CTUT_2026.docx',
      'QD50_Xac_nhan_tinh_trang_hoc_tap_2026.docx',
    ];

    const student = {
      maSV: '2600123',
      fullName: 'Nguyễn Minh Quân',
      gender: 'male',
      dateOfBirth: new Date('2008-05-20T00:00:00.000Z'),
      soCCCD: '092208001234',
      ngayCapCCCD: new Date('2024-06-15T00:00:00.000Z'),
      noiCapCCCD: 'Cục CSQLHC về TTXH',
      phone: '0912345678',
      khoaId: { name: 'Khoa Công nghệ Thông tin' },
      lopHoc: 'KTPM26A',
      nganh: 'Kỹ thuật phần mềm',
      khoaHoc: 'K26',
      loaiHinhDaoTao: 'Chính quy',
      status: 'Đang theo học',
    };

    for (const fileName of files) {
      const fullPath = path.join(templateDir, fileName);
      expect(fs.existsSync(fullPath)).toBe(true);

      const buf = fs.readFileSync(fullPath);
      const raw = await mammoth.extractRawText({ buffer: buf });
      const placeholders = [
        ...new Set((raw.value.match(/\{([^}]+)\}/g) || []).map((x) => x.slice(1, -1).trim())),
      ];
      expect(placeholders.length).toBeGreaterThanOrEqual(14);

      const fields = buildStudentPlaceholderFields(
        { chiTiet: placeholders.map((p) => ({ placeHolder: p, moTa: p })) },
        student,
        { HOC_PHI_THANG: '1.800.000', TONG_HOC_PHI_DA_NOP: '7.200.000' },
        new Date('2026-12-15T00:00:00.000Z'),
      );

      const doc = new Docxtemplater(new PizZip(buf), {
        paragraphLoop: true,
        linebreaks: true,
        nullGetter: () => '',
      });
      doc.render(fields);
      const outBuf = doc.getZip().generate({ type: 'nodebuffer' });
      const normalizedBuf = normalizeDocxForPdfExport(outBuf);
      const normXml = new PizZip(normalizedBuf).file('word/document.xml').asText();
      // Kiểm chứng thẻ XML cân đối sau chuẩn hóa (không bị lỗi hỏng file khi mở Word/LibreOffice)
      for (const tag of ['w:p', 'w:tbl', 'w:tr', 'w:tc']) {
        const openCount = (normXml.match(new RegExp(`<${tag}(?:>|\\s[^>]*[^/]>)`, 'g')) || []).length;
        const closeCount = (normXml.match(new RegExp(`</${tag}>`, 'g')) || []).length;
        if (tag === 'w:p') expect(openCount).toBeGreaterThan(0);
        expect(openCount).toBe(closeCount);
      }

      const rendered = await mammoth.extractRawText({ buffer: normalizedBuf });
      const leftovers = rendered.value.match(/\{[^}]+\}/g) || [];
      expect(leftovers).toEqual([]);
      expect(rendered.value).toContain('Nguyễn Minh Quân');
      if (fileName.startsWith('QD50_')) {
        expect(rendered.value).toContain('Khóa: 2026');
        expect(rendered.value).toContain('không có.');
        expect(rendered.value).not.toContain('không có tháng');
      }
    }
  });
});
