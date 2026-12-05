import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve(process.cwd(), process.env.DATA_DIR || 'data');
const dbPath = path.join(dataDir, 'hotiktok.db');

if (!fs.existsSync(dbPath)) {
  console.error('HIBA: Adatbázis nem található:', dbPath);
  process.exit(1);
}

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL;');

// 1. Tulajdonosi claim törlése
db.prepare("DELETE FROM app_settings WHERE key = 'owner_claimed_by'").run();
db.prepare("DELETE FROM app_settings WHERE key = 'owner_passcode_hash'").run();

// 2. Owner felhasználó visszaállítása 'user' szerepkörre
const ownerRows = db.prepare("SELECT id, username FROM users WHERE role = 'owner'").all();
for (const row of ownerRows) {
  db.prepare("UPDATE users SET role = 'user', owner_totp_enabled = 0, owner_totp_secret = NULL WHERE id = ?").run(row.id);
  db.prepare("DELETE FROM admin_permissions WHERE user_id = ?").run(row.id);
  db.prepare("DELETE FROM user_roles WHERE user_id = ?").run(row.id);
  console.log(`Felhasználó visszaállítva: @${row.username} (${row.id})`);
}

// 3. Admin elevated sessionek törlése
db.prepare("UPDATE sessions SET admin_elevated = 0").run();

// 4. Login attempts törlése (lockout reset)
db.prepare("DELETE FROM login_attempts WHERE key LIKE 'owner_%'").run();

console.log('=== Tulajdonosi claim visszaállítva ===');
console.log('Most újra igényelheted a tulajdonosi pozíciót a weboldalon.');
console.log('A felhasználóid és adataid érintetlenek maradtak.');

db.close();