/* Two origins, the production Worker, temporary SQLite, and fictional accounts only. */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import worker from '../accounts-api/worker.mjs';

const db = new DatabaseSync(':memory:');
for (const name of readdirSync('accounts-api/migrations').sort()) {
  db.exec(readFileSync('accounts-api/migrations/' + name, 'utf8'));
}
const DB = {
  prepare(sql) {
    const statement = db.prepare(sql);
    const bind = (...args) => ({
      first: () => statement.get(...args),
      all: () => ({ results: statement.all(...args) }),
      run: () => ({ meta: { changes: statement.run(...args).changes } }),
    });
    return { ...bind(), bind };
  },
  batch(queries) { return queries.map(query => query.all()); },
};
const hash = data => createHash('sha256').update(data).digest('hex');
const owner = ['testaccount1', randomBytes(19).toString('base64url')];
const site = 'http://localhost:8372';
const service = 'https://accounts.example.test';
const base = site + '/zadachnik/';
const env = { DB, SITE_ORIGIN: site, TEACHER_KEY_SHA256: hash(randomBytes(32)), OWNER_LOGIN_SHA256: hash(JSON.stringify(owner)) };
const mime = { '.js':'application/javascript', '.css':'text/css', '.html':'text/html; charset=utf-8', '.woff2':'font/woff2' };
const browser = await chromium.launch({executablePath:process.env.OGE_CHROME || undefined});
const errors = [];
const shots = process.env.PORTAL_SHOTS;
async function tab(width) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, baseURL: base, locale:'ru-RU' });
  page.on('pageerror', error => { console.error(error.message); errors.push(error.message); });
  page.setDefaultTimeout(7500);
  await page.context().route('**/*', async route => {
    const r = route.request(), url = new URL(r.url());
    if (url.origin === service) {
      const headers = await r.allHeaders();
      const request = new Request(url, {method:r.method(), headers, body:r.postData() ?? undefined});
      const response = await worker.fetch(request, env);
      return route.fulfill({ status:response.status, headers:Object.fromEntries(response.headers), body:await response.text() });
    }
    if (url.origin !== site || !url.href.startsWith(base)) return route.abort();
    if (url.pathname === '/zadachnik/accounts-api.json') return route.fulfill({json:{url:service}});
    const file = resolve(url.pathname.slice('/zadachnik/'.length) || 'index.html');
    if (!file.startsWith(process.cwd() + '/') || !existsSync(file)) return route.fulfill({status:404});
    return route.fulfill({path:file, contentType:mime[extname(file)]});
  });
  return page;
}
const button = (p,name) => p.getByRole('button',{name,exact:true});
const form = p => p.frameLocator('#access');
async function enter(p,[login,password]) {
  const frame = form(p);
  await frame.locator('[name=login]').fill(login);
  await frame.locator('[name=password]').fill(password);
  await button(frame,'Войти').click();
}
async function inspect(p,name) {
  const width = p.viewportSize().width;
  for (const w of [...new Set([320,390,768,1024,1440,width])]) {
    await p.setViewportSize({width:w,height: w < 500 ? 844 : 900});
    await p.evaluate(async()=>{ await document.fonts.ready; await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))); });
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),name+' overflow at '+w);
    if (shots && [390,1440].includes(w)) {
      await p.waitForTimeout(140);
      await p.screenshot({path:shots+'/'+name+'-'+w+'.png',animations:'disabled'});
    }
  }
}
try {
  const t = await tab(1440);
  await t.goto('./');
  await form(t).locator('[name=login]').waitFor();
  await inspect(t,'login');
  await t.getByRole('link',{name:'Открыть задачник без входа'}).click();
  await t.getByText('Пока нет материалов',{exact:true}).nth(2).waitFor();
  await inspect(t,'courses');
  for (const id of ['physics-ege','math-oge','math-ege']) {
    await t.locator('a[href*="course='+id+'"]').click();
    await t.getByText('Здесь пока нет материалов и заданий.').waitFor();
    await t.getByRole('link',{name:'Все предметы'}).click();
  }
  await t.goto('./');
  await enter(t, [owner[0],'invalid']);
  await form(t).getByRole('alert').filter({ hasText: /.+/ }).waitFor();
  await enter(t,owner);
  const credentials = [];
  for (const name of ['Анна Соколова','Иван Белов']) {
    await button(t,'Добавить ученика').click();
    await t.locator('[name=student-name]').fill(name);
    await button(t,'Создать доступ').click();
    await t.locator('[name=issued-login]').waitFor();
    credentials.push([await t.locator('[name=issued-login]').inputValue(),await t.locator('[name=issued-password]').inputValue()]);
    await button(t,'Готово').click();
  }
  await t.getByRole('button',{name:/Анна Соколова/}).first().click();
  await button(t,'Выдать задание').click();
  await t.locator('[name=picker-preset]').selectOption('impulse');
  await t.locator('[name=title]').fill('Импульс и движение');
  await inspect(t,'picker');
  await button(t,'Назначить').click();
  await t.getByText('Импульс и движение',{exact:true}).first().waitFor();
  await button(t,'Выдать задание').click();
  await t.selectOption('[name=picker-course]','math-ege');
  await t.selectOption('[name=picker-source]','screenshots');
  const png = await t.evaluate(()=>{
    const canvas = document.createElement('canvas');
    canvas.width=1040;
    canvas.height=192;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle='white';
    ctx.fillRect(0,0,1040,192);
    ctx.fillStyle='#182437';
    ctx.font='34px system-ui';
    ctx.fillText('Найдите значение выражения    2³ + 3²',32,68);
    ctx.fillText('1)   12            2)   13            3)   17            4)   25',32,141);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await t.locator('[name=picker-files]').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await t.locator('.hw-shot img').first().waitFor();
  await t.selectOption('[name=shot-type]','choices');
  await t.selectOption('[name=shot-correct]','3');
  await t.locator('[name=title]').fill('Степени');
  await inspect(t,'upload');
  await button(t,'Назначить').click();
  await t.getByText('Степени',{exact:true}).first().waitFor();
  await t.locator('.work-row').filter({hasText:'Степени'}).getByRole('button').click();
  await t.locator('.questions img').first().waitFor();
  await button(t,'Закрыть').click();
  await inspect(t,'owner');
  const p = await tab(390);
  await p.goto('account.html');
  await enter(p,credentials[0]);
  const assignment = p.getByRole('link',{name:/Импульс и движение/});
  await assignment.waitFor();
  await inspect(p,'student');
  const href = await assignment.getAttribute('href');
  assert.ok(!href.includes('#') && !href.includes('HW-'));
  assert.doesNotMatch(await p.locator('body').innerText(),/Иван Белов|Ученики|Добавить ученика|Выдать задание|Журнал репетитора/);
  const imageAssignment=p.getByRole('link',{name:/Степени/});
  assert.match(await imageAssignment.innerText(),/Математика.*ЕГЭ/);
  const privateLink=await imageAssignment.getAttribute('href');
  await imageAssignment.click();
  const figure=p.locator('.q .fig-trigger img').first();
  await figure.waitFor();
  await figure.evaluate(img=>img.decode());
  await figure.click();
  await p.locator('#lb[open] img').waitFor();
  await p.keyboard.press('Escape');
  await p.locator('.q input[type=radio][value="2"]').check();
  await p.reload();
  await p.locator('.q input[type=radio]:checked').waitFor();
  assert.equal(await p.locator('.q input[type=radio]:checked').inputValue(),'2');
  assert.equal(await p.locator('.answer-key').count(),0);
  await inspect(p,'choices');
  await p.locator('#fin2').click();
  await p.locator('#cloud-save-status').filter({hasText:'Работа отправлена'}).waitFor();
  await p.locator('.answer-key').filter({hasText:/Правильный ответ.*3/}).waitFor();
  await figure.waitFor();
  await inspect(p,'result');
  await p.goto('./');
  await assignment.click();
  const answer = p.locator('.study-questions .q input').first();
  await answer.fill('42');
  await p.reload();
  assert.equal(await answer.inputValue(),'42');
  db.prepare('UPDATE account_sessions SET expires_at = 0 WHERE student_id IS NOT NULL').run();
  await p.reload();
  await p.getByText(/Войди в кабинет ещё раз/).waitFor();
  await p.goto('./');
  await enter(p,credentials[0]);
  await assignment.click();
  assert.equal(await answer.inputValue(),'42');
  await inspect(p,'solve');
  await p.locator('#fin2').click();
  if (await p.locator('#fin2').isVisible()) await p.locator('#fin2').click();
  await p.locator('#cloud-save-status').filter({hasText:'Работа отправлена'}).waitFor();
  await t.reload();
  await t.getByRole('button',{name:/Анна Соколова/}).first().click();
  await t.locator('.work-row').filter({hasText:'Степени'}).getByRole('button').click();
  await t.locator('.answer summary').first().click();
  await t.locator('.answer img').first().waitFor();
  await button(t,'Закрыть').click();
  await t.locator('.work-row').filter({hasText:'Импульс и движение'}).getByRole('button').click();
  await t.getByText('42',{exact:true}).first().waitFor();
  await t.locator('[name=note]').fill('Проверь единицы измерения.');
  await inspect(t,'review');
  await button(t,'Отправить отзыв').click();
  await t.getByText('Проверь единицы измерения.',{exact:true}).first().waitFor();
  await p.goto('./');
  await p.getByText('Проверь единицы измерения.',{exact:true}).waitFor();
  await p.evaluate(()=>{
    sessionStorage.setItem('oge-teacher-session-v1','fixture');
    localStorage.setItem('oge-teacher-device-v1','fixture');
  });
  await button(p,'Выйти').click();
  assert.ok(await p.evaluate(()=>!localStorage.getItem('oge-teacher-device-v1') && !sessionStorage.getItem('oge-teacher-session-v1') && !Object.keys(sessionStorage).some(k=>k.startsWith('invariant-draft:'))));
  await enter(p,credentials[0]);
  await assignment.click();
  await p.locator('.assigned-answer').filter({hasText:'42'}).first().waitFor();
  await p.goto('./');
  await button(p,'Выйти').click();
  await enter(p,credentials[1]);
  await p.getByRole('heading',{name:'Мои задания'}).waitFor();
  assert.doesNotMatch(await p.locator('body').innerText(),/Импульс и движение|Проверь единицы|Анна Соколова/);
  await p.goto(new URL(privateLink,base).href);
  await p.waitForLoadState('networkidle');
  assert.equal(await p.locator('.q img').count(),0);
  assert.doesNotMatch(await p.locator('body').innerText(),/Степени/);
  await p.goto(new URL(href,base).href);
  await p.waitForLoadState('networkidle');
  assert.equal(await p.locator('.study-questions .q').count(),0);
  assert.doesNotMatch(await p.locator('body').innerText(),/Импульс и движение|Проверь единицы|Анна Соколова/);
  assert.deepEqual(errors,[]);
  console.log('PASS: shared login, 4 courses, image upload and review, choice and key, solve and submit, review, isolation and mobile layouts.');
} finally { await browser.close(); db.close(); }
