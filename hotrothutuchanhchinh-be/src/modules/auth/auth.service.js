import crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import config from '../../config/index.js';
import * as authRepository from './auth.repository.js';
import PasswordReset from './passwordReset.model.js';
import User from '../users/user.model.js';
import { comparePassword, hashPassword } from '../../shared/utils/hashPassword.js';
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
} from '../../shared/utils/generateToken.js';
import {
  UnauthorizedError,
  ValidationError,
  NotFoundError,
} from '../../shared/errors/AppError.js';
import { ROLE_PERMISSIONS } from '../../config/roles.js';
import { assertCtutEmail, assertStandardEmail } from '../../shared/validators/ctutEmail.js';
import { ROLES } from '../../config/roles.js';
import { sendPasswordResetEmail } from '../../shared/services/emailService.js';
import { ensureStudentUserLinked } from '../users/studentProfile.service.js';
import { persistMissingOrgDisplayNames } from '../users/user.service.js';
import { getAdminPortalUrl, getStudentPortalUrl } from '../../config/clientUrls.js';

const isValidEmailFormat = (email) =>
  typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const GENERIC_FORGOT_MESSAGE =
  'Liên kết đặt lại mật khẩu đã được gửi đến email đã đăng ký.';

const hashToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

const googleClient = new OAuth2Client();

const formatUser = (user) => ({
  _id: user._id,
  email: user.email,
  fullName: user.fullName,
  role: user.role,
  permissions: ROLE_PERMISSIONS[user.role] || [],
  studentId: user.studentId,
  phone: user.phone,
  department: user.department,
  faculty: user.faculty,
  avatar: user.avatar || '',
  dateOfBirth: user.dateOfBirth,
  gender: user.gender,
  address: user.address,
  lastLoginAt: user.lastLoginAt,
  googleLinked: Boolean(user.googleLinkedAt),
  googleEmail: user.googleEmail || '',
  googlePicture: user.googlePicture || '',
  googleLinkedAt: user.googleLinkedAt,
  signatureImageUrl: user.signatureImageUrl || '',
  initialSignatureImageUrl: user.initialSignatureImageUrl || '',
  mustChangePassword: Boolean(user.mustChangePassword),
  smartCaUserId: user.smartCaUserId || '',
  smartCaVerifiedAt: user.smartCaVerifiedAt || null,
  smartCaCertSubject: user.smartCaCertSubject || '',
});

const AUTH_INPUT_MAX_LENGTH = 80;
const ISSUED_DEFAULT_PASSWORDS = ['Pmtthc@123', 'Student@123'];

/** Tài khoản vẫn dùng mật khẩu cấp sẵn thì bắt đổi ở lần đăng nhập. */
const flagIssuedDefaultPassword = async (user) => {
  if (!user?.password || user.mustChangePassword) return user;
  for (const plain of ISSUED_DEFAULT_PASSWORDS) {
    if (await comparePassword(plain, user.password)) {
      user.mustChangePassword = true;
      await user.save();
      return user;
    }
  }
  return user;
};

const assertAuthInputLength = (value, label) => {
  if (typeof value === 'string' && value.length > AUTH_INPUT_MAX_LENGTH) {
    throw new ValidationError(`${label} tối đa ${AUTH_INPUT_MAX_LENGTH} ký tự`);
  }
};

const buildAuthResponse = async (user, rememberMe = false, extra = {}) => {
  const linkedUser = await persistMissingOrgDisplayNames(await ensureStudentUserLinked(user));
  const payload = { id: String(linkedUser._id), email: linkedUser.email, role: linkedUser.role };
  const accessToken = generateAccessToken(payload);
  const refreshExpiresIn = rememberMe
    ? config.jwt.refreshExpiresIn
    : config.jwt.sessionRefreshExpiresIn;
  const refreshToken = generateRefreshToken(payload, refreshExpiresIn);

  await authRepository.updateRefreshToken(linkedUser._id, hashToken(refreshToken), rememberMe);
  await authRepository.updateLastLogin(linkedUser._id);

  return {
    user: formatUser(linkedUser),
    accessToken,
    refreshToken,
    rememberMe,
    ...extra,
  };
};

