import { authenticate, digest, issueStudentAccess, login, profile } from './auth.mjs';
import { renderSignIn } from './sign-in.mjs';
import '../learning-core.js';
import '../assignment-code.js';
import impulse from '../assignments/impulse.json' with { type: 'json' };
import dynamics from '../assignments/dynamics.json' with { type: 'json' };
import friction from '../assignments/friction.json' with { type: 'json' };
import ratio from '../assignments/ratio.json' with { type: 'json' };

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const resultIdPattern = /^[0-9a-f]{64}$/;
const fragmentPattern = /^#(?:set=(?:impulse|dynamics|friction|ratio)|hw=HW-[A-Za-z0-9_-]+)$/;
const presets = { impulse, dynamics, friction, ratio };
const maxBody = 1_250_000;

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readBody(request, limit = maxBody) {
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400, 'Пустой запрос.');
  let buffer = '';
  let size = 0;
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        throw new RequestError(413, 'Запрос слишком большой.');
      }
      buffer += decoder.decode(value, { stream: true });
    }
    const data = JSON.parse(buffer + decoder.decode());
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(400, 'Неверный формат запроса.');
  } finally {
    reader.releaseLock();
  }
}

function field(value, max, label, allowEmpty = false) {
  if (typeof value !== 'string' || value.length > max || (!allowEmpty && !value.trim())) {
    throw new RequestError(400, `${label} должно содержать ${allowEmpty ? 'до' : 'от 1 до'} ${max} символов.`);
  }
  return value.trim();
}

function requireId(value, pattern = uuidPattern) {
  if (typeof value !== 'string' || !pattern.test(value)) throw new RequestError(400, 'Неверный идентификатор.');
  return value;
}

function homeworkFrom(fragment) {
  const code = fragment.startsWith('#set=') ? globalThis.OgeAssignments.encode('HW-', presets[fragment.slice(5)]) : fragment.slice(4);
  try { return globalThis.OgeAssignments.homework(code); }
  catch { throw new RequestError(400, 'Код домашней работы повреждён.'); }
}

// Check the JPEG container without decoding pixels in the Worker.
function validJpeg(url) {
  const prefix = 'data:image/jpeg;base64,';
  if (typeof url !== 'string' || !url.startsWith(prefix) || url.length > prefix.length + 666668) return false;
  const encoded = url.slice(prefix.length);
  if (!/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded) || encoded.length % 4) return false;
  const bytes = atob(encoded);
  if (bytes.length > 500000 || !bytes.startsWith('\xff\xd8')) return false;
  const word = i => bytes.charCodeAt(i) * 256 + bytes.charCodeAt(i + 1);
  let frame = false, quantization = false, huffman = false, scan = false;
  for (let i = 2; i < bytes.length;) {
    if (bytes.charCodeAt(i++) !== 255) return false;
    while (bytes.charCodeAt(i) === 255) i++;
    const marker = bytes.charCodeAt(i++);
    if (marker === 0xd9) return scan && i === bytes.length;
    const length = word(i);
    if (!Number.isInteger(length) || length < 2 || i + length > bytes.length) return false;
    if (marker === 0xc0 || marker === 0xc2) {
      if (frame || length < 11 || !word(i + 3) || !word(i + 5) || length !== 8 + 3 * bytes.charCodeAt(i + 7)) return false;
      frame = true;
    } else if (marker === 0xdb) quantization = length >= 67;
    else if (marker === 0xc4) huffman = length >= 20;
    else if (marker === 0xda) {
      if (!frame || !quantization || !huffman || length < 8 || length !== 6 + 2 * bytes.charCodeAt(i + 2)) return false;
      scan = true;
      i += length;
      const start = i;
      // Entropy-coded bytes may include escaped FF and restart markers.
      for (;;) {
        i = bytes.indexOf('\xff', i);
        if (i < 0) return false;
        const next = bytes.charCodeAt(i + 1);
        if (next !== 0 && !(next >= 0xd0 && next <= 0xd7)) break;
        i += 2;
      }
      if (i === start) return false;
      continue;
    } else if (!(marker >= 0xe0 && marker <= 0xef) && marker !== 0xfe && marker !== 0xdd) return false;
    i += length;
  }
  return false;
}

