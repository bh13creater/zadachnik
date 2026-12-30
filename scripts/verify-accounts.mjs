import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../accounts-api/worker.mjs';
import impulse from '../assignments/impulse.json' with { type: 'json' };

const db = new DatabaseSync(':memory:');
const migrate = file => db.exec(readFileSync(new URL('../accounts-api/migrations/' + file, import.meta.url), 'utf8'));
const hash = value => createHash('sha256').update(value).digest('hex');
const teacher = 't_' + randomBytes(32).toString('base64url');
const existing = 's_' + randomBytes(32).toString('base64url');
const owner = { login: 'test-owner', password: randomBytes(32).toString('base64url') };
const origin = 'http://127.0.0.1:8000';
const api = 'https://worker.invalid';

migrate('0001_accounts.sql');
db.prepare('INSERT INTO students VALUES (?, ?, ?, ?)').run(crypto.randomUUID(), 'Старый профиль', hash(existing), Date.now());
migrate('0002_sessions.sql');
migrate('0003_courses.sql');
migrate('0004_attachments.sql');
const DB = {
  prepare(sql) {
    const statement = db.prepare(sql);
    const bind = (...parameters) => ({
      first: () => statement.get(...parameters),
      all: () => ({ results: statement.all(...parameters) }),
      run: () => ({ meta: { changes: statement.run(...parameters).changes } }),
    });
    return { bind, ...bind() };
  },
  batch(statements) {
    db.exec('BEGIN');
    try {
      const results = statements.map(statement => statement.all());
      db.exec('COMMIT');
      return results;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  },
};
const env = { DB, SITE_ORIGIN: origin, TEACHER_KEY_SHA256: hash(teacher) };

async function request(path, key, { method = 'GET', data, expected = 200, requestOrigin = origin } = {}) {
  const headers = { Origin: requestOrigin, 'Content-Type': 'application/json' };
  if (key) headers.Authorization = 'Bearer ' + key;
  const response = await worker.fetch(new Request(new URL(path, api), {
    headers, method, body: data === undefined ? undefined : JSON.stringify(data),
  }), env);
  assert.equal(response.status, expected, method + ' ' + path + ' unexpected response status ' + response.status);
  return response.json().catch(() => null);
}
const login = (data, expected = 200, requestOrigin = api) =>
  request('/login', null, { method: 'POST', data, expected, requestOrigin });
const logout = key => request('/logout', key, { method: 'POST' });
await request('/students', teacher, { expected: 403, requestOrigin: 'https://other.invalid' });
await request('/students', teacher, { expected: 403, requestOrigin: api });
await request('/students', null, { expected: 401 });
await request('/students', null, { method: 'POST', data: { name: 'Регистрация', credentials: true }, expected: 401 });
assert.deepEqual(await request('/session', teacher), { role: 'teacher' });
assert.equal((await request('/me', existing)).student.name, 'Старый профиль');
const oldAdmin = await login({ key: teacher });
assert.equal(oldAdmin.role, 'teacher');
env.OWNER_LOGIN_SHA256 = hash(JSON.stringify([owner.login, owner.password]));
await request('/students', oldAdmin.key, { expected: 401 });
await request('/students', teacher, { expected: 401 });
await login({key:teacher},401);
await login(owner, 403, 'https://other.invalid');
await login({ login: owner.login, password: owner.password + 'x' }, 401);
await login({ key: 't_' + randomBytes(32).toString('base64url') }, 401);
const admin = await login(owner);
assert.equal(admin.role, 'teacher');
assert.deepEqual(Object.keys(admin).sort(), ['key', 'role']);
assert.deepEqual(await request('/session', admin.key), { role: 'teacher' });
await login({ key: admin.key }, 401);
assert.equal((await request('/students', admin.key)).students.length, 1);

const add = name => request('/students', admin.key, { method: 'POST', data: { name } });
const first = await add('Первый ученик');
const second = await add('Второй ученик');
const firstPath = '/students/' + first.student.id;
assert.equal(db.prepare('SELECT key_hash FROM students WHERE id = ?').get(first.student.id).key_hash, hash(first.key));
assert.deepEqual(await request('/session', first.key), { role: 'student', ...first.student });
const firstSession = await login({ key: first.key }, 200, origin);
assert.deepEqual(await request('/session', firstSession.key), { role: 'student', ...first.student });
await request(firstPath, second.key, { expected: 403 });
await request('/students', first.key, { method: 'POST', data: { name: 'Третий' }, expected: 403 });

const assignment = await request(firstPath + '/assignments', admin.key, {
  method: 'POST', data: { title: 'Импульс', fragment: '#set=impulse' },
});
assert.equal((await request('/me', firstSession.key)).assignments[0].id, assignment.id);
assert.deepEqual((await request('/me', second.key)).assignments, []);
const original = globalThis.OgeAssignments.encode('HW-', impulse);
const answers = impulse.i.map((id, i) => [id, i ? '' : '5', i ? null : 1]);
const encode = (r, f = hash(original)) => globalThis.OgeAssignments.encode('RES-', { k: 'hw', t: 'Импульс', f, r });
const code = encode(answers);
const submission = { code, assignmentId: assignment.id, correct: 1, automatic: 1, pending: 0 };
const submit = (key, data, expected) => request('/me/results', key, { method: 'POST', data, expected });
await submit(second.key, submission, 404);
await submit(first.key, { ...submission, code: encode(answers, hash('another work')) }, 400);
await submit(first.key, { ...submission, code: encode(answers.slice(0, 1)) }, 400);
await submit(first.key, { ...submission, code: encode(answers.toReversed()) }, 400);
await submit(first.key, { ...submission, code: encode([['1', '5'], ...answers.slice(1)]) }, 400);
const result = await submit(firstSession.key, submission);
assert.equal((await submit(first.key, submission)).id, result.id);
assert.equal((await request('/me', first.key)).results.length, 1);
assert.deepEqual((await request('/me', second.key)).results, []);
const repeated = await request(firstPath + '/assignments', admin.key, {
  method: 'POST', data: { title: 'Повторение', fragment: '#hw=' + original },
});
await submit(firstSession.key, { ...submission, assignmentId: repeated.id }, 409);
const resultPath = firstPath + '/results/' + result.id;
assert.equal((await request(resultPath, admin.key)).code, code);
const roster = async id => (await request('/students', admin.key)).students.find(student => student.id === id);
assert.deepEqual(await roster(first.student.id), { ...first.student, login: null, unread: 1 });
await request(resultPath, admin.key, { method: 'PUT', data: { note: 'Проверь единицы.' } });
assert.equal((await request('/me', first.key)).results[0].note, 'Проверь единицы.');
assert.equal((await roster(first.student.id)).unread, 0);

const rotated = await request(firstPath + '/key', admin.key, { method: 'POST' });
await request('/me', first.key, { expected: 401 });
await request('/me', firstSession.key, { expected: 401 });
assert.equal((await request('/me', rotated.key)).results[0].id, result.id);
const issue = id => request('/students/' + id + '/key', admin.key, { method: 'POST', data: { credentials: true } });
const pair = await issue(first.student.id);
assert.deepEqual(pair.student, first.student);
await login({ key: rotated.key }, 401);
await request('/me', rotated.key, { expected: 401 });
const legacyProfile = await login({ login: pair.login, password: pair.password });
assert.equal((await request('/me', legacyProfile.key)).results[0].id, result.id);
const created = await request('/students', admin.key, {
  method: 'POST', data: { name: 'Новый ученик', credentials: true, role: 'teacher' },
});
assert.deepEqual(Object.keys(created).sort(), ['login', 'password', 'student']);
assert.match(created.password, /^[a-zA-Z0-9_-]{22,}$/);
assert.deepEqual(await roster(created.student.id), { ...created.student, login: created.login, unread: 0 });
const credentials = { login: created.login, password: created.password };
await login({ ...credentials, password: pair.password }, 401);
const learner = await login({ ...credentials, role: 'teacher' });
assert.equal(learner.role, 'student');
assert.deepEqual(await request('/session', learner.key), { ...created.student, role: 'student' });
assert.deepEqual((await request('/me', learner.key)).results, []);
await request('/students', learner.key, { expected: 403 });
await request(firstPath + '/key', learner.key, { method: 'POST', data: { credentials: true }, expected: 403 });
await request(resultPath, learner.key, { expected: 403 });
await submit(learner.key, submission, 404);
const stored = ['students', 'student_logins', 'account_sessions'].flatMap(table => db.prepare('SELECT * FROM ' + table).all());
for (const secret of [credentials.password, owner.password, learner.key, admin.key, teacher, existing]) {
  assert.ok(!JSON.stringify(stored).includes(secret), 'Unexpected raw credential in storage');
}
const reissued = await issue(created.student.id);
assert.equal(reissued.login, created.login);
assert.notEqual(reissued.password, created.password);
await login(credentials, 401);
await request('/me', learner.key, { expected: 401 });
const renewed = await login({ login: reissued.login, password: reissued.password });
await logout(renewed.key);
await request('/me', renewed.key, { expected: 401 });
assert.equal((await request('/me', legacyProfile.key)).student.id, first.student.id);
const assignedPath = '/me/assignments/' + assignment.id;
const detail = await request(assignedPath, legacyProfile.key);
assert.equal(detail.item.fragment, '#set=impulse');
assert.equal(detail.student.id, first.student.id);
assert.deepEqual(detail.result.answers, globalThis.OgeAssignments.result(code).answers);
assert.ok(!('code' in detail.result));
await request(assignedPath, second.key, {expected:404});
assert.ok(!('fragment' in (await request('/me?view=list', legacyProfile.key)).assignments[0]));
assert.equal((await request(firstPath+'/assignments/'+assignment.id,admin.key)).fragment,'#set=impulse');
await request(firstPath+'/assignments/'+assignment.id,second.key,{expected:403});
// One 1×1 grayscale JPEG, DC difference 0 and EOB, with optional comment padding.
function jpeg(size = 0) {
  const block = (marker, data) => [255, marker, (data.length + 2) >> 8, (data.length + 2) & 255, ...data];
  const table = [1, ...Array(15).fill(0), 0];
  const frame = [
    ...block(219, [0, ...Array(64).fill(1)]),
    ...block(192, [8, 0, 1, 0, 1, 1, 1, 17, 0]),
    ...block(196, [0, ...table, 16, ...table]),
    ...block(218, [1, 1, 0, 0, 63, 0]), 63, 255, 217,
  ];
  const pieces = [Buffer.from([255, 216])];
  for (let remaining = size - frame.length - 2; remaining > 0;) {
    const length = Math.min(remaining, 60000);
    pieces.push(Buffer.from(block(254, Array(length - 4).fill(0))));
    remaining -= length;
  }
  pieces.push(Buffer.from(frame));
  return 'data:image/jpeg;base64,' + Buffer.concat(pieces).toString('base64');
}
const screenshot = jpeg();
const makeRow = id => [id, 0, '1', 'b', '2', 'A', 'Выберите ответ. [рисунок]', [], { attachment: true, choices: ['Нет', 'Да'] }];
const pictureRow = makeRow(-100001);
const encodeWorksheet = rows => globalThis.OgeAssignments.encode('HW-', { c: 'math-ege', i: rows.map(row => row[0].toString(36)), a: rows });
const worksheet = encodeWorksheet([pictureRow]);
const assignPictures = (images, expected, hw = worksheet) => request(firstPath + '/assignments', admin.key, {
  method: 'POST', data: { title: 'Снимок условия', fragment: '#hw=' + hw, images }, expected,
});
const imageMap = image => ({ [pictureRow[0]]: image });
const before = db.prepare('SELECT COUNT(*) AS n FROM assignments').get().n;
for (const invalid of [undefined, null, {}, [], { 1: screenshot }, { ...imageMap(screenshot), 1: screenshot },
  imageMap(screenshot.replace('jpeg', 'png')), imageMap('data:image/jpeg;base64,/9j/2Q=='),
  imageMap(screenshot.slice(0, -4)), imageMap(jpeg(500001)), imageMap(123)]) {
  await assignPictures(invalid, 400);
}
await assignPictures(imageMap('x'.repeat(8_000_001)), 413);
const eleven = Array.from({ length: 11 }, (_, i) => makeRow(-100001 - i));
await assignPictures(Object.fromEntries(eleven.map(row => [row[0], screenshot])), 400, encodeWorksheet(eleven));
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM assignments').get().n, before);
// Simulate failure after the assignment and metadata inserts.
db.exec("CREATE TEMP TRIGGER fail_image BEFORE INSERT ON assignment_images BEGIN SELECT RAISE(ABORT, 'fixture'); END;");
await assignPictures(imageMap(screenshot), 500);
db.exec('DROP TRIGGER fail_image');
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM assignments').get().n, before);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM assignment_details WHERE image_count > 0').get().n, 0);
const pictured = await assignPictures(imageMap(screenshot), 200);
const studentPath = '/me/assignments/' + pictured.id;
assert.deepEqual((await request(studentPath, legacyProfile.key)).item.images, imageMap(screenshot));
assert.deepEqual((await request(firstPath + '/assignments/' + pictured.id, admin.key)).images, imageMap(screenshot));
await request(studentPath, second.key, { expected: 404 });
await request('/students/' + second.student.id + '/assignments/' + pictured.id, admin.key, { expected: 404 });
for (const [path, key] of [['/me', legacyProfile.key], [firstPath, admin.key]]) {
  for (const suffix of ['', '?view=list']) {
    const { assignments } = await request(path + suffix, key);
    assert.ok(!JSON.stringify(assignments).includes(screenshot));
    assert.equal(assignments.find(item => item.id === pictured.id).image_count, 1);
    assert.equal(assignments.find(item => item.id === assignment.id).image_count, 0);
  }
}
const pictureSubmission = { ...submission, assignmentId: pictured.id, code: encode([[pictureRow[0].toString(36), '1', 1]], hash(worksheet)) };
await submit(legacyProfile.key, pictureSubmission);
assert.equal((await request(studentPath, legacyProfile.key)).result.correct, 0);
const ten = eleven.slice(0, 10);
const maxImage = jpeg(500000);
const large = await assignPictures(Object.fromEntries(ten.map(row => [row[0], maxImage])), 200, encodeWorksheet(ten));
const largeDetail = await request('/me/assignments/' + large.id, legacyProfile.key);
assert.equal(Object.keys(largeDetail.item.images).length, 10);
assert.ok(Object.values(largeDetail.item.images).every(image => image === maxImage));
console.log('PASS: private JPEG details, count and size limits, assignment ownership and server scoring.');