const verifyGoogleIdentity = async (idToken) => {
  if (!config.google.clientId) {
    throw new ValidationError('Đăng nhập Google chưa được cấu hình trên hệ thống');
  }
  if (!idToken || typeof idToken !== 'string') {
    throw new ValidationError('Thiếu thông tin xác thực Google');
  }

  let ticket;
  try {
    ticket = await googleClient.verifyIdToken({
      idToken,
      audience: config.google.clientId,
    });
  } catch (error) {
    console.error('[Auth][GoogleVerify]', error?.message || error);
    throw new UnauthorizedError(
      'Token Google không hợp lệ. Kiểm tra GOOGLE_CLIENT_ID trên server trùng với VITE_GOOGLE_CLIENT_ID.',
    );
  }
  const payload = ticket.getPayload();

  if (!payload?.sub || !payload?.email) {
    throw new ValidationError('Không đọc được thông tin tài khoản Google');
  }
  if (!payload.email_verified) {
    throw new ValidationError('Email Google chưa được xác minh');
  }

  const email = payload.email.toLowerCase().trim();
  assertStandardEmail(email);

  return {
    sub: payload.sub,
    email,
    picture: payload.picture || '',
  };
};

export const login = async ({ email, password, rememberMe = false }) => {
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  assertAuthInputLength(normalizedEmail, 'Tài khoản');
  assertAuthInputLength(password, 'Mật khẩu');
  assertStandardEmail(normalizedEmail);

  const user = await authRepository.findByEmail(normalizedEmail);
  if (!user) {
    throw new UnauthorizedError('Email hoặc mật khẩu không đúng');
  }

  if (!user.isActive) {
    throw new UnauthorizedError('Tài khoản đã bị khóa');
  }

  const isMatch = await comparePassword(password, user.password);
  if (!isMatch) {
    throw new UnauthorizedError('Email hoặc mật khẩu không đúng');
  }

  const flagged = await flagIssuedDefaultPassword(user);
  return buildAuthResponse(flagged, rememberMe);
};

const assertGoogleEmailForRole = (email, role) => {
  if (role === ROLES.STUDENT) {
    assertCtutEmail(email);
    return;
  }
  assertStandardEmail(email);
};

