import db from '../src/db.ts';

const rows = db.prepare(
  "SELECT id, username, email, role, is_active, created_at, last_login FROM users ORDER BY id"
).all();

console.table(rows);
