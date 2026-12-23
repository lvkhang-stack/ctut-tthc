/**
 * Giấy xác nhận vay vốn — bố cục bảng giống Vayvon.doc gốc + chỉnh NĐ 30.
 *   node scripts/buildVayVonTemplate.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import PizZip from 'pizzip';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const shellPath = path.resolve(
  __dirname,
  '../../client/public/mau-word/Giay_xac_nhan_tam_hoan_NVQS.docx',
);
const outPath = path.resolve(
  __dirname,
  '../../client/public/mau-word/Giay_xac_nhan_vay_von.docx',
);

const mm = (n) => Math.round(n * 56.7);
/** A4 11906 − lề trái 30mm − phải 15mm (NĐ 30) — khớp vùng in PDF. */
const CONTENT_W = 11906 - mm(30) - mm(15);
const scaleCol = (w, from = 9600) => Math.max(400, Math.round((w * CONTENT_W) / from));

const escapeXml = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const fonts =
  '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>';

/** NĐ 30: nội dung 13pt, tên giấy 13–14pt (Linux còn bù thêm khi normalize). */
const BODY_PT = 26;
const TITLE_PT = 28;

const rPr = ({ size = BODY_PT, bold = false, italic = false, underline = false } = {}) =>
  `<w:rPr>${fonts}` +
  (bold ? '<w:b/><w:bCs/>' : '') +
  (italic ? '<w:i/><w:iCs/>' : '') +
  (underline ? '<w:u w:val="single"/>' : '') +
  `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr>`;

const textRun = (text, opts) => {
  const t = escapeXml(text);
  const space = /^\s|\s$/.test(text) ? ' xml:space="preserve"' : '';
  return `<w:r>${rPr(opts)}<w:t${space}>${t}</w:t></w:r>`;
};

const ph = (name, opts) => textRun(`{${name}}`, opts);

const p = (
  runs,
  { align = 'both', before = 0, after = 20, line = 240, firstLine = 0, left = 0 } = {},
) =>
  `<w:p><w:pPr>` +
  `<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>` +
  `<w:ind w:left="${left}" w:right="0" w:firstLine="${firstLine}"/>` +
  `<w:jc w:val="${align}"/>` +
  `</w:pPr>${runs.join('')}</w:p>`;

const emptyP = () => p([], { after: 0, line: 240 });

const cell = (innerXml, width, { span = 1 } = {}) =>
  `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>` +
  (span > 1 ? `<w:gridSpan w:val="${span}"/>` : '') +
  `<w:tcBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/></w:tcBorders>` +
  `</w:tcPr>${innerXml || emptyP()}</w:tc>`;

const row = (cellsXml) => `<w:tr>${cellsXml}</w:tr>`;

const tbl = (gridWidths, rowsXml) => {
  const total = gridWidths.reduce((a, b) => a + b, 0);
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/><w:jc w:val="center"/>` +
    `<w:tblInd w:w="0" w:type="dxa"/><w:tblLayout w:type="fixed"/>` +
    `<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="20" w:type="dxa"/>` +
    `<w:bottom w:w="0" w:type="dxa"/><w:right w:w="20" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${gridWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
    rowsXml +
    `</w:tbl>`
  );
};

