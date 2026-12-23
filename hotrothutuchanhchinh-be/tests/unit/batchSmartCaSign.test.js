import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import forge from 'node-forge';
import axios from 'axios';
import { jest } from '@jest/globals';
import { PDFDocument } from 'pdf-lib';
import config from '../../src/config/index.js';
import {
  finalizePadesWithCms,
  preparePadesBufferForSigning,
} from '../../src/modules/signatures/padesSign.service.js';
import { signHashesBatchWithVnptSmartCa } from '../../src/modules/signatures/vnptSmartCa.client.js';
import { hasExistingPdfSignature } from '../../src/modules/signatures/incrementalPades.js';

/** Tạo cặp khóa RSA-2048 + chứng thư X.509 base64 (giống cert_data VNPT SmartCA trả về) */
const createTestCertAndKey = (commonName) => {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01020304';
  cert.validity.notBefore = new Date(Date.now() - 60_000);
  cert.validity.notAfter = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const attrs = [{ name: 'commonName', value: commonName }];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const certDer = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
  const certBase64 = Buffer.from(certDer, 'binary').toString('base64');
  const privatePem = forge.pki.privateKeyToPem(keys.privateKey);
  return { certBase64, privatePem };
};

/** Tạo chữ ký PKCS#7 detached dạng base64 giống dữ liệu VNPT SmartCA trả về */
const signRawDigestWithRsa = (privatePem, hashHex) => {
  const signer = crypto.createSign('RSA-SHA256');
  // Để test wrap CMS từ RSA thô, ký trực tiếp DigestInfo bằng crypto.privateEncrypt hoặc tạo signatureValue base64
  signer.update(Buffer.from(hashHex, 'hex'));
  return signer.sign(privatePem).toString('base64');
};

