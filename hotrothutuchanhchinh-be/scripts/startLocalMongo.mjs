import fs from 'fs';
import path from 'path';
import { MongoMemoryServer } from 'mongodb-memory-server';

const dbPath = path.resolve(process.cwd(), '.local-mongo-data');
fs.mkdirSync(dbPath, { recursive: true });

const mongod = await MongoMemoryServer.create({
  instance: {
    ip: '127.0.0.1',
    port: 27017,
    dbName: 'tthc_db',
    dbPath,
    storageEngine: 'wiredTiger',
  },
});

const uri = mongod.getUri('tthc_db');
console.log(`[LocalMongo] Running persistent MongoDB at ${uri}`);
console.log(`[LocalMongo] Data directory: ${dbPath}`);

const shutdown = async () => {
  console.log('\n[LocalMongo] Stopping...');
  await mongod.stop();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
