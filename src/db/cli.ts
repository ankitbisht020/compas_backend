/**
 *   npm run db:migrate   apply pending migrations
 *   npm run db:seed      load demo data into an empty database
 *   npm run db:reset     wipe all data and load demo data again (refused in production)
 */
import { loadConfig } from '../config.ts';
import { openDatabase } from './client.ts';
import { clearDatabase, copySeedImages, seed, seedContent, seedIfEmpty } from './seed.ts';

const command = process.argv[2];
const config = loadConfig();
const database = await openDatabase({ url: config.DATABASE_URL, pgliteDir: config.pgliteDir });

try {
  await database.migrate();
  if (command !== 'reset') await seedContent(database.db);
  if (command === 'migrate') {
    console.log('Migrations applied.');
  } else if (command === 'seed') {
    const seeded = await seedIfEmpty(database.db);
    if (seeded) copySeedImages(config.uploadsDir);
    console.log(seeded ? 'Demo data loaded.' : 'Database already has data; nothing changed. Use db:reset to start over.');
  } else if (command === 'reset') {
    if (config.isProd) throw new Error('db:reset is disabled in production.');
    await clearDatabase(database.db);
    await seed(database.db);
    copySeedImages(config.uploadsDir);
    console.log('Database wiped and demo data loaded.');
  } else {
    throw new Error(`Unknown command "${command}". Use migrate, seed or reset.`);
  }
} finally {
  await database.close();
}
