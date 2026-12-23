import crypto from 'crypto';
import { PDFDocument } from 'pdf-lib';
import { SignPdf, Signer } from '@signpdf/signpdf';
import { pdflibAddPlaceholder } from '@signpdf/placeholder-pdf-lib';
import { SUBFILTER_ADOBE_PKCS7_DETACHED } from '@signpdf/utils';
import { ValidationError } from '../../shared/errors/AppError.js';
import {
  buildSignatureAppearancePdf,
  ensurePdfBytes,
  loadSourceBytes,
  normalizePlacement,
  prepareStampedPdfDocument,
  uploadSignedPdf,
} from './pdfStamp.service.js';
import {
  appendIncrementalPadesPlaceholder,
  hasExistingPdfSignature,
} from './incrementalPades.js';
import {
  buildVerifyBadgeOverlayPdf,
  DEFAULT_VERIFY_BADGE_PLACEMENT,
  stampVerifyBadgeOnPdfDoc,
} from './qrStamp.service.js';
import { toPdfEmbeddableCms } from './cmsWrap.js';

/** Chỗ trống hex Contents (byte CMS). 64KB đủ cho CMS + chuỗi chứng thư. */
const CMS_PLACEHOLDER_BYTES = 65536;

/** @deprecated dùng toPdfEmbeddableCms — giữ export để test cũ không gãy. */
export const decodeCmsSignature = (value, signerCertBase64 = '') =>
  toPdfEmbeddableCms({ signatureValue: value, signerCertBase64 });

const resolveWidgetRect = (pdfDoc, placement) => {
  const pages = pdfDoc.getPages();
  if (!pages.length) return { page: null, widgetRect: undefined };

  if (!placement) {
    return { page: pages[pages.length - 1], widgetRect: undefined };
  }

  const pageIndex = Math.min(Math.max((placement.page || 1) - 1, 0), pages.length - 1);
  const page = pages[pageIndex];
  const { width: pw, height: ph } = page.getSize();
  const boxW = placement.widthRatio * pw;
  const boxH = placement.heightRatio * ph;
  const boxLeft = placement.xRatio * pw;
  const boxTop = placement.yRatio * ph;
  const boxBottom = ph - boxTop - boxH;

  return {
    page,
    widgetRect: [boxLeft, boxBottom, boxLeft + boxW, boxBottom + boxH],
  };
};

