import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import https from 'https';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { connectDatabase } from './config/database.js';
import config from './config/index.js';
import { validateRuntimeEnvOrExit } from './config/envValidator.js';
import { getUploadRoot } from './shared/storage/localMediaStorage.js';
import { startTempCleanupScheduler } from './shared/storage/tempCleanup.service.js';
import { startOverdueScanner } from './modules/workflows/workflowOverdue.service.js';

const ensureUploadDirs = () => {
  const base = getUploadRoot();
  for (const sub of [
    '',
    'submissions',
    'generated',
    'signatures',
    'attachments',
    'word-templates',
    'avatars',
    'signature-images',
    'tmp',
    'temp',
  ]) {
    fs.mkdirSync(path.join(base, sub), { recursive: true });
  }
};

let httpServer = null;
let isShuttingDown = false;

const gracefulShutdown = async (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[Server] Received ${signal}. Shutting down gracefully...`);
  const forceTimer = setTimeout(() => {
    console.error('[Server] Forced exit after shutdown timeout');
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  try {
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close(false);
    }
    console.log('[Server] Shutdown complete');
    process.exit(0);
  } catch (err) {
    console.error('[Server] Error during shutdown:', err?.message || err);
    process.exit(1);
  }
};

process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => void gracefulShutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  console.error('[Server] Unhandled promise rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[Server] Uncaught exception:', err);
  if (config.isProduction) {
    void gracefulShutdown('uncaughtException');
  }
});

const startServer = async () => {
  try {
    validateRuntimeEnvOrExit(config);
    ensureUploadDirs();

    const app = createApp();
    const PORT = config.port;
    // Listen trước khi chờ Mongo — cloud health-check dễ timeout nếu bind muộn.
    const onListening = () => {
      console.log(`[Server] Running on port ${PORT} (${config.nodeEnv})`);
      console.log(`[Server] API: http://localhost:${PORT}/api/v1`);
    };

    if (config.ssl?.keyPath && config.ssl?.certPath) {
      const options = {
        key: fs.readFileSync(config.ssl.keyPath),
        cert: fs.readFileSync(config.ssl.certPath),
      };
      httpServer = https.createServer(options, app).listen(PORT, '0.0.0.0', onListening);
    } else {
      httpServer = app.listen(PORT, '0.0.0.0', onListening);
    }
    // Khớp Nginx proxy_read_timeout 360s: đủ 5 phút chờ xác nhận VNPT SmartCA + đóng dấu PDF / cấp lô
    httpServer.requestTimeout = 360_000;

    await connectDatabase();

    try {
      const { default: User } = await import('./modules/users/user.model.js');
      const targetExists = await User.exists({ email: 'admintthc@ctuet.edu.vn' });
      if (!targetExists) {
        const legacyAdmin = await User.findOne({ email: 'admin@ctut.edu.vn', role: 'admin' });
        if (legacyAdmin) {
          legacyAdmin.email = 'admintthc@ctuet.edu.vn';
          await legacyAdmin.save();
          console.log('[AdminSync] Đã cập nhật email Quản trị viên: admin@ctut.edu.vn → admintthc@ctuet.edu.vn');
        }
      }
      const { cleanupLegacyDemoStaffAccounts } = await import(
        './modules/users/legacyDemoStaffCleanup.service.js'
      );
      const cleanupRes = await cleanupLegacyDemoStaffAccounts();
      if (cleanupRes.deleted.length || cleanupRes.deactivated.length) {
        console.log('[AdminSync] Đã dọn tài khoản demo cũ:', cleanupRes);
      }
    } catch (adminSyncErr) {
      console.warn('[AdminSync] Không thể cập nhật email Quản trị viên:', adminSyncErr?.message || adminSyncErr);
    }

    try {
      const { syncCtutOrganizationCatalog } = await import(
        './modules/organization/ctutCatalogSync.service.js'
      );
      const syncRes = await syncCtutOrganizationCatalog();
      const totalChanges =
        syncRes.phongCreated +
        syncRes.phongUpdated +
        syncRes.khoaCreated +
        syncRes.khoaUpdated +
        syncRes.legacyKhoaDeactivated;
      if (totalChanges > 0) {
        console.log('[OrgSync] Đã đồng bộ cơ cấu tổ chức CTUT:', syncRes);
      }
    } catch (syncErr) {
      console.warn('[OrgSync] Không thể đồng bộ danh mục đơn vị CTUT:', syncErr?.message || syncErr);
    }

    startOverdueScanner();
    startTempCleanupScheduler();

    const { warmLibreOffice } = await import(
      './modules/convertFileAndSubmit/pdfConvert.js'
    );
    warmLibreOffice();
  } catch (error) {
    console.error('[Server] Failed to start:', error.message);
    process.exit(1);
  }
};

startServer();
