/**
 * Sinh 3 file mẫu Word cho hệ thống bằng cách GIỮ NGUYÊN 100% định dạng gốc từ template đầu vào
 * (chỉ thay đúng phần dữ liệu mẫu / dấu chấm bằng {PLACEHOLDER}, không đập đi xây lại bố cục):
 *  1. template/NVQS.docx                                                    → uploads/word-templates/NVQS_CTUT_2026.docx
 *  2. template/NVQS_Trehan.doc (convert .docx giữ nguyên gốc)              → uploads/word-templates/NVQS_Trehan_CTUT_2026.docx
 *  3. template/Mau_giay_xac_nhan_tinh_trang_hoc_tap_QD50_2026 ... .docx    → uploads/word-templates/QD50_Xac_nhan_tinh_trang_hoc_tap_2026.docx
 */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const beDir = path.resolve('e:/Le Vi Khang 2026/CÔNG VIỆC/KÝ SỐ CTCT QLSV/source/hotrothutuchanhchinh-be');
const rootDir = path.resolve('e:/Le Vi Khang 2026/CÔNG VIỆC/KÝ SỐ CTCT QLSV/source');
const scratchDir = 'C:/Users/ASUS/.gemini/antigravity/brain/ec84603d-0b41-4c6c-8d6e-49fa645b415e/scratch';
const outDir = path.join(beDir, 'uploads', 'word-templates');

const requireFromBe = createRequire(path.join(beDir, 'package.json'));
const PizZip = requireFromBe('pizzip');
const Docxtemplater = requireFromBe('docxtemplater');
const mammoth = requireFromBe('mammoth');

const escapeXml = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const extractPlainText = (pXml) =>
  [...pXml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join('');

/**
 * Thay nội dung runs trong 1 đoạn <w:p> nhưng GIỮ NGUYÊN <w:pPr> gốc và <w:rPr> gốc của đoạn đó.
 */
const rebuildParagraphInPlace = (pXml, segments, { stripDotTabs = false } = {}) => {
  const openTagMatch = pXml.match(/^<w:p\b[^>]*>/);
  const openTag = openTagMatch ? openTagMatch[0] : '<w:p>';
  const pPrMatch = pXml.match(/<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>/);
  let pPr = pPrMatch ? pPrMatch[0] : '';

  if (stripDotTabs && pPr) {
    pPr = pPr.replace(/<w:tabs>[\s\S]*?<\/w:tabs>/g, '');
  }

  // Lấy <w:rPr> chuẩn từ run chứa text đầu tiên trong đoạn gốc (giữ nguyên font, size, lang...)
  const allRuns = [...pXml.matchAll(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g)].map((m) => m[0]);
  const textRun = allRuns.find((r) => /<w:t\b/.test(r)) || allRuns[0] || '';
  const rPrMatch = textRun.match(/<w:rPr>[\s\S]*?<\/w:rPr>/);
  const baseRPr = (rPrMatch && rPrMatch[0]) || '<w:rPr><w:sz w:val="27"/><w:szCs w:val="27"/></w:rPr>';

  const makeRPr = (seg) => {
    let rPr = baseRPr;
    if (seg.bold === true) {
      if (!/<w:b\b/.test(rPr)) rPr = rPr.replace('</w:rPr>', '<w:b/><w:bCs/></w:rPr>');
    } else if (seg.bold === false) {
      rPr = rPr.replace(/<w:b\b[^>]*\/>/g, '').replace(/<w:bCs\b[^>]*\/>/g, '');
    }
    if (seg.italic === true) {
      if (!/<w:i\b/.test(rPr)) rPr = rPr.replace('</w:rPr>', '<w:i/><w:iCs/></w:rPr>');
    } else if (seg.italic === false) {
      rPr = rPr.replace(/<w:i\b[^>]*\/>/g, '').replace(/<w:iCs\b[^>]*\/>/g, '');
    }
    return rPr;
  };

  const runsXml = segments
    .map((seg) => {
      if (seg.tab) {
        return `<w:r>${makeRPr(seg)}<w:tab/></w:r>`;
      }
      return `<w:r>${makeRPr(seg)}<w:t xml:space="preserve">${escapeXml(seg.text)}</w:t></w:r>`;
    })
    .join('');

  return `${openTag}${pPr}${runsXml}</w:p>`;
};

/** Gắn bookmark vô hình để docxPdfNormalize.js giữ nguyên 100% bố cục gốc, không chạy regex cũ */
const PRESERVE_BOOKMARK =
  '<w:bookmarkStart w:id="99901" w:name="CTUT_PRESERVE_ORIGINAL"/><w:bookmarkEnd w:id="99901"/>';

const transformOriginalDocx = (srcPath, dstPath, paragraphTransformFn, { clearHardcodedHeader = false } = {}) => {
  const zip = new PizZip(fs.readFileSync(srcPath));

  if (clearHardcodedHeader) {
    for (const name of Object.keys(zip.files)) {
      if (/^word\/header\d*\.xml$/i.test(name)) {
        const hdr = zip.file(name).asText();
        if (/XNSV|NVQSTH|Số:/i.test(hdr)) {
          zip.file(
            name,
            hdr.replace(
              /(<w:hdr\b[^>]*>)[\s\S]*(<\/w:hdr>)/i,
              '$1<w:p><w:pPr><w:pStyle w:val="Header"/></w:pPr></w:p>$2',
            ),
          );
        }
      }
    }
  }

  let xml = zip.file('word/document.xml').asText();
  let index = 0;
  xml = xml.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (pXml) => {
    const idx = index++;
    const plain = extractPlainText(pXml);
    const replaced = paragraphTransformFn(pXml, plain, idx);
    return replaced ?? pXml;
  });

  if (!xml.includes('CTUT_PRESERVE_ORIGINAL')) {
    xml = xml.replace(/<w:sectPr\b/, `${PRESERVE_BOOKMARK}<w:sectPr`);
  }

  zip.file('word/document.xml', xml);
  const outBuf = zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
  fs.mkdirSync(path.dirname(dstPath), { recursive: true });
  fs.writeFileSync(dstPath, outBuf);
  return outBuf;
};

