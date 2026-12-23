import fs from 'fs';
import path from 'path';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import mammoth from 'mammoth';

const STEM_DIR = path.resolve(process.cwd(), '..', 'template', 'vay-von-stem');

const SRC_PL1 = path.join(
  STEM_DIR,
  'Phụ lục 1 - Dành cho người học vay lần đầu - Theo QĐ 29.2025.docx',
);
const SRC_PL2 = path.join(
  STEM_DIR,
  'Phụ lục 2 - Dành cho người học vay từ lần thứ hai trở đi - Theo QĐ 29.2025.docx',
);

const OUT_PL1 = path.join(STEM_DIR, 'Mau_Vay_von_STEM_Phu_luc_1_Lan_dau.docx');
const OUT_PL2 = path.join(STEM_DIR, 'Mau_Vay_von_STEM_Phu_luc_2_Hang_nam.docx');

const escapeXml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const extractParagraphXmls = (docXml) => {
  const results = [];
  const regex = /<w:p\b[\s\S]*?<\/w:p>/g;
  let m;
  while ((m = regex.exec(docXml)) !== null) {
    results.push({ start: m.index, end: m.index + m[0].length, xml: m[0] });
  }
  return results;
};

const getPPr = (pXml) => {
  const m = pXml.match(/<w:pPr\b[\s\S]*?<\/w:pPr>/);
  return m ? m[0] : '';
};

const SYMBOL_FONT_REGEX = /Segoe UI Symbol|Wingdings|Webdings|Cambria Math/i;

const DEFAULT_BODY_RPR =
  '<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:color w:val="000000" w:themeColor="text1"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr>';

const SYMBOL_RPR =
  '<w:rPr><w:rFonts w:ascii="Segoe UI Symbol" w:hAnsi="Segoe UI Symbol" w:cs="Segoe UI Symbol"/><w:color w:val="000000" w:themeColor="text1"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr>';

const getBaseRPr = (pXml) => {
  const runs = pXml.match(/<w:r\b[\s\S]*?<\/w:r>/g) || [];
  for (const r of runs) {
    const m = r.match(/<w:rPr\b[\s\S]*?<\/w:rPr>/);
    if (m && !SYMBOL_FONT_REGEX.test(m[0])) {
      // Strip bold/italic/underline/vertAlign so we apply them explicitly per segment
      return m[0]
        .replace(/<w:b\b[^>]*\/>/g, '')
        .replace(/<w:bCs\b[^>]*\/>/g, '')
        .replace(/<w:i\b[^>]*\/>/g, '')
        .replace(/<w:iCs\b[^>]*\/>/g, '')
        .replace(/<w:u\b[^>]*\/>/g, '')
        .replace(/<w:vertAlign\b[^>]*\/>/g, '');
    }
  }
  return DEFAULT_BODY_RPR;
};

const withRunStyle = (baseRPr, { bold = false, italic = false, superscript = false, symbol = false } = {}) => {
  const sourceRPr = symbol ? SYMBOL_RPR : baseRPr;
  let inject = '';
  if (bold) inject += '<w:b/><w:bCs/>';
  if (italic) inject += '<w:i/><w:iCs/>';
  if (superscript) inject += '<w:vertAlign w:val="superscript"/>';
  if (!inject) return sourceRPr;
  return sourceRPr.replace('</w:rPr>', `${inject}</w:rPr>`);
};