env.LOGIN_LIMIT = {limit: async () => ({success:false})};
await login(owner,429);
delete env.LOGIN_LIMIT;
const originalNow = Date.now;
Date.now = () => originalNow() + 12 * 60 * 60 * 1000;
await request('/me', legacyProfile.key, { expected: 401 });
await request('/students', admin.key, { expected: 401 });
Date.now = originalNow;
const ownerSession = await login(owner);
const otherSession = await login(owner);
await logout(otherSession.key);
await request('/session', otherSession.key, { expected: 401 });
assert.deepEqual(await request('/session', ownerSession.key), { role: 'teacher' });
const replacement = await request('/students/' + created.student.id + '/key', ownerSession.key, { method: 'POST' });
await login({ login: reissued.login, password: reissued.password }, 401);
assert.equal((await request('/me', replacement.key)).student.id, created.student.id);
env.SITE_ORIGIN = 'https://site.invalid';
await login(owner, 403, env.SITE_ORIGIN);
env.SITE_ORIGIN = origin;
env.OWNER_LOGIN_SHA256 = hash('changed');
await request('/students', ownerSession.key, { expected: 401 });
await request('/session', teacher, {expected:401});
const signIn = await worker.fetch(new Request(api + '/sign-in'), env);
assert.equal(signIn.status, 200);
assert.ok(signIn.headers.get('content-security-policy')?.includes('frame-ancestors ' + origin));
console.log('PASS: existing accounts, generated credentials, role checks, isolated sessions, rotation, logout, expiry, exact assignment IDs, idempotent submission and comments.');