// ─────────────────────────────────────────────────────────────────────────────
// 1. template/NVQS.docx → uploads/word-templates/NVQS_CTUT_2026.docx
// ─────────────────────────────────────────────────────────────────────────────
const nvqsBuf = transformOriginalDocx(
  path.join(rootDir, 'template', 'NVQS.docx'),
  path.join(outDir, 'NVQS_CTUT_2026.docx'),
  (pXml, plain) => {
    const t = plain.trim();
    if (t.startsWith('Sinh viên:')) {
      return rebuildParagraphInPlace(pXml, [
        { text: 'Sinh viên: ', bold: false },
        { text: '{HO_TEN}', bold: true },
      ]);
    }
    if (t.startsWith('Ngày, tháng, năm sinh:')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Ngày, tháng, năm sinh: {NGAY_SINH}', bold: false }]);
    }
    if (t.startsWith('Số CMND')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Số CMND (Số thẻ căn cước): {CCCD}', bold: false }]);
    }
    if (t.startsWith('Hiện là sinh viên')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Hiện là sinh viên {KHOA}', bold: false }]);
    }
    if (t.startsWith('Ngành đào tạo:')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Ngành đào tạo: {NGANH}', bold: false }]);
    }
    if (t.startsWith('Mã số sinh viên:')) {
      return rebuildParagraphInPlace(pXml, [
        { text: 'Mã số sinh viên: {MSSV}', bold: false },
        { tab: true },
        { tab: true },
        { text: 'Khóa: {KHOA_HOC}', bold: false },
      ]);
    }
    if (t.startsWith('Lớp:')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Lớp: {LOP}', bold: false }]);
    }
    if (t.startsWith('Loại hình đào tạo:')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Loại hình đào tạo: {LOAI_HINH_DAO_TAO}', bold: false }]);
    }
    if (t.startsWith('Thời gian đào tạo:')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Thời gian đào tạo: {THOI_GIAN_DAO_TAO}', bold: false }]);
    }
    if (t.startsWith('Trình độ đào tạo:')) {
      return rebuildParagraphInPlace(pXml, [
        { text: 'Trình độ đào tạo: Đại học', bold: false },
        { tab: true },
        { tab: true },
        { tab: true },
        { text: 'Năm học: {NAM_HOC}', bold: false },
      ]);
    }
    if (t.startsWith('Thời gian nhập học:')) {
      return rebuildParagraphInPlace(pXml, [
        { text: 'Thời gian nhập học: {THOI_GIAN_NHAP_HOC}', bold: false },
        { tab: true },
        { tab: true },
        { text: 'Dự kiến thời gian tốt nghiệp: {THOI_GIAN_TOT_NGHIEP}', bold: false },
      ]);
    }
    if (t.includes('Cần Thơ, ngày')) {
      return rebuildParagraphInPlace(pXml, [
        { tab: true },
        { tab: true },
        { text: 'Cần Thơ, ngày {NGAY_LAM_DON} tháng {THANG_LAM_DON} năm {NAM_LAM_DON}', italic: true, bold: false },
      ]);
    }
    if (t === 'Nguyễn Thị Yên Chi') {
      return rebuildParagraphInPlace(pXml, [
        { tab: true },
        { tab: true },
        { text: '{TEN_NGUOI_KY}', bold: true, italic: false },
      ]);
    }
    return null;
  },
  { clearHardcodedHeader: true },
);