function attachments(rows, images) {
  const required = rows.filter(row => row[8]?.attachment === true);
  if (!required.length && images === undefined) return [];
  if (!required.length || required.length > 10 || !images || typeof images !== 'object' ||
      Array.isArray(images) || Object.keys(images).length !== required.length ||
      required.some(row => !Array.isArray(row[7]) || row[7].length || !row[6].endsWith('[рисунок]') ||
        !Object.hasOwn(images, row[0]) || !validJpeg(images[row[0]]))) {
    throw new RequestError(400, 'Проверьте вложения. Допустимо до 10 изображений JPEG по 500 КБ на работу.');
  }
  return required.map(row => [row[0], images[row[0]]]);
}

async function assignmentDetail(db, student, assignmentId, includeAnswers = false) {
  const id = requireId(assignmentId);
  const item = await db.prepare('SELECT id, title, fragment, created_at FROM assignments WHERE student_id = ? AND id = ?')
    .bind(student.id, id).first();
  if (!item) throw new RequestError(404, 'Этой работы нет в твоём кабинете.');
  const { results: images } = await db.prepare('SELECT task_id, data_url FROM assignment_images WHERE assignment_id = ?')
    .bind(id).all();
  if (images.length) item.images = Object.fromEntries(images.map(row => [row.task_id, row.data_url]));
  if (!includeAnswers) return item;
  const result = await db.prepare(`SELECT code, correct, automatic, pending, note, created_at FROM results
    WHERE student_id = ? AND assignment_id = ? ORDER BY created_at DESC LIMIT 1`).bind(student.id, id).first();
  if (result) {
    result.answers = globalThis.OgeAssignments.result(result.code).answers;
    delete result.code;
  }
  return { student: {id: student.id, name: student.name}, item, result };
}

async function dashboard(db, student, brief) {
  // List views never fetch a whole term of worksheet bodies or encrypted lesson keys.
  const columns = brief ? 'a.id, a.title, a.created_at' : 'a.id, a.title, a.fragment, a.created_at';
  const [assignments, results] = await db.batch([
    db.prepare(`SELECT ${columns}, COALESCE(d.course, 'physics-oge') AS course, d.task_count, COALESCE(d.image_count, 0) AS image_count
      FROM assignments a LEFT JOIN assignment_details d ON d.assignment_id = a.id
      WHERE a.student_id = ? ORDER BY a.created_at DESC`).bind(student.id),
    db.prepare(`SELECT id, assignment_id, kind, title, correct, automatic, pending, note, created_at
      FROM results WHERE student_id = ? ORDER BY created_at DESC`).bind(student.id),
  ]);
  return { student: { id: student.id, name: student.name }, assignments: assignments.results, results: results.results };
}

