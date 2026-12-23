import * as asn1js from 'asn1js';
import {
  Certificate,
  ContentInfo,
  SignedData,
  SignerInfo,
  IssuerAndSerialNumber,
  AlgorithmIdentifier,
  EncapsulatedContentInfo,
} from 'pkijs';
import { ValidationError } from '../../shared/errors/AppError.js';

const toArrayBuffer = (buf) => {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};

/**
 * VNPT SmartCA (sign_type=hash) thường trả signature_value là RSA thô (256 byte),
 * không phải CMS ContentInfo. PDF/NEAC cần PKCS#7 SignedData (ASN.1 bắt đầu bằng 0x30).
 */
export const isAsn1ContentInfo = (buf) => Buffer.isBuffer(buf) && buf.length > 2 && buf[0] === 0x30;

const CERT_BODY_KEYS = [
  'cert_data',
  'certificate',
  'certData',
  'cert',
  'cert_raw',
  'certRaw',
  'cert_content',
  'certificate_data',
];

const readCertString = (value, depth = 0) => {
  if (!value || depth > 2) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value !== 'object') return '';
  for (const key of CERT_BODY_KEYS) {
    const nested = readCertString(value[key], depth + 1);
    if (nested) return nested;
  }
  return '';
};

const collectCertificateItems = (certData) => {
  if (!certData || typeof certData !== 'object') return [];
  const roots = [certData];
  if (certData.data && typeof certData.data === 'object') roots.push(certData.data);
  const items = [];
  for (const root of roots) {
    for (const key of ['user_certificates', 'certificates', 'userCertificates', 'certs']) {
      if (Array.isArray(root[key])) items.push(...root[key]);
    }
  }
  if (!items.length) items.push(certData);
  return items;
};

const isActiveCertificate = (item) => {
  const status = String(item?.cert_status || item?.cert_status_code || item?.status || '').toLowerCase();
  if (status && /hết hạn|expired|revok|thu hồi|khóa|inactive|suspend/.test(status)) return false;
  const validToRaw = item?.cert_valid_to || item?.valid_to;
  if (validToRaw) {
    const validToTs = Date.parse(validToRaw);
    if (Number.isFinite(validToTs) && validToTs < Date.now()) return false;
  }
  return true;
};

const parseCertTimestamp = (value) => {
  const ts = Date.parse(String(value || ''));
  return Number.isFinite(ts) ? ts : 0;
};

const hasActiveMobileDevice = (item) => {
  const dev = item?.device;
  if (!dev || typeof dev !== 'object') return false;
  return Boolean(String(dev.appVersion || '').trim());
};

const isPersonalSmartCaType = (item) => {
  const st = String(item?.service_type || '').trim().toUpperCase();
  return st === 'SMARTCA';
};

const extractSerial = (item) =>
  String(
    item?.serial_number || item?.SerialNumber || item?.cert_serial || item?.serialNumber || '',
  ).trim();

const formatDeviceLabel = (item) => {
  const dev = item?.device;
  if (!dev || typeof dev !== 'object') return '';
  return [dev.branch, dev.name, dev.appVersion ? `v${dev.appVersion}` : ''].filter(Boolean).join(' ');
};

/**
 * Chọn chứng thư có cả serial và nội dung X.509 để nhúng PDF.
 * Khi thuê bao có nhiều chứng thư đang hoạt động trên nhiều thiết bị, ưu tiên:
 *  1) preferredSerial (nếu cán bộ đã chỉ định)
 *  2) Chứng thư còn hiệu lực (VALID, chưa quá cert_valid_to)
 *  3) Chứng thư đã gắn ứng dụng SmartCA trên thiết bị hiện tại (có device.appVersion)
 *  4) Chứng thư phát hành mới nhất (cert_valid_from / cert_valid_to lớn nhất)
 */
