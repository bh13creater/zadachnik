(() => {
  'use strict';
  const cloud = window.OgeCloud;
  const slot = document.querySelector('#access-slot');
  const status = document.querySelector('#status');
  const workspace = document.querySelector('#workspace');
  const nav = document.querySelector('#user-nav');
  const profile = document.querySelector('#profile');
  const dialog = document.querySelector('#dialog');
  const dates = new Intl.DateTimeFormat('ru', {day:'numeric', month:'long', year:'numeric'});
  let current = 0;
  let timeout;

  function el(tag, label, className) {
    const node = document.createElement(tag);
    if (label != null) node.textContent = label;
    if (className) node.className = className;
    return node;
  }
  function button(label, className = 'quiet', click) {
    return Object.assign(el('button', label, className), {type:'button', onclick:click});
  }
  function link(label, href, className) {
    return Object.assign(el('a', label, className), {href});
  }
  function notice(message) { status.textContent = message; }

  function signIn(message = '') {
    window.onmessage = null;
    ++current;
    clearTimeout(timeout);
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
    workspace.replaceChildren();
    profile.textContent = '';
    nav.hidden = workspace.hidden = true;
    document.body.className = '';
    document.title = 'Личный кабинет · INVARIANT';
    notice(message);
    showForm();
  }
  function fail(error) {
    if (error.status === 401) return signIn('Войдите в кабинет ещё раз.');
    notice(error.message);
    status.append(' ', button('Повторить', 'quiet', start));
  }
  async function showForm() {
    const ticket = current;
    slot.replaceChildren(el('p','Загружаем форму…','loading'));
    try {
      const endpoint = await cloud.service();
      if (ticket !== current) return;
      if (!endpoint) throw new Error('Вход временно недоступен.');
      const frame = el('iframe');
      frame.id = 'access';
      frame.title = 'Вход в кабинет';
      frame.src = new URL('sign-in', endpoint);
      frame.referrerPolicy = 'no-referrer';
      frame.style.opacity = '0';
      slot.append(frame);
      timeout = setTimeout(() => {
        if (ticket !== current || !frame.isConnected) return;
        slot.firstElementChild.replaceChildren('Форма не загрузилась. ',button('Повторить','quiet',showForm));
      }, 12000);
      window.onmessage = event => {
        if (event.origin !== endpoint.origin || event.source !== frame.contentWindow || !frame.isConnected) return;
        const data = event.data;
        if (data?.type === 'size' && Number.isFinite(data.height)) {
          clearTimeout(timeout);
          slot.querySelector('.loading')?.remove();
          frame.style.height = Math.min(780,Math.max(180,data.height + 1)) + 'px';
          frame.style.opacity = '1';
        } else if (data?.type === 'signed-in' && /^p_[\w-]{43}$/.test(data.key)) {
          window.onmessage = null;
          start(data.key);
        }
      };
    } catch (error) {
      slot.replaceChildren();
      fail(error);
    }
  }

  function list(title, entries) {
    const group = el('section',null,'group');
    if (title) group.append(el('h2',title));
    const ul = el('ul',null,'rows');
    for (const entry of entries) {
      const li = el('li');
      li.append(entry);
      ul.append(li);
    }
    group.append(ul);
    return group;
  }
  function workRow(item,result,action) {
    const row = el('div',null,'work-row');
    const info = el('div',null,'work-info');
    info.append(el('h3',item.title));
    const details = [];
    const course = StudyCourses.list.find(entry=>entry.id===item.course);
    if (course) details.push(course.label);
    if (item.task_count && !result || item.image_count) {
      const n = item.image_count || item.task_count;
      const forms = item.image_count ? ['скриншот','скриншота','скриншотов'] : ['задача','задачи','задач'];
      const form = n%100>=11 && n%100<=14 ? 2 : n%10===1 ? 0 : [2,3,4].includes(n%10) ? 1 : 2;
      details.push(n+' '+forms[form]);
    }
    details.push(dates.format(item.created_at));
    if (result?.automatic) details.push('Верно ' + result.correct + ' из ' + result.automatic);
    if (result?.pending) details.push('Развёрнутых ответов — ' + result.pending);
    info.append(el('p',details.join(' · '),'muted'));
    row.append(info);
    if (action) row.append(action);
    if (result?.note) row.append(el('p',result.note,'note'));
    return row;
  }

  function studentDesk(data) {
    profile.textContent = data.student.name;
    document.title = 'Мои задания · INVARIANT';
    const container = el('div',null,'student-desk');
    container.append(el('h1','Мои задания'),el('p',data.student.name,'mobile-name muted'));
    const todo = [], sent = [], checked = [];
    const recent = new Map();
    for (const result of data.results) {
      if (!recent.has(result.assignment_id)) recent.set(result.assignment_id,result);
    }
    for (const item of data.assignments) {
      const result = recent.get(item.id);
      const group = !result ? todo : result.note ? checked : sent;
      const href = 'practice.html?assignment=' + encodeURIComponent(item.id);
      const row = workRow(item,result);
      const anchor = link('',href,'work-link');
      anchor.append(row.firstChild,el('span',result ? 'Открыть' : 'Решать',result ? 'subtle-action' : 'primary'));
      row.prepend(anchor);
      group.push(row);
    }
    const ids = new Set(data.assignments.map(item=>item.id));
    const other = data.results.filter(result=>!ids.has(result.assignment_id)).map(result=>workRow(result,result));
    if (todo.length) container.append(list('Нужно сделать',todo));
    if (sent.length) container.append(list('На проверке',sent));
    if (checked.length) container.append(list('Проверено',checked));
    if (other.length) container.append(list('Другие работы',other));
    if (!data.assignments.length && !other.length) {
      const empty = el('section',null,'empty');
      empty.append(el('h2','Пока нет заданий'),el('p','Здесь появятся работы, которые назначит преподаватель.','muted'),
        link('Открыть задачник','courses.html','subtle-action'));
      container.append(empty);
    }
    workspace.replaceChildren(container);
  }

  async function start(key) {
    const ticket = ++current;
    clearTimeout(timeout);
    slot.replaceChildren();
    window.onmessage = null;
    const token = typeof key === 'string' ? key : cloud.session()?.key;
    if (!token) return signIn();
    notice('Открываем кабинет…');
    try {
      const user = await cloud.login(token);
      if (ticket !== current) return;
      document.body.className = 'signed';
      nav.hidden = workspace.hidden = false;
      if (user.role === 'student') {
        const data = await cloud.request('me?view=list');
        if (ticket !== current) return;
        studentDesk(data);
      } else if (user.role === 'teacher') {
        const { openDesk } = await import('./teaching-desk.js');
        if (ticket !== current) return;
        await openDesk({cloud,workspace,dialog,profile,el,button,link,list,workRow,notice,fail,active:()=>ticket === current});
      } else throw new Error('Не удалось открыть кабинет.');
      if (ticket === current) notice('');
    } catch (error) {
      if (ticket !== current) return;
      if (!cloud.session()) signIn(error.message);
      else fail(error);
    }
  }
  document.querySelector('#sign-out').onclick = async () => {
    const logout = cloud.logout();
    signIn();
    const ticket = current;
    try { await logout; }
    catch { if (current === ticket) notice('Вы вышли на этом устройстве. Сервер не подтвердил завершение сеанса.'); }
  };
  window.addEventListener('pagehide',() => {
    ++current;
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
    workspace.replaceChildren();
    profile.textContent = '';
  });
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  if (cloud.session()?.key) document.body.className = 'signed';
  start();
})();
