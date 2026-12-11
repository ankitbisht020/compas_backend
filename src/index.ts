import { mkdirSync } from 'node:fs';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDatabase } from './db/client.ts';
import { copySeedImages, seedContent, seedIfEmpty } from './db/seed.ts';
import { createLogger } from './logger.ts';
import { mockPayments } from './services/payments.ts';
import { consoleSms } from './services/sms.ts';

const config = loadConfig();
const log = createLogger(config);

mkdirSync(config.uploadsDir, { recursive: true });

const database = await openDatabase({ url: config.DATABASE_URL, pgliteDir: config.pgliteDir });
await database.migrate();
await seedContent(database.db);
if (!config.isProd && (await seedIfEmpty(database.db))) {
  copySeedImages(config.uploadsDir);
  log.info('Empty database: loaded the demo catalogue and demo traveller (+91 98765 43210).');
}

const app = createApp({ config, db: database.db, log, sms: consoleSms(log), payments: mockPayments() });
const server = app.listen(config.PORT, () => {
  log.info(
    `Compass API on http://localhost:${config.PORT} (${database.kind === 'pglite' ? `embedded Postgres in ${config.pgliteDir}` : 'Postgres'})`,
  );
});

async function shutdown(signal: string) {
  log.info(`${signal}: shutting down`);
  server.close();
  await database.close();
  process.exit(0);
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
