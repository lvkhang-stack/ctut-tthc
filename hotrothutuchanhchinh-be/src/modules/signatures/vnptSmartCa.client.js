import crypto from 'crypto';
import axios from 'axios';
import config from '../../config/index.js';
import { ValidationError } from '../../shared/errors/AppError.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const nowStamp = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
};

export const isVnptSmartCaConfigured = () => {
  const { clientId, clientSecret, apiBase } = config.smartCa || {};
  return Boolean(clientId && clientSecret && apiBase);
};

/**
 * VNPT cấp sp_password dạng 2 đoạn base64 nối bằng '-':
 *   YWJjZGVmMTI-MzQ1Ni03ODkw  (= base64("abcdef12") + "-" + base64("3456-7890"))
 * Khi copy chat/Zalo dấu '-' dễ mất → thành 1 chuỗi base64 liền
 *   YWJjZGVmMTItMzQ1Ni03ODkw (= base64("abcdef12-3456-7890")) → gateway trả 401.
 */
export const normalizeSpPassword = (value) => {
  const raw = String(value || '').trim();
  if (!raw) return raw;
  // Đã đúng dạng 2 đoạn
  if (/^[A-Za-z0-9+/]+=*-[A-Za-z0-9+/]+=*$/.test(raw)) return raw;

  try {
    const decoded = Buffer.from(raw, 'base64').toString('utf8');
    const match = decoded.match(/^([0-9a-fA-F]{8})-(.+)$/);
    if (match) {
      const p1 = Buffer.from(match[1], 'utf8').toString('base64').replace(/=+$/, '');
      const p2 = Buffer.from(match[2], 'utf8').toString('base64').replace(/=+$/, '');
      return `${p1}-${p2}`;
    }
  } catch {
    // keep raw
  }
  return raw;
};

const getClient = () => {
  if (!isVnptSmartCaConfigured()) {
    throw new ValidationError(
      'Chưa cấu hình VNPT SmartCA (SMARTCA_CLIENT_ID / SMARTCA_CLIENT_SECRET).',
    );
  }
  return axios.create({
    baseURL: config.smartCa.apiBase.replace(/\/$/, ''),
    timeout: 30000,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    validateStatus: () => true,
  });
};

const spCredentials = () => ({
  sp_id: String(config.smartCa.clientId || '').trim(),
  sp_password: normalizeSpPassword(config.smartCa.clientSecret),
});

const parseGatewayError = (payload, fallback, httpStatus) => {
  const message =
    payload?.message ||
    payload?.error_description ||
    payload?.error ||
    payload?.data?.message ||
    (typeof payload === 'string' ? payload : '') ||
    fallback ||
    'VNPT SmartCA trả lỗi không xác định';
  const code = payload?.status_code ?? payload?.code ?? httpStatus;
  const detail =
    !payload?.message && payload && typeof payload === 'object'
      ? ` ${JSON.stringify(payload).slice(0, 280)}`
      : '';
  const codePart = code != null && code !== '' ? `[${code}] ` : '';
  return `${codePart}${String(message)}${detail}`.trim();
};

const isSmartCaAccepted = (payload) => {
  const code = Number(payload?.status_code);
  if (code === 200) return true;
  const message = String(payload?.message || '').toLowerCase();
  return (
    message.includes('success') ||
    message.includes('sig_wait') ||
    message.includes('wait_for_user') ||
    message.includes('pending')
  );
};

/** VNPT trả mã này khi URL trạng thái chưa đúng giao dịch, không phải khi thiếu chứng thư. */
const isMissingSignTransaction = (payload) =>
  String(payload?.message || '')
    .toLowerCase()
    .includes('sig_tran_not_exist');

