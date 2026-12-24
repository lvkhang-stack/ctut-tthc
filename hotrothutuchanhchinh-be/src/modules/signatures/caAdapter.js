import crypto from 'crypto';
import config from '../../config/index.js';
import { ValidationError } from '../../shared/errors/AppError.js';
import {
  getCertificate,
  isVnptSmartCaConfigured,
  pickCertificateSerial,
  pickCertificateSubject,
  signHashesBatchWithVnptSmartCa,
  signHashWithVnptSmartCa,
} from './vnptSmartCa.client.js';
import { selectSignerCertificate } from './cmsWrap.js';

const PROVIDERS = {
  smartca_vnpt: {
    label: 'VNPT SmartCA',
    mode: 'remote',
  },
  smartca_viettel: {
    label: 'Viettel SmartCA',
    mode: 'remote',
  },
  usb_token: {
    label: 'USB Token',
    mode: 'local',
  },
  handwritten: {
    label: 'Ký tay',
    mode: 'handwritten',
  },
};

export const listProviders = () => {
  const vnptReady = isVnptSmartCaConfigured();
  const allowMock = Boolean(config.allowMockSignatures);
  return Object.entries(PROVIDERS)
    .filter(([value]) => {
      if (allowMock) return true;
      // Ở production thật: chỉ hiển thị VNPT SmartCA và Ký tay (ẩn các provider chỉ có mock)
      return value === 'smartca_vnpt' || value === 'handwritten';
    })
    .map(([value, meta]) => ({
      value,
      label: meta.label,
      mode: meta.mode,
      configured:
        value === 'smartca_vnpt'
          ? vnptReady
          : value === 'handwritten'
            ? true
            : false,
      defaultUserId: '',
    }));
};

