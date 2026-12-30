// Passwords are server-generated random tokens, never chosen by the user.
const encoder = new TextEncoder();
const lifetime = 12 * 60 * 60 * 1000;
const legacyKey = /^[ts]_[A-Za-z0-9_-]{43}$/;
const sessionKey = /^p_[A-Za-z0-9_-]{43}$/;

export async function digest(value) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function equalHash(left, right) {
  if (typeof right !== 'string' || right.length !== left.length) return false;
  let different = 0;
  for (let i = 0; i < left.length; i++) different |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return different === 0;
}

function randomToken(length) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

const studentHash = (login, password) => digest(JSON.stringify(['student', login, password]));
const ownerBinding = hash => digest('owner-session:' + hash);

export async function issueStudentAccess(db, student, { credentials, create = false }) {
  const { id, name } = student;
  const login = credentials ? id.replaceAll('-', '').slice(0, 12) : null;
  const access = credentials ? { login, password: randomToken(16) } : { key: 's_' + randomToken(32) };
  const hash = credentials ? await studentHash(login, access.password) : await digest(access.key);

  // The key, login and valid sessions must always refer to the same issuance.
  await db.batch([
    create
      ? db.prepare('INSERT INTO students (id, name, key_hash, created_at) VALUES (?, ?, ?, ?)').bind(id, name, hash, Date.now())
      : db.prepare('UPDATE students SET key_hash = ? WHERE id = ?').bind(hash, id),
    credentials
      ? db.prepare('INSERT INTO student_logins (student_id, login) VALUES (?, ?) ON CONFLICT(student_id) DO UPDATE SET login = excluded.login').bind(id, login)
      : db.prepare('DELETE FROM student_logins WHERE student_id = ?').bind(id),
    db.prepare('DELETE FROM account_sessions WHERE student_id = ?').bind(id),
  ]);
  return create || credentials ? { student, ...access } : access;
}

async function fromCode(key, env) {
  if (typeof key !== 'string' || !legacyKey.test(key)) return null;
  const hash = await digest(key);
  if (key.startsWith('t_')) return !env.OWNER_LOGIN_SHA256 && equalHash(hash, env.TEACHER_KEY_SHA256) ? { role: 'teacher', hash } : null;
  const student = await env.DB.prepare('SELECT id, name FROM students WHERE key_hash = ?').bind(hash).first();
  return student ? { role: 'student', ...student, hash } : null;
}

async function fromPair({ login, password }, env) {
  if (typeof login !== 'string' || !login || login.length > 128 ||
      typeof password !== 'string' || !password || password.length > 256) return null;
  const owner = await digest(JSON.stringify([login, password]));
  if (equalHash(owner, env.OWNER_LOGIN_SHA256)) return { role: 'teacher', hash: owner };
  const hash = await studentHash(login, password);
  const student = await env.DB.prepare(`SELECT s.id, s.name FROM student_logins l
    JOIN students s ON s.id = l.student_id WHERE l.login = ? AND s.key_hash = ?`).bind(login, hash).first();
  return student ? { role: 'student', ...student, hash } : null;
}

export function profile({ role, id, name }) {
  return { role, id, name };
}

export async function login(data, env) {
  const user = 'key' in data ? await fromCode(data.key, env) : await fromPair(data, env);
  if (!user) return null;
  const key = 'p_' + randomToken(32);
  const binding = user.id ? user.hash : await ownerBinding(user.hash);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM account_sessions WHERE expires_at <= ?').bind(now),
    env.DB.prepare('INSERT INTO account_sessions (token_hash, student_id, credential_hash, expires_at) VALUES (?, ?, ?, ?)')
      .bind(await digest(key), user.id ?? null, binding, now + lifetime),
  ]);
  return { key, ...profile(user) };
}

export async function authenticate(request, env) {
  const key = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1];
  if (!sessionKey.test(key)) return fromCode(key, env);
  const tokenHash = await digest(key);
  const record = await env.DB.prepare(`SELECT a.student_id, a.credential_hash, s.name, s.key_hash
    FROM account_sessions a LEFT JOIN students s ON s.id = a.student_id
    WHERE a.token_hash = ? AND a.expires_at > ?`).bind(tokenHash, Date.now()).first();
  if (!record) return null;
  if (record.student_id === null) {
    const hash = env.OWNER_LOGIN_SHA256 || env.TEACHER_KEY_SHA256;
    return hash && equalHash(await ownerBinding(hash), record.credential_hash) ? { role: 'teacher', tokenHash } : null;
  }
  if (!equalHash(record.credential_hash, record.key_hash)) return null;
  return { role: 'student', id: record.student_id, name: record.name, hash: record.key_hash, tokenHash };
}
