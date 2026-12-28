import * as authService from './auth.service.js';
import { successResponse } from '../../shared/utils/apiResponse.js';
import { HTTP_STATUS } from '../../shared/constants/httpStatus.js';
import { writeAuditLog, auditContextFromReq } from '../auditLogs/auditLog.service.js';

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
  const referer = String(req.get('referer') || '');
  const detectedPortal = /\/admin(\/|$)/i.test(referer) ? 'admin' : 'student';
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
