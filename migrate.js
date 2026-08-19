import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from './src/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runMigration() {
  const migrationPath = path.join(__dirname, 'migrations', '001_init.sql');
  console.log(`Reading migration from ${migrationPath}...`);

  try {
    const sql = await fs.readFile(migrationPath, 'utf8');
    console.log('Executing migration 001_init.sql...');
    await pool.query(sql);
    console.log('Migration completed successfully. All tables and indexes are ready.');
  } catch (error) {
    console.error('Migration failed:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

runMigration();