export const selectSignerCertificate = (certData, preferredSerial = '') => {
  const items = collectCertificateItems(certData).filter((item) => item && typeof item === 'object');
  const wanted = String(preferredSerial || '').trim().toLowerCase();

  const ranked = [...items].sort((a, b) => {
    if (wanted) {
      const aMatch = extractSerial(a).toLowerCase() === wanted ? 1 : 0;
      const bMatch = extractSerial(b).toLowerCase() === wanted ? 1 : 0;
      if (bMatch !== aMatch) return bMatch - aMatch;
    }

    const activeDiff = Number(isActiveCertificate(b)) - Number(isActiveCertificate(a));
    if (activeDiff !== 0) return activeDiff;

    const deviceDiff = Number(hasActiveMobileDevice(b)) - Number(hasActiveMobileDevice(a));
    if (deviceDiff !== 0) return deviceDiff;

    const validFromDiff =
      parseCertTimestamp(b.cert_valid_from || b.valid_from) -
      parseCertTimestamp(a.cert_valid_from || a.valid_from);
    if (validFromDiff !== 0) return validFromDiff;

    const validToDiff =
      parseCertTimestamp(b.cert_valid_to || b.valid_to) -
      parseCertTimestamp(a.cert_valid_to || a.valid_to);
    if (validToDiff !== 0) return validToDiff;

    return Number(isPersonalSmartCaType(b)) - Number(isPersonalSmartCaType(a));
  });

  let fallbackSerial = '';
  let fallbackSubject = '';
  for (const item of ranked) {
    const serial = extractSerial(item);
    const subject = String(item.subject || item.cert_subject || item.SubjectDN || '').trim();
    if (serial && !fallbackSerial) {
      fallbackSerial = serial;
      fallbackSubject = subject;
    }
    const certBase64 = readCertString(item);
    if (!certBase64) continue;
    return {
      serial: serial || fallbackSerial,
      certBase64,
      subject: subject || fallbackSubject,
      deviceLabel: formatDeviceLabel(item),
      serviceName: String(item.service_name || '').trim(),
      validFrom: String(item.cert_valid_from || item.valid_from || '').trim(),
      totalCerts: items.length,
    };
  }
  return {
    serial: fallbackSerial,
    certBase64: '',
    subject: fallbackSubject,
    deviceLabel: '',
    serviceName: '',
    validFrom: '',
    totalCerts: items.length,
  };
};

export const pickSignerCertBase64 = (certData) => selectSignerCertificate(certData).certBase64;

/**
 * Bọc chữ ký RSA thô + chứng thư X.509 thành CMS/PKCS#7 detached SignedData.
 */
export const wrapRawSignatureAsPkcs7 = ({ certDerBase64, rawSignature }) => {
  const certB64 = String(certDerBase64 || '')
    .replace(/-----BEGIN CERTIFICATE-----/g, '')
    .replace(/-----END CERTIFICATE-----/g, '')
    .replace(/\s+/g, '');
  if (!certB64) {
    throw new ValidationError('Thiếu chứng thư SmartCA để tạo CMS/PKCS#7');
  }

  const raw = Buffer.isBuffer(rawSignature) ? rawSignature : Buffer.from(rawSignature || '');
  if (raw.length < 32) {
    throw new ValidationError('Chữ ký SmartCA thô không hợp lệ (quá ngắn)');
  }

  let certificate;
  try {
    const certBer = toArrayBuffer(Buffer.from(certB64, 'base64'));
    certificate = Certificate.fromBER(certBer);
  } catch (err) {
    throw new ValidationError(`Không đọc được chứng thư SmartCA (X.509): ${err?.message || err}`);
  }

  const signedData = new SignedData({
    version: 1,
    encapContentInfo: new EncapsulatedContentInfo({
      eContentType: '1.2.840.113549.1.7.1', // id-data (detached: không kèm eContent)
    }),
    digestAlgorithms: [
      new AlgorithmIdentifier({ algorithmId: '2.16.840.1.101.3.4.2.1' }), // sha-256
    ],
    certificates: [certificate],
    signerInfos: [
      new SignerInfo({
        version: 1,
        sid: new IssuerAndSerialNumber({
          issuer: certificate.issuer,
          serialNumber: certificate.serialNumber,
        }),
        digestAlgorithm: new AlgorithmIdentifier({
          algorithmId: '2.16.840.1.101.3.4.2.1',
        }),
        signatureAlgorithm: new AlgorithmIdentifier({
          algorithmId: '1.2.840.113549.1.1.1', // rsaEncryption
          algorithmParams: new asn1js.Null(),
        }),
        signature: new asn1js.OctetString({ valueHex: toArrayBuffer(raw) }),
      }),
    ],
  });

  const contentInfo = new ContentInfo({
    contentType: '1.2.840.113549.1.7.2', // id-signedData
    content: signedData.toSchema(true),
  });

  const ber = contentInfo.toSchema().toBER(false);
  return Buffer.from(ber);
};

/**
 * Giải mã signature_value VNPT → buffer CMS hợp lệ để nhúng PDF.
 * Nếu đã là CMS thì giữ nguyên; nếu là RSA thô thì bọc PKCS#7 bằng chứng thư.
 */
export const toPdfEmbeddableCms = ({ signatureValue, signerCertBase64 }) => {
  const compact = String(signatureValue || '').replace(/\s+/g, '');
  if (!compact) {
    throw new ValidationError('VNPT SmartCA không trả về signature_value');
  }

  let decoded;
  if (/^[0-9a-fA-F]+$/.test(compact) && compact.length % 2 === 0 && compact.length >= 64) {
    decoded = Buffer.from(compact, 'hex');
  } else {
    decoded = Buffer.from(compact, 'base64');
  }

  if (decoded.length < 32) {
    throw new ValidationError('signature_value từ SmartCA không hợp lệ (quá ngắn)');
  }

  if (isAsn1ContentInfo(decoded)) {
    return decoded;
  }

  // Raw RSA (vd. 256 byte) — bọc CMS
  return wrapRawSignatureAsPkcs7({
    certDerBase64: signerCertBase64,
    rawSignature: decoded,
  });
};