const buildPadesPlaceholderPdf = async (stampOpts) => {
  const signerName = stampOpts.signerName || 'Signer';
  const reason = stampOpts.reason || 'Phe duyet ho so thu tuc hanh chinh';
  const signedAt = stampOpts.signedAt || new Date();

  const rawSourceBytes = await loadSourceBytes(stampOpts.sourceFileUrl);
  const existingPdfBytes = await ensurePdfBytes(rawSourceBytes, stampOpts.sourceFileUrl);
  const isSubsequentPades = hasExistingPdfSignature(existingPdfBytes);

  let readyPdf;
  let sourceDocumentHash = crypto.createHash('sha256').update(existingPdfBytes).digest('hex');

  if (isSubsequentPades) {
    // Ký số nối tiếp (từ người thứ 2 trở lên): dùng PDF Incremental Update để giữ nguyên 100% bytes cũ,
    // bảo toàn trọn vẹn ByteRange & hiệu lực của các chữ ký PAdES trước đó.
    const existingDoc = await PDFDocument.load(existingPdfBytes, { ignoreEncryption: true });
    const pages = existingDoc.getPages();
    const normPlacement = normalizePlacement(stampOpts.placement);
    const pageIndex = normPlacement
      ? Math.min(Math.max(normPlacement.page - 1, 0), pages.length - 1)
      : pages.length - 1;
    const { width: pw, height: ph } = pages[pageIndex].getSize();
    const effectivePlacement =
      normPlacement ||
      (stampOpts.imageOnly
        ? {
            page: pageIndex + 1,
            xRatio: 0.78,
            yRatio: 0.78,
            widthRatio: 0.14,
            heightRatio: 0.065,
          }
        : {
            page: pageIndex + 1,
            xRatio: 0.55,
            yRatio: 0.72,
            widthRatio: 0.36,
            heightRatio: 0.16,
          });

    const stampPdfBytes = await buildSignatureAppearancePdf({
      boxWidth: effectivePlacement.widthRatio * pw,
      boxHeight: effectivePlacement.heightRatio * ph,
      stampImageUrl: stampOpts.stampImageUrl,
      signerName,
      signedAt,
      boxTitle: stampOpts.boxTitle || '',
      titleLines: stampOpts.titleLines || [],
      imageOnly: Boolean(stampOpts.imageOnly),
    });

    const extraOverlays = [];
    if (stampOpts.verifyBadge?.documentNumber || stampOpts.verifyBadge?.verifyUrl) {
      const badgePageIndex = pages.length - 1;
      const { width: bpw, height: bph } = pages[badgePageIndex].getSize();
      const badgePlacement = {
        ...DEFAULT_VERIFY_BADGE_PLACEMENT,
        ...(stampOpts.verifyBadge.placement || {}),
        page: badgePageIndex + 1,
      };
      const badgePdfBytes = await buildVerifyBadgeOverlayPdf({
        boxWidth: badgePlacement.widthRatio * bpw,
        boxHeight: badgePlacement.heightRatio * bph,
        documentNumber: stampOpts.verifyBadge.documentNumber,
        verifyUrl: stampOpts.verifyBadge.verifyUrl,
        issuedAt: stampOpts.verifyBadge.issuedAt || signedAt,
      });
      extraOverlays.push({
        stampPdfBytes: badgePdfBytes,
        placement: badgePlacement,
      });
    }

    const inc = await appendIncrementalPadesPlaceholder({
      originalPdfBytes: existingPdfBytes,
      stampPdfBytes,
      extraOverlays,
      placement: effectivePlacement,
      signerName,
      reason,
      location: stampOpts.location || 'CTUT',
      contactInfo: stampOpts.contactInfo || '',
      signedAt,
      signatureLength: CMS_PLACEHOLDER_BYTES,
    });
    readyPdf = inc.readyPdf;
  } else if (stampOpts.skipVisualStamp) {
    // Khung hiển thị chữ ký số đã được nhúng chuẩn trong mẫu Word ({%CHU_KY_SV}):
    // chỉ thêm chữ ký mật mã PAdES (adbe.pkcs7.detached) lên PDF sẵn có, không chèn thêm trang xác nhận.
    const pdfDoc = await PDFDocument.load(existingPdfBytes, { ignoreEncryption: true });
    if (stampOpts.verifyBadge?.documentNumber || stampOpts.verifyBadge?.verifyUrl) {
      await stampVerifyBadgeOnPdfDoc(pdfDoc, stampOpts.verifyBadge);
    }
    const { page, widgetRect } = resolveWidgetRect(pdfDoc, normalizePlacement(stampOpts.placement));

    pdflibAddPlaceholder({
      pdfDoc,
      pdfPage: page || undefined,
      reason,
      contactInfo: stampOpts.contactInfo || '',
      name: signerName,
      location: stampOpts.location || 'CTUT',
      signingTime: signedAt,
      signatureLength: CMS_PLACEHOLDER_BYTES,
      subFilter: SUBFILTER_ADOBE_PKCS7_DETACHED,
      widgetRect,
      appName: 'PM_TTHC2',
    });

    readyPdf = Buffer.from(await pdfDoc.save({ useObjectStreams: false }));
  } else {
    const { pdfDoc, sourceDocumentHash: firstHash, placement } = await prepareStampedPdfDocument(stampOpts);
    sourceDocumentHash = firstHash;
    if (stampOpts.verifyBadge?.documentNumber || stampOpts.verifyBadge?.verifyUrl) {
      await stampVerifyBadgeOnPdfDoc(pdfDoc, stampOpts.verifyBadge);
    }
    const { page, widgetRect } = resolveWidgetRect(pdfDoc, placement);

    pdflibAddPlaceholder({
      pdfDoc,
      pdfPage: page || undefined,
      reason,
      contactInfo: stampOpts.contactInfo || '',
      name: signerName,
      location: stampOpts.location || 'CTUT',
      signingTime: signedAt,
      signatureLength: CMS_PLACEHOLDER_BYTES,
      // adbe.pkcs7.detached phù hợp CMS bọc RSA thô từ SmartCA (không CAdES attrs).
      subFilter: SUBFILTER_ADOBE_PKCS7_DETACHED,
      widgetRect,
      appName: 'PM_TTHC2',
    });

    readyPdf = Buffer.from(await pdfDoc.save({ useObjectStreams: false }));
  }

  return { readyPdf, sourceDocumentHash, signerName, signedAt };
};

const HASH_CAPTURED_CODE = '__PADES_HASH_CAPTURED__';

/**
 * Giai đoạn 1 của ký lô (batch): đóng ảnh + chèn placeholder PAdES và trích xuất chính xác
 * mã băm SHA-256 của vùng ByteRange mà `@signpdf/signpdf` sẽ ký (chưa gọi CA).
 */