async function saveResult(request, db, student) {
  const data = await readBody(request);
  const code = data.code;
  let work;
  try {
    if (typeof code !== 'string' || code.length > 1_100_000 || !/^RES-[A-Za-z0-9_-]+$/.test(code)) throw new Error();
    work = globalThis.OgeAssignments.result(code);
  } catch {
    throw new RequestError(400, 'Неверный код результата.');
  }
  let { correct, automatic, pending } = data;
  if (![correct, automatic, pending].every(value => Number.isInteger(value) && value >= 0) ||
      correct > automatic || automatic + pending > work.ids.length) throw new RequestError(400, 'Некорректные итоги работы.');

  const assignmentId = data.assignmentId === null ? null : requireId(data.assignmentId);
  if (assignmentId !== null) {
    const assignment = await db.prepare('SELECT homework_hash, fragment, title FROM assignments WHERE id = ? AND student_id = ?').bind(assignmentId, student.id).first();
    if (!assignment || work.kind !== 'hw') throw new RequestError(404, 'Домашняя работа не найдена.');
    if (work.homeworkHash !== assignment.homework_hash) throw new RequestError(400, 'Результат относится к другой домашней работе.');
    const { ids, rows } = homeworkFrom(assignment.fragment);
    if (ids.length !== work.ids.length || ids.some((id, i) => id !== work.ids[i])) {
      throw new RequestError(400, 'Набор заданий отличается от выданной работы.');
    }
    // Older encrypted lessons can only be graded in the browser.
    if (rows.length === ids.length) {
      const tasks = new Map(rows.map(row => [row[0], row]));
      const graded = ids.map((id, i) => {
        const answer = work.answers[i];
        const verdict = globalThis.OgeCore.correct(tasks.get(id), answer);
        return [id, answer, verdict === null ? null : Number(verdict)];
      });
      ({ correct, automatic, pending } = globalThis.OgeCore.summary(graded));
    }
    work.title = assignment.title;
  }

  const id = await digest(code);
  const inserted = await db.prepare(`INSERT INTO results
    (id, student_id, assignment_id, kind, title, code, correct, automatic, pending, created_at)
    SELECT ?, id, ?, ?, ?, ?, ?, ?, ?, ? FROM students WHERE id = ? AND key_hash = ?
    ON CONFLICT(student_id, id) DO NOTHING`).bind(
    id, assignmentId, work.kind, work.title, code, correct, automatic, pending, Date.now(), student.id, student.hash,
  ).run();
  if (!inserted.meta.changes) {
    const stillAuthorized = await db.prepare('SELECT 1 FROM students WHERE id = ? AND key_hash = ?').bind(student.id, student.hash).first();
    if (!stillAuthorized) throw new RequestError(401, 'Код доступа был заменён.');
    const prior = await db.prepare('SELECT assignment_id FROM results WHERE id = ? AND student_id = ?').bind(id, student.id).first();
    if (prior?.assignment_id !== assignmentId) throw new RequestError(409, 'Этот ответ уже сохранён для другой работы.');
  }
  return { id };
}

async function teacherRequest(request, db, path, brief) {
  const method = request.method;
  if (path === '/students') {
    if (method === 'GET') {
      const { results } = await db.prepare(`SELECT s.id, s.name, l.login,
        (SELECT COUNT(*) FROM results r WHERE r.student_id = s.id AND r.note = '') AS unread
        FROM students s LEFT JOIN student_logins l ON l.student_id = s.id ORDER BY s.name, s.id`).all();
      return { students: results };
    }
    if (method === 'POST') {
      const data = await readBody(request, 1024);
      const name = field(data.name, 80, 'Имя');
      return issueStudentAccess(db, { id: crypto.randomUUID(), name }, { credentials: data.credentials === true, create: true });
    }
  }
  const route = path.match(/^\/students\/([^/]+)(?:\/(key|assignments|results)(?:\/([^/]+))?)?$/);
  if (!route) throw new RequestError(404, 'Страница не найдена.');
  const [, rawStudentId, resource, rawResultId] = route;
  const studentId = requireId(rawStudentId);
  const student = await db.prepare('SELECT id, name FROM students WHERE id = ?').bind(studentId).first();
  if (!student) throw new RequestError(404, 'Ученик не найден.');
  if (!resource && method === 'GET') return dashboard(db, student, brief);
  if (resource === 'assignments' && rawResultId && method === 'GET') return assignmentDetail(db,student,rawResultId);
  if (resource === 'key' && !rawResultId && method === 'POST') {
    const data = request.body ? await readBody(request, 1024) : {};
    return issueStudentAccess(db, student, { credentials: data.credentials === true });
  }
  if (resource === 'assignments' && !rawResultId && method === 'POST') {
    const data = await readBody(request, 8_000_000);
    const title = field(data.title, 160, 'Название');
    const fragment = field(data.fragment, 300_000, 'Ссылка');
    if (!fragmentPattern.test(fragment)) throw new RequestError(400, 'Нужна ссылка задачника с #set= или #hw=.');
    const { code, course, ids, rows } = homeworkFrom(fragment);
    const pictures = attachments(rows, data.images);
    const id = crypto.randomUUID();
    await db.batch([
      db.prepare('INSERT INTO assignments VALUES (?, ?, ?, ?, ?, ?)').bind(id, studentId, title, fragment, await digest(code), Date.now()),
      db.prepare('INSERT INTO assignment_details (assignment_id, course, task_count, image_count) VALUES (?, ?, ?, ?)').bind(id, course, ids.length, pictures.length),
      ...pictures.map(([task, url]) => db.prepare('INSERT INTO assignment_images (assignment_id, task_id, data_url) VALUES (?, ?, ?)').bind(id, task, url)),
    ]);
    return { id };
  }
  if (resource === 'results' && rawResultId) {
    const id = requireId(rawResultId, resultIdPattern);
    if (method === 'GET') {
      const result = await db.prepare('SELECT code FROM results WHERE student_id = ? AND id = ?').bind(studentId, id).first();
      if (result) return result;
      throw new RequestError(404, 'Результат не найден.');
    }
    if (method === 'PUT') {
      const note = field((await readBody(request, 12_000)).note, 2000, 'Комментарий', true);
      const update = await db.prepare('UPDATE results SET note = ? WHERE student_id = ? AND id = ?').bind(note, studentId, id).run();
      if (!update.meta.changes) throw new RequestError(404, 'Результат не найден.');
      return { note };
    }
  }
  throw new RequestError(404, 'Страница не найдена.');
}

