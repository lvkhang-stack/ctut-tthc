import * as authService from './auth.service.js';
import { successResponse } from '../../shared/utils/apiResponse.js';
import { HTTP_STATUS } from '../../shared/constants/httpStatus.js';
import { writeAuditLog, auditContextFromReq } from '../auditLogs/auditLog.service.js';
import { getAdminPortalUrl } from '../../config/clientUrls.js';

const detectPortalFromReferer = (referer) => {
  const raw = String(referer || '').trim();
  if (!raw) return 'student';

  try {
    const adminBase = getAdminPortalUrl().replace(/\/+$/, '');
    if (adminBase && raw.toLowerCase().startsWith(`${adminBase.toLowerCase()}/`)) {
      return 'admin';
    }
    if (adminBase && raw.toLowerCase() === adminBase.toLowerCase()) {
      return 'admin';
    }
  } catch {
    // Fallback sang kiểm tra đường dẫn bên dưới
  }

  return /\/(vcgv|admin)(\/|$)/i.test(raw) ? 'admin' : 'student';
};

export const login = async (req, res) => {
  const result = await authService.login(req.body);
  void writeAuditLog({
    userId: result?.user?.id || result?.user?._id || null,
    action: 'auth.login',
    entityType: 'User',
    entityId: result?.user?.id || result?.user?._id || null,
    metadata: { email: result?.user?.email, role: result?.user?.role, method: 'password' },
    ...auditContextFromReq(req),
  });
  return successResponse(res, result, 'Login successful', HTTP_STATUS.OK);
};

export const googleLogin = async (req, res) => {
  const detectedPortal = detectPortalFromReferer(req.get('referer'));
  const result = await authService.googleLogin({
    ...req.body,
    portal: req.body?.portal || detectedPortal,
  });
  void writeAuditLog({
    userId: result?.user?.id || result?.user?._id || null,
    action: 'auth.login',
    entityType: 'User',
    entityId: result?.user?.id || result?.user?._id || null,
    metadata: { email: result?.user?.email, role: result?.user?.role, method: 'google' },
    ...auditContextFromReq(req),
  });
  return successResponse(res, result, 'Google login successful', HTTP_STATUS.OK);
};

export const refresh = async (req, res) => {
  const result = await authService.refreshToken(req.body.refreshToken);
  return successResponse(res, result, 'Token refreshed');
};

export const logout = async (req, res) => {
  await authService.logout(req.user.id);
  return successResponse(res, null, 'Logout successful');
};

export const getMe = async (req, res) => {
  const user = await authService.getMe(req.user.id);
  return successResponse(res, user);
};

export const forgotPassword = async (req, res) => {
  const { accountEmail, recipientEmail, email } = req.body;
  const result = await authService.forgotPassword({
    accountEmail: accountEmail ?? email,
    recipientEmail: recipientEmail || undefined,
  });
  return successResponse(res, result, result.message);
};

export const verifyResetToken = async (req, res) => {
  const result = await authService.verifyResetToken(req.query.token);
  return successResponse(res, result);
};

export const resetPassword = async (req, res) => {
  const result = await authService.resetPassword(req.body);
  void writeAuditLog({
    action: 'auth.reset_password',
    entityType: 'User',
    metadata: { success: true },
    ...auditContextFromReq(req),
  });
  return successResponse(res, result, result.message);
};
