/* Exercise the chooser against the real student task resolver on a local-only origin. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '..');
const fixture = `<!doctype html><meta charset="utf-8">
  <link rel="stylesheet" href="homework-picker.css">
  <form style="width:280px"><div id="picker"></div></form>
  <script src="learning-core.js"></script><script src="assignment-code.js"></script>
  <script src="published-assignments.js"></script><script src="study-courses.js"></script>
  <script src="homework-picker.js"></script>
  <script>window.picker = HomeworkPicker.mount(document.querySelector('#picker'),
    {onChange: value => window.choice = value});</script>`;

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 320, height: 700 } });
  const errors = [];
  const courses = { blocks: [], materials: [] };
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(5000);
  await page.context().route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://localhost') return route.abort();
    if (url.pathname.startsWith('/bank/courses/')) {
      const json = url.pathname.endsWith('/math-oge.json') ? courses : { blocks: [], materials: [] };
      return route.fulfill({ json });
    }
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: fixture });
    const file = path.join(root, url.pathname);
    return fs.existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ status: 404 });
  });
  await page.goto('http://localhost/');
  assert.deepEqual(errors, []);
  const select = page.locator('select[name="picker-source"]');
  const current = () => page.evaluate(() => picker.value().fragment);
  const course = page.locator('[name="picker-course"]');
  const blocks = page.locator('[name="picker-block"]');
  const all = page.getByRole('checkbox', { name: 'Весь блок' });
  const tasks = page.locator('[name="picker-task"]');
  assert.equal(await course.inputValue(), 'physics-oge');
  assert.equal(await course.locator('option').count(), 4);
  const empty = page.getByText('В этом разделе пока нет задач.', { exact: true });
  for (const id of ['math-oge','math-ege','physics-ege']) {
    await course.selectOption(id);
    await empty.waitFor();
    assert.ok(await select.isVisible() && await blocks.isHidden());
    assert.deepEqual(await page.evaluate(() => choice), { title: '', count: 0 });
    await assert.rejects(current(), /нет задач/);
  }
  const sample = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2300;
    canvas.height = 550;
    const context = canvas.getContext('2d');
    context.fillText('Test', 40, 40);
    return canvas.toDataURL();
  });
  const image = { name: 'test.png', mimeType: 'image/png', buffer: Buffer.from(sample.split(',')[1], 'base64') };
  const upload = page.locator('[name=picker-files]');
  const shots = page.locator('.hw-shot');
  for (const id of ['physics-oge','math-oge','physics-ege','math-ege']) {
    await course.selectOption(id);
    await select.selectOption('screenshots');
    assert.equal(await shots.count(), 0);
    await assert.rejects(current());
    await upload.setInputFiles(image);
    await page.waitForFunction(() => choice.count === 1);
    assert.equal(await page.evaluate(() => OgeAssignments.homework(picker.value().fragment).course), id);
  }
  await upload.setInputFiles([image, image]);
  await page.waitForFunction(() => choice.count === 3);
  await page.evaluate(async sample => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([await (await fetch(sample)).blob()], 'paste.png', {type: 'image/png'}));
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer }));
  }, sample);
  await page.waitForFunction(() => choice.count === 4);
  await shots.last().locator('[name=shot-remove]').click();
  assert.equal(await shots.count(), 3);
  await shots.first().locator('[name=shot-note]').fill('Покажи решение');
  await shots.nth(1).locator('[name=shot-type]').selectOption('number');
  const answer = shots.nth(1).locator('[name=shot-answer]');
  await answer.fill('5 кг');
  await assert.rejects(current());
  await answer.fill('3,5');
  await shots.last().locator('[name=shot-type]').selectOption('choices');
  await assert.rejects(current());
  assert.equal(await shots.last().locator('[name=shot-count]').inputValue(), '4');
  await shots.last().locator('[name=shot-count]').selectOption('6');
  await shots.last().locator('[name=shot-correct]').selectOption('5');
  const paper = await page.evaluate(async () => {
    const { fragment, images } = picker.value();
    const hw = OgeAssignments.homework(fragment);
    const rows = await HomeworkPicker.rowsFor(fragment, images);
    for (const [id, row] of rows) {
      const image = new Image();
      image.src = images[id];
      await image.decode();
      if (Math.max(image.width, image.height) > 2100 || atob(images[id].split(',')[1]).length > 500000 ||
          !images[id].startsWith('data:image/jpeg;base64,') || row[7][0] !== images[id]) throw Error('Invalid attachment');
    }
    return hw.rows;
  });
  assert.ok(paper.every(row => row[0] <= -100000 && row[8].attachment && !row[7].length && row[6].endsWith('[рисунок]')));
  assert.equal(paper[0][6], 'Покажи решение\n[рисунок]');
  assert.deepEqual(paper.map(row => row[3]), ['q','b','b']);
  assert.ok(await page.evaluate(() => OgeCore.correct(OgeAssignments.homework(picker.value().fragment).rows[1], '3.5')));
  assert.deepEqual(paper[2][8].choices, ['1','2','3','4','5','6']);
  assert.equal(paper[2][4], '5');
  assert.ok(await page.evaluate(() => document.querySelector('#picker').scrollWidth <= 280));
  await upload.setInputFiles({ ...image, buffer: Buffer.from('not an image') });
  await assert.rejects(current());
  await shots.last().locator('[name=shot-remove]').click();
  await upload.setInputFiles(Array(8).fill(image));
  assert.equal(await shots.count(), 3);
  await current();
  await shots.first().locator('[name=shot-remove]').click();
  assert.deepEqual(await shots.locator('strong').allTextContents(), ['Задание 1', 'Задание 2']);
  await upload.setInputFiles(Array(8).fill(image));
  await page.waitForFunction(() => choice.count === 10);
  assert.equal(await page.evaluate(() => Object.keys(picker.value().images).length), 10);
  courses.blocks.push({ title: 'Пробный блок', tasks: [
    { id: 1, question: 'Условие 1', answer: '1' },
    { id: 2, question: 'Условие 2', answer: '2' },
  ] });
  await page.reload();
  await course.selectOption('math-oge');
  await tasks.first().check();
  assert.equal(await page.evaluate(() => choice.count), 1);
  await all.check();
  const issued = await current();
  const snapshot = await page.evaluate(fragment => OgeAssignments.homework(fragment), issued);
  assert.equal(snapshot.course, 'math-oge');
  assert.equal(snapshot.title, 'Пробный блок');
  assert.equal(snapshot.ids.length, 2);
  assert.deepEqual(snapshot.rows.map(row => row[6]), ['Условие 1', 'Условие 2']);
  assert.deepEqual(snapshot.rows.map(row => row[0]), snapshot.ids);
  await course.selectOption('math-ege');
  await empty.waitFor();
  await assert.rejects(current(), /нет задач/);
  await course.selectOption('math-oge');
  await tasks.first().waitFor();
  assert.equal(await tasks.first().isChecked(), false);
  courses.blocks.length = 0;
  await page.reload();
  assert.deepEqual(await page.evaluate(async fragment => [...(await HomeworkPicker.rowsFor(fragment)).keys()], issued), snapshot.ids);
  assert.equal(await page.locator('script[src*="bank/"]').count(), 0);
  await course.selectOption('physics-oge');
  const fragments = [];
  for (const name of ['impulse','dynamics','friction','ratio']) {
    await page.selectOption('[name="picker-preset"]', name);
    await page.waitForFunction(key => choice?.count && picker.value().fragment === '#set=' + key, name);
    fragments.push(await current());
  }

  await page.getByText('Посмотреть задания').click();
  await page.locator('.hw-picker-preview li').first().waitFor();
  assert.equal(await page.locator('.hw-picker-preview li').count(), 10);
  await select.selectOption('bank');
  await blocks.waitFor();
  const ids = await blocks.locator('option').evaluateAll(options => options.map(o => o.value));
  assert.ok(ids.includes('1') && ids.includes('24') && ids.includes('47'));
  for (const id of ids) {
    await blocks.selectOption(id);
    await all.check();
    const count = await tasks.count();
    assert.ok(count > 0 && count <= 100);
    assert.equal(await page.evaluate(() => choice.count), count);
    assert.ok(await page.evaluate(() => document.querySelector('#picker').scrollWidth <= 280));
    fragments.push(await current());
    await all.uncheck();
  }

  for (const id of ids) {
    await blocks.selectOption(id);
    await all.check();
    if (await page.evaluate(() => choice.count > 100)) break;
  }
  await assert.rejects(current(), /100/);
  await page.getByText('Снять выбор').click();
  await assert.rejects(current(), /Выберите задания/);

  await blocks.selectOption('1');
  await tasks.first().check();
  await blocks.selectOption('24');
  await tasks.last().check();
  const mixed = await current();
  const selection = await page.evaluate(() => OgeAssignments.homework(picker.value().fragment));
  assert.equal(selection.ids.length, 2);
  assert.deepEqual(selection.keys, []);
  fragments.push(mixed);
  await select.selectOption('link');
  const source = page.locator('[name="picker-link"]');
  await source.fill('https://example.invalid/' + mixed);
  await page.waitForFunction(() => choice?.count === 2);
  assert.equal(await current(), mixed);
  await source.fill(issued);
  await assert.rejects(current(), /другому разделу/);
  await source.fill('#hw=HW-broken');
  await assert.rejects(current());
  await source.fill('https://example.invalid/#set=friction');
  await page.waitForFunction(() => choice?.count === 10);
  assert.equal(await current(), '#set=friction');
  const previews = await page.evaluate(async list => {
    const sizes = [];
    for (const fragment of list) {
      const tasks = await HomeworkPicker.rowsFor(fragment);
      sizes.push([...tasks.values()].filter(row => row[6]?.length).length);
    }
    return sizes;
  }, fragments);

  fragments.push(issued);
  previews.push(2);
  await page.goto('http://localhost/practice.html');
  const actual = await page.evaluate(async list => {
    const sizes = [];
    for (const fragment of list) {
      const preset = fragment.startsWith('#set=');
      const homework = preset ? await OgePublished.load(fragment.slice(5)) : OgeAssignments.homework(fragment);
      if (!preset && homework.keys.length) throw Error('A selection must not unlock an unrelated block');
      const rows = await homeworkRows(homework);
      if (homework.ids.some(id => !rows[id]?.[6])) throw Error('Missing condition');
      sizes.push(homework.ids.length);
    }
    return sizes;
  }, fragments);
  assert.deepEqual(previews, actual);
  assert.deepEqual(errors, []);
  console.log(`PASS: screenshots, paste and answer types, 4 courses, empty sections, snapshot isolation, 4 presets, ${ids.length} blocks, ${actual.slice(4,-2).reduce((a,b)=>a+b,0)} tasks, mixed selection and legacy links in the student resolver.`);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.OGE_CHROME || undefined });
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
