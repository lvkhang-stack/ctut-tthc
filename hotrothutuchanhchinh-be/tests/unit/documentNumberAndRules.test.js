import { PDFDocument } from 'pdf-lib';
import {
  formatDocumentNumber,
  getVietnamYear,
  resolveDocumentCode,
  sanitizeDocumentCode,
} from '../../src/modules/documentNumbers/documentNumber.service.js';
import {
  buildVerifyBadgeOverlayPdf,
  DEFAULT_VERIFY_BADGE_PLACEMENT,
  stampVerifyBadgeOnPdfDoc,
} from '../../src/modules/signatures/qrStamp.service.js';
import { appendIncrementalPadesPlaceholder } from '../../src/modules/signatures/incrementalPades.js';
import { evaluateStemMajorEligibility } from '../../src/shared/utils/stemLoan.js';
import { DEFAULT_WORKFLOW_STEPS } from '../../src/modules/workflows/workflow.constants.js';

describe('Document numbering X.Y – Z, QR incremental stamp, STEM PL1/PL2, and workflow defaults', () => {
  test('formats document number strictly as X.Y – Z and resolves smart abbreviations', () => {
    expect(formatDocumentNumber({ seq: 1, year: 2027, code: 'XNSV' })).toBe('1.2027 – XNSV');
    expect(formatDocumentNumber({ seq: 42, year: 2026, code: 'nvqs' })).toBe('42.2026 – NVQS');
    expect(sanitizeDocumentCode(' xnsv / 01 ')).toBe('XNSV01');

    expect(
      resolveDocumentCode({ tenDon: 'Giấy xác nhận tình trạng học tập của sinh viên (QĐ 50/2026/QĐ-TTg)' }),
    ).toBe('XNSV');
    expect(resolveDocumentCode({ tenDon: 'Giấy xác nhận tạm hoãn NVQS' })).toBe('NVQS');
    expect(resolveDocumentCode({ tenDon: 'Giấy xác nhận NVQS trễ hạn' })).toBe('NVQSTH');
    expect(resolveDocumentCode({ tenDon: 'Vay vốn STEM lần đầu - Phụ lục 1' })).toBe('STEM1');
    expect(resolveDocumentCode({ tenDon: 'Vay vốn STEM hằng năm - Phụ lục 2' })).toBe('STEM2');
    expect(resolveDocumentCode({ tenDon: 'Mẫu khác', maVietTat: 'gxn_kn' })).toBe('GXN_KN');
  });

  test('computes Vietnam GMT+7 year boundary accurately for Jan 1 reset', () => {
    // 2026-12-31 16:59:59 UTC = 2026-12-31 23:59:59 GMT+7 → 2026
    expect(getVietnamYear(new Date('2026-12-31T16:59:59.000Z'))).toBe(2026);
    // 2026-12-31 17:00:00 UTC = 2027-01-01 00:00:00 GMT+7 → 2027
    expect(getVietnamYear(new Date('2026-12-31T17:00:00.000Z'))).toBe(2027);
  });

  test('embeds QR & document number overlay via PDF Incremental Update without altering original bytes', async () => {
    const baseDoc = await PDFDocument.create();
    baseDoc.addPage([595, 842]);
    const originalPdfBytes = Buffer.from(await baseDoc.save({ useObjectStreams: false }));

    const badgePdfBytes = await buildVerifyBadgeOverlayPdf({
      boxWidth: 220,
      boxHeight: 74,
      documentNumber: '1.2027 – XNSV',
      verifyUrl: 'https://tthc.ctuet.edu.vn/verify/abcdef1234567890abcdef1234567890',
      issuedAt: new Date('2027-01-05T02:00:00.000Z'),
    });
    expect(badgePdfBytes.length).toBeGreaterThan(500);

    const inc = await appendIncrementalPadesPlaceholder({
      originalPdfBytes,
      stampPdfBytes: null,
      extraOverlays: [
        {
          stampPdfBytes: badgePdfBytes,
          placement: { ...DEFAULT_VERIFY_BADGE_PLACEMENT, page: 1 },
        },
      ],
      placement: { page: 1, xRatio: 0.55, yRatio: 0.72, widthRatio: 0.36, heightRatio: 0.16 },
      signerName: 'Nguyễn Thị Yên Chi',
      reason: 'Phe duyet van ban',
      location: 'CTUT',
      contactInfo: 'ntychi@ctuet.edu.vn',
      signedAt: new Date('2027-01-05T02:00:00.000Z'),
    });

    // Byte 0..originalLength MUST remain 100% identical so prior PAdES signatures remain cryptographically valid
    expect(inc.readyPdf.subarray(0, originalPdfBytes.length).equals(originalPdfBytes)).toBe(true);
    expect(inc.readyPdf.includes(Buffer.from('/Subtype /Stamp', 'ascii'))).toBe(true);
    expect(inc.readyPdf.includes(Buffer.from('/SubFilter /adbe.pkcs7.detached', 'ascii'))).toBe(true);

    // Direct stamp helper also works cleanly on fresh PDFs
    const freshDoc = await PDFDocument.create();
    freshDoc.addPage([595, 842]);
    const rect = await stampVerifyBadgeOnPdfDoc(freshDoc, {
      documentNumber: '2.2027 – NVQS',
      verifyUrl: 'https://tthc.ctuet.edu.vn/verify/1234567890abcdef1234567890abcdef',
      issuedAt: new Date('2027-01-05T02:00:00.000Z'),
    });
    expect(rect).toBeTruthy();
    expect(rect.page).toBe(1);
  });

  test('STEM PL1 allows reapply flag and STEM PL2 opens for Year 2+ with confirmation', () => {
    const stemPl2Form = { tenDon: 'Vay vốn STEM hằng năm - Phụ lục 2' };
    const stemPl1Form = { tenDon: 'Vay vốn STEM lần đầu - Phụ lục 1' };
    const now = new Date('2026-10-15T00:00:00.000Z');

    // Year 1 student cannot use PL2
    const y1Res = evaluateStemMajorEligibility(
      stemPl2Form,
      { nganh: 'Công nghệ thông tin', khoaHoc: '2026', hasApprovedStemFirstLoan: false },
      now,
    );
    expect(y1Res.allowed).toBe(false);

    // Year 2 student WITHOUT prior PL1 in DB CAN now use PL2 with confirmation flag
    const y2NoDbPl1 = evaluateStemMajorEligibility(
      stemPl2Form,
      { nganh: 'Công nghệ thông tin', khoaHoc: '2025', hasApprovedStemFirstLoan: false },
      now,
    );
    expect(y2NoDbPl1.allowed).toBe(true);
    expect(y2NoDbPl1.requiresFirstLoanConfirmation).toBe(true);

    // Student who previously got PL1 can reapply PL1 (after 60-day cooldown) and receives reminder flag
    const pl1Reapply = evaluateStemMajorEligibility(
      stemPl1Form,
      {
        nganh: 'Công nghệ thông tin',
        khoaHoc: '2025',
        hasApprovedStemFirstLoan: true,
        lastApprovedStemFirstLoanAt: '2026-01-10T00:00:00.000Z',
      },
      now,
    );
    expect(pl1Reapply.allowed).toBe(true);
    expect(pl1Reapply.hasPreviousApprovedFirstLoan).toBe(true);
  });

  test('DEFAULT_WORKFLOW_STEPS uses CTUT 3-step pipeline with 1 / 1 / 2 SLA days', () => {
    expect(DEFAULT_WORKFLOW_STEPS).toHaveLength(3);
    expect(DEFAULT_WORKFLOW_STEPS.map((s) => s.deadlineDays)).toEqual([1, 1, 2]);
    expect(DEFAULT_WORKFLOW_STEPS[1].signatureMode).toBe('initial');
    expect(DEFAULT_WORKFLOW_STEPS[2].signatureMode).toBe('official');
  });
});