const describeSmartCaFailure = (payload, httpStatus) => {
  const code = Number(payload?.status_code ?? payload?.status ?? httpStatus);
  const errors = payload?.errors;
  if (errors?.serial_number) {
    return `[${code || 400}] Thiếu serial_number chứng thư SmartCA. Hệ thống sẽ lấy serial từ get_certificate — kiểm tra CCCD đã kích hoạt chứng thư trên app VNPT SmartCA.`;
  }
  if (isMissingSignTransaction(payload)) {
    return `[${code || 404}] SmartCA chưa khớp mã giao dịch ký. Nếu điện thoại đã hiện yêu cầu, hãy xác nhận trên app rồi bấm Ký số lại.`;
  }
  const hints = {
    400: 'Yêu cầu không hợp lệ (hash/doc_id/tham số).',
    401: 'Sai sp_id/sp_password hoặc CCCD chưa gắn thuê bao SmartCA của partner này.',
    403: 'Chứng thư số không hợp lệ / hết hạn / bị khóa.',
    404: 'Không tìm thấy chứng thư cho CCCD này trên SmartCA.',
    500: 'Lỗi phía VNPT SmartCA — thử lại sau.',
  };
  const hint = hints[code] ? ` ${hints[code]}` : '';
  return `${parseGatewayError(payload, 'Gửi yêu cầu ký SmartCA thất bại', httpStatus)}${hint}`;
};

/**
 * Lấy thông tin chứng thư số của thuê bao (CCCD/MST...).
 */
export const getCertificate = async (userId, serialNumber = '') => {
  const client = getClient();
  const res = await client.post('/v1/credentials/get_certificate', {
    ...spCredentials(),
    user_id: String(userId).trim(),
    serial_number: serialNumber || '',
    transaction_id: `TTHC_CERT_${crypto.randomUUID()}`,
  });

  if (!isSmartCaAccepted(res.data)) {
    throw new ValidationError(describeSmartCaFailure(res.data, res.status));
  }

  return res.data?.data || res.data;
};

/** Lấy serial chứng thư từ payload get_certificate (nhiều dạng response). */
export const pickCertificateSerial = (certData) => {
  if (!certData || typeof certData !== 'object') return '';

  const lists = [
    certData.user_certificates,
    certData.certificates,
    certData.userCertificates,
    certData.data?.user_certificates,
    certData.data?.certificates,
  ].filter((x) => Array.isArray(x) && x.length);

  for (const list of lists) {
    for (const item of list) {
      const serial =
        item?.serial_number ||
        item?.SerialNumber ||
        item?.cert_serial ||
        item?.serialNumber ||
        '';
      if (String(serial).trim()) return String(serial).trim();
    }
  }

  const direct =
    certData.serial_number ||
    certData.SerialNumber ||
    certData.cert_serial ||
    certData.serialNumber ||
    '';
  return String(direct || '').trim();
};

export const pickCertificateSubject = (certData, fallback = '') => {
  if (!certData || typeof certData !== 'object') return fallback;
  const lists = [
    certData.user_certificates,
    certData.certificates,
    certData.userCertificates,
  ].filter((x) => Array.isArray(x) && x.length);
  for (const list of lists) {
    for (const item of list) {
      const subject = item?.subject || item?.cert_subject || item?.SubjectDN || '';
      if (String(subject).trim()) return String(subject).trim();
    }
  }
  return (
    String(certData.subject || certData.cert_subject || certData.SubjectDN || '').trim() ||
    fallback
  );
};

const extractSignaturesFromPayload = (payload, fallbackDocId = '') => {
  const data = payload?.data;
  const pickVal = (item) =>
    item?.signature_value || item?.SignatureValue || item?.sig_value || item?.signed_data || '';

  const listCandidates = [
    data?.signatures,
    payload?.signatures,
    data?.sign_files,
    data?.signed_files,
    Array.isArray(data) ? data : null,
  ];
  for (const list of listCandidates) {
    if (Array.isArray(list) && list.some((item) => pickVal(item))) {
      return list;
    }
  }

  const single =
    pickVal(data) ||
    pickVal(payload);
  if (single) {
    return [
      {
        doc_id: data?.doc_id || payload?.doc_id || fallbackDocId,
        signature_value: single,
        timestamp_signature: data?.timestamp_signature || payload?.timestamp_signature || null,
      },
    ];
  }
  return [];
};