const buildParagraph = (origPXml, spec) => {
  const segments = Array.isArray(spec) ? spec : spec.segments;
  const hangingCheckbox = !Array.isArray(spec) && spec.hangingCheckbox === true;
  let pPr = getPPr(origPXml);
  if (hangingCheckbox) {
    // Giữ nguyên vị trí ô tick (284 + 720 = 1004 twips) và thụt treo thẳng hàng cho dòng thứ 2 khi xuống dòng
    const hangingInd = '<w:ind w:left="1284" w:hanging="280"/>';
    pPr = /<w:ind\b[^>]*\/>/.test(pPr)
      ? pPr.replace(/<w:ind\b[^>]*\/>/, hangingInd)
      : pPr.replace('</w:pPr>', `${hangingInd}</w:pPr>`);
  }
  const baseRPr = getBaseRPr(origPXml);
  const openTagMatch = origPXml.match(/^<w:p\b[^>]*>/);
  const openTag = openTagMatch ? openTagMatch[0] : '<w:p>';

  const runsXml = segments
    .map((seg) => {
      if (seg.tab) {
        const count = seg.tab === true ? 1 : seg.tab;
        return `<w:r>${baseRPr}${'<w:tab/>'.repeat(count)}</w:r>`;
      }
      if (seg.br) {
        const rPr = withRunStyle(baseRPr, seg);
        return `<w:r>${rPr}<w:br/></w:r>`;
      }
      const rPr = withRunStyle(baseRPr, seg);
      return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(seg.t)}</w:t></w:r>`;
    })
    .join('');

  return `${openTag}${pPr}${runsXml}</w:p>`;
};

const patchDocxParagraphs = (srcPath, outPath, replacements) => {
  const zip = new PizZip(fs.readFileSync(srcPath));
  let xml = zip.file('word/document.xml').asText();
  const paras = extractParagraphXmls(xml);

  // Apply replacements from last index to first so offsets stay valid
  const indices = Object.keys(replacements)
    .map(Number)
    .sort((a, b) => b - a);

  for (const idx of indices) {
    const target = paras[idx];
    if (!target) {
      throw new Error(`Paragraph index ${idx} not found in ${path.basename(srcPath)}`);
    }
    const nextP = buildParagraph(target.xml, replacements[idx]);
    xml = xml.slice(0, target.start) + nextP + xml.slice(target.end);
  }

  zip.file('word/document.xml', xml);
  const outBuf = zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
  fs.writeFileSync(outPath, outBuf);
  return outBuf;
};

const buildPhuLuc1 = () =>
  patchDocxParagraphs(SRC_PL1, OUT_PL1, {
    6: [
      { t: 'Họ và tên người học: ' },
      { t: '{HO_TEN_IN_HOA}', bold: true },
    ],
    7: [
      { t: 'Ngày sinh: {NGAY_SINH}' },
      { tab: 3 },
      { t: 'Giới tính: {GIOI_TINH}' },
    ],
    8: [
      { t: 'CCCD số: {CCCD}' },
      { tab: 3 },
      { t: 'Ngày cấp: {NGAY_CAP_CCCD}' },
    ],
    9: [{ t: 'Nơi cấp: {NOI_CAP_CCCD}' }],
    11: [{ t: 'Hệ đào tạo (Đại học, Thạc sĩ, Tiến sĩ): {HE_DAO_TAO}' }],
    13: { hangingCheckbox: true, segments: [{ t: '{TICK_STEM_KHOA_HOC_SU_SONG}', symbol: true }, { t: ' Khoa học sự sống' }] },
    14: { hangingCheckbox: true, segments: [{ t: '{TICK_STEM_KHOA_HOC_TU_NHIEN}', symbol: true }, { t: ' Khoa học tự nhiên' }] },
    15: { hangingCheckbox: true, segments: [{ t: '{TICK_STEM_MAY_TINH_CNTT}', symbol: true }, { t: ' Máy tính và công nghệ thông tin' }] },
    16: { hangingCheckbox: true, segments: [{ t: '{TICK_STEM_CONG_NGHE_KY_THUAT}', symbol: true }, { t: ' Công nghệ kỹ thuật' }] },
    17: { hangingCheckbox: true, segments: [{ t: '{TICK_STEM_KY_THUAT}', symbol: true }, { t: ' Kỹ thuật' }] },
    18: { hangingCheckbox: true, segments: [{ t: '{TICK_STEM_KIEN_TRUC_XAY_DUNG}', symbol: true }, { t: ' Kiến trúc và xây dựng' }] },
    19: { hangingCheckbox: true, segments: [{ t: '{TICK_STEM_SAN_XUAT_CHE_BIEN}', symbol: true }, { t: ' Sản xuất và chế biến' }] },
    20: { hangingCheckbox: true, segments: [{ t: '{TICK_STEM_TOAN_THONG_KE}', symbol: true }, { t: ' Toán và thống kê' }] },
    21: { hangingCheckbox: true, segments: [{ t: '{TICK_STEM_CONG_NGHE_TAI_CHINH}', symbol: true }, { t: ' Công nghệ tài chính' }] },
    22: { hangingCheckbox: true, segments: [{ t: '{TICK_STEM_THEN_CHOT_KHAC}', symbol: true }, { t: ' Các ngành đào tạo công nghệ then chốt khác theo quy định của pháp luật' }] },
    23: [{ t: 'Mã ngành: {MA_NGANH} ({NGANH})' }],
    24: [{ t: 'Loại hình đào tạo: {LOAI_HINH_DAO_TAO}' }],
    25: [
      { t: 'Họ và tên người học: ' },
      { t: '{HO_TEN_IN_HOA}', bold: true },
    ],
    26: [{ t: 'Mã số sinh viên/Mã số học viên: {MSSV}' }],
    27: [
      { t: 'Ngày nhập học (tháng/năm): {THOI_GIAN_NHAP_HOC}' },
      { tab: 2 },
      { t: 'Đang học năm thứ: {NAM_THU}' },
    ],
    28: [{ t: 'Thời gian dự kiến ra trường (tháng/năm): {THOI_GIAN_TOT_NGHIEP}' }],
    29: [{ t: 'Thời gian học tại trường: {SO_THANG_HOC} tháng.' }],
    30: [{ t: 'Đơn vị công tác (nếu có): {DON_VI_CONG_TAC}' }],
    37: [
      { t: 'Lớp 10: {XEP_LOAI_LOP_10}' },
      { tab: 2 },
      { t: 'Lớp 11: {XEP_LOAI_LOP_11}' },
      { tab: 2 },
      { t: 'Lớp 12: {XEP_LOAI_LOP_12}' },
    ],
    39: [
      { t: 'Toán: {DIEM_TOAN_12}     Vật lí: {DIEM_LY_12}     Hóa học: {DIEM_HOA_12}     Sinh học: {DIEM_SINH_12}' },
    ],
    41: [{ t: '- Điểm trung bình các môn của năm học liền kề trước: {DIEM_TB_NAM_TRUOC}' }],
    42: [{ t: '- Xếp loại năm học liền kề trước: {XEP_LOAI_NAM_TRUOC}' }],
    44: [
      { t: '- Số tiền học phí trong thời gian còn lại của khoá học theo quy định: ' },
      { t: '{HOC_PHI_THANG}', bold: true },
      { t: ' đồng/tháng.' },
    ],
    45: [{ t: '- Số tiền hỗ trợ tài chính của nhà trường (nếu có): {HO_TRO_TAI_CHINH} đồng/tháng.' }],
    46: [{ t: '- Số tiền học bổng (nếu có): {HOC_BONG} đồng/tháng.' }],
    47: [{ t: '- Số tiền miễn giảm khác (nếu có): {MIEN_GIAM_KHAC} đồng/tháng.' }],
    48: [
      { t: '- ' },
      { t: 'Số tiền học phí còn phải đóng ', bold: true },
      { t: '(sau khi trừ các khoản học bổng và hỗ trợ tài chính khác của nhà trường): ', italic: true },
      { t: '{HOC_PHI_CON_LAI}', bold: true },
      { t: ' đồng/tháng.' },
    ],
    50: [
      { t: 'Cần Thơ, ngày {NGAY_LAM_DON} tháng {THANG_LAM_DON} năm {NAM_LAM_DON}', italic: true },
      { br: true },
      { t: 'NGƯỜI HỌC', bold: true },
      { br: true, bold: true },
      { t: '(Ký, ghi rõ họ tên)', italic: true },
    ],
    53: [{ t: '{%CHU_KY_SV}' }],
    56: [{ t: '{HO_TEN}', bold: true }],
    58: [
      { t: 'Cần Thơ, ngày {NGAY_LAM_DON} tháng {THANG_LAM_DON} năm {NAM_LAM_DON}', italic: true },
      { br: true },
      { t: 'XÁC NHẬN CỦA CƠ SỞ GIÁO DỤC', bold: true },
    ],
    65: [{ t: '{TEN_NGUOI_KY}', bold: true }],
  });

const buildPhuLuc2 = () =>
  patchDocxParagraphs(SRC_PL2, OUT_PL2, {
    5: [{ t: 'Họ và tên: ' }, { t: '{HO_TEN}', bold: true }],
    6: [{ t: 'Mã số sinh viên: {MSSV}' }],
    7: [
      { t: 'Ngày sinh: {NGAY_SINH}' },
      { tab: 2 },
      { t: 'Giới tính: {GIOI_TINH}' },
    ],
    8: [
      { t: 'CCCD số: {CCCD}' },
      { tab: 2 },
      { t: 'Ngày cấp: {NGAY_CAP_CCCD}' },
    ],
    9: [{ t: 'Nơi cấp: {NOI_CAP_CCCD}' }],
    10: [
      { t: 'Tên cơ sở giáo dục đại học: ' },
      { t: 'Trường Đại học Kỹ thuật - Công nghệ Cần Thơ', bold: true },
    ],
    11: [
      { t: 'Có thay đổi ngành, lĩnh vực đào tạo so với năm trước không? ' },
      { t: '{TICK_DOI_NGANH_CO}', symbol: true },
      { t: ' Có     ' },
      { t: '{TICK_DOI_NGANH_KHONG}', symbol: true },
      { t: ' Không' },
    ],
    12: [
      { t: 'Nếu có, ngành, lĩnh vực đào tạo thay đổi có thuộc một trong các ngành, lĩnh vực đào tạo STEM' },
      { t: '1', superscript: true },
      { t: ' hay không?    ' },
      { t: '{TICK_DOI_NGANH_STEM_CO}', symbol: true },
      { t: ' Có      ' },
      { t: '{TICK_DOI_NGANH_STEM_KHONG}', symbol: true },
      { t: ' Không' },
    ],
    13: [{ t: 'Ngành: {NGANH_THAY_DOI}' }],
    14: [{ t: 'Mã ngành: {MA_NGANH_THAY_DOI}' }],
    15: [
      {
        t: 'Thời gian đã học tại trường: {SO_THANG_DA_HOC} tháng. Thời gian được trường cho phép nghỉ học tạm thời và được bảo lưu kết quả học tập {SO_THANG_BAO_LUU} tháng (nếu có).',
      },
    ],
    16: [{ t: 'Đơn vị công tác (nếu có): {DON_VI_CONG_TAC}' }],
    18: [
      { t: '- Số tiền học phí trong thời gian còn lại của khoá học theo quy định: ' },
      { t: '{HOC_PHI_THANG}', bold: true },
      { t: ' đồng/tháng.' },
    ],
    19: [{ t: '- Số tiền hỗ trợ tài chính của nhà trường: {HO_TRO_TAI_CHINH} đồng/tháng.' }],
    20: [{ t: '- Số tiền học bổng: {HOC_BONG} đồng/tháng.' }],
    21: [{ t: '- Số tiền miễn giảm khác: {MIEN_GIAM_KHAC} đồng/tháng.' }],
    22: [
      { t: '- ' },
      { t: 'Số tiền học phí còn phải đóng ', bold: true },
      { t: '(sau khi trừ các khoản học bổng và hỗ trợ tài chính khác của nhà trường): ', italic: true },
      { t: '{HOC_PHI_CON_LAI}', bold: true },
      { t: ' đồng/tháng.' },
    ],
    24: [
      { t: 'Cần Thơ, ngày {NGAY_LAM_DON} tháng {THANG_LAM_DON} năm {NAM_LAM_DON}', italic: true },
      { br: true },
      { t: 'NGƯỜI HỌC', bold: true },
      { br: true, bold: true },
      { t: '(Ký, ghi rõ họ tên)', italic: true },
    ],
    27: [{ t: '{%CHU_KY_SV}' }],
    30: [{ t: '{HO_TEN}', bold: true }],
    31: [
      { t: 'Cần Thơ, ngày {NGAY_LAM_DON} tháng {THANG_LAM_DON} năm {NAM_LAM_DON}', italic: true },
      { br: true },
      { t: 'XÁC NHẬN CỦA NHÀ TRƯỜNG', bold: true },
    ],
    38: [{ t: '{TEN_NGUOI_KY}', bold: true }],
  });

const verifyTemplate = async (label, buf) => {
  // Ensure Docxtemplater compiles cleanly without any split/malformed tag errors
  const doc = new Docxtemplater(new PizZip(buf), {
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => '',
  });
  doc.compile();
  const raw = await mammoth.extractRawText({ buffer: buf });
  const tags = [...new Set((raw.value.match(/\{([^}]+)\}/g) || []).map((x) => x.slice(1, -1).trim()))];
  console.log(`\n✅ ${label} — compiled OK, ${tags.length} placeholders:`);
  console.log(tags);
};

const run = async () => {
  const b1 = buildPhuLuc1();
  const b2 = buildPhuLuc2();
  await verifyTemplate(path.basename(OUT_PL1), b1);
  await verifyTemplate(path.basename(OUT_PL2), b2);
};

run().catch((err) => {
  console.error('❌ Failed to build STEM templates:', err);
  process.exit(1);
});