// ─────────────────────────────────────────────────────────────────────────────
// 2. template/NVQS_Trehan.doc (converted) → uploads/word-templates/NVQS_Trehan_CTUT_2026.docx
// ─────────────────────────────────────────────────────────────────────────────
const nvqsTrehanBuf = transformOriginalDocx(
  path.join(scratchDir, 'NVQS_Trehan_converted.docx'),
  path.join(outDir, 'NVQS_Trehan_CTUT_2026.docx'),
  (pXml, plain) => {
    const t = plain.trim();
    if (t.startsWith('Sinh viên:')) {
      return rebuildParagraphInPlace(pXml, [
        { text: 'Sinh viên: ', bold: false },
        { text: '{HO_TEN}', bold: true },
      ]);
    }
    if (t.startsWith('Ngày, tháng, năm sinh:')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Ngày, tháng, năm sinh: {NGAY_SINH}', bold: false }]);
    }
    if (t.startsWith('Số CMND/CCCD:')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Số CMND/CCCD: {CCCD}', bold: false }]);
    }
    if (t.startsWith('Ngành học:')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Ngành học: {NGANH}', bold: false }]);
    }
    if (t.startsWith('Mã số sinh viên:')) {
      return rebuildParagraphInPlace(pXml, [
        { text: 'Mã số sinh viên: {MSSV}', bold: false },
        { tab: true },
        { tab: true },
        { text: 'Khóa: {KHOA_HOC}', bold: false },
      ]);
    }
    if (t.startsWith('Loại hình đào tạo:')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Loại hình đào tạo: {LOAI_HINH_DAO_TAO}', bold: false }]);
    }
    if (t.startsWith('Trình độ đào tạo:')) {
      return rebuildParagraphInPlace(pXml, [
        { text: 'Trình độ đào tạo: Đại học', bold: false },
        { tab: true },
        { tab: true },
        { tab: true },
        { text: 'Năm học: {NAM_HOC}', bold: false },
      ]);
    }
    if (t.startsWith('Tháng, năm nhập học:')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Tháng, năm nhập học: {THOI_GIAN_NHAP_HOC}', bold: false }]);
    }
    if (t.startsWith('Hiện tại')) {
      return rebuildParagraphInPlace(pXml, [
        { text: 'Hiện tại ', bold: false },
        { text: '{HO_TEN}', bold: true },
        {
          text: ' là sinh viên lớp {LOP} đang học bổ sung các học phần tích lũy để đủ điều kiện xét tốt nghiệp.',
          bold: false,
        },
      ]);
    }
    if (t.includes('Cần Thơ, ngày')) {
      return rebuildParagraphInPlace(pXml, [
        { text: 'Cần Thơ, ngày {NGAY_LAM_DON} tháng {THANG_LAM_DON} năm {NAM_LAM_DON}', italic: true, bold: false },
      ]);
    }
    if (t === 'Nguyễn Thị Yên Chi') {
      return rebuildParagraphInPlace(pXml, [{ text: '{TEN_NGUOI_KY}', bold: true, italic: false }]);
    }
    return null;
  },
  { clearHardcodedHeader: true },
);

// ─────────────────────────────────────────────────────────────────────────────
// 3. template/Mau_giay_xac_nhan_tinh_trang_hoc_tap_QD50_2026...docx
//    → uploads/word-templates/QD50_Xac_nhan_tinh_trang_hoc_tap_2026.docx
// ─────────────────────────────────────────────────────────────────────────────
const qd50Src = path.join(
  rootDir,
  'template',
  'Mau_giay_xac_nhan_tinh_trang_hoc_tap_QD50_2026 _ Hiệu lực từ 01.01.2027.docx',
);

