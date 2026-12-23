import config from './index.js';
import { getAdminPortalUrl, getClientUrls, getStudentPortalUrl } from './clientUrls.js';
import { isLibreOfficeAvailable } from '../modules/convertFileAndSubmit/pdfConvert.js';
import { isVnptSmartCaConfigured } from '../modules/signatures/vnptSmartCa.client.js';

const WEAK_SECRETS = new Set([
  'your-super-secret-jwt-key-change-in-production',
  'your-refresh-secret-key-change-in-production',
  'secret',
  'jwt_secret',
  'changeme',
  '123456',
]);

/**
 * Kiểm tra cấu hình môi trường lúc khởi động hoặc khi chạy preflight (npm run check:prod).
 * Trả về { errors: string[], warnings: string[] }.
 */
export const evaluateRuntimeEnv = (cfg = config) => {
  const errors = [];
  const warnings = [];
  const isProd = cfg.nodeEnv === 'production';

  if (!cfg.mongoUri) {
    errors.push('Thiếu MONGO_URI (chuỗi kết nối MongoDB).');
  }

  const jwtSecret = String(cfg.jwt?.secret || '').trim();
  const jwtRefreshSecret = String(cfg.jwt?.refreshSecret || '').trim();

  if (!jwtSecret) {
    errors.push('Thiếu JWT_SECRET.');
  } else if (isProd && (jwtSecret.length < 32 || WEAK_SECRETS.has(jwtSecret.toLowerCase()))) {
    errors.push('JWT_SECRET ở production phải dài tối thiểu 32 ký tự và không dùng giá trị mẫu.');
  }

  if (!jwtRefreshSecret) {
    errors.push('Thiếu JWT_REFRESH_SECRET.');
  } else if (
    isProd &&
    (jwtRefreshSecret.length < 32 || WEAK_SECRETS.has(jwtRefreshSecret.toLowerCase()))
  ) {
    errors.push(
      'JWT_REFRESH_SECRET ở production phải dài tối thiểu 32 ký tự và không dùng giá trị mẫu.',
    );
  }

  if (jwtSecret && jwtRefreshSecret && jwtSecret === jwtRefreshSecret) {
    if (isProd) {
      errors.push('JWT_SECRET và JWT_REFRESH_SECRET ở production phải khác nhau.');
    } else {
      warnings.push('JWT_SECRET và JWT_REFRESH_SECRET đang giống nhau.');
    }
  }

  const clientUrls = getClientUrls();
  if (isProd) {
    const hasLocalhost = clientUrls.some((u) => /localhost|127\.0\.0\.1/i.test(u));
    if (!clientUrls.length || hasLocalhost) {
      warnings.push(
        'CLIENT_URL đang chứa localhost hoặc rỗng — cần điền domain HTTPS thật của Admin Portal và Student Portal.',
      );
    }
    if (!process.env.ADMIN_PORTAL_URL || !process.env.STUDENT_PORTAL_URL) {
      warnings.push(
        'Nên cấu hình rõ ADMIN_PORTAL_URL và STUDENT_PORTAL_URL để link trong email thông báo/quên mật khẩu luôn trỏ đúng cổng.',
      );
    }
    if (cfg.corsAllowVercelPreviews && !cfg.corsVercelProjectPrefix) {
      warnings.push(
        'CORS_ALLOW_VERCEL_PREVIEWS=true nhưng chưa có CORS_VERCEL_PROJECT_PREFIX (sẽ bị chặn ở production).',
      );
    }
  }

  const cloudinaryReady = Boolean(
    cfg.cloudinary?.cloudName && cfg.cloudinary?.apiKey && cfg.cloudinary?.apiSecret,
  );
  const explicitLocalStorage = cfg.upload?.storageMode === 'local';
  const storageReady = cloudinaryReady || explicitLocalStorage;
  if (!storageReady) {
    warnings.push(
      'Chưa chỉ định STORAGE_MODE=local (lưu trên ổ đĩa server Linux) hoặc cấu hình CLOUDINARY_*. Trên VPS Linux nên đặt STORAGE_MODE=local và UPLOAD_DIR=/var/www/tthc/data/uploads kèm sao lưu định kỳ.',
    );
  }

  const emailReady = Boolean(
    cfg.brevo?.apiKey || (cfg.smtp?.host && cfg.smtp?.user && cfg.smtp?.pass),
  );
  if (!emailReady) {
    warnings.push(
      'Chưa cấu hình Email (BREVO_API_KEY hoặc SMTP_*) — tính năng quên mật khẩu và gửi email thông báo tiến độ sẽ không hoạt động.',
    );
  }

  if (!isVnptSmartCaConfigured()) {
    warnings.push(
      cfg.allowMockSignatures
        ? 'Chưa cấu hình VNPT SmartCA (SMARTCA_CLIENT_ID / SMARTCA_CLIENT_SECRET) — đang cho phép chế độ ký số mô phỏng (MOCK).'
        : 'Chưa cấu hình VNPT SmartCA (SMARTCA_CLIENT_ID / SMARTCA_CLIENT_SECRET) — ký số PAdES sẽ bị từ chối ở production cho tới khi khai báo thông tin partner VNPT.',
    );
  } else if (isProd && cfg.allowMockSignatures) {
    warnings.push(
      'ALLOW_MOCK_SIGNATURES=true đang bật ở production — nên tắt (=false) để đảm bảo mọi chữ ký số đều hợp pháp qua VNPT SmartCA.',
    );
  }

  if (!cfg.google?.clientId) {
    warnings.push('Chưa cấu hình GOOGLE_CLIENT_ID — đăng nhập/liên kết bằng Google sẽ bị tắt.');
  }

  if (!isLibreOfficeAvailable()) {
    warnings.push(
      'Chưa phát hiện LibreOffice (soffice) — chuyển đổi mẫu DOCX → PDF sẽ không hoạt động (đã được cài sẵn khi chạy bằng Dockerfile).',
    );
  }

  return {
    errors,
    warnings,
    summary: {
      nodeEnv: cfg.nodeEnv,
      adminPortalUrl: getAdminPortalUrl(),
      studentPortalUrl: getStudentPortalUrl(),
      cloudinaryReady,
      storageMode: cloudinaryReady ? 'cloudinary' : 'local',
      storageReady,
      emailReady,
      smartCaReady: isVnptSmartCaConfigured(),
      libreOfficeReady: isLibreOfficeAvailable(),
      allowMockSignatures: Boolean(cfg.allowMockSignatures),
    },
  };
};

export const validateRuntimeEnvOrExit = (cfg = config) => {
  const { errors, warnings } = evaluateRuntimeEnv(cfg);
  for (const w of warnings) {
    console.warn(`[Config WARN] ${w}`);
  }
  if (errors.length) {
    for (const e of errors) {
      console.error(`[Config ERROR] ${e}`);
    }
    if (cfg.nodeEnv === 'production') {
      throw new Error(`Cấu hình production không hợp lệ (${errors.length} lỗi nghiêm trọng).`);
    }
  }
  return { errors, warnings };
};
