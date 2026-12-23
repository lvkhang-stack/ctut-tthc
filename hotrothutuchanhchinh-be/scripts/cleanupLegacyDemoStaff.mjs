import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDatabase } from '../src/config/database.js';
import { cleanupLegacyDemoStaffAccounts } from '../src/modules/users/legacyDemoStaffCleanup.service.js';

const main = async () => {
  await connectDatabase();
  const result = await cleanupLegacyDemoStaffAccounts();
  console.log('[CleanupDemoStaff] Hoàn tất:', result);
  await mongoose.connection.close();
};

main().catch((err) => {
  console.error('[CleanupDemoStaff] Lỗi:', err?.message || err);
  process.exit(1);
});