const assertProvider = (provider) => {
  if (!PROVIDERS[provider]) {
    throw new ValidationError('Phương thức ký số không hợp lệ');
  }
  return PROVIDERS[provider];
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const normalizeSmartCaDemoId = (value) =>
  String(value || '')
    .trim()
    .replace(/[\s.-]/g, '');

export const isDemoSmartCaUserId = (userId) => {
  const normalized = normalizeSmartCaDemoId(userId);
  if (!normalized) return false;
  const list = config.smartCa?.demoUserIds || [];
  return list.includes(normalized);
};

export const getDemoSmartCaDelayMs = () => {
  const ms = Number(config.smartCa?.demoDelayMs);
  return Number.isFinite(ms) && ms >= 0 ? ms : 10_000;
};

export const demoSimulateSmartCaSign = async ({
  providerMeta,
  smartCaUsername,
  documentHash,
  signer,
  docId,
  skipDelay = false,
}) => {
  const delayMs = skipDelay ? 0 : getDemoSmartCaDelayMs();
  const normalizedId = normalizeSmartCaDemoId(smartCaUsername);
  if (delayMs > 0) {
    console.log(
      `[SmartCA-DEMO] Mô phỏng chờ xác nhận VNPT SmartCA (${Math.round(delayMs / 1000)}s) cho mã ${normalizedId}, doc=${docId || 'single'}...`,
    );
    await sleep(delayMs);
  }
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  const certSerial = `DEMO-SMARTCA-${suffix}`;
  const certSubject = `CN=${signer.fullName}, E=${signer.email}, O=TRƯỜNG ĐẠI HỌC KỸ THUẬT - CÔNG NGHỆ CẦN THƠ (MÔ PHỎNG), C=VN`;
  const signatureValue = crypto
    .createHmac('sha256', `demo_smartca:${normalizedId}`)
    .update(`${documentHash}:${signer.id}:${Date.now()}`)
    .digest('hex');

  return {
    provider: 'smartca_vnpt',
    providerLabel: providerMeta?.label || 'VNPT SmartCA',
    mode: providerMeta?.mode || 'remote',
    certSerial,
    certSubject,
    signatureValue,
    signedAt: new Date(),
    isMock: true,
    transactionId: `DEMO-TRAN-${suffix}`,
    pollId: `DEMO-POLL-${suffix}`,
    meta: {
      isDemoSimulation: true,
      demoUserId: normalizedId,
      docId: docId || null,
    },
  };
};

const mockSign = ({ provider, providerMeta, pin, smartCaUsername, documentHash, signer }) => {
  const certSerial = `MOCK-${provider.toUpperCase()}-${crypto
    .randomBytes(4)
    .toString('hex')
    .toUpperCase()}`;
  const certSubject = `CN=${signer.fullName}, E=${signer.email}, O=CTUT, C=VN`;
  const signatureValue = crypto
    .createHmac('sha256', `${provider}:${pin || smartCaUsername || 'smartca'}`)
    .update(`${documentHash}:${signer.id}:${Date.now()}`)
    .digest('hex');

  return {
    provider,
    providerLabel: providerMeta.label,
    mode: providerMeta.mode,
    certSerial,
    certSubject,
    signatureValue,
    signedAt: new Date(),
    isMock: true,
  };
};

const resolveVnptSignerCertificate = async (userId, signer) => {
  let certSerial = '';
  let certSubject = `CN=${signer.fullName}, E=${signer.email}, O=CTUT, C=VN`;
  let signerCertBase64 = '';
  const preferredSerial = String(signer?.smartCaCertSerial || '').trim();
  try {
    let certData = await getCertificate(userId);
    let picked = selectSignerCertificate(certData, preferredSerial);
    if (picked.serial && !picked.certBase64) {
      certData = await getCertificate(userId, picked.serial);
      picked = selectSignerCertificate(certData, preferredSerial || picked.serial);
    }
    if (!picked.serial) {
      certSerial = pickCertificateSerial(certData);
      certSubject = pickCertificateSubject(certData, certSubject);
    } else {
      certSerial = picked.serial;
      certSubject = picked.subject || pickCertificateSubject(certData, certSubject);
      signerCertBase64 = picked.certBase64;
      console.log(
        `[SmartCA] Chọn chứng thư serial=${certSerial}` +
          (picked.serviceName ? ` (${picked.serviceName})` : '') +
          (picked.deviceLabel ? `, device=${picked.deviceLabel}` : '') +
          (picked.validFrom ? `, valid_from=${picked.validFrom.slice(0, 10)}` : '') +
          ` [${picked.totalCerts || 1} chứng thư]`,
      );
    }
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    const msg = String(err?.message || '');
    if (/ECONNREFUSED|ENOTFOUND|ETIMEDOUT|timeout/i.test(msg)) {
      throw new ValidationError(
        'Không kết nối được VNPT SmartCA. Kiểm tra mạng/SMARTCA_*, hoặc xóa SMARTCA_CLIENT_ID/SECRET trong .env để test mock.',
      );
    }
    throw new ValidationError(
      `Không lấy được chứng thư SmartCA cho CCCD ${userId}: ${msg || 'lỗi không xác định'}`,
    );
  }

  if (!certSerial) {
    throw new ValidationError(
      `CCCD ${userId} chưa có chứng thư số (serial_number) trên VNPT SmartCA. Mở app SmartCA kiểm tra đã kích hoạt chứng thư chưa.`,
    );
  }
  if (!signerCertBase64) {
    throw new ValidationError(
      `CCCD ${userId} thiếu cert_data chứng thư — không tạo được CMS để nhúng PDF.`,
    );
  }

  return { certSerial, certSubject, signerCertBase64 };
};

/**
 * Ký lô nhiều hash trong CÙNG 1 giao dịch VNPT SmartCA (1 lần xác nhận trên điện thoại).
 */
export const requestBatchSignaturesVnpt = async ({
  smartCaUsername,
  files = [],
  signer,
  transactionDesc,
}) => {
  const providerMeta = assertProvider('smartca_vnpt');
  const userId =
    String(smartCaUsername || '').trim() || String(signer?.smartCaUserId || '').trim();
  if (!userId) {
    throw new ValidationError(
      'Chưa gắn thuê bao VNPT SmartCA. Vào Cài đặt tài khoản để tích hợp, hoặc nhập CCCD/MST khi ký.',
    );
  }
  if (!isVnptSmartCaConfigured()) {
    throw new ValidationError(
      'Máy chủ chưa cấu hình VNPT SmartCA (SMARTCA_CLIENT_ID / SMARTCA_CLIENT_SECRET).',
    );
  }

  const { certSerial, certSubject, signerCertBase64 } = await resolveVnptSignerCertificate(
    userId,
    signer,
  );

  try {
    const batch = await signHashesBatchWithVnptSmartCa({
      userId,
      serialNumber: certSerial,
      files: files.map((f) => ({
        docId: f.docId,
        documentHashHex: f.documentHash,
      })),
      transactionDesc: transactionDesc || `Ky so hang loat ${files.length} ho so`,
    });

    return {
      provider: 'smartca_vnpt',
      providerLabel: providerMeta.label,
      mode: providerMeta.mode,
      certSerial: batch.certSerial || certSerial,
      certSubject,
      signerCertBase64,
      signedAt: new Date(),
      isMock: false,
      transactionId: batch.transactionId,
      pollId: batch.pollId,
      signaturesByDocId: batch.signaturesByDocId,
    };
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    throw new ValidationError(
      `Ký lô SmartCA thất bại: ${err?.message || 'lỗi không xác định'}.`,
    );
  }
};

/**
 * Adapter CA — VNPT SmartCA live khi có SMARTCA_CLIENT_ID/SECRET; các provider khác vẫn mock.
 */
export const requestSignature = async ({
  provider,
  pin,
  smartCaUsername,
  documentHash,
  signer,
  docId,
  transactionDesc,
}) => {
  const providerMeta = assertProvider(provider);

  if (provider === 'handwritten') {
    const signatureValue = crypto
      .createHmac('sha256', `handwritten:${signer.id}`)
      .update(`${documentHash}:${Date.now()}`)
      .digest('hex');
    return {
      provider,
      providerLabel: providerMeta.label,
      mode: providerMeta.mode,
      certSerial: `HAND-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      certSubject: `CN=${signer.fullName}, E=${signer.email}, O=CTUT, C=VN`,
      signatureValue,
      signedAt: new Date(),
      isMock: true,
    };
  }

  if (provider === 'usb_token') {
    if (!config.allowMockSignatures) {
      throw new ValidationError(
        'Ký bằng USB Token chưa được tích hợp trên môi trường production. Vui lòng sử dụng VNPT SmartCA.',
      );
    }
    if (!pin || String(pin).trim().length < 4) {
      throw new ValidationError('Vui lòng nhập mã PIN USB Token (tối thiểu 4 ký tự)');
    }
    return mockSign({
      provider,
      providerMeta,
      pin,
      smartCaUsername,
      documentHash,
      signer,
    });
  }

  if (provider === 'smartca_viettel') {
    if (!config.allowMockSignatures) {
      throw new ValidationError(
        'Viettel SmartCA chưa được tích hợp trên môi trường production. Vui lòng sử dụng VNPT SmartCA.',
      );
    }
    if (!smartCaUsername?.trim()) {
      throw new ValidationError('Vui lòng nhập CCCD/MST tài khoản Viettel SmartCA');
    }
    // Chưa có credential Viettel — chỉ cho phép mock khi ALLOW_MOCK_SIGNATURES=true / dev
    return mockSign({
      provider,
      providerMeta,
      pin,
      smartCaUsername,
      documentHash,
      signer,
    });
  }

  if (provider === 'smartca_vnpt') {
    const userId =
      String(smartCaUsername || '').trim() || String(signer?.smartCaUserId || '').trim();
    if (!userId) {
      throw new ValidationError(
        'Chưa gắn thuê bao VNPT SmartCA. Vào Cài đặt tài khoản để tích hợp, hoặc nhập CCCD/MST khi ký.',
      );
    }

    if (isDemoSmartCaUserId(userId)) {
      return demoSimulateSmartCaSign({
        providerMeta,
        smartCaUsername: userId,
        documentHash,
        signer,
        docId,
      });
    }

    if (!isVnptSmartCaConfigured()) {
      if (!config.allowMockSignatures) {
        throw new ValidationError(
          'Máy chủ chưa cấu hình VNPT SmartCA (SMARTCA_CLIENT_ID / SMARTCA_CLIENT_SECRET). Không thể ký số trên môi trường production.',
        );
      }
      // Dev/UAT fallback khi được phép mock
      return mockSign({
        provider,
        providerMeta,
        pin,
        smartCaUsername: userId,
        documentHash,
        signer,
      });
    }

    const { certSerial, certSubject, signerCertBase64 } = await resolveVnptSignerCertificate(
      userId,
      signer,
    );

    try {
      const signed = await signHashWithVnptSmartCa({
        userId,
        documentHashHex: documentHash,
        docId,
        transactionDesc,
        serialNumber: certSerial,
      });

      return {
        provider,
        providerLabel: providerMeta.label,
        mode: providerMeta.mode,
        certSerial: signed.certSerial || certSerial,
        certSubject,
        signatureValue: signed.signatureValue,
        signerCertBase64,
        signedAt: new Date(),
        isMock: false,
        transactionId: signed.transactionId,
        pollId: signed.pollId,
        meta: {
          docId: signed.docId,
          timestampSignature: signed.timestampSignature,
          signerCertBase64,
        },
      };
    } catch (err) {
      if (err instanceof ValidationError) throw err;
      throw new ValidationError(
        `Ký SmartCA thất bại: ${err?.message || 'lỗi không xác định'}. Nếu đang chạy local, có thể máy chưa có PDF (cần LibreOffice) hoặc chưa gọi được cổng VNPT.`,
      );
    }
  }

  throw new ValidationError('Phương thức ký số không được hỗ trợ');
};

export const verifySignatureValue = ({
  documentHash,
  actualDocumentHash,
  signatureValue,
  certSerial,
  padesEmbedded,
  hasPdfByteRange = false,
  isMock = false,
  status = 'signed',
}) => {
  if (!documentHash || !signatureValue || !certSerial) {
    return { valid: false, isMock: Boolean(isMock), reason: 'Thiếu dữ liệu chữ ký' };
  }
  if (status === 'superseded') {
    return {
      valid: false,
      isMock: Boolean(isMock),
      reason: 'Chữ ký đã hết hiệu lực do hồ sơ bị rút hoặc trả về chỉnh sửa',
      documentHash,
      certSerial,
      padesEmbedded: Boolean(padesEmbedded),
    };
  }
  if (actualDocumentHash && actualDocumentHash !== documentHash) {
    return {
      valid: false,
      isMock: Boolean(isMock),
      reason: 'Nội dung tệp PDF đã bị thay đổi so với mã băm (SHA-256) tại thời điểm ký',
      documentHash,
      actualDocumentHash,
      certSerial,
      padesEmbedded: Boolean(padesEmbedded),
    };
  }
  if (padesEmbedded && !hasPdfByteRange) {
    return {
      valid: false,
      isMock: Boolean(isMock),
      reason: 'Không tìm thấy cấu trúc chữ ký PAdES (/ByteRange) bên trong tệp PDF',
      documentHash,
      certSerial,
      padesEmbedded: false,
    };
  }
  return {
    valid: true,
    isMock: Boolean(isMock),
    reason: padesEmbedded
      ? 'Toàn vẹn tệp PDF trùng khớp SHA-256 và có nhúng chữ ký PAdES (adbe.pkcs7.detached) từ VNPT SmartCA'
      : isMock
        ? 'Toàn vẹn tệp trùng khớp SHA-256 (lưu ý: chữ ký mô phỏng/ký tay nội bộ, chưa có chứng thư CA số)'
        : 'Toàn vẹn tệp trùng khớp SHA-256 (xác minh theo giao dịch CA đã lưu)',
    documentHash,
    certSerial,
    padesEmbedded: Boolean(padesEmbedded),
  };
};
