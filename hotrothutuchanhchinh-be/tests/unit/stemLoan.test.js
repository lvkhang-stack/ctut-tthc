import fs from 'fs';
import path from 'path';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import ImageModule from 'docxtemplater-image-module-free';
import mammoth from 'mammoth';
import {
  STEM_MAJORS_CTUT,
  applyStemDerivedFields,
  computeRemainingTuition,
  evaluateStemMajorEligibility,
  findStemMajorMeta,
  formatVndAmount,
  isStemEvidenceRequired,
  parseVndAmount,
  resolveStemLoanKind,
  validateStemAcademicEligibility,
} from '../../src/shared/utils/stemLoan.js';
import {
  assignSignatureCaptionFields,
  injectRenderedSignatureCaptions,
  injectSignatureCaptionPlaceholders,
} from '../../src/modules/convertFileAndSubmit/signatureCaption.js';

const TRANSPARENT_1X1_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

describe('Vay vốn STEM (QĐ 29/2025/QĐ-TTg — Thông báo 125/TB-ĐHKTCN)', () => {
  test('maps all 17 CTUT STEM majors and rejects non-STEM majors', () => {
    expect(STEM_MAJORS_CTUT).toHaveLength(17);
    expect(findStemMajorMeta('Công nghệ thực phẩm')?.fieldKey).toBe('SAN_XUAT_CHE_BIEN');
    expect(findStemMajorMeta('Khoa học máy tính')?.fieldKey).toBe('MAY_TINH_CNTT');
    expect(findStemMajorMeta('Quản lý xây dựng')?.fieldKey).toBe('KIEN_TRUC_XAY_DUNG');
    expect(findStemMajorMeta('Kỹ thuật hệ thống công nghiệp')?.fieldKey).toBe('KY_THUAT');

    const loaiDon = { tenDon: 'Tờ khai vay vốn STEM lần đầu (Phụ lục 1)' };
    expect(resolveStemLoanKind(loaiDon)).toBe('stem_first');

    expect(evaluateStemMajorEligibility(loaiDon, { nganh: 'Khoa học máy tính', khoaHoc: 'K22' }).allowed).toBe(true);
    expect(evaluateStemMajorEligibility(loaiDon, { nganh: 'Luật', khoaHoc: 'K22' }).allowed).toBe(false);
    expect(evaluateStemMajorEligibility(loaiDon, { nganh: 'Kế toán', khoaHoc: 'K22' }).allowed).toBe(false);
    expect(evaluateStemMajorEligibility(loaiDon, { nganh: 'Ngôn ngữ Anh', khoaHoc: 'K22' }).allowed).toBe(false);

    // Phụ lục 2 (Hằng năm) chặn SV năm nhất và SV chưa từng có Phụ lục 1 được duyệt
    const pl2 = { tenDon: 'Tờ khai vay vốn STEM hằng năm (Phụ lục 2)' };
    expect(
      evaluateStemMajorEligibility(pl2, { nganh: 'Công nghệ thông tin', khoaHoc: 'K26', hasApprovedStemFirstLoan: false }).allowed,
    ).toBe(false);
    const y2NoDbFirstLoan = evaluateStemMajorEligibility(pl2, {
      nganh: 'Công nghệ thông tin',
      khoaHoc: 'K23',
      hasApprovedStemFirstLoan: false,
    });
    expect(y2NoDbFirstLoan.allowed).toBe(true);
    expect(y2NoDbFirstLoan.requiresFirstLoanConfirmation).toBe(true);
    expect(
      evaluateStemMajorEligibility(pl2, { nganh: 'Công nghệ thông tin', khoaHoc: 'K23', hasApprovedStemFirstLoan: true }).allowed,
    ).toBe(true);
  });

  test('enforces Year 1 vs Year 2+ academic eligibility rules', () => {
    // Year 1: 3 years THPT >= Khá passes
    expect(
      validateStemAcademicEligibility({
        kind: 'stem_first',
        studyYearNumber: 1,
        fields: { XEP_LOAI_LOP_10: 'Khá', XEP_LOAI_LOP_11: 'Giỏi', XEP_LOAI_LOP_12: 'Khá' },
      }).valid,
    ).toBe(true);

    // Year 1: 4 STEM subjects average >= 8.0 passes even without 3 years Khá
    expect(
      validateStemAcademicEligibility({
        kind: 'stem_first',
        studyYearNumber: 1,
        fields: {
          XEP_LOAI_LOP_10: 'Trung bình',
          DIEM_TOAN_12: '8.5',
          DIEM_LY_12: '8.0',
          DIEM_HOA_12: '8.0',
          DIEM_SINH_12: '7.5',
        },
      }).valid,
    ).toBe(true);

    // Year 1: neither condition met fails
    expect(
      validateStemAcademicEligibility({
        kind: 'stem_first',
        studyYearNumber: 1,
        fields: {
          XEP_LOAI_LOP_10: 'Trung bình',
          XEP_LOAI_LOP_11: 'Khá',
          XEP_LOAI_LOP_12: 'Khá',
          DIEM_TOAN_12: '7.0',
          DIEM_LY_12: '7.5',
          DIEM_HOA_12: '7.5',
          DIEM_SINH_12: '7.0',
        },
      }).valid,
    ).toBe(false);

    // Year 1: CT GDPT 2018 (Tốt / Khá) passes
    expect(
      validateStemAcademicEligibility({
        kind: 'stem_first',
        studyYearNumber: 1,
        fields: {
          STEM_Y1_CONDITION: 'thpt_rank',
          XEP_LOAI_LOP_10: 'Tốt',
          XEP_LOAI_LOP_11: 'Khá',
          XEP_LOAI_LOP_12: 'Tốt',
        },
      }).valid,
    ).toBe(true);

    // Year 1: mixing Tốt (CT 2018) and Giỏi (CT 2006) on the same transcript fails
    expect(
      validateStemAcademicEligibility({
        kind: 'stem_first',
        studyYearNumber: 1,
        fields: {
          STEM_Y1_CONDITION: 'thpt_rank',
          XEP_LOAI_LOP_10: 'Tốt',
          XEP_LOAI_LOP_11: 'Giỏi',
          XEP_LOAI_LOP_12: 'Khá',
        },
      }).valid,
    ).toBe(false);

    // Year 1: CT GDPT 2018 elective combination (Toán, Vật lí, Hóa học — không học Sinh) avg >= 8.0 passes
    expect(
      validateStemAcademicEligibility({
        kind: 'stem_first',
        studyYearNumber: 1,
        fields: {
          STEM_Y1_CONDITION: 'grade12_scores',
          DIEM_TOAN_12: '8.6',
          DIEM_LY_12: '8.2',
          DIEM_HOA_12: '8.0',
          DIEM_SINH_12: '',
        },
      }).valid,
    ).toBe(true);

    // Year 1: missing Toán in Điều kiện 2 fails even if other subjects >= 8.0
    expect(
      validateStemAcademicEligibility({
        kind: 'stem_first',
        studyYearNumber: 1,
        fields: {
          STEM_Y1_CONDITION: 'grade12_scores',
          DIEM_TOAN_12: '',
          DIEM_LY_12: '8.5',
          DIEM_HOA_12: '8.5',
          DIEM_SINH_12: '8.5',
        },
      }).valid,
    ).toBe(false);

    // Year 2+: must be Giỏi or Xuất sắc
    expect(
      validateStemAcademicEligibility({
        kind: 'stem_first',
        studyYearNumber: 2,
        fields: { XEP_LOAI_NAM_TRUOC: 'Giỏi', DIEM_TB_NAM_TRUOC: '8.4' },
      }).valid,
    ).toBe(true);
    expect(
      validateStemAcademicEligibility({
        kind: 'stem_first',
        studyYearNumber: 2,
        fields: { XEP_LOAI_NAM_TRUOC: 'Khá', DIEM_TB_NAM_TRUOC: '7.6' },
      }).valid,
    ).toBe(false);
  });

  test('computes remaining tuition accurately with Vietnamese currency formatting', () => {
    expect(parseVndAmount('1.800.000')).toBe(1800000);
    expect(parseVndAmount('không có')).toBe(0);
    expect(
      formatVndAmount(
        computeRemainingTuition({
          hocPhiThang: '1.800.000',
          hoTroTaiChinh: '300.000',
          hocBong: '200.000',
          mienGiamKhac: 'không có',
        }),
      ),
    ).toBe('1.300.000');
  });

  test('renders both generated STEM DOCX templates cleanly without leftover tags or duplicate name', async () => {
    const stemDir = path.resolve(process.cwd(), '..', 'template', 'vay-von-stem');
    const pl1Path = path.join(stemDir, 'Mau_Vay_von_STEM_Phu_luc_1_Lan_dau.docx');
    const pl2Path = path.join(stemDir, 'Mau_Vay_von_STEM_Phu_luc_2_Hang_nam.docx');

    if (!fs.existsSync(pl1Path) || !fs.existsSync(pl2Path)) {
      return;
    }

    const renderDocx = async (filePath, loaiDon, profile, rawFields) => {
      const fields = applyStemDerivedFields(rawFields, { loaiDon, studentProfile: profile });
      assignSignatureCaptionFields(fields, { user: { fullName: profile.fullName } });
      const prepared = injectSignatureCaptionPlaceholders(fs.readFileSync(filePath));
      // Bảo đảm không bị chèn thêm {TEN_KY_SV} vì mẫu STEM đã đặt sẵn {HO_TEN} ngay dưới {%CHU_KY_SV}
      const preparedXml = new PizZip(prepared).file('word/document.xml').asText();
      expect(preparedXml).not.toContain('{TEN_KY_SV}');

      const imageModule = new ImageModule({
        centered: true,
        getImage: () => TRANSPARENT_1X1_PNG,
        getSize: () => [96, 52],
      });
      const doc = new Docxtemplater(new PizZip(prepared), {
        paragraphLoop: true,
        linebreaks: true,
        modules: [imageModule],
        nullGetter: () => '',
      });
      doc.render({ ...fields, CHU_KY_SV: 'dummy' });
      let outBuf = doc.getZip().generate({ type: 'nodebuffer' });
      outBuf = injectRenderedSignatureCaptions(outBuf, fields);
      const { value: text } = await mammoth.extractRawText({ buffer: outBuf });
      return text;
    };

    const profile = {
      fullName: 'Lê Vĩ Khang',
      maSV: '2100885',
      nganh: 'Khoa học máy tính',
      khoaHoc: 'K22',
      loaiHinhDaoTao: 'Chính quy',
      dienDaoTao: 'Đại học chính quy',
    };

    const text1 = await renderDocx(
      pl1Path,
      { tenDon: 'Vay vốn STEM Phụ lục 1' },
      profile,
      {
        HO_TEN: 'Lê Vĩ Khang',
        MSSV: '2100885',
        NGAY_SINH: '15/05/2004',
        GIOI_TINH: 'Nam',
        CCCD: '092204001234',
        NGAY_CAP_CCCD: '20/06/2021',
        NOI_CAP_CCCD: 'Cục CSQLHC về TTXH',
        LOAI_HINH_DAO_TAO: 'Đại học chính quy',
        THOI_GIAN_NHAP_HOC: '09/2022',
        THOI_GIAN_TOT_NGHIEP: '01/2027',
        SO_THANG_HOC: '52',
        DIEM_TB_NAM_TRUOC: '8.5',
        XEP_LOAI_NAM_TRUOC: 'Giỏi',
        HOC_PHI_THANG: '1.800.000',
        HO_TRO_TAI_CHINH: '200.000',
        HOC_BONG: 'không có',
        MIEN_GIAM_KHAC: 'không có',
        NGAY_LAM_DON: '12',
        THANG_LAM_DON: '12',
        NAM_LAM_DON: '2026',
        TEN_NGUOI_KY: '',
      },
    );

    expect(text1).not.toMatch(/\{[^}]+\}/);
    expect(text1).toContain('☑ Máy tính và công nghệ thông tin');
    expect(text1).toContain('7480101 (Khoa học máy tính)');
    expect(text1).toContain('1.600.000 đồng/tháng');
    // Unfilled fields & non-applicable Year-1 section should be left blank (no "/")
    expect(text1).not.toContain('Đơn vị công tác (nếu có): /');
    expect(text1).not.toContain('Lớp 10: /');
    expect(text1).not.toContain('Số tiền học bổng (nếu có): /');
    // Name under NGƯỜI HỌC should appear once (not duplicated by TEN_KY_SV)
    expect((text1.match(/Lê Vĩ Khang/g) || []).length).toBe(1);

    const text2 = await renderDocx(
      pl2Path,
      { tenDon: 'Vay vốn STEM Phụ lục 2 - Hằng năm' },
      profile,
      {
        HO_TEN: 'Lê Vĩ Khang',
        MSSV: '2100885',
        NGAY_SINH: '15/05/2004',
        GIOI_TINH: 'Nam',
        CCCD: '092204001234',
        NGAY_CAP_CCCD: '20/06/2021',
        NOI_CAP_CCCD: 'Cục CSQLHC về TTXH',
        DOI_NGANH: 'khong',
        SO_THANG_DA_HOC: '36',
        SO_THANG_BAO_LUU: '',
        HOC_PHI_THANG: '1.800.000',
        HO_TRO_TAI_CHINH: '',
        HOC_BONG: '',
        MIEN_GIAM_KHAC: '',
        NGAY_LAM_DON: '12',
        THANG_LAM_DON: '12',
        NAM_LAM_DON: '2026',
        TEN_NGUOI_KY: '',
      },
    );

    expect(text2).not.toMatch(/\{[^}]+\}/);
    expect(text2).toContain('☐ Có');
    expect(text2).toContain('☑ Không');
    expect(text2).not.toContain('Ngành: /');
    expect(text2).not.toContain('Mã ngành: /');
    expect(text2).toContain('1.800.000 đồng/tháng');
  });

  test('enforces mandatory THPT evidence for Year-1 and respects dynamic annual tuition config', () => {
    expect(isStemEvidenceRequired({ kind: 'stem_first', studyYearNumber: 1 })).toBe(true);
    expect(isStemEvidenceRequired({ kind: 'stem_first', studyYearNumber: 2 })).toBe(false);
    expect(isStemEvidenceRequired({ kind: 'stem_annual', studyYearNumber: 2 })).toBe(false);

    const derived = applyStemDerivedFields(
      {
        STEM_Y1_CONDITION: 'thpt_rank',
        XEP_LOAI_LOP_10: 'Khá',
        XEP_LOAI_LOP_11: 'Giỏi',
        XEP_LOAI_LOP_12: 'Khá',
        DIEM_TOAN_12: '8.5',
        HOC_PHI_THANG: '1.500.000',
        HO_TRO_TAI_CHINH: '200.000',
        HOC_BONG: '300.000',
        MIEN_GIAM_KHAC: '100.000',
      },
      {
        loaiDon: { tenDon: 'Vay vốn STEM Phụ lục 1' },
        studentProfile: { fullName: 'Test SV', nganh: 'Công nghệ thông tin', khoaHoc: 'K26' },
        stemConfig: { defaultTuitionPerMonth: 2_200_000, allowStudentEditTuition: false },
      },
    );
    expect(derived.HOC_PHI_THANG).toBe('2.200.000');
    // 2.200.000 - (200.000 + 300.000 + 100.000) = 1.600.000
    expect(derived.HOC_PHI_CON_LAI).toBe('1.600.000');
    expect(derived.HO_TRO_TAI_CHINH).toBe('200.000');
    expect(derived.HOC_BONG).toBe('300.000');
    expect(derived.MIEN_GIAM_KHAC).toBe('100.000');
    expect(derived.DON_VI_CONG_TAC).toBe('');
    // Unselected a2 branch (scores) & b branch must be left blank ("")
    expect(derived.DIEM_TOAN_12).toBe('');
    expect(derived.DIEM_TB_NAM_TRUOC).toBe('');
    expect(derived.XEP_LOAI_LOP_10).toBe('Khá');

    const derivedScores = applyStemDerivedFields(
      {
        STEM_Y1_CONDITION: 'grade12_scores',
        XEP_LOAI_LOP_10: 'Khá',
        DIEM_TOAN_12: '8.5',
        DIEM_LY_12: '8.0',
        DIEM_HOA_12: '8.2',
        DIEM_SINH_12: '8.0',
      },
      {
        loaiDon: { tenDon: 'Vay vốn STEM Phụ lục 1' },
        studentProfile: { fullName: 'Test SV', nganh: 'Công nghệ thông tin', khoaHoc: 'K26' },
      },
    );
    expect(derivedScores.XEP_LOAI_LOP_10).toBe('');
    expect(derivedScores.HOC_BONG).toBe('');
    expect(derivedScores.DIEM_TOAN_12).toBe('8.5');
  });
});
