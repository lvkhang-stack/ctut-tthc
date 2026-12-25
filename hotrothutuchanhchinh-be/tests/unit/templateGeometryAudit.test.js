import fs from 'fs';
import path from 'path';
import PizZip from 'pizzip';
import { normalizeDocxForPdfExport } from '../../src/modules/convertFileAndSubmit/docxPdfNormalize.js';

const TEMPLATES_DIR = path.resolve(process.cwd(), 'uploads/word-templates');

const readDocXml = (buf) => new PizZip(buf).file('word/document.xml').asText();

const getContentMetrics = (xml) => {
  const pageW = Number(xml.match(/<w:pgSz\b[^>]*w:w="(\d+)"/)?.[1] || 11906);
  const pgMar = xml.match(/<w:pgMar\b[^>]*\/>/)?.[0] || '';
  const leftM = Number(pgMar.match(/w:left="(\d+)"/)?.[1] || 0);
  const rightM = Number(pgMar.match(/w:right="(\d+)"/)?.[1] || 0);
  const contentTwip = pageW - leftM - rightM;
  return { contentTwip, contentEmu: contentTwip * 635 };
};

describe('Official CTUT Word templates geometry & typography audit', () => {
  const fullWidthFiles = [
    'Mau_Vay_von_STEM_Phu_luc_1_Lan_dau-1797089467533-241dde3b.docx',
    'Mau_Vay_von_STEM_Phu_luc_2_Hang_nam-1797089467763-bef738a3.docx',
    'QD50_Xac_nhan_tinh_trang_hoc_tap_2026.docx',
  ];

  test.each(fullWidthFiles)(
    '%s: gạch dưới tiêu ngữ căn giữa tuyệt đối, hộp Phụ lục không tràn lề phải, chuẩn chính tả CỘNG HÒA',
    (fileName) => {
      const rawBuf = fs.readFileSync(path.join(TEMPLATES_DIR, fileName));
      const normBuf = normalizeDocxForPdfExport(rawBuf);

      for (const buf of [rawBuf, normBuf]) {
        const xml = readDocXml(buf);
        const { contentTwip, contentEmu } = getContentMetrics(xml);

        expect(xml).toContain('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM');
        expect(xml).not.toContain('CỘNG HOÀ');
        expect(xml).not.toMatch(/<w:t\b[^>]*>\s+Độc lập\b/);

        const blocks = xml.match(/<mc:AlternateContent[\s\S]*?<\/mc:AlternateContent>/g) || [];
        let checkedLine = false;
        let checkedBox = false;

        for (const block of blocks) {
          const ext = block.match(/<wp:extent\s+cx="(\d+)"\s+cy="(\d+)"\/>/);
          const posH = block.match(/<wp:positionH\b[^>]*>\s*<wp:posOffset>(-?\d+)<\/wp:posOffset>/);
          if (!ext || !posH) continue;
          const cx = Number(ext[1]);
          const cy = Number(ext[2]);
          const offset = Number(posH[1]);

          if (/prst="line"/.test(block) && cy === 0) {
            checkedLine = true;
            const lineCenter = offset + cx / 2;
            const pageCenter = contentEmu / 2;
            expect(Math.abs(lineCenter - pageCenter)).toBeLessThanOrEqual(2);
          }
          if (/txBox="1"/.test(block)) {
            checkedBox = true;
            expect(offset).toBeGreaterThanOrEqual(0);
            expect(offset + cx).toBeLessThanOrEqual(contentEmu);
          }
        }

        expect(checkedLine).toBe(true);
        expect(checkedBox).toBe(true);

        // Kiểm tra bảng chữ ký (nếu có) không vượt 100% bề rộng vùng in
        const tbls = xml.match(/<w:tbl\b[\s\S]*?<\/w:tbl>/g) || [];
        for (const tbl of tbls) {
          const pctMatch = tbl.match(/<w:tblW\s+w:w="(\d+)"\s+w:type="pct"\/>/);
          if (pctMatch) {
            expect(Number(pctMatch[1])).toBeLessThanOrEqual(5000);
          }
          const cols = [...tbl.matchAll(/<w:gridCol\s+w:w="(\d+)"\/>/g)].map((m) => Number(m[1]));
          if (cols.length) {
            const sum = cols.reduce((a, b) => a + b, 0);
            expect(sum).toBeLessThanOrEqual(contentTwip);
          }
        }
      }
    },
  );

  test('NVQS_CTUT_2026.docx: cả 2 đường gạch dưới nằm đúng đoạn (KỸ THUẬT & Độc lập) và đúng tâm ô bảng', () => {
    const rawBuf = fs.readFileSync(path.join(TEMPLATES_DIR, 'NVQS_CTUT_2026.docx'));
    const normBuf = normalizeDocxForPdfExport(rawBuf);

    for (const buf of [rawBuf, normBuf]) {
      const xml = readDocXml(buf);
      const tcs = xml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || [];
      let checkedConnectors = 0;

      for (const tc of tcs) {
        if (!/prst="line"/.test(tc)) continue;
        const cellTwip = Number(tc.match(/<w:tcW\b[^>]*w:w="(\d+)"/)?.[1] || 0);
        const innerEmu = (cellTwip - 216) * 635;
        const ext = tc.match(/<wp:extent\s+cx="(\d+)"\s+cy="0"\/>/);
        const posH = tc.match(/<wp:positionH\b[^>]*>\s*<wp:posOffset>(-?\d+)<\/wp:posOffset>/);
        expect(ext).toBeTruthy();
        expect(posH).toBeTruthy();
        const cx = Number(ext[1]);
        const offset = Number(posH[1]);
        expect(Math.abs(offset + cx / 2 - innerEmu / 2)).toBeLessThanOrEqual(2);
        checkedConnectors += 1;

        // Đảm bảo đường kẻ nằm đúng paragraph cuối ("KỸ THUẬT" hoặc "Độc lập"), KHÔNG nằm ở "UBND" hay "CỘNG HÒA"
        const ps = tc.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [];
        for (const p of ps) {
          if (!/prst="line"/.test(p)) continue;
          const plain = (p.match(/<w:t[^>]*>[\s\S]*?<\/w:t>/g) || [])
            .map((t) => t.replace(/<[^>]+>/g, ''))
            .join('');
          expect(plain).toMatch(/KỸ THUẬT|Độc lập/i);
          expect(plain).not.toMatch(/UBND|CỘNG HÒA/i);
        }
      }

      expect(checkedConnectors).toBe(2);
    }
  });

  test('NVQS_Trehan_CTUT_2026.docx: không còn khoảng trắng dư đầu dòng KT. HIỆU TRƯỞNG / PHÓ HIỆU TRƯỞNG', () => {
    const rawBuf = fs.readFileSync(path.join(TEMPLATES_DIR, 'NVQS_Trehan_CTUT_2026.docx'));
    const xml = readDocXml(rawBuf);
    expect(xml).not.toContain('KỸ THUẬT  -  CÔNG NGHỆ');
    const ps = xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [];
    for (const p of ps) {
      const text = (p.match(/<w:t[^>]*>[\s\S]*?<\/w:t>/g) || [])
        .map((t) => t.replace(/<[^>]+>/g, ''))
        .join('');
      if (/KT\.\s*HIỆU TRƯỞNG|PHÓ HIỆU TRƯỞNG/i.test(text)) {
        expect(text).toBe(text.trim());
      }
    }
  });
});
