import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import config from '../../config/index.js';

const tooMany = (message) => ({
  success: false,
  error: { code: 'RATE_LIMIT', message },
});

/** Đã đăng nhập thì đếm theo tài khoản, tránh một IP trường làm nghẽn cả lớp. */
const clientKey = (req) => {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ') && config.jwt.secret) {
    try {
      const decoded = jwt.verify(header.slice(7), config.jwt.secret);
      if (decoded?.id) return `user:${decoded.id}`;
    } catch {
      /* token hỏng: đếm theo IP */
    }
  }
  return `ip:${req.ip || 'unknown'}`;
};

/** Đếm theo (IP + email) để hàng trăm sinh viên cùng Wi-Fi/NAT trường không bị khóa lẫn nhau. */
export const authIdentityKey = (prefix) => (req) => {
  const rawEmail = req.body?.email || req.body?.username || '';
  const email = String(rawEmail).trim().toLowerCase().slice(0, 120);
  const ip = req.ip || 'unknown';
  if (email) return `${prefix}:${ip}:${email}`;
  return `${prefix}:ip:${ip}`;
};

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: authIdentityKey('login'),
  message: tooMany('Quá nhiều lần đăng nhập sai. Vui lòng thử lại sau 15 phút.'),
});

export const forgotPasswordRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: authIdentityKey('forgot'),
  message: tooMany('Quá nhiều yêu cầu đặt lại mật khẩu. Vui lòng thử lại sau 15 phút.'),
});

export const refreshRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientKey,
  message: tooMany('Quá nhiều lần làm mới phiên. Vui lòng đăng nhập lại.'),
});

export const passwordChangeRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientKey,
  message: tooMany('Quá nhiều lần đổi mật khẩu. Vui lòng thử lại sau.'),
});

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientKey,
  message: tooMany('Quá nhiều yêu cầu. Vui lòng thử lại sau một phút.'),
});
