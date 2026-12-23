import fs from 'fs/promises';
import QRCode from 'qrcode';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

const UNICODE_FONT_CANDIDATES = [
  'C:\\Windows\\Fonts\\arial.ttf',
  'C:\\Windows\\Fonts\\tahoma.ttf',
  'C:\\Windows\\Fonts\\times.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf',
  '/System/Library/Fonts/Supplemental/Arial.ttf',
];

const BOLD_FONT_CANDIDATES = [
  'C:\\Windows\\Fonts\\arialbd.ttf',
  'C:\\Windows\\Fonts\\tahomabd.ttf',
  'C:\\Windows\\Fonts\\timesbd.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf',
  '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
];

/** Vị trí mặc định khung Số văn bản + Mã QR: góc dưới bên trái trang cuối (tránh đè chữ ký bên phải) */
export const DEFAULT_VERIFY_BADGE_PLACEMENT = {
  page: 1,
  xRatio: 0.045,
  yRatio: 0.892,
  widthRatio: 0.37,
  heightRatio: 0.088,
};

const toAsciiFallback = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/–/g, '-');

const embedFontFromCandidates = async (pdfDoc, candidates) => {
  for (const fontPath of candidates) {
    try {
      const bytes = await fs.readFile(fontPath);
      return pdfDoc.embedFont(bytes, { subset: true });
    } catch {
      // try next candidate
    }
  }
  return null;
};

const formatVnDate = (value = new Date()) => {
  const d = value instanceof Date ? value : new Date(value);
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  const vn = new Date(safe.getTime() + 7 * 60 * 60 * 1000);
  const dd = String(vn.getUTCDate()).padStart(2, '0');
  const mm = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = vn.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
};

const drawBadgeOnPage = async ({
  pdfDoc,
  page,
  x,
  y,
  width,
  height,
  documentNumber,
  verifyUrl,
  issuedAt,
}) => {
  let font;
  let boldFont;
  let useAscii = false;
  try {
    pdfDoc.registerFontkit(fontkit);
    font =
      (await embedFontFromCandidates(pdfDoc, UNICODE_FONT_CANDIDATES)) ||
      (await pdfDoc.embedFont(StandardFonts.Helvetica));
    boldFont =
      (await embedFontFromCandidates(pdfDoc, BOLD_FONT_CANDIDATES)) ||
      (await pdfDoc.embedFont(StandardFonts.HelveticaBold));
  } catch {
    font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    useAscii = true;
  }

  const qrPngBytes = await QRCode.toBuffer(String(verifyUrl || documentNumber || 'CTUT'), {
    type: 'png',
    width: 240,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#0f172a', light: '#ffffff' },
  });
  const qrImage = await pdfDoc.embedPng(qrPngBytes);

  // Nền trắng đục + viền mảnh trang nhã
  page.drawRectangle({
    x,
    y,
    width,
    height,
    color: rgb(1, 1, 1),
    borderColor: rgb(0.75, 0.81, 0.89),
    borderWidth: 0.75,
  });

  const pad = Math.max(4, Math.min(height * 0.09, 6));
  const qrSize = Math.max(24, height - pad * 2);
  page.drawImage(qrImage, {
    x: x + pad,
    y: y + (height - qrSize) / 2,
    width: qrSize,
    height: qrSize,
  });

  const textX = x + pad + qrSize + 6;
  const maxTextW = Math.max(40, width - (textX - x) - pad);

  const safeDraw = (text, opts, isBold = false) => {
    const val = useAscii ? toAsciiFallback(text) : String(text || '');
    const chosen = isBold ? boldFont : font;
    let size = opts.size;
    try {
      while (size > 5.8 && chosen.widthOfTextAtSize(val, size) > maxTextW) {
        size -= 0.4;
      }
      page.drawText(val, { ...opts, size, font: chosen });
    } catch {
      const ascii = toAsciiFallback(val);
      page.drawText(ascii, { ...opts, size, font: chosen });
    }
  };

  const topY = y + height - pad;
  safeDraw(
    `Số: ${documentNumber || '—'}`,
    { x: textX, y: topY - 11, size: 8.6, color: rgb(0.06, 0.21, 0.45) },
    true,
  );
  safeDraw(
    `Ngày cấp: ${formatVnDate(issuedAt)}`,
    { x: textX, y: topY - 23, size: 7.4, color: rgb(0.2, 0.25, 0.33) },
    false,
  );
  safeDraw(
    'Quét mã QR để xem bản ký số gốc',
    { x: textX, y: topY - 35, size: 6.8, color: rgb(0.32, 0.39, 0.49) },
    false,
  );
  safeDraw(
    'CTUT — Ký số điện tử hợp pháp',
    { x: textX, y: y + pad + 2, size: 6.5, color: rgb(0.09, 0.46, 0.26) },
    true,
  );
};

/**
 * Vẽ trực tiếp khung Số văn bản + Mã QR lên trang đích của PDFDocument (dùng khi chưa có chữ ký PAdES trước đó).
 */
export const stampVerifyBadgeOnPdfDoc = async (
  pdfDoc,
  { documentNumber, verifyUrl, issuedAt, placement = null } = {},
) => {
  if (!documentNumber && !verifyUrl) return null;
  const pages = pdfDoc.getPages();
  if (!pages.length) return null;

  const targetPageIndex = placement?.page
    ? Math.min(Math.max(Number(placement.page) - 1, 0), pages.length - 1)
    : pages.length - 1;
  const page = pages[targetPageIndex];
  const { width: pw, height: ph } = page.getSize();
  const cfg = { ...DEFAULT_VERIFY_BADGE_PLACEMENT, ...(placement || {}), page: targetPageIndex + 1 };

  const boxW = cfg.widthRatio * pw;
  const boxH = cfg.heightRatio * ph;
  const boxX = cfg.xRatio * pw;
  const boxY = ph - cfg.yRatio * ph - boxH;

  await drawBadgeOnPage({
    pdfDoc,
    page,
    x: boxX,
    y: boxY,
    width: boxW,
    height: boxH,
    documentNumber,
    verifyUrl,
    issuedAt,
  });

  return { page: targetPageIndex + 1, x: boxX, y: boxY, width: boxW, height: boxH };
};

/**
 * Tạo mini-PDF 1 trang đúng kích thước khung Số văn bản + Mã QR
 * để nhúng làm Stamp Annotation trong cùng PDF Incremental Update với chữ ký PAdES cuối cùng
 * (bảo toàn 100% chữ ký PAdES của Trưởng phòng đã ký ở bước trước!).
 */
export const buildVerifyBadgeOverlayPdf = async ({
  boxWidth,
  boxHeight,
  documentNumber,
  verifyUrl,
  issuedAt,
}) => {
  const badgeDoc = await PDFDocument.create();
  const w = Math.max(Number(boxWidth) || 210, 120);
  const h = Math.max(Number(boxHeight) || 68, 44);
  const page = badgeDoc.addPage([w, h]);

  await drawBadgeOnPage({
    pdfDoc: badgeDoc,
    page,
    x: 0,
    y: 0,
    width: w,
    height: h,
    documentNumber,
    verifyUrl,
    issuedAt,
  });

  return Buffer.from(await badgeDoc.save({ useObjectStreams: false }));
};