/** Bảng thân — đến hết "(Thời gian học tại trường…)". */
const bodyTable = () => {
  // Cột 0 rộng hơn để "Sinh ngày" / "Trình độ" không xuống dòng; cột phải đủ "Khóa"/"MSSV".
  const g = [3600, 1200, 1400, 3400].map((w) => scaleCol(w));
  g[g.length - 1] += CONTENT_W - g.reduce((a, b) => a + b, 0);
  const full = CONTENT_W;
  const halfL = g[0] + g[1]; // span 2
  const halfR = g[2] + g[3]; // span 2
  const wDob = g[0];
  const wGender = g[1] + g[2]; // span 2
  const wMssv = g[3];
  const wCmnd = g[0] + g[1] + g[2]; // span 3
  const wNgayCap = g[3];

  const line = (runs) => p(runs, { after: 0, line: 240 });

  const rows = [
    row(cell(line([textRun('Họ và tên sinh viên: '), ph('HO'), textRun(' '), ph('TEN')]), full, { span: 4 })),
    row(
      cell(line([textRun('Sinh ngày: '), ph('NGAY_SINH')]), wDob) +
        cell(line([textRun('Giới tính: '), ph('GIOI_TINH')]), wGender, { span: 2 }) +
        cell(line([textRun('MSSV: '), ph('MSSV')]), wMssv),
    ),
    row(
      cell(line([textRun('CMND/CCCD số: '), ph('CCCD')]), wCmnd, { span: 3 }) +
        cell(line([textRun('Ngày cấp: '), ph('NGAY_CAP_CCCD')]), wNgayCap),
    ),
    row(cell(line([textRun('Nơi cấp: '), ph('NOI_CAP')]), full, { span: 4 })),
    row(
      cell(
        line([
          textRun(
            'Mã trường theo học (theo mã quy ước trong tuyển sinh đại học cao đẳng): KCC',
          ),
        ]),
        full,
        { span: 4 },
      ),
    ),
    row(
      cell(
        line([textRun('Tên trường: Trường Đại học Kỹ thuật - Công nghệ Cần Thơ')]),
        full,
        { span: 4 },
      ),
    ),
    row(cell(line([textRun('Ngành học: '), ph('NGANH')]), full, { span: 4 })),
    // Khóa canh đúng cột MSSV / Ngày cấp (cột phải wNgayCap / wMssv).
    row(
      cell(line([textRun('Trình độ đào tạo: Đại học')]), wCmnd, { span: 3 }) +
        cell(line([textRun('Khóa: '), ph('KHOA_HOC')]), wNgayCap),
    ),
    // Full width — tránh nửa cột làm "Chính quy"/tên lớp xuống dòng thừa.
    row(cell(line([textRun('Loại hình đào tạo: '), ph('LOAI_HINH_DAO_TAO')]), full, { span: 4 })),
    row(cell(line([textRun('Lớp: '), ph('LOP')]), full, { span: 4 })),
    row(cell(line([textRun('Khoa: '), ph('KHOA')]), full, { span: 4 })),
    row(
      cell(line([textRun('Thời gian nhập học: '), ph('THOI_GIAN_NHAP_HOC')]), halfL, { span: 2 }) +
        cell(line([textRun('Thời gian ra trường: '), ph('THOI_GIAN_TOT_NGHIEP')]), halfR, { span: 2 }),
    ),
    row(
      cell(
        line([
          textRun('(Thời gian học tại trường: '),
          ph('SO_THANG_HOC'),
          textRun(' tháng)'),
        ]),
        full,
        { span: 4 },
      ),
    ),
  ].join('');

  return tbl(g, rows);
};

/**
 * Khối dưới "(Thời gian học…)" — khớp mẫu hệ thống:
 * - Bullet firstLine ≈ "gian"; dòng sau về lề "(".
 * - Thuộc diện/đối tượng: bảng 3 cột pad|nhãn|lựa chọn+tick (tick sát chữ).
 */
const tailTable = () => {
  // Pad ≈ "gian" trong "(Thời gian…" — khớp Vayvon.doc gốc.
  const pad = 900;
  // Đủ chỗ "Thuộc đối tượng:" một dòng; opt sát nhãn.
  const labelW = 3000;
  const optW = CONTENT_W - pad - labelW;
  const full = CONTENT_W;
  const grid = [pad, labelW, optW];

  const line = (runs) => p(runs, { after: 0, line: 240 });
  const bulletPara = (runs) => p(runs, { after: 0, line: 240, left: 0, firstLine: pad });
  const padCell = () => cell(emptyP(), pad);
  const labelCell = (text) => cell(text ? line([textRun(text)]) : emptyP(), labelW);
  const optCell = (opt, tickPh) =>
    cell(line([textRun(`- ${opt}: `), ph(tickPh)]), optW);
  const fullCell = (inner) => cell(inner, full, { span: 3 });

  const rows = [
    row(
      fullCell(
        bulletPara([
          textRun('- Số tiền học phí trung bình hàng tháng: 1.800.000 đồng/tháng.'),
        ]),
      ),
    ),
    row(padCell() + labelCell('Thuộc diện:') + optCell('Không miễn giảm', 'TICK_KHONG_MIEN_GIAM')),
    row(padCell() + labelCell('') + optCell('Giảm học phí', 'TICK_GIAM_HOC_PHI')),
    row(padCell() + labelCell('') + optCell('Miễn học phí', 'TICK_MIEN_HOC_PHI')),
    row(padCell() + labelCell('Thuộc đối tượng:') + optCell('Mồ côi', 'TICK_MO_COI')),
    row(padCell() + labelCell('') + optCell('Không mồ côi', 'TICK_KHONG_MO_COI')),
    row(
      fullCell(
        bulletPara([
          textRun('- Trong thời gian theo học tại trường, sinh viên '),
          ph('HO_TEN_IN_HOA'),
          textRun(
            ' không bị xử phạt hành chính trở lên về các hành vi: cờ bạc, nghiện hút, trộm cắp, buôn lậu.',
          ),
        ]),
      ),
    ),
    row(
      fullCell(
        bulletPara([
          textRun(
            '- Số tài khoản của Nhà trường: 0111000266983, tại Ngân hàng Thương mại Cổ phần Ngoại thương Việt Nam./.',
          ),
        ]),
      ),
    ),
  ].join('');

  return tbl(grid, rows);
};