export const googleLogin = async ({ idToken, rememberMe = false, portal = 'student' }) => {
  const googleIdentity = await verifyGoogleIdentity(idToken);
  const user = await authRepository.findByEmailWithGoogle(googleIdentity.email);
  let linkedGoogleNow = false;

  const logGoogleLoginDebug = (reason, extra = {}) => {
    if (config.nodeEnv === 'production') return;
    console.log('[Auth][GoogleLogin]', {
      reason,
      matchedUserRole: user?.role || null,
      ...extra,
    });
  };

  if (!user) {
    logGoogleLoginDebug('user_not_found');
    if (googleIdentity.email.endsWith('@student.ctuet.edu.vn')) {
      throw new UnauthorizedError(
        'Email sinh viên này chưa được đăng ký trong hệ thống. Vui lòng liên hệ Phòng CTCT - QLSV - KN để được hỗ trợ.'
      );
    }
    if (portal === 'admin') {
      throw new UnauthorizedError(
        'Email Google này chưa được đăng ký trong hệ thống. Vui lòng dùng email cán bộ được Trường cấp (@ctuet.edu.vn).'
      );
    }
    throw new UnauthorizedError(
      'Email Google này chưa được đăng ký trong hệ thống. Vui lòng dùng email sinh viên được Trường cấp (@student.ctuet.edu.vn).'
    );
  }
  if (!user.isActive) {
    logGoogleLoginDebug('user_inactive');
    throw new UnauthorizedError('Tài khoản đã bị khóa');
  }

  assertGoogleEmailForRole(googleIdentity.email, user.role);

  if (googleIdentity.email !== user.email) {
    logGoogleLoginDebug('email_mismatch');
    throw new UnauthorizedError('Email Google phải trùng với email tài khoản trong hệ thống');
  }

  const linkedToAnotherUser = await authRepository.findByGoogleSub(googleIdentity.sub);
  if (
    linkedToAnotherUser &&
    linkedToAnotherUser._id.toString() !== user._id.toString()
  ) {
    // Liên kết cũ còn sót sau khi đổi email tài khoản nội bộ.
    if (linkedToAnotherUser.email !== googleIdentity.email) {
      await authRepository.unlinkGoogleLink(linkedToAnotherUser._id);
      logGoogleLoginDebug('cleared_stale_google_link', {
        linkedUserEmail: linkedToAnotherUser.email || null,
      });
    } else {
      logGoogleLoginDebug('google_sub_linked_elsewhere', {
        linkedUserEmail: linkedToAnotherUser.email || null,
      });
      throw new UnauthorizedError('Tài khoản Google này đã được liên kết với tài khoản khác');
    }
  }

  // Tự liên kết Google ngay ở bước đăng nhập đầu tiên nếu email trùng tài khoản hệ thống.
  let dirty = false;
  if (!user.googleSub || !user.googleLinkedAt) {
    user.googleSub = googleIdentity.sub;
    user.googleEmail = googleIdentity.email;
    user.googlePicture = googleIdentity.picture;
    user.googleLinkedAt = new Date();
    dirty = true;
    logGoogleLoginDebug('linked_now');
    linkedGoogleNow = true;
  } else if (user.googleSub !== googleIdentity.sub) {
    logGoogleLoginDebug('google_sub_mismatch_existing_link');
    throw new UnauthorizedError('Tài khoản Google không khớp với tài khoản đã liên kết');
  }

  // Đăng nhập bằng Google đã được Google xác thực chính chủ — không ép đổi mật khẩu hệ thống lần đầu.
  // (Nếu sau này người dùng tự đăng nhập thủ công bằng mật khẩu mặc định Pmtthc@123, hàm login() vẫn yêu cầu đổi mật khẩu.)
  if (user.mustChangePassword) {
    user.mustChangePassword = false;
    dirty = true;
  }
  if (dirty) {
    await user.save();
  }

  logGoogleLoginDebug('login_success', { linkedGoogleNow });
  return buildAuthResponse(user, rememberMe, { linkedGoogleNow });
};