describe('VNPT SmartCA Batch Signing (1 transaction = 1 phone approval)', () => {
  const tmpFiles = [];
  const origSmartCa = { ...config.smartCa };

  afterEach(() => {
    jest.restoreAllMocks();
    Object.assign(config.smartCa, origSmartCa);
  });

  afterAll(async () => {
    for (const f of tmpFiles) {
      await fs.promises.unlink(f).catch(() => {});
    }
  });

  test('preparePadesBufferForSigning + finalizePadesWithCms khớp 100% ByteRange SHA-256 cho nhiều PDF', async () => {
    const { certBase64, privatePem } = createTestCertAndKey('Truong phong CTCT-QLSV');

    // Tạo 2 file PDF mẫu trong thư mục temp/ của dự án (khớp whitelist đọc file cục bộ)
    const testDir = path.join(process.cwd(), 'temp');
    await fs.promises.mkdir(testDir, { recursive: true });
    const pdfPaths = [];
    for (let i = 1; i <= 2; i += 1) {
      const doc = await PDFDocument.create();
      const page = doc.addPage([595, 842]);
      page.drawText(`GIAY XAC NHAN NVQS - SINH VIEN #${i}`, { x: 50, y: 780, size: 12 });
      const buf = Buffer.from(await doc.save({ useObjectStreams: false }));
      const p = path.join(testDir, `batch_pades_test_${Date.now()}_${i}.pdf`);
      await fs.promises.writeFile(p, buf);
      pdfPaths.push(p);
      tmpFiles.push(p);
    }

    // Giai đoạn 1: chuẩn bị song song toàn bộ PDF trước khi gọi CA
    const preparedList = [];
    for (const sourceFileUrl of pdfPaths) {
      const prepared = await preparePadesBufferForSigning({
        sourceFileUrl,
        signerName: 'Nguyễn Văn Lãnh Đạo',
        reason: 'Ky xac nhan tam hoan NVQS',
        skipVisualStamp: true,
      });
      expect(prepared.hashHex).toMatch(/^[a-f0-9]{64}$/);
      preparedList.push(prepared);
    }
    expect(preparedList[0].hashHex).not.toBe(preparedList[1].hashHex);

    // Giai đoạn 2: nhúng CMS từng file sau khi nhận kết quả lô từ CA
    for (const prepared of preparedList) {
      const fakeSigB64 = signRawDigestWithRsa(privatePem, prepared.hashHex);
      const finalized = await finalizePadesWithCms({
        readyPdf: prepared.readyPdf,
        sourceDocumentHash: prepared.sourceDocumentHash,
        expectedHashHex: prepared.hashHex,
        signatureValue: fakeSigB64,
        signerCertBase64: certBase64,
        caMeta: { transactionId: 'TTHC_BATCH_TEST' },
      });

      expect(finalized.padesEmbedded).toBe(true);
      expect(finalized.signatureFormat).toBe('adbe.pkcs7.detached');
      expect(hasExistingPdfSignature(finalized.pdfBytes)).toBe(true);
      if (finalized.signedFileUrl && fs.existsSync(finalized.signedFileUrl)) {
        tmpFiles.push(finalized.signedFileUrl);
      }

      const text = finalized.pdfBytes.toString('latin1');
      const m = text.match(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/);
      expect(m).toBeTruthy();
      expect(Number(m[3]) + Number(m[4])).toBe(finalized.pdfBytes.length);
    }

    // Kiểm tra chống lệch hash ByteRange
    await expect(
      finalizePadesWithCms({
        readyPdf: preparedList[0].readyPdf,
        sourceDocumentHash: preparedList[0].sourceDocumentHash,
        expectedHashHex: '0'.repeat(64),
        signatureValue: signRawDigestWithRsa(privatePem, preparedList[0].hashHex),
        signerCertBase64: certBase64,
      }),
    ).rejects.toThrow(/không khớp/i);
  }, 30_000);

  test('signHashesBatchWithVnptSmartCa gom N file vào 1 request /v1/signatures/sign và ánh xạ đúng doc_id', async () => {
    config.smartCa.apiBase = 'https://gwsca.vnpt.vn/sca/sp769';
    config.smartCa.clientId = 'test-sp-id';
    config.smartCa.clientSecret = 'YWJjZGVmMTI-MzQ1Ni03ODkw';
    config.smartCa.mobileCode = 'TEST-MOBILE-CODE';

    const postCalls = [];
    const mockClient = {
      post: jest.fn(async (url, body) => {
        postCalls.push({ url, body });
        if (url === '/v1/signatures/sign') {
          return {
            status: 200,
            data: {
              status_code: 200,
              message: 'WAIT_FOR_USER',
              data: { tran_code: 'TRAN_BATCH_001', transaction_id: body.transaction_id },
            },
          };
        }
        if (url.includes('/TRAN_BATCH_001/status')) {
          // Trả chữ ký đảo thứ tự doc_id để kiểm chứng khớp đúng doc_id
          return {
            status: 200,
            data: {
              status_code: 200,
              message: 'SUCCESS',
              data: {
                signatures: [
                  { doc_id: 'DOC_3', signature_value: 'SIG_VAL_3' },
                  { doc_id: 'DOC_1', signature_value: 'SIG_VAL_1' },
                  { doc_id: 'DOC_2', signature_value: 'SIG_VAL_2' },
                ],
              },
            },
          };
        }
        return { status: 404, data: { status_code: 404, message: 'NOT_FOUND' } };
      }),
    };

    jest.spyOn(axios, 'create').mockReturnValue(mockClient);

    const files = [
      { docId: 'DOC_1', documentHashHex: 'a'.repeat(64) },
      { docId: 'DOC_2', documentHashHex: 'b'.repeat(64) },
      { docId: 'DOC_3', documentHashHex: 'c'.repeat(64) },
    ];

    const res = await signHashesBatchWithVnptSmartCa({
      userId: '083187028029',
      serialNumber: 'CERT_SERIAL_01',
      files,
      transactionDesc: 'Ky so hang loat 3 ho so NVQS',
      pollIntervalMs: 10,
      pollTimeoutMs: 5000,
    });

    // PHẢI chỉ gọi /v1/signatures/sign ĐÚNG 1 LẦN với đủ 3 file trong sign_files[]!
    const signCalls = postCalls.filter((c) => c.url === '/v1/signatures/sign');
    expect(signCalls).toHaveLength(1);
    expect(signCalls[0].body.sign_files).toHaveLength(3);
    expect(signCalls[0].body.sign_files.map((f) => f.doc_id)).toEqual(['DOC_1', 'DOC_2', 'DOC_3']);
    expect(signCalls[0].body.mobile_code).toBe('TEST-MOBILE-CODE');

    // Khớp đúng chữ ký về từng doc_id dù gateway trả đảo thứ tự
    expect(res.signaturesByDocId.get('DOC_1')?.signatureValue).toBe('SIG_VAL_1');
    expect(res.signaturesByDocId.get('DOC_2')?.signatureValue).toBe('SIG_VAL_2');
    expect(res.signaturesByDocId.get('DOC_3')?.signatureValue).toBe('SIG_VAL_3');
  });

  test('selectSignerCertificate ưu tiên chứng thư gắn thiết bị đang hoạt động và mới hơn (tránh APP_ERR011)', async () => {
    const { selectSignerCertificate } = await import('../../src/modules/signatures/cmsWrap.js');
    const certData = {
      user_certificates: [
        {
          serial_number: '54010101f8047a7ead897c4cdaa0f14f',
          service_type: 'ESEAL',
          service_name: 'SMARTCA NHÂN VIÊN NÂNG CAO TH - 12 THÁNG',
          cert_status_code: 'VALID',
          cert_valid_from: '2026-10-09T00:59:28Z',
          cert_valid_to: '2027-08-07T17:00:00Z',
          cert_data: 'CERT_OLD_DEVICE',
          device: { branch: 'Redmi', name: '220333QAG', appVersion: '' },
        },
        {
          serial_number: '54010101431cbb145d612a4cba4b19f6',
          service_type: 'SMARTCA',
          service_name: 'SMARTCA NHÂN VIÊN CƠ BẢN 1 NĂM',
          cert_status_code: 'VALID',
          cert_valid_from: '2026-10-21T07:58:05Z',
          cert_valid_to: '2027-08-18T02:03:43Z',
          cert_data: 'CERT_NEW_POCO',
          device: { branch: 'POCO', name: '2510EPC8BG', appVersion: '2.0.28' },
        },
      ],
    };

    const autoPicked = selectSignerCertificate(certData);
    expect(autoPicked.serial).toBe('54010101431cbb145d612a4cba4b19f6');
    expect(autoPicked.certBase64).toBe('CERT_NEW_POCO');

    // Khi chỉ định rõ preferredSerial thì ưu tiên serial đó
    const pinned = selectSignerCertificate(certData, '54010101f8047a7ead897c4cdaa0f14f');
    expect(pinned.serial).toBe('54010101f8047a7ead897c4cdaa0f14f');
  });

  test('resolveStepSignatureMode tự động gợi ý Ký nháy cho bước trung gian và Ký chính thức cho bước cuối', async () => {
    const { resolveStepSignatureMode } = await import(
      '../../src/modules/workflows/engines/workflowEngine.js'
    );
    const workflow = {
      steps: [
        { stepOrder: 1, role: 'phong_assistant', allowSign: false, signatureMode: null },
        { stepOrder: 2, role: 'department_head', allowSign: true, signatureMode: null },
        { stepOrder: 3, role: 'vice_principal', allowSign: true, signatureMode: null },
      ],
    };
    expect(resolveStepSignatureMode(workflow, workflow.steps[1])).toBe('initial');
    expect(resolveStepSignatureMode(workflow, workflow.steps[2])).toBe('official');

    // Khi cấu hình tường minh thì ưu tiên theo cấu hình
    const explicit = {
      steps: [
        { stepOrder: 1, role: 'department_head', allowSign: true, signatureMode: 'official' },
        { stepOrder: 2, role: 'vice_principal', allowSign: true, signatureMode: 'initial' },
      ],
    };
    expect(resolveStepSignatureMode(explicit, explicit.steps[0])).toBe('official');
    expect(resolveStepSignatureMode(explicit, explicit.steps[1])).toBe('initial');
  });
});