const isWaitingStatus = (payload) => {
  const message = String(payload?.message || '').toLowerCase();
  return (
    message.includes('wait') ||
    message.includes('pending') ||
    message.includes('sig_wait') ||
    message.includes('processing')
  );
};

/**
 * Gửi MỘT giao dịch ký lô (batch) gồm 1..N hash tài liệu → user xác nhận 1 LẦN DUY NHẤT
 * trên app VNPT SmartCA → nhận về chữ ký cho từng `doc_id`.
 *
 * @param {{
 *   userId: string,
 *   serialNumber: string,
 *   files: Array<{ docId: string, documentHashHex: string }>,
 *   transactionDesc?: string,
 *   pollIntervalMs?: number,
 *   pollTimeoutMs?: number,
 * }} params
 */
/** Thời gian chờ xác nhận mặc định trên app VNPT SmartCA: 5 phút (300 giây) */
export const SMARTCA_DEFAULT_POLL_TIMEOUT_MS = 300_000;

export const signHashesBatchWithVnptSmartCa = async ({
  userId,
  serialNumber,
  files = [],
  transactionDesc,
  pollIntervalMs = 3000,
  pollTimeoutMs = SMARTCA_DEFAULT_POLL_TIMEOUT_MS,
}) => {
  const uid = String(userId || '').trim();
  if (!uid) {
    throw new ValidationError('Vui lòng nhập CCCD/MST (user_id) của thuê bao SmartCA');
  }

  const serial = String(serialNumber || '').trim();
  if (!serial) {
    throw new ValidationError(
      'Thiếu serial_number chứng thư SmartCA. Kiểm tra CCCD đã kích hoạt chứng thư trên app VNPT SmartCA.',
    );
  }

  if (!Array.isArray(files) || files.length === 0) {
    throw new ValidationError('Danh sách tài liệu cần ký trống');
  }

  const transactionId = `TTHC_${crypto.randomUUID()}`;
  const seenDocIds = new Set();
  const normalizedFiles = files.map((item, idx) => {
    const hash = String(item?.documentHashHex || '')
      .trim()
      .toLowerCase()
      .replace(/^0x/, '');
    if (!/^[a-f0-9]{64}$/.test(hash)) {
      throw new ValidationError(
        `Hash tài liệu không hợp lệ tại vị trí ${idx + 1} (cần SHA-256 hex 64 ký tự)`,
      );
    }
    let resolvedDocId = String(item?.docId || `${transactionId}_${idx + 1}`).slice(0, 64);
    if (seenDocIds.has(resolvedDocId)) {
      resolvedDocId = `${resolvedDocId.slice(0, 56)}_${idx + 1}`;
    }
    seenDocIds.add(resolvedDocId);
    return {
      docId: resolvedDocId,
      hash,
    };
  });

  const client = getClient();
  const defaultDesc =
    normalizedFiles.length === 1
      ? `Ky so ho so ${normalizedFiles[0].docId}`
      : `Ky so hang loat ${normalizedFiles.length} ho so`;

  const signBody = {
    ...spCredentials(),
    user_id: uid,
    transaction_id: transactionId,
    transaction_desc: transactionDesc || defaultDesc,
    time_stamp: nowStamp(),
    serial_number: serial,
    sign_files: normalizedFiles.map((f) => ({
      data_to_be_signed: f.hash,
      doc_id: f.docId,
      file_type: 'pdf',
      sign_type: 'hash',
    })),
  };

  // Mã partner mobile — một số gói tích hợp dùng để route push tới app SmartCA
  if (config.smartCa.mobileCode) {
    signBody.mobile_code = config.smartCa.mobileCode;
  }

  const signRes = await client.post('/v1/signatures/sign', signBody);
  if (!isSmartCaAccepted(signRes.data)) {
    throw new ValidationError(describeSmartCaFailure(signRes.data, signRes.status));
  }

  const waitData =
    signRes.data?.data && typeof signRes.data.data === 'object' && !Array.isArray(signRes.data.data)
      ? signRes.data.data
      : {};

  // tran_code / tranId là mã CA. transaction_id có thể là mã phía mình hoặc mã SP.
  // Hỏi lần lượt cho tới khi khớp mã giao dịch rồi khóa cứng lockedPollId để tránh xoay lại mã sai.
  const pollCandidates = [
    waitData.tran_code,
    waitData.tranCode,
    waitData.tranId,
    waitData.tran_id,
    waitData.transaction_code,
    signRes.data?.tran_code,
    signRes.data?.tranId,
    signRes.data?.tran_id,
    waitData.transaction_id,
    signRes.data?.transaction_id,
    transactionId,
  ]
    .map((x) => String(x || '').trim())
    .filter(Boolean)
    .filter((v, i, arr) => arr.indexOf(v) === i);

  console.log(
    `[SmartCA] Đã gửi giao dịch ký (${normalizedFiles.length} file, tran_code=${pollCandidates[0] || transactionId}, res=[${signRes.data?.status_code ?? signRes.status}] ${signRes.data?.message || ''}) — đang chờ xác nhận trên app VNPT SmartCA...`,
  );

  const mapSignaturesToDocIds = (rawSignatures) => {
    const valid = rawSignatures.filter(
      (s) => s?.signature_value || s?.SignatureValue || s?.sig_value || s?.signed_data,
    );
    const byDocId = new Map();
    const unmatched = [];

    for (const s of valid) {
      const sid = String(s.doc_id || s.docId || '').trim();
      const entry = {
        docId: sid,
        signatureValue: s.signature_value || s.SignatureValue || s.sig_value || s.signed_data,
        timestampSignature: s.timestamp_signature || s.timestampSignature || null,
      };
      if (sid && seenDocIds.has(sid) && !byDocId.has(sid)) {
        byDocId.set(sid, entry);
      } else {
        unmatched.push(entry);
      }
    }

    // Fallback theo thứ tự nếu gateway không trả lại trường doc_id
    if (unmatched.length) {
      let uIdx = 0;
      for (const f of normalizedFiles) {
        if (!byDocId.has(f.docId) && uIdx < unmatched.length) {
          byDocId.set(f.docId, { ...unmatched[uIdx], docId: f.docId });
          uIdx += 1;
        }
      }
    }
    return byDocId;
  };

  const deadline = Date.now() + pollTimeoutMs;
  let lastPayload = signRes.data;
  let pollIndex = 0;
  let missesInRound = 0;
  let lockedPollId = null;
  let lastLoggedState = '';

  while (Date.now() < deadline) {
    if (missesInRound === 0) await sleep(pollIntervalMs);

    const pollId = lockedPollId || pollCandidates[pollIndex % pollCandidates.length];
    if (!lockedPollId) pollIndex += 1;

    const statusRes = await client.post(
      `/v1/signatures/sign/${encodeURIComponent(pollId)}/status`,
      {
        ...spCredentials(),
        transaction_id: waitData.transaction_id || transactionId,
      },
    );
    lastPayload = statusRes.data;

    const statusCode = Number(statusRes.data?.status_code);
    const message = String(statusRes.data?.message || '');
    const signatures = extractSignaturesFromPayload(statusRes.data, normalizedFiles[0].docId);
    const signaturesByDocId = mapSignaturesToDocIds(signatures);

    const stateKey = `${pollId}|${statusCode}|${message}|${signaturesByDocId.size}`;
    if (stateKey !== lastLoggedState) {
      lastLoggedState = stateKey;
      console.log(
        `[SmartCA] Trạng thái giao dịch ${pollId}: [${statusRes.data?.status_code ?? statusRes.status}] ${message || '(trống)'} (signatures=${signaturesByDocId.size}/${normalizedFiles.length})`,
      );
    }

    // Đã có chữ ký → hoàn tất (với batch, chờ đủ chữ ký hoặc trạng thái đã SUCCESS không còn wait)
    const doneStatus =
      statusCode === 200 || !Number.isFinite(statusCode) || /success/i.test(message);
    if (
      signaturesByDocId.size > 0 &&
      doneStatus &&
      (signaturesByDocId.size >= normalizedFiles.length || !isWaitingStatus(statusRes.data))
    ) {
      return {
        transactionId,
        pollId,
        certSerial: serial || waitData.serial_number || null,
        signaturesByDocId,
        raw: statusRes.data,
      };
    }

    // Mã giao dịch chưa đúng: thử mã kế tiếp ngay, không báo thiếu chứng thư.
    if (isMissingSignTransaction(statusRes.data)) {
      lockedPollId = null;
      missesInRound += 1;
      if (missesInRound < pollCandidates.length) continue;
      missesInRound = 0;
      continue;
    }
    missesInRound = 0;
    if (!lockedPollId) lockedPollId = pollId;

    // Vẫn chờ user duyệt trên app (KHÔNG continue mọi status 200 — lỗi cũ làm bỏ qua SUCCESS)
    if (isWaitingStatus(statusRes.data) || (statusCode === 200 && signaturesByDocId.size === 0)) {
      continue;
    }

    if (Number.isFinite(statusCode) && statusCode !== 200) {
      throw new ValidationError(describeSmartCaFailure(statusRes.data, statusRes.status));
    }
  }

  const lastStatusText = parseGatewayError(lastPayload, '');
  const timeoutSec = Math.round(pollTimeoutMs / 1000);
  const timeoutLabel =
    timeoutSec >= 60 && timeoutSec % 60 === 0
      ? `${timeoutSec / 60} phút`
      : `${timeoutSec} giây`;
  throw new ValidationError(
    `Hết thời gian chờ xác nhận (${timeoutLabel}) trên ứng dụng VNPT SmartCA` +
      (lastStatusText ? ` (trạng thái cuối: ${lastStatusText})` : '') +
      '. Yêu cầu ký đã được gửi lên VNPT SmartCA — vui lòng mở app VNPT SmartCA trên điện thoại vào mục "Giao dịch chờ ký" để bấm xác nhận rồi thử lại.',
  );
};

