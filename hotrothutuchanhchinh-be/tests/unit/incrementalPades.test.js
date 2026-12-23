import crypto from 'crypto';
import forge from 'node-forge';
import { PDFDocument, PDFName, PDFArray } from 'pdf-lib';
import { SignPdf, Signer } from '@signpdf/signpdf';
import { pdflibAddPlaceholder } from '@signpdf/placeholder-pdf-lib';
import { SUBFILTER_ADOBE_PKCS7_DETACHED } from '@signpdf/utils';
import {
  appendIncrementalPadesPlaceholder,
  hasExistingPdfSignature,
} from '../../src/modules/signatures/incrementalPades.js';
import { buildSignatureAppearancePdf } from '../../src/modules/signatures/pdfStamp.service.js';

/** Tạo chứng thư số tự ký RSA-2048 + signer PKCS#7 detached hợp lệ để test PAdES cục bộ */
const createSelfSignedTestSigner = (commonName) => {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.now() - 60_000);
  cert.validity.notAfter = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const attrs = [{ name: 'commonName', value: commonName }];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());

  return class TestCmsSigner extends Signer {
    async sign(pdfBuffer) {
      const p7 = forge.pkcs7.createSignedData();
      p7.content = forge.util.createBuffer(pdfBuffer.toString('binary'));
      p7.addCertificate(cert);
      p7.addSigner({
        key: keys.privateKey,
        certificate: cert,
        digestAlgorithm: forge.pki.oids.sha256,
        authenticatedAttributes: [
          { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
          { type: forge.pki.oids.messageDigest },
          { type: forge.pki.oids.signingTime, value: new Date() },
        ],
      });
      p7.sign({ detached: true });
      const der = forge.asn1.toDer(p7.toAsn1()).getBytes();
      return Buffer.from(der, 'binary');
    }
  };
};

const extractAllByteRanges = (pdfBuf) => {
  const text = pdfBuf.toString('latin1');
  const matches = [...text.matchAll(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g)];
  return matches.map((m) => [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])]);
};

describe('incrementalPades — multi-step PAdES digital signatures', () => {
  test('ký số PAdES tuần tự 2 người (ký nháy → ký ban hành) giữ nguyên 100% bytes chữ ký đầu', async () => {
    // 1. Tạo PDF gốc
    const baseDoc = await PDFDocument.create();
    const page = baseDoc.addPage([595, 842]);
    page.drawText('DON XIN XAC NHAN SINH VIEN - TEST PADES MULTI-SIGN', { x: 50, y: 780, size: 12 });
    const rawPdf = Buffer.from(await baseDoc.save({ useObjectStreams: false }));

    expect(hasExistingPdfSignature(rawPdf)).toBe(false);

    // 2. Người thứ nhất ký số PAdES (VD: Trưởng phòng CTCT-QLSV ký nháy)
    const doc1 = await PDFDocument.load(rawPdf);
    pdflibAddPlaceholder({
      pdfDoc: doc1,
      pdfPage: doc1.getPages()[0],
      reason: 'Truong phong CTCT-QLSV ky nhay',
      contactInfo: 'ctsv@ctut.edu.vn',
      name: 'Truong phong CTCT-QLSV',
      location: 'CTUT',
      signingTime: new Date('2026-06-01T08:00:00Z'),
      signatureLength: 8192,
      subFilter: SUBFILTER_ADOBE_PKCS7_DETACHED,
      widgetRect: [60, 120, 240, 210],
      appName: 'PM_TTHC2',
    });
    const readyPdf1 = Buffer.from(await doc1.save({ useObjectStreams: false }));

    const Signer1 = createSelfSignedTestSigner('Truong phong CTCT-QLSV');
    const signPdf = new SignPdf();
    const signed1 = await signPdf.sign(readyPdf1, new Signer1());

    expect(hasExistingPdfSignature(signed1)).toBe(true);
    const ranges1 = extractAllByteRanges(signed1);
    expect(ranges1).toHaveLength(1);
    expect(ranges1[0][2] + ranges1[0][3]).toBe(signed1.length);

    // 3. Người thứ hai ký số PAdES nối tiếp (VD: Ban Giám hiệu ký ban hành)
    const stampPdf2 = await buildSignatureAppearancePdf({
      boxWidth: 180,
      boxHeight: 90,
      signerName: 'Hieu truong CTUT',
      signedAt: new Date('2026-06-01T09:30:00Z'),
      boxTitle: 'Ký số bởi:',
    });
    const inc2 = await appendIncrementalPadesPlaceholder({
      originalPdfBytes: signed1,
      stampPdfBytes: stampPdf2,
      placement: { page: 1, xRatio: 0.55, yRatio: 0.72, widthRatio: 0.35, heightRatio: 0.12 },
      signerName: 'Hieu truong CTUT',
      reason: 'Ban Giam hieu ky phe duyet',
      location: 'CTUT',
      contactInfo: 'bgh@ctut.edu.vn',
      signedAt: new Date('2026-06-01T09:30:00Z'),
      signatureLength: 8192,
    });

    const Signer2 = createSelfSignedTestSigner('Hieu truong CTUT');
    const signed2 = await signPdf.sign(inc2.readyPdf, new Signer2());

    // KHẲNG ĐỊNH CỐT LÕI: 100% bytes [0..signed1.length) của bản ký lần 1 phải nguyên vẹn tuyệt đối!
    expect(signed2.length).toBeGreaterThan(signed1.length);
    const prefixOfSigned2 = signed2.subarray(0, signed1.length);
    const hash1 = crypto.createHash('sha256').update(signed1).digest('hex');
    const hashPrefix2 = crypto.createHash('sha256').update(prefixOfSigned2).digest('hex');
    expect(hashPrefix2).toBe(hash1);

    // Phải có đúng 2 ByteRange hợp lệ: range 1 phủ hết signed1, range 2 phủ hết signed2
    const ranges2 = extractAllByteRanges(signed2);
    expect(ranges2).toHaveLength(2);
    expect(ranges2[0]).toEqual(ranges1[0]);
    expect(ranges2[1][0]).toBe(0);
    expect(ranges2[1][2] + ranges2[1][3]).toBe(signed2.length);

    // File kết quả phải đọc lại được bằng pdf-lib và có 2 trường chữ ký trong AcroForm/Fields
    const reloaded = await PDFDocument.load(signed2, { ignoreEncryption: true });
    expect(reloaded.getPages()).toHaveLength(1);
    const acroForm = reloaded.catalog.lookup(PDFName.of('AcroForm'));
    const fields = acroForm.lookup(PDFName.of('Fields'), PDFArray);
    expect(fields.size()).toBe(2);
  }, 30_000);
});
