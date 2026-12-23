import config from '../../config/index.js';
import { AppError } from '../errors/AppError.js';
import { errorResponse } from '../utils/apiResponse.js';

const formatMulterErrorMessage = (err) => {
  switch (err.code) {
    case 'LIMIT_FILE_SIZE':
      return 'Tệp tải lên vượt quá dung lượng tối đa cho phép (tối đa 25MB mỗi tệp).';
    case 'LIMIT_FILE_COUNT':
      return 'Số lượng tệp tải lên vượt quá giới hạn cho phép.';
    case 'LIMIT_UNEXPECTED_FILE':
      return `Trường tệp tải lên không hợp lệ (${err.field || 'unknown'}). Nếu máy chủ vừa cập nhật, hãy khởi động lại Backend.`;
    case 'LIMIT_FIELD_VALUE':
      return 'Dữ liệu biểu mẫu gửi lên quá lớn.';
    default:
      return err.message || 'Lỗi tải tệp lên máy chủ.';
  }
};

export const errorHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    return errorResponse(res, err.message, err.statusCode, err.code, err.details || []);
  }

  if (err?.name === 'MulterError') {
    return errorResponse(res, formatMulterErrorMessage(err), 400, err.code || 'UPLOAD_ERROR');
  }

  if (err.name === 'ValidationError') {
    return errorResponse(res, err.message, 422, 'VALIDATION_ERROR');
  }

  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0];
    if (field === 'maGV') {
      return errorResponse(res, 'Mã GV đã tồn tại', 409, 'DUPLICATE_ERROR');
    }
    if (field === 'maSV') {
      return errorResponse(res, 'Mã SV đã tồn tại', 409, 'DUPLICATE_ERROR');
    }
    if (field === 'email') {
      return errorResponse(res, 'Email đã được sử dụng', 409, 'DUPLICATE_ERROR');
    }
    if (field === 'studentId') {
      return errorResponse(
        res,
        'Mã sinh viên đã được sử dụng bởi tài khoản khác',
        409,
        'DUPLICATE_ERROR',
      );
    }
    if (field === 'googleSub') {
      return errorResponse(
        res,
        'Tài khoản Google này đã được liên kết với tài khoản khác',
        409,
        'DUPLICATE_ERROR',
      );
    }
    if (field === 'code' || field?.includes('code')) {
      return errorResponse(res, 'Mã đã tồn tại', 409, 'DUPLICATE_ERROR');
    }
    return errorResponse(res, 'Dữ liệu bị trùng', 409, 'DUPLICATE_ERROR');
  }

  console.error('[Error]', err);
  const msg =
    config.nodeEnv !== 'production' && err?.message
      ? `Lỗi máy chủ: ${err.message}`
      : 'Internal server error';
  return errorResponse(res, msg, 500, 'INTERNAL_ERROR');
};
