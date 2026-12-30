/* Private assignment composer. Bank files are loaded only when conditions are needed. */
(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  const presets = {
    impulse: 'Импульс и механическая работа',
    dynamics: 'Диагностика по динамике',
    friction: 'Трение, вес и силы по осям',
    ratio: 'Числитель, знаменатель и силы',
  };
  const scripts = new Map();

  function script(name) {
    if (!scripts.has(name)) {
      scripts.set(name, new Promise((resolve, reject) => {
        const tag = document.createElement('script');
        tag.src = new URL('bank/' + name + '.js', base);
        tag.onload = resolve;
        tag.onerror = () => {
          scripts.delete(name);
          tag.remove();
          reject(new Error('Банк задач не загрузился. Проверьте соединение и повторите попытку.'));
        };
        document.head.append(tag);
      }));
    }
    return scripts.get(name);
  }

  let catalogue;
  async function bank() {
    if (catalogue) return catalogue;
    await Promise.all(['intro', 'extra-physics', 'fipi-tasks', 'fipi-native', 'block-practice'].map(script));
    await script('fipi-index');
    const tasks = [
      ...OgeBlockPractice.numberLegacy(DATA),
      ...Object.values(OGE_EXTRA_PHYSICS.rows).flat(),
      ...Object.values(OgeBlockPractice.rows).flat(),
      ...OgeBlockPractice.nativeRows(OGE_FIPI_NATIVE),
    ];
    const blocks = {};
    for (const row of tasks) (blocks[row[2]] ||= []).push(row);
    catalogue = {
      blocks, rows: new Map(tasks.map(row => [row[0], row])),
      titles: { ...OGE_FIPI.titles, ...OgeBlockPractice.titles, X: 'Итоговая работа' },
    };
    return catalogue;
  }

  // Read only blocks explicitly included in an existing assignment. Never save a lesson key.
  async function legacyRows(code) {
    const block = code.split('-')[0];
    if (block !== 'X' && !(Number(block) >= 2 && Number(block) <= 23)) return [];
    try {
      const response = await fetch(new URL('bank/' + block + '.json', base));
      if (!response.ok) throw new Error();
      const raw = Uint8Array.from(atob(await response.json()), c => c.charCodeAt(0));
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
      const key = await crypto.subtle.importKey('raw', hash, 'AES-GCM', false, ['decrypt']);
      const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
      return OgeBlockPractice.numberLegacy(JSON.parse(new TextDecoder().decode(bytes)).r);
    } catch {
      throw new Error('Не удалось открыть блок ' + block + '. Проверьте соединение и ссылку.');
    }
  }

  function decode(fragment) {
    return fragment.startsWith('#set=') ? OgePublished.load(fragment.slice(5)) : OgeAssignments.homework(fragment);
  }

  async function rowsFor(fragment, images = {}) {
    const work = await decode(fragment);
    const available = new Map();
    if (work.course === StudyCourses.defaultId && work.rows.length !== work.ids.length) {
      const { rows } = await bank();
      const blocks = await Promise.all([...new Set(work.keys)].map(legacyRows));
      for (const [id, row] of rows) available.set(id, row);
      for (const row of blocks.flat()) available.set(row[0], row);
    }
    for (const row of work.rows) available.set(row[0], row);
    return new Map(work.ids.map((id, index) => {
      const row = available.get(id);
      if (!row) throw new Error('Не удалось найти задание №' + (index + 1) + '. Проверьте ссылку.');
      if (row[8]?.attachment) {
        const image = images?.[id];
        if (!OgeCore.isFigure(image)) throw new Error('Не удалось открыть скриншот №' + (index + 1) + '.');
        const copy = OgeCore.snapshotRow(row);
        copy[7] = [image];
        return [id, copy];
      }
      return [id, row];
    }));
  }

  async function courseBlocks(id) {
    if (id === StudyCourses.defaultId) {
      const { blocks, titles } = await bank();
      return Object.entries(blocks).map(([id, rows]) => ({ id, title: titles[id], rows }));
    }
    const { blocks } = await StudyCourses.load(id);
    return blocks.filter(block => block.rows.length).map(({ title, rows }, index) =>
      ({ id: String(index + 1), title, rows }));
  }

  function selection(rows, blocks, course) {
    const topics = blocks.filter(block => block.rows.some(row => rows.includes(row)));
    const title = topics.length === 1 ? topics[0].title : 'Задачи по нескольким темам';
    // Supplements to closed lessons are public, but absent from the student's initial index.
    // Include just the selected supplements, without a lesson unlock code.
    const extra = course !== StudyCourses.defaultId ? rows : rows.filter(row => row[2] !== '1' && !(Number(row[2]) >= 24) && !row[8]?.fipi);
    const code = OgeAssignments.encode('HW-', { v: 2, c: course, t: title, i: rows.map(row => row[0].toString(36)), a: extra });
    if (code.length + 4 > 300000) throw new Error('Работа слишком большая. Разделите задания на две работы.');
    OgeAssignments.homework(code);
    return { title, fragment: '#hw=' + code };
  }

  async function compress(file) {
    if (!/^image\/(png|jpeg|webp|gif|bmp|avif)$/i.test(file.type)) throw new Error('Нужен файл изображения.');
    const bitmap = await createImageBitmap(file);
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      let scale = Math.min(1, 2100 / Math.max(bitmap.width, bitmap.height));
      for (let attempt = 0; attempt < 8; attempt++) {
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', attempt ? 0.82 : 0.92));
        if (!blob) break;
        if (blob.size <= 500000) {
          return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
        }
        if (attempt) scale *= 0.8;
      }
      throw new Error('Изображение слишком большое.');
    } finally { bitmap.close(); }
  }

  function screenshots(panel, course, update) {
    const upload = panel.querySelector('input[type=file]');
    const list = panel.querySelector('.hw-shots');
    const warning = panel.querySelector('[role=alert]');
    const shots = [];
    let queue = Promise.resolve();

    function refresh() {
      if (panel.hidden) return;
      if (!shots.length) return update(null, 0, 'Один скриншот — одно задание. Можно добавить до 10.');
      shots.forEach(({ card }, i) => {
        card.querySelector('strong').textContent = 'Задание ' + (i + 1);
        card.querySelector('button').setAttribute('aria-label', 'Убрать задание ' + (i + 1));
      });
      const title = 'Домашняя работа';
      const images = {};
      try {
        const rows = shots.map(({ id, card, image, failed }, i) => {
          const number = i + 1;
          if (failed) throw new Error('Уберите повреждённое изображение и выберите другое.');
          if (!image) throw new Error('Подготавливаем изображения…');
          const field = name => card.querySelector('[name=shot-' + name + ']').value.trim();
          const type = field('type');
          const meta = { attachment: true, label: 'Задание ' + number };
          let key = '';
          if (type === 'choices') {
            meta.choices = Array.from({ length: Number(field('count')) }, (_, j) => String(j + 1));
            key = field('correct');
            if (!meta.choices.includes(key)) throw new Error('Выберите верный вариант в задании ' + number + '.');
          } else if (type === 'number') {
            key = field('answer');
            if (!OgeCore.numeric(key)) throw new Error('Введите число в задании ' + number + '.');
          }
          images[id] = image;
          const note = field('note').replaceAll('[рисунок]', '').trim();
          return [id, 0, course.value, type === 'manual' ? 'q' : 'b', key, 'A',
            (note ? note + '\n' : '') + '[рисунок]', [], meta];
        });
        const code = OgeAssignments.encode('HW-', { v: 2, c: course.value, t: title, a: rows, i: rows.map(row => row[0].toString(36)) });
        OgeAssignments.homework(code);
        update({ title, fragment: '#hw=' + code, images }, rows.length);
      } catch (error) { update(null, 0, error.message); }
    }

    function add(file) {
      const card = document.createElement('div');
      card.className = 'hw-shot';
      card.innerHTML = `
        <div class="hw-shot-heading"><strong></strong><button name="shot-remove" type="button">Убрать</button></div>
        <div class="hw-shot-picture">Подготовка…</div>
        <label>Комментарий к заданию<input name="shot-note" maxlength="800" placeholder="Необязательно…" autocomplete="off"></label>
        <label>Проверка<select name="shot-type">
          <option value="manual">Проверю сам</option>
          <option value="number">Числовой ответ</option>
          <option value="choices">Варианты ответа</option>
        </select></label>
        <label hidden>Правильный ответ<input name="shot-answer" inputmode="decimal" maxlength="80" autocomplete="off" placeholder="Например, 2,5…"></label>
        <div class="hw-shot-choices" hidden>
          <label>Вариантов<select name="shot-count"></select></label>
          <label>Верный номер<select name="shot-correct"></select></label>
        </div>`;
      const field = name => card.querySelector('[name=shot-' + name + ']');
      const count = field('count'), correct = field('correct');
      for (let n = 2; n <= 10; n++) count.add(new Option(n, n));
      count.value = '4';
      function options() {
        const saved = correct.value;
        correct.replaceChildren(new Option('Выберите…', ''));
        for (let n = 1; n <= +count.value; n++) correct.add(new Option(n, n));
        if (+saved <= +count.value) correct.value = saved;
      }
      options();
      card.oninput = event => {
        if (event.target === count) options();
        field('answer').parentElement.hidden = field('type').value !== 'number';
        correct.closest('.hw-shot-choices').hidden = field('type').value !== 'choices';
        refresh();
      };
      const random = crypto.getRandomValues(new Uint32Array(2));
      const shot = { card, id: -(10000000000 + random[0] * 1000000 + random[1] % 1000000) };
      shots.push(shot);
      list.append(card);
      field('remove').onclick = () => {
        shots.splice(shots.indexOf(shot), 1);
        card.remove();
        warning.textContent = '';
        refresh();
        panel.querySelector('button').focus();
      };
      // Decode one file at a time so a batch of large screenshots fits in mobile memory.
      queue = queue.then(async () => {
        if (!shots.includes(shot)) return;
        const picture = card.querySelector('.hw-shot-picture');
        try {
          shot.image = await compress(file);
          const img = new Image();
          img.src = shot.image;
          img.alt = 'Скриншот задания';
          picture.replaceChildren(img);
        } catch {
          shot.failed = true;
          picture.textContent = 'Не удалось прочитать изображение.';
        }
        if (shots.includes(shot)) refresh();
      });
    }

    function receive(files) {
      warning.textContent = '';
      if (shots.length + files.length > 10) {
        warning.textContent = 'Файлы не добавлены. В работе может быть до 10 заданий.';
        return;
      }
      files.forEach(add);
      refresh();
    }
    function paste(event) {
      if (panel.hidden || !panel.isConnected) return;
      const files = Array.from(event.clipboardData?.files || []).filter(file => file.type.startsWith('image/'));
      if (!files.length) return;
      event.preventDefault();
      receive(files);
    }
    document.addEventListener('paste', paste);
    upload.onchange = () => { receive([...upload.files]); upload.value = ''; };
    panel.querySelector('button').onclick = () => upload.click();
    function reset() {
      shots.length = 0;
      list.replaceChildren();
      warning.textContent = '';
    }
    return { refresh, reset, destroy() { reset(); document.removeEventListener('paste', paste); } };
  }

  function mount(container, { onChange = () => {} } = {}) {
    const root = document.createElement('div');
    root.className = 'hw-picker';
    root.innerHTML = `
      <label>Предмет и экзамен<select name="picker-course"></select></label>
      <label>Задания
        <select name="picker-source">
          <option value="preset">Готовая работа</option>
          <option value="bank">Из банка задач</option>
          <option value="screenshots">Скриншоты</option>
          <option value="link">По ссылке или коду</option>
        </select>
      </label>
      <label data-mode="preset">Работа<select name="picker-preset"></select></label>
      <label data-mode="link" hidden>Ссылка или код работы
        <textarea name="picker-link" rows="2" maxlength="301000" autocomplete="off" spellcheck="false" placeholder="Например, #set=impulse…"></textarea>
      </label>
      <div data-mode="bank" hidden>
        <label>Блок<select name="picker-block"></select></label>
        <div class="hw-picker-tools">
          <label><input type="checkbox" name="picker-all"> Весь блок</label>
          <button type="button" class="hw-picker-clear">Снять выбор</button>
        </div>
        <div class="hw-picker-list" role="group" aria-label="Задачи блока"></div>
      </div>
      <div data-mode="screenshots" hidden>
        <div class="hw-shot-import">
          <input type="file" name="picker-files" multiple accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif" hidden>
          <button type="button">Выбрать файлы</button>
          <span>или вставьте скриншот с помощью Ctrl+V или ⌘V</span>
        </div>
        <div role="alert"></div>
        <div class="hw-shots"></div>
      </div>
      <div class="hw-picker-info" role="status"></div>
      <details class="hw-picker-preview" hidden>
        <summary>Посмотреть задания</summary>
        <ol class="hw-picker-list"></ol>
      </details>
      <button type="button" class="hw-picker-retry" hidden>Загрузить ещё раз</button>`;
    container.replaceChildren(root);
    const find = name => root.querySelector('[name="picker-' + name + '"]');
    const course = find('course');
    const source = find('source'), preset = find('preset'), link = find('link');
    const block = find('block'), all = find('all');
    const list = root.querySelector('.hw-picker-list');
    const info = root.querySelector('.hw-picker-info');
    const preview = root.querySelector('.hw-picker-preview');
    const conditions = preview.querySelector('ol');
    const retry = root.querySelector('.hw-picker-retry');
    const clear = root.querySelector('.hw-picker-clear');
    const selected = new Map();
    const shots = screenshots(root.querySelector('[data-mode="screenshots"]'), course, update);
    let value, message, revision = 0, blocks = [];
    const currentRows = () => blocks[block.selectedIndex].rows;

    for (const { id, label } of StudyCourses.list) course.add(new Option(label, id));
    course.value = StudyCourses.defaultId;

    for (const [id, title] of Object.entries(presets)) preset.add(new Option(title, id));

    function update(work, count, text = '') {
      value = work;
      message = text;
      info.textContent = text || (source.value === 'bank' ? 'Выбрано заданий: ' : 'Заданий: ') + count;
      preview.hidden = !work || source.value === 'bank' || source.value === 'screenshots';
      preview.open = false;
      conditions.replaceChildren();
      onChange({ title: work?.title || '', count });
    }

    function refreshSelection() {
      const rows = currentRows();
      const count = rows.filter(row => selected.has(row[0])).length;
      all.checked = count === rows.length;
      all.indeterminate = count > 0 && !all.checked;
      clear.disabled = !selected.size;
      if (!selected.size) return update(null, 0, 'Выберите задания в одном или нескольких блоках.');
      if (selected.size > 100) return update(null, selected.size, 'Выбрано ' + selected.size + '. Оставьте до 100 заданий.');
      try {
        update(selection([...selected.values()], blocks, course.value), selected.size);
      } catch (error) {
        update(null, 0, error.message);
      }
    }

    function renderBlock() {
      list.replaceChildren();
      for (const [index, row] of currentRows().entries()) {
        const label = document.createElement('label');
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.name = 'picker-task';
        check.value = row[0];
        check.checked = selected.has(row[0]);
        check.onchange = () => {
          if (check.checked) selected.set(row[0], row);
          else selected.delete(row[0]);
          refreshSelection();
        };
        const content = document.createElement('span');
        const number = document.createElement('strong');
        number.textContent = row[8]?.label || '№' + (row[8]?.number || index + 1);
        content.innerHTML = OgeCore.conditionHTML(row);
        content.prepend(number);
        label.append(check, content);
        list.append(label);
      }
      OgeCore.markBrokenFigures(list);
      list.scrollTop = 0;
      refreshSelection();
    }

    async function change() {
      const ticket = ++revision;
      const active = () => ticket === revision && root.parentNode === container;
      for (const panel of root.querySelectorAll('[data-mode]')) panel.hidden = panel.dataset.mode !== source.value || source.value === 'bank';
      retry.hidden = true;
      if (source.value === 'screenshots') return shots.refresh();
      if (source.value === 'link' && !link.value.trim()) return update(null, 0, 'Вставьте ссылку на работу или код HW-.');
      update(null, 0, 'Загружаем задания…');
      try {
        if (source.value === 'bank') {
          if (!blocks.length) {
            const loaded = await courseBlocks(course.value);
            if (!active()) return;
            if (!loaded.length) return update(null, 0, 'В этом разделе пока нет задач.');
            blocks = loaded;
            for (const { id, title, rows } of blocks) {
              block.add(new Option(id + '. ' + title + ' (' + rows.length + ')', id));
            }
          }
          root.querySelector('[data-mode="bank"]').hidden = false;
          renderBlock();
          return;
        }
        let fragment = '#set=' + preset.value;
        if (source.value === 'link') {
          const input = link.value.trim();
          fragment = input.match(/#set=[a-z]+/)?.[0] || '#hw=' + OgeAssignments.homework(input).code;
          if (fragment.length > 300000) throw new Error('Ссылка слишком длинная. Разделите задания на две работы.');
        }
        const work = await decode(fragment);
        if (!active()) return;
        if (work.course !== course.value) throw new Error('Работа относится к другому разделу.');
        if (source.value === 'link') await rowsFor(fragment);
        if (!active()) return;
        const title = fragment.startsWith('#set=') ? presets[fragment.slice(5)] : work.title;
        update({ title, fragment }, work.ids.length);
      } catch (error) {
        if (!active()) return;
        retry.hidden = false;
        update(null, 0, error.message);
      }
    }

    preview.ontoggle = async () => {
      if (!preview.open || !value || conditions.childElementCount) return;
      const ticket = revision;
      conditions.textContent = 'Загружаем задания…';
      try {
        const rows = await rowsFor(value.fragment);
        if (ticket !== revision) return;
        conditions.replaceChildren();
        for (const row of rows.values()) {
          const item = document.createElement('li');
          item.innerHTML = OgeCore.conditionHTML(row);
          conditions.append(item);
        }
        OgeCore.markBrokenFigures(conditions);
      } catch (error) {
        if (ticket === revision) conditions.textContent = error.message;
      }
    };
    course.onchange = () => {
      selected.clear();
      blocks = [];
      block.replaceChildren();
      list.replaceChildren();
      link.value = '';
      const legacy = course.value === StudyCourses.defaultId;
      shots.reset();
      for (const option of source.options) {
        option.hidden = option.disabled = !legacy && ['preset', 'link'].includes(option.value);
      }
      source.value = legacy ? 'preset' : 'bank';
      change();
    };
    block.onchange = renderBlock;
    all.onchange = () => {
      for (const row of currentRows()) {
        if (all.checked) selected.set(row[0], row);
        else selected.delete(row[0]);
      }
      renderBlock();
    };
    clear.onclick = () => { selected.clear(); renderBlock(); };
    source.onchange = preset.onchange = link.oninput = retry.onclick = change;
    change();
    return {
      value() {
        if (!value) throw new Error(message);
        return value;
      },
      destroy() { revision++; shots.destroy(); root.remove(); },
    };
  }
  window.HomeworkPicker = { mount, rowsFor };
})();