const qd50Buf = transformOriginalDocx(
  qd50Src,
  path.join(outDir, 'QD50_Xac_nhan_tinh_trang_hoc_tap_2026.docx'),
  (pXml, plain) => {
    const t = plain.trim();
    if (t.startsWith('Họ và tên học sinh/sinh viên')) {
      return rebuildParagraphInPlace(
        pXml,
        [
          { text: 'Họ và tên học sinh/sinh viên (HSSV): ', bold: false },
          { text: '{HO_TEN}', bold: true },
        ],
        { stripDotTabs: true },
      );
    }
    if (t.startsWith('Ngày sinh:')) {
      return rebuildParagraphInPlace(
        pXml,
        [{ text: 'Ngày sinh: {NGAY_SINH}        Giới tính:   {TICK_NAM} Nam      {TICK_NU} Nữ', bold: false }],
        { stripDotTabs: true },
      );
    }
    if (t.startsWith('CC/CCCD số:')) {
      return rebuildParagraphInPlace(
        pXml,
        [{ text: 'CC/CCCD số: {CCCD}        Ngày cấp: {NGAY_CAP_CCCD}', bold: false }],
        { stripDotTabs: true },
      );
    }
    if (t.startsWith('Nơi cấp:')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Nơi cấp: {NOI_CAP_CCCD}', bold: false }], {
        stripDotTabs: true,
      });
    }
    if (t.startsWith('Mã trường theo học:')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Mã trường theo học: KCC', bold: false }], {
        stripDotTabs: true,
      });
    }
    if (t.startsWith('Tên trường:')) {
      return rebuildParagraphInPlace(
        pXml,
        [{ text: 'Tên trường: Trường Đại học Kỹ thuật - Công nghệ Cần Thơ', bold: false }],
        { stripDotTabs: true },
      );
    }
    if (t.startsWith('Ngành học:')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Ngành học: {NGANH}', bold: false }], {
        stripDotTabs: true,
      });
    }
    if (t.startsWith('Hệ đào tạo:')) {
      return rebuildParagraphInPlace(
        pXml,
        [{ text: 'Hệ đào tạo: {HE_DAO_TAO}        Khóa: {KHOA_HOC}', bold: false }],
        { stripDotTabs: true },
      );
    }
    if (t.startsWith('Loại hình đào tạo:')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Loại hình đào tạo: {LOAI_HINH_DAO_TAO}', bold: false }], {
        stripDotTabs: true,
      });
    }
    if (t.startsWith('Lớp:')) {
      return rebuildParagraphInPlace(
        pXml,
        [{ text: 'Lớp: {LOP}        Mã số HSSV: {MSSV}', bold: false }],
        { stripDotTabs: true },
      );
    }
    if (t.startsWith('Số điện thoại:')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Số điện thoại: {SDT}', bold: false }], {
        stripDotTabs: true,
      });
    }
    if (t.startsWith('Khoa:')) {
      return rebuildParagraphInPlace(pXml, [{ text: 'Khoa: {KHOA}', bold: false }], {
        stripDotTabs: true,
      });
    }
    if (t.startsWith('Thời gian nhập học:')) {
      return rebuildParagraphInPlace(
        pXml,
        [
          {
            text: 'Thời gian nhập học: {THOI_GIAN_NHAP_HOC}   Thời gian ra trường dự kiến (tháng/năm): {THOI_GIAN_TOT_NGHIEP}',
            bold: false,
          },
        ],
        { stripDotTabs: true },
      );
    }
    if (t.startsWith('Thời gian đã học tại trường:')) {
      return rebuildParagraphInPlace(
        pXml,
        [{ text: 'Thời gian đã học tại trường: {SO_THANG_DA_HOC} tháng.', bold: false }],
        { stripDotTabs: true },
      );
    }
    if (t.startsWith('Thời gian được trường cho phép nghỉ học tạm thời')) {
      return rebuildParagraphInPlace(
        pXml,
        [
          {
            text: 'Thời gian được trường cho phép nghỉ học tạm thời và được bảo lưu kết quả học tập: {SO_THANG_BAO_LUU}.',
            bold: false,
          },
        ],
        { stripDotTabs: true },
      );
    }
    if (t.startsWith('- Số tiền học phí phải nộp:')) {
      return rebuildParagraphInPlace(
        pXml,
        [{ text: '- Số tiền học phí phải nộp: {HOC_PHI_THANG} đồng/tháng.', bold: false }],
        { stripDotTabs: true },
      );
    }
    if (t.startsWith('- Tổng học phí HSSV đã nộp')) {
      return rebuildParagraphInPlace(
        pXml,
        [{ text: '- Tổng học phí HSSV đã nộp trong khóa học là: {TONG_HOC_PHI_DA_NOP} đồng.', bold: false }],
        { stripDotTabs: true },
      );
    }
    if (t.startsWith('Trạng thái học tập:')) {
      return rebuildParagraphInPlace(
        pXml,
        [
          {
            text: 'Trạng thái học tập: {TICK_DANG_HOC} Đang theo học   {TICK_BAO_LUU} Nghỉ học tạm thời   {TICK_TRANG_THAI_KHAC} Khác: {TRANG_THAI_KHAC}',
            bold: false,
          },
        ],
        { stripDotTabs: true },
      );
    }
    if (t.includes('Cần Thơ, ngày')) {
      return rebuildParagraphInPlace(
        pXml,
        [{ text: 'Cần Thơ, ngày {NGAY_LAM_DON} tháng {THANG_LAM_DON} năm {NAM_LAM_DON}', italic: true, bold: false }],
        { stripDotTabs: true },
      );
    }
    if (t === '(Ký tên, đóng dấu)') {
      return (
        pXml +
        rebuildParagraphInPlace(pXml, [{ text: '{TEN_NGUOI_KY}', bold: true, italic: false }], {
          stripDotTabs: true,
        })
      );
    }
    return null;
  },
);