const signBlock = () => {
  const left = Math.floor(CONTENT_W / 2);
  const right = CONTENT_W - left;
  const sz = BODY_PT;
  return tbl(
    [left, right],
    row(
      cell(emptyP(), left) +
        cell(
          p(
            [
              textRun('Cần Thơ, ngày ', { size: sz, italic: true }),
              ph('NGAY_LAM_DON', { size: sz, italic: true }),
              textRun(' tháng ', { size: sz, italic: true }),
              ph('THANG_LAM_DON', { size: sz, italic: true }),
              textRun(' năm ', { size: sz, italic: true }),
              ph('NAM_LAM_DON', { size: sz, italic: true }),
            ],
            { align: 'center', after: 48, line: 240 },
          ) +
            p([textRun('KT. HIỆU TRƯỞNG', { size: sz, bold: true })], {
              align: 'center',
              after: 12,
              line: 240,
            }) +
            p([textRun('PHÓ HIỆU TRƯỞNG', { size: sz, bold: true })], {
              align: 'center',
              after: 160,
              line: 240,
            }) +
            p([ph('TEN_NGUOI_KY', { size: sz, bold: true })], {
              align: 'center',
              after: 0,
              line: 240,
            }),
          right,
        ),
    ),
  );
};

if (!fs.existsSync(shellPath)) {
  console.error('MISSING_SHELL', shellPath);
  process.exit(1);
}

const zip = new PizZip(fs.readFileSync(shellPath));
let xml = zip.file('word/document.xml').asText();
const bodyMatch = xml.match(/<w:body\b[^>]*>/);
const sectMatch = xml.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/);
if (!bodyMatch || !sectMatch) {
  console.error('Cannot find body/sectPr');
  process.exit(1);
}

// Quốc hiệu / tiêu ngữ: lấy nguyên bảng letterhead từ mẫu tạm hoãn NVQS.
const shellBody = xml.slice(
  bodyMatch.index + bodyMatch[0].length,
  sectMatch.index,
);
const letterheadMatch = shellBody.match(/<w:tbl\b[\s\S]*?<\/w:tbl>/);
if (!letterheadMatch) {
  console.error('MISSING_NVQS_LETTERHEAD');
  process.exit(1);
}
const letterheadTableXml = letterheadMatch[0];

const body =
  letterheadTableXml +
  p([textRun('GIẤY XÁC NHẬN', { size: TITLE_PT, bold: true })], {
    align: 'center',
    before: 16,
    after: 16,
    line: 240,
  }) +
  bodyTable() +
  tailTable() +
  signBlock();

const sectPr = sectMatch[0].replace(
  /<w:pgMar\b[^>]*\/>/,
  `<w:pgMar w:top="${mm(20)}" w:right="${mm(15)}" w:bottom="${mm(20)}" w:left="${mm(30)}" w:header="${mm(10)}" w:footer="${mm(10)}" w:gutter="0"/>`,
);

xml =
  xml.slice(0, bodyMatch.index + bodyMatch[0].length) +
  body +
  sectPr +
  '</w:body></w:document>';

zip.file('word/document.xml', xml);

// Shell NVQS còn header "Số: …/XNSV" — xóa hết header/footer số văn bản.
for (const name of Object.keys(zip.files)) {
  if (!/^word\/header\d+\.xml$/i.test(name)) continue;
  const hdr = zip.file(name)?.asText();
  if (!hdr) continue;
  zip.file(
    name,
    hdr.replace(
      /(<w:hdr\b[^>]*>)[\s\S]*(<\/w:hdr>)/i,
      '$1<w:p><w:pPr><w:pStyle w:val="Header"/></w:pPr></w:p>$2',
    ),
  );
}

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, zip.generate({ type: 'nodebuffer' }));
console.log('CONTENT_W', CONTENT_W);
console.log('PLACEHOLDERS', [...new Set([...body.matchAll(/\{([A-Z0-9_]+)\}/g)].map((m) => m[1]))].join(', '));
console.log('WROTE', outPath);
