import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDatabase } from '../src/config/database.js';
import { syncCtutOrganizationCatalog } from '../src/modules/organization/ctutCatalogSync.service.js';

const run = async () => {
  await connectDatabase();
  const result = await syncCtutOrganizationCatalog();
  console.log('[SyncCtutOrg] Hoàn tất đồng bộ cơ cấu tổ chức CTUT:', result);
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error('[SyncCtutOrg] Lỗi:', err?.message || err);
  process.exit(1);
});