export default {
  async fetch(request, env) {
    const { pathname: path, origin: apiOrigin, searchParams } = new URL(request.url);
    if (path === '/sign-in' && request.method === 'GET') return renderSignIn(env.SITE_ORIGIN);
    const origin = request.headers.get('Origin');
    const localSite = origin === env.SITE_ORIGIN && /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(origin);
    const allowed = path === '/login' ? origin === apiOrigin || localSite : origin === env.SITE_ORIGIN;
    if (!origin || !allowed) return new Response(null, { status: 403 });
    const headers = { 'Access-Control-Allow-Origin': origin, 'Cache-Control': 'no-store', Vary: 'Origin' };
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...headers,
        'Access-Control-Allow-Methods': 'GET, POST, PUT', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' } });
    }
    const json = (value, status = 200) => Response.json(value, { status, headers });
    try {
      if (!env.DB || ![env.TEACHER_KEY_SHA256, env.OWNER_LOGIN_SHA256].some(hash => resultIdPattern.test(hash || ''))) {
        throw new RequestError(503, 'Облачный кабинет ещё настраивается.');
      }
      if (path === '/login' && request.method === 'POST') {
        const data = await readBody(request, 2048);
        if (env.LOGIN_LIMIT) {
          const key = request.headers.get('CF-Connecting-IP') || 'local';
          const { success } = await env.LOGIN_LIMIT.limit({key});
          if (!success) throw new RequestError(429, 'Слишком много попыток. Попробуйте через минуту.');
        }
        const session = await login(data, env);
        if (!session) throw new RequestError(401, 'Проверь данные для входа.');
        return json(session);
      }
      const user = await authenticate(request, env);
      if (!user) throw new RequestError(401, 'Войди в кабинет ещё раз.');
      if (path === '/session' && request.method === 'GET') return json(profile(user));
      if (path === '/logout' && request.method === 'POST') {
        if (user.tokenHash) await env.DB.prepare('DELETE FROM account_sessions WHERE token_hash = ?').bind(user.tokenHash).run();
        return json({ ok: true });
      }
      const brief = searchParams.get('view') === 'list';
      if (user.role === 'teacher') return json(await teacherRequest(request, env.DB, path, brief));
      const assignment = path.match(/^\/me\/assignments\/([^/]+)$/);
      if (assignment && request.method === 'GET') return json(await assignmentDetail(env.DB, user, assignment[1], true));
      if (path === '/me' && request.method === 'GET') return json(await dashboard(env.DB, user, brief));
      if (path === '/me/results' && request.method === 'POST') return json(await saveResult(request, env.DB, user));
      throw new RequestError(403, 'У этого аккаунта нет доступа.');
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message }, error.status);
      return json({ error: 'Облачный кабинет временно недоступен.' }, 500);
    }
  },
};