/**
 * Gửi yêu cầu ký 1 hash → chờ user duyệt trên app VNPT SmartCA → lấy signature_value.
 */
export const signHashWithVnptSmartCa = async ({
  userId,
  documentHashHex,
  docId,
  transactionDesc,
  serialNumber,
  pollIntervalMs = 3000,
  pollTimeoutMs = SMARTCA_DEFAULT_POLL_TIMEOUT_MS,
}) => {
  const resolvedDocId = String(docId || `DOC_${crypto.randomUUID()}`).slice(0, 64);
  const batch = await signHashesBatchWithVnptSmartCa({
    userId,
    serialNumber,
    files: [{ docId: resolvedDocId, documentHashHex }],
    transactionDesc: transactionDesc || `Ky so ho so ${resolvedDocId}`,
    pollIntervalMs,
    pollTimeoutMs,
  });

  const signed =
    batch.signaturesByDocId.get(resolvedDocId) || [...batch.signaturesByDocId.values()][0];
  if (!signed?.signatureValue) {
    throw new ValidationError('Không nhận được giá trị chữ ký từ VNPT SmartCA');
  }

  return {
    transactionId: batch.transactionId,
    pollId: batch.pollId,
    docId: resolvedDocId,
    signatureValue: signed.signatureValue,
    timestampSignature: signed.timestampSignature || null,
    certSerial: batch.certSerial,
    raw: batch.raw,
  };
};