// Kiểm chứng Docxtemplater trên cả 3 mẫu
const sampleRender = {
  HO_TEN: 'BẠCH NGỌC CƯỜNG',
  NGAY_SINH: '19/5/2008',
  CCCD: '094208002453',
  NGAY_CAP_CCCD: '4/3/2021',
  NOI_CAP_CCCD: 'Cục cảnh sát quản lý hành chính về trật tự xã hội',
  KHOA: 'Khoa Điện - Điện tử',
  NGANH: 'Công nghệ kỹ thuật điện, điện tử',
  MSSV: 'CNDD26110007',
  KHOA_HOC: '2026',
  LOP: 'Công nghệ kỹ thuật điện, điện tử 2026',
  LOAI_HINH_DAO_TAO: 'Chính quy',
  HE_DAO_TAO: 'Đại học',
  THOI_GIAN_DAO_TAO: '4 năm 4 tháng',
  NAM_HOC: '2026-2027',
  THOI_GIAN_NHAP_HOC: '09/2026',
  THOI_GIAN_TOT_NGHIEP: '01/2031',
  SDT: '0949068911',
  SO_THANG_DA_HOC: '3',
  SO_THANG_BAO_LUU: 'không có',
  HOC_PHI_THANG: '1.800.000',
  TONG_HOC_PHI_DA_NOP: '5.400.000',
  TICK_NAM: '☑',
  TICK_NU: '☐',
  TICK_DANG_HOC: '☑',
  TICK_BAO_LUU: '☐',
  TICK_TRANG_THAI_KHAC: '☐',
  TRANG_THAI_KHAC: '/',
  NGAY_LAM_DON: '15',
  THANG_LAM_DON: '12',
  NAM_LAM_DON: '2026',
  TEN_NGUOI_KY: '',
};

for (const [label, buf] of [
  ['NVQS_CTUT_2026.docx', nvqsBuf],
  ['NVQS_Trehan_CTUT_2026.docx', nvqsTrehanBuf],
  ['QD50_Xac_nhan_tinh_trang_hoc_tap_2026.docx', qd50Buf],
]) {
  const extracted = await mammoth.extractRawText({ buffer: buf });
  const placeholders = [
    ...new Set((extracted.value.match(/\{([^}]+)\}/g) || []).map((x) => x.slice(1, -1).trim())),
  ];
  const doc = new Docxtemplater(new PizZip(buf), { paragraphLoop: true, linebreaks: true });
  doc.render(sampleRender);
  const renderedBuf = doc.getZip().generate({ type: 'nodebuffer' });
  const renderedText = await mammoth.extractRawText({ buffer: renderedBuf });
  const leftovers = renderedText.value.match(/\{[^}]+\}/g) || [];
  console.log(`${label}: ${placeholders.length} placeholders, leftovers=${leftovers.length}`);
}
