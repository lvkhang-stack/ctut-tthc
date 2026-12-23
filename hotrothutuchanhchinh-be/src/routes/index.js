import fs from 'fs';
import { Router } from 'express';
import authRoutes from '../modules/auth/auth.routes.js';
import userRoutes from '../modules/users/user.routes.js';
import workflowRoutes from '../modules/workflows/workflow.routes.js';
import notificationRoutes from '../modules/notifications/notification.routes.js';
import dashboardRoutes from '../modules/dashboard/dashboard.routes.js';
import reportRoutes from '../modules/reports/report.routes.js';
import auditLogRoutes from '../modules/auditLogs/auditLog.routes.js';
import organizationRoutes from '../modules/organization/organization.routes.js';
import importFormRoutes from '../modules/importForms/loaidon.route.js';
import convertFileAndSubmitRoutes from '../modules/convertFileAndSubmit/convertFileAndSubmit.route.js';
import signatureRoutes from '../modules/signatures/signature.routes.js';
import settingsRoutes from '../modules/settings/settings.routes.js';
import chatbotRoutes from '../modules/chatbot/chatbot.routes.js';
import documentNumberRoutes from '../modules/documentNumbers/documentNumber.routes.js';
import publicVerifyRoutes from '../modules/documentNumbers/publicVerify.routes.js';
import mongoose from 'mongoose';
import config from '../config/index.js';
import { getPdfConverterInfo } from '../modules/convertFileAndSubmit/pdfConvert.js';
import { resolveLocalMediaPath } from '../shared/storage/localMediaStorage.js';
import { blockUntilPasswordChanged } from '../shared/middlewares/requirePasswordChanged.js';
import { apiRateLimiter } from '../shared/middlewares/rateLimiter.js';

const router = Router();

router.get('/health', (_req, res) => {
  const emailProvider = config.brevo.apiKey
    ? 'brevo'
    : config.smtp.host && config.smtp.user && config.smtp.pass
      ? 'smtp'
      : 'none';
  const dbReady = mongoose.connection.readyState === 1;
  const pdfConverter = getPdfConverterInfo();

  res.json({
    success: true,
    message: 'PM_TTHC2 API is running',
    emailProvider,
    db: dbReady ? 'connected' : 'connecting',
    libreOffice: pdfConverter.available ? 'ready' : 'missing',
    pdfConverter: pdfConverter.engine,
    version: config.appVersion,
  });
});

router.get('/media/:category/:filename', (req, res) => {
  const { category, filename } = req.params;
  const resolved = resolveLocalMediaPath(`/api/v1/media/${category}/${filename}`);
  if (!resolved || !fs.existsSync(resolved)) {
    return res.status(404).json({ success: false, message: 'Không tìm thấy tệp media' });
  }
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.sendFile(resolved);
});

router.use(apiRateLimiter);
router.use('/public', publicVerifyRoutes);
router.use(blockUntilPasswordChanged);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/workflows', workflowRoutes);
router.use('/signatures', signatureRoutes);
router.use('/notifications', notificationRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/reports', reportRoutes);
router.use('/audit-logs', auditLogRoutes);
router.use('/organization', organizationRoutes);
router.use('/import-forms', importFormRoutes);
router.use('/convert-file-and-submit', convertFileAndSubmitRoutes);
router.use('/settings', settingsRoutes);
router.use('/chatbot', chatbotRoutes);
router.use('/document-numbers', documentNumberRoutes);

export default router;
