import jwt from 'jsonwebtoken';
import config from '../../config/index.js';
import User from '../../modules/users/user.model.js';
import { AppError, UnauthorizedError } from '../errors/AppError.js';

const ALLOWED = new Set([
  'GET /auth/me',
  'POST /auth/logout',
  'POST /auth/refresh',
  'GET /users/me',
  'PATCH /users/me/password',
]);

/** Chặn API khác cho đến khi tài khoản đổi mật khẩu mặc định, đồng thời xác thực trạng thái hoạt động. */
export const blockUntilPasswordChanged = async (req, _res, next) => {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) return next();

    let decoded;
    try {
      decoded = jwt.verify(header.slice(7), config.jwt.secret);
    } catch {
      return next();
    }

    req._verifiedToken = decoded;

    const user = await User.findById(decoded.id)
      .select('isActive role email mustChangePassword')
      .lean();
    req._authUser = user || null;

    const key = `${req.method} ${req.path}`;
    if (key === 'POST /auth/logout') return next();

    if (!user || !user.isActive) {
      return next(new UnauthorizedError('Tài khoản không tồn tại hoặc đã bị khóa'));
    }

    if (ALLOWED.has(key)) return next();

    if (!user.mustChangePassword) return next();

    return next(
      new AppError(
        'Vui lòng đổi mật khẩu trước khi tiếp tục sử dụng hệ thống',
        403,
        'MUST_CHANGE_PASSWORD',
      ),
    );
  } catch (err) {
    return next(err);
  }
};
