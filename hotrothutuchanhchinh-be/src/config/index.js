const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

export default {
  nodeEnv,
  isProduction,
  appVersion:
    (process.env.APP_VERSION || process.env.RENDER_GIT_COMMIT || '').trim().slice(0, 12) || 'local',
  port: parseInt(process.env.PORT, 10) || 5000,
  mongoUri: process.env.MONGO_URI,
  jwt: {
    secret: process.env.JWT_SECRET,
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || '30m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
    sessionRefreshExpiresIn: process.env.JWT_SESSION_REFRESH_EXPIRES_IN || '8h',
  },
  // Chặn ký số giả lập (mock) ở môi trường production trừ khi cố tình bật (VD: môi trường UAT/staging)
  allowMockSignatures:
    process.env.ALLOW_MOCK_SIGNATURES === 'true'
      ? true
      : process.env.ALLOW_MOCK_SIGNATURES === 'false'
        ? false
        : !isProduction,
  clientUrls: (() => {
    const raw = (process.env.CLIENT_URL || 'http://localhost:5173').trim();
    const withoutKeyPrefix = raw.replace(/^CLIENT_URL\s*=\s*/i, '');
    const urls = withoutKeyPrefix
      .split(',')
      .map((url) => url.trim().replace(/^CLIENT_URL\s*=\s*/i, ''))
      .filter(Boolean);
    return urls.length > 0 ? urls : ['http://localhost:5173'];
  })(),
  get clientUrl() {
    return this.clientUrls[0];
  },
  corsAllowVercelPreviews: process.env.CORS_ALLOW_VERCEL_PREVIEWS === 'true',
  corsVercelProjectPrefix: (process.env.CORS_VERCEL_PROJECT_PREFIX || '').trim().toLowerCase(),
  upload: {
    dir: process.env.UPLOAD_DIR || './uploads',
    maxFileSize: parseInt(process.env.MAX_FILE_SIZE, 10) || 10485760,
    storageMode: (process.env.STORAGE_MODE || '').trim().toLowerCase() || 'auto',
  },
  smtp: {
    host: (process.env.SMTP_HOST || '').trim(),
    port: parseInt(process.env.SMTP_PORT, 10) || 587,
    user: (process.env.SMTP_USER || '').trim(),
    pass: (process.env.SMTP_PASS || '').replace(/\s+/g, ''),
    from: (process.env.EMAIL_FROM || '').trim(),
  },
  brevo: {
    apiKey: (process.env.BREVO_API_KEY || '').trim(),
    senderEmail: (process.env.BREVO_SENDER_EMAIL || '').trim(),
  },
  google: {
    clientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  },
  ca: {
    // Legacy aliases — ưu tiên SMARTCA_* bên dưới
    apiUrl: process.env.CA_API_URL || process.env.SMARTCA_API_BASE || '',
    apiKey: process.env.CA_API_KEY || process.env.SMARTCA_CLIENT_SECRET || '',
  },
  smartCa: {
    /** Production: https://gwsca.vnpt.vn/sca/sp769 — UAT: https://rmgateway.vnptit.vn/sca/sp769 */
    apiBase: (
      process.env.SMARTCA_API_BASE ||
      process.env.CA_API_URL ||
      'https://gwsca.vnpt.vn/sca/sp769'
    ).trim(),
    clientId: (process.env.SMARTCA_CLIENT_ID || '').trim(),
    clientSecret: (process.env.SMARTCA_CLIENT_SECRET || process.env.CA_API_KEY || '').trim(),
    mobileCode: (process.env.SMARTCA_MOBILE_CODE || '').trim(),
    /**
     * Mã CCCD/MST mô phỏng quy trình ký VNPT SmartCA (không gọi API VNPT thật, delay mô phỏng 10s).
     * Khi vận hành chính thức, đặt SMARTCA_DEMO_USER_IDS=off trong .env để tắt hoàn toàn.
     */
    demoUserIds: (() => {
      const raw = process.env.SMARTCA_DEMO_USER_IDS;
      if (raw !== undefined) {
        const trimmed = String(raw).trim();
        if (!trimmed || /^(off|false|none|0)$/i.test(trimmed)) return [];
        return trimmed
          .split(',')
          .map((s) => s.trim().replace(/[\s.-]/g, ''))
          .filter(Boolean);
      }
      return ['001122334455', '00112233445566778899'];
    })(),
    demoDelayMs: (() => {
      const parsed = parseInt(process.env.SMARTCA_DEMO_DELAY_MS ?? '10000', 10);
      return Number.isFinite(parsed) && parsed >= 0 ? Math.min(60_000, parsed) : 10_000;
    })(),
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  },
  log: {
    dir: process.env.LOG_DIR || './logs',
    level: process.env.LOG_LEVEL || 'info',
  },
  ssl: {
    keyPath: process.env.SSL_KEY_PATH,
    certPath: process.env.SSL_CERT_PATH,
  },
  /** Ký số PAdES (VNPT SmartCA) cho sinh viên (mặc định bật; đặt ENABLE_STUDENT_SMARTCA=false để tắt) */
  studentDigitalSignature: {
    enabled: process.env.ENABLE_STUDENT_SMARTCA !== 'false',
  },
};