const refreshTokenMatches = (stored, token) => {
  if (!stored || !token || typeof stored !== 'string' || typeof token !== 'string') {
    return false;
  }
  const hashed = hashToken(token);
  const a = Buffer.from(stored, 'utf8');
  const b = Buffer.from(hashed, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

export const refreshToken = async (token) => {
  const decoded = verifyRefreshToken(token);
  const user = await authRepository.findByIdWithSession(decoded.id);

  if (!user || !user.isActive || !refreshTokenMatches(user.refreshToken, token)) {
    throw new UnauthorizedError('Invalid refresh token');
  }

  const payload = { id: String(user._id), email: user.email, role: user.role };
  const refreshExpiresIn = user.rememberSession
    ? config.jwt.refreshExpiresIn
    : config.jwt.sessionRefreshExpiresIn;
  const newRefreshToken = generateRefreshToken(payload, refreshExpiresIn);
  await authRepository.updateRefreshToken(user._id, hashToken(newRefreshToken), user.rememberSession);

  return {
    accessToken: generateAccessToken(payload),
    refreshToken: newRefreshToken,
  };
};

export const logout = async (userId) => {
  await authRepository.updateRefreshToken(userId, null, false);
};

export const getMe = async (userId) => {
  const user = await authRepository.findById(userId);
  if (!user || !user.isActive) throw new UnauthorizedError('Tài khoản không tồn tại hoặc đã bị khóa');
  const linkedUser = await persistMissingOrgDisplayNames(await ensureStudentUserLinked(user));
  return formatUser(linkedUser);
};

export const forgotPassword = async ({ accountEmail, recipientEmail }) => {
  if (!isValidEmailFormat(accountEmail)) {
    throw new ValidationError('Email tài khoản không đúng định dạng');
  }
  if (recipientEmail && !isValidEmailFormat(recipientEmail)) {
    throw new ValidationError('Email nhận liên kết không đúng định dạng');
  }

  const normalizedAccountEmail = accountEmail.toLowerCase().trim();
  const user = await User.findOne({ email: normalizedAccountEmail, isActive: true });

  // Không tạo token hay gửi email nếu tài khoản không tồn tại (chống spam & enumeration).
  if (!user) {
    return { message: GENERIC_FORGOT_MESSAGE };
  }

  const allowedRecipients = new Set([user.email.toLowerCase().trim()]);
  if (user.googleLinkedAt && user.googleEmail && isValidEmailFormat(user.googleEmail)) {
    allowedRecipients.add(user.googleEmail.toLowerCase().trim());
  }

  const normalizedRecipientEmail = recipientEmail
    ? recipientEmail.toLowerCase().trim()
    : user.email.toLowerCase().trim();

  if (!allowedRecipients.has(normalizedRecipientEmail)) {
    throw new ValidationError(
      'Email nhận liên kết phải trùng với email tài khoản hoặc email Google đã liên kết với tài khoản này',
    );
  }

  await PasswordReset.updateMany(
    { accountEmail: normalizedAccountEmail, usedAt: null },
    { $set: { usedAt: new Date() } },
  );

  const rawToken = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

  const resetRecord = await PasswordReset.create({
    userId: user._id,
    accountEmail: normalizedAccountEmail,
    recipientEmail: normalizedRecipientEmail,
    tokenHash: hashToken(rawToken),
    expiresAt,
  });

  const resetUrl = `${getAdminPortalUrl()}/auth/reset-password?token=${rawToken}`;
  try {
    await sendPasswordResetEmail({
      to: normalizedRecipientEmail,
      resetUrl,
      fullName: user.fullName ?? 'Quý người dùng',
    });
  } catch (err) {
    await PasswordReset.deleteOne({ _id: resetRecord._id }).catch(() => {});
    console.error('[Auth] Gửi email đặt lại mật khẩu thất bại:', err?.message || err);
    throw new ValidationError('Hiện chưa gửi được email đặt lại mật khẩu. Vui lòng thử lại sau hoặc liên hệ Phòng Công tác chính trị - Quản lý sinh viên - Khởi nghiệp.');
  }

  return { message: GENERIC_FORGOT_MESSAGE };
};

export const verifyResetToken = async (token) => {
  if (!token || typeof token !== 'string') throw new ValidationError('Token không hợp lệ');

  const record = await PasswordReset.findOne({
    tokenHash: hashToken(token),
    usedAt: null,
    expiresAt: { $gt: new Date() },
    userId: { $ne: null },
  });

  if (!record) {
    throw new NotFoundError('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn');
  }

  return { valid: true, accountEmail: record.accountEmail };
};

export const resetPassword = async ({ token, password }) => {
  if (!token || typeof token !== 'string') throw new ValidationError('Token không hợp lệ');
  if (!password || typeof password !== 'string' || password.length < 8) {
    throw new ValidationError('Mật khẩu phải có ít nhất 8 ký tự');
  }
  assertAuthInputLength(password, 'Mật khẩu mới');

  if (ISSUED_DEFAULT_PASSWORDS.includes(password)) {
    throw new ValidationError('Mật khẩu mới không được trùng mật khẩu mặc định của hệ thống');
  }

  const record = await PasswordReset.findOneAndUpdate(
    {
      tokenHash: hashToken(token),
      usedAt: null,
      expiresAt: { $gt: new Date() },
      userId: { $ne: null },
    },
    { $set: { usedAt: new Date() } },
    { new: true },
  );

  if (!record) {
    throw new NotFoundError('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn');
  }

  const targetUser = await User.findById(record.userId).select('isActive');
  if (!targetUser || targetUser.isActive === false) {
    throw new UnauthorizedError('Tài khoản đã bị khóa hoặc không tồn tại');
  }

  const hashedPassword = await hashPassword(password);
  await User.findByIdAndUpdate(record.userId, {
    password: hashedPassword,
    mustChangePassword: false,
    refreshToken: null,
    rememberSession: false,
  });

  return { message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại.' };
};