export const preparePadesBufferForSigning = async (stampOpts) => {
  const { readyPdf, sourceDocumentHash, signerName, signedAt } =
    await buildPadesPlaceholderPdf(stampOpts);

  let hashHex = '';
  class CaptureHashSigner extends Signer {
    async sign(pdfBuffer) {
      hashHex = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
      const sentinel = new Error(HASH_CAPTURED_CODE);
      sentinel.code = HASH_CAPTURED_CODE;
      throw sentinel;
    }
  }

  const signPdf = new SignPdf();
  try {
    // Truyền bản sao buffer để giữ nguyên `readyPdf` chưa bị sửa cho bước finalizePadesWithCms
    await signPdf.sign(Buffer.from(readyPdf), new CaptureHashSigner());
  } catch (err) {
    if (err?.code !== HASH_CAPTURED_CODE) {
      throw err;
    }
  }

  if (!hashHex) {
    throw new ValidationError('Không tính được mã băm ByteRange cho tệp PDF cần ký');
  }

  return {
    readyPdf,
    hashHex,
    sourceDocumentHash,
    signerName,
    signedAt,
  };
};

/**
 * Giai đoạn 2 của ký lô (batch): nhúng chữ ký CMS đã nhận từ VNPT SmartCA vào `readyPdf`
 * và lưu tệp PDF đã ký.
 */
export const finalizePadesWithCms = async ({
  readyPdf,
  sourceDocumentHash,
  expectedHashHex = '',
  signatureValue,
  signerCertBase64 = '',
  caMeta = {},
}) => {
  class PreSignedCmsSigner extends Signer {
    async sign(pdfBuffer) {
      if (expectedHashHex) {
        const actualHashHex = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
        if (actualHashHex !== expectedHashHex) {
          throw new ValidationError('Mã băm ByteRange của PDF không khớp với dữ liệu đã gửi CA');
        }
      }
      return toPdfEmbeddableCms({
        signatureValue,
        signerCertBase64: signerCertBase64 || caMeta.signerCertBase64 || '',
      });
    }
  }

  const signPdf = new SignPdf();
  let signedPdf;
  try {
    signedPdf = await signPdf.sign(Buffer.from(readyPdf), new PreSignedCmsSigner());
  } catch (err) {
    const msg = String(err?.message || err);
    if (msg.includes('exceeds placeholder length')) {
      throw new ValidationError(
        'Chữ ký CMS từ SmartCA vượt kích thước dự phòng trên PDF. Liên hệ kỹ thuật để tăng signatureLength.',
      );
    }
    throw err;
  }

  const fileName = `pades_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.pdf`;
  const signedFileUrl = await uploadSignedPdf(signedPdf, fileName);
  const documentHash = crypto.createHash('sha256').update(signedPdf).digest('hex');

  return {
    signedFileUrl,
    documentHash,
    sourceDocumentHash,
    pdfBytes: signedPdf,
    signatureValue,
    padesEmbedded: true,
    signatureFormat: 'adbe.pkcs7.detached',
    caMeta,
  };
};

/**
 * Đóng ảnh chữ ký → thêm placeholder PAdES → gửi hash ByteRange cho CA → nhúng CMS vào PDF.
 *
 * @param {object} stampOpts — tham số giống prepareStampedPdfDocument (+ reason/contactInfo/location)
 * @param {(hashHex: string) => Promise<{ signatureValue: string, meta?: object, signerCertBase64?: string }>} signHash
 */
export const stampVisualAndEmbedPades = async (stampOpts, signHash) => {
  const { readyPdf, sourceDocumentHash } = await buildPadesPlaceholderPdf(stampOpts);

  let caMeta = {};
  let signatureValueRaw = '';

  class RemoteCmsSigner extends Signer {
    async sign(pdfBuffer) {
      const hashHex = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
      const result = await signHash(hashHex);
      signatureValueRaw = result.signatureValue;
      caMeta = result.meta || {};
      const certB64 =
        result.signerCertBase64 || stampOpts.signerCertBase64 || caMeta.signerCertBase64 || '';
      return toPdfEmbeddableCms({
        signatureValue: result.signatureValue,
        signerCertBase64: certB64,
      });
    }
  }

  const signPdf = new SignPdf();
  let signedPdf;
  try {
    signedPdf = await signPdf.sign(readyPdf, new RemoteCmsSigner());
  } catch (err) {
    const msg = String(err?.message || err);
    if (msg.includes('exceeds placeholder length')) {
      throw new ValidationError(
        'Chữ ký CMS từ SmartCA vượt kích thước dự phòng trên PDF. Liên hệ kỹ thuật để tăng signatureLength.',
      );
    }
    throw err;
  }

  const fileName = `pades_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.pdf`;
  const signedFileUrl = await uploadSignedPdf(signedPdf, fileName);
  const documentHash = crypto.createHash('sha256').update(signedPdf).digest('hex');

  return {
    signedFileUrl,
    documentHash,
    sourceDocumentHash,
    pdfBytes: signedPdf,
    signatureValue: signatureValueRaw,
    padesEmbedded: true,
    signatureFormat: 'adbe.pkcs7.detached',
    caMeta,
  };
};
