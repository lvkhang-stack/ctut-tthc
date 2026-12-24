import jwt from 'jsonwebtoken';
import config from '../../config/index.js';
import User from '../../modules/users/user.model.js';
import { UnauthorizedError } from '../errors/AppError.js';

export const authenticate = async (req, _res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedError('Vui lòng đăng nhập để tiếp tục.');
    }

    const token = authHeader.split(' ')[1];
    const decoded = req._verifiedToken || jwt.verify(token, config.jwt.secret);

    let authUser = req._authUser;
    if (authUser === undefined) {
      authUser = await User.findById(decoded.id)
        .select('isActive role email mustChangePassword')
        .lean();
      req._authUser = authUser || null;
    }

    if (!authUser || !authUser.isActive) {
      throw new UnauthorizedError('Tài khoản không tồn tại hoặc đã bị khóa');
    }

    req.user = {
      ...decoded,
      id: String(authUser._id),
      email: authUser.email,
      role: authUser.role,
    };
    next();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return next(error);
    }
    next(new UnauthorizedError('Phiên đăng nhập không hợp lệ hoặc đã hết hạn.'));
  }
};
