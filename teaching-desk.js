// Loaded only after the server has confirmed the owner session.
let materials;
function loadMaterials() {
  if (materials) return materials;
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = 'homework-picker.css';
  document.head.append(css);
  materials = (async () => {
    for (const file of ['learning-core','assignment-code','published-assignments','teacher-review','homework-picker']) {
      const script = document.createElement('script');
      script.src = file + '.js';
      await new Promise((resolve,reject) => {
        script.onload = resolve;
        script.onerror = () => reject(new Error('Задания не загрузились. Проверьте соединение и попробуйте ещё раз.'));
        document.head.append(script);
      });
    }
  })().catch(error => { materials = null; throw error; });
  return materials;
}

export async function openDesk({cloud,workspace,dialog,profile,el,button,link,list,workRow,notice,fail,active}) {
  const { students } = await cloud.request('students');
  if (!active()) return;
  document.title = 'Ученики · INVARIANT';
  profile.replaceChildren(link('Материалы','teach.html','quiet'));
  const root = el('div',null,'directory');
  const sidebar = el('aside',null,'roster');
  const search = Object.assign(el('input'),{type:'search',name:'search',placeholder:'Найти ученика…',autocomplete:'off'});
  search.setAttribute('aria-label','Найти ученика');
  const choices = el('div', null, 'choices');
  const detail = el('section',null,'detail');
  const selected = el('div',null,'selected');
  const add = button('Добавить ученика','secondary new-student',()=>issue());
  const back = button('Все ученики','quiet back',()=>{
    root.classList.remove('in-record');
    choices.querySelector('[aria-current=true]')?.focus();
  });
  sidebar.append(el('h1','Ученики'),search,choices,add);
  detail.append(back,selected);
  root.append(sidebar,detail);
  workspace.replaceChildren(root);
  let student, selection = 0;

  function roster() {
    const query = search.value.toLocaleLowerCase('ru').trim();
    choices.replaceChildren();
    for (const item of students) {
      if (!((item.name+' '+(item.login||'')).toLocaleLowerCase('ru').includes(query))) continue;
      const row = button(null,'person',()=>select(item,true));
      row.setAttribute('aria-current',String(item.id===student?.id));
      const avatar = el('span',item.name.slice(0,1).toLocaleUpperCase('ru'),'initial');
      avatar.setAttribute('aria-hidden','true');
      const info = el('span',item.name);
      if (item.unread) info.append(el('small','На проверке — '+item.unread));
      else if (item.login && students.some(peer=>peer!==item && peer.name===item.name)) info.append(el('small',item.login));
      row.append(avatar,info);
      choices.append(row);
    }
    if (!choices.childElementCount) choices.append(el('p',students.length ? 'Никого не нашли' : 'Список пуст','muted'));
  }

  async function select(item,open=false) {
    const ticket = ++selection;
    student = item;
    if (open) root.classList.add('in-record');
    roster();
    notice('');
    if (!student) {
      selected.replaceChildren(el('h2','Добавьте первого ученика'),el('p','После этого можно будет выдать задание.','muted'));
      return;
    }
    selected.replaceChildren(el('p','Загружаем работы…','muted'));
    try {
      const data = await cloud.request('students/'+item.id+'?view=list');
      if (ticket !== selection || !active()) return;
      const head = el('div', null, 'record-head');
      const identity = el('div');
      const title = el('h2',item.name);
      title.tabIndex = -1;
      const access = button(item.login ? 'Сменить пароль' : 'Выдать логин и пароль','quiet small',()=>issue(item));
      const login = el('div',null,'access-line');
      if (item.login) login.append(el('span','Логин '+item.login,'muted'));
      login.append(access);
      identity.append(title,login);
      head.append(identity,button('Выдать задание','primary',()=>assign(item)));
      selected.replaceChildren(head);
      const pending = [], issued = [], done = [];
      const items = new Map(data.assignments.map(it=>[it.id,it]));
      const submitted = new Set();
      for (const result of data.results) {
        const homework = items.get(result.assignment_id);
        submitted.add(result.assignment_id);
        const open = button(result.note?'Открыть':'Проверить','secondary',()=>review(item,result,homework));
        const entry = workRow({...result,course:homework?.course,image_count:homework?.image_count,title:homework?.title||result.title},result,open);
        (result.note ? done : pending).push(entry);
      }
      for (const homework of data.assignments) {
        if (!submitted.has(homework.id)) issued.push(workRow(homework,null,button('Открыть','quiet',()=>preview(item,homework))));
      }
      if (pending.length) selected.append(list('На проверке',pending));
      if (issued.length) selected.append(list('Выдано',issued));
      if (done.length) selected.append(list('Проверено',done));
      if (!issued.length && !pending.length && !done.length) {
        const empty = el('div',null,'empty');
        empty.append(el('h3','Работ пока нет'),el('p','Выберите готовую домашнюю работу или соберите свою из банка задач.','muted'));
        selected.append(empty);
      }
      if (open) title.focus({preventScroll:true});
    } catch (error) {
      if (ticket !== selection || !active()) return;
      if (error.status===401) return fail(error);
      selected.replaceChildren(el('p',error.message),button('Повторить','quiet',()=>select(item)));
    }
  }

  function modal(title,wide=false) {
    const section = el('div',null,'sheet');
    const heading = el('h2',title);
    heading.id = 'dialog-title';
    const close = button('×','close',()=>dialog.close());
    close.setAttribute('aria-label','Закрыть');
    const header = el('div',null,'sheet-head');
    header.append(heading,close);
    section.append(header);
    dialog.className = wide?'wide':'';
    dialog.onclose = () => dialog.replaceChildren();
    dialog.oncancel = null;
    dialog.replaceChildren(section);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    return section;
  }

  function field(text,name,options={},tag='input') {
    const label = el('label',text,'field');
    label.append(Object.assign(el(tag),{name,autocomplete:'off'},options));
    return label;
  }

  function action(sheet,label,callback) {
    const form = el('form',null,'stack');
    const error = el('p',null,'error');
    error.setAttribute('role','alert');
    const submit = button(label,'primary');
    submit.type = 'submit';
    const actions = el('div',null,'actions');
    actions.append(button('Отмена','quiet',()=>dialog.close()),submit);
    form.append(error,actions);
    form.onsubmit = async event => {
      event.preventDefault();
      if (submit.disabled) return;
      const cancel = dialog.oncancel;
      const inputs = sheet.querySelectorAll('button:not(:disabled)');
      inputs.forEach(control=>control.disabled=true);
      dialog.oncancel = event=>event.preventDefault();
      error.textContent = '';
      submit.textContent = 'Сохраняем…';
      try { await callback(form); }
      catch (problem) {
        if (problem.status===401) return fail(problem);
        error.textContent = problem.message;
      } finally {
        if (sheet.isConnected) {
          inputs.forEach(control=>control.disabled=false);
          dialog.oncancel = cancel;
          submit.textContent = label;
        }
      }
    };
    sheet.append(form);
    return form;
  }

  function issue(person) {
    const sheet = modal(!person?'Новый ученик':person.login?'Сменить пароль?':'Выдать логин и пароль?');
    if (person) sheet.append(el('p',person.name),el('p','Прежний доступ перестанет работать. Задания и результаты сохранятся.','muted'));
    const form = action(sheet,person?'Выдать новые данные':'Создать доступ',async form=>{
      const data = {credentials:true};
      if (!person) data.name = form.elements['student-name'].value.trim();
      const path = person?'students/'+person.id+'/key':'students';
      const issued = await cloud.request(path,{method:'POST',data});
      if (!active()) return;
      const record = person || {...issued.student,unread:0};
      record.login = issued.login;
      if (!person) students.push(record);
      students.sort((a,b)=>a.name.localeCompare(b.name,'ru'));
      search.value = '';
      credentials(record,issued.password);
      await select(record,true);
    });
    if (!person) {
      form.prepend(field('Имя ученика','student-name',{required:true,maxLength:80,placeholder:'Например, Анна Соколова…'}));
      form.elements['student-name'].focus();
    }
  }

  function credentials(record,password) {
    const sheet = modal('Данные для входа');
    const copy = button('Скопировать','secondary');
    const done = button('Готово','primary',()=>dialog.close());
    const feedback = el('p',null,'muted');
    feedback.setAttribute('role','status');
    copy.onclick = async () => {
      const message = [new URL('./',location.href).href,'Логин — '+record.login,'Пароль — '+password].join('\n');
      try { await navigator.clipboard.writeText(message); feedback.textContent = 'Скопировано'; }
      catch { feedback.textContent = 'Выделите и скопируйте данные вручную.'; }
    };
    const actions = el('div',null,'actions');
    actions.append(copy,done);
    sheet.append(el('p',record.name),el('p','Передайте данные лично. Пароль виден только сейчас.','muted'),
      field('Логин','issued-login',{readOnly:true,value:record.login}),
      field('Пароль','issued-password',{readOnly:true,value:password}),feedback,actions);
    copy.focus();
  }

  async function assign(person) {
    const sheet = modal('Новое задание',true);
    sheet.append(el('p',person.name,'recipient'));
    const slot = el('div',null,'picker');
    const form = action(sheet,'Назначить',async form=>{
      const {fragment,images} = picker.value();
      const title = form.elements.title.value.trim();
      if (!title) throw new Error('Укажите название работы.');
      await cloud.request('students/'+person.id+'/assignments',{method:'POST',data:{title,fragment,images}});
      if (!active()) return;
      dialog.close();
      await select(person);
      if (active()) notice('Задание выдано.');
    });
    const title = field('Название работы','title',{required:true,maxLength:160});
    form.prepend(slot,title);
    const input = form.elements.title;
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    let picker, edited=false;
    input.oninput = () => { edited = !!input.value.trim(); };
    try {
      await loadMaterials();
      if (!sheet.isConnected) return;
      picker = HomeworkPicker.mount(slot,{onChange({title,count}) {
        if (!edited) input.value = title;
        submit.disabled = !count;
      }});
      dialog.onclose = () => { picker.destroy(); sheet.remove(); };
    } catch (error) { slot.textContent = error.message; }
  }

  async function questions(person,homework) {
    const {fragment,images} = await cloud.request('students/'+person.id+'/assignments/'+homework.id);
    return HomeworkPicker.rowsFor(fragment,images);
  }

  async function preview(person,homework) {
    const sheet = modal(homework.title,true);
    const conditions = el('ol','Загружаем задания…','questions');
    sheet.append(conditions);
    try {
      await loadMaterials();
      const rows = await questions(person,homework);
      if (!sheet.isConnected) return;
      conditions.replaceChildren();
      for (const row of rows.values()) {
        const item = el('li');
        item.innerHTML = OgeCore.conditionHTML(row);
        if (row[8]?.choices) {
          const options = el('ol');
          for (const option of row[8].choices) options.append(el('li',option));
          item.append(options);
        }
        conditions.append(item);
      }
      OgeCore.markBrokenFigures(sheet);
    } catch (error) {
      if (error.status===401) return fail(error);
      conditions.textContent = error.message;
    }
  }

  async function review(person,result,homework) {
    const sheet = modal(homework?.title || result.title,true);
    const path = 'students/'+person.id+'/results/'+result.id;
    sheet.append(el('p',person.name,'recipient'));
    const body = el('div','Загружаем ответы…','answers');
    sheet.append(body);
    const form = action(sheet,'Отправить отзыв',async form=>{
      const note = form.elements.note.value.trim();
      if (!note) throw new Error('Напишите комментарий ученику.');
      await cloud.request(path,{method:'PUT',data:{note}});
      if (!active()) return;
      if (!result.note) person.unread = Math.max(0,person.unread-1);
      dialog.close();
      await select(person);
    });
    form.prepend(field('Комментарий ученику','note',{rows:3,maxLength:2000,required:true,value:result.note},'textarea'));
    async function showAnswers() {
      try {
        const [{code}] = await Promise.all([cloud.request(path),loadMaterials()]);
        const submission = OgeAssignments.result(code);
        let rows = new Map(), loadError;
        if (homework) {
          try { rows = await questions(person,homework); }
          catch (error) { if (error.status===401) throw error; loadError = error; }
        }
        if (!sheet.isConnected) return;
        body.replaceChildren();
        if (loadError) {
          body.append(el('p',loadError.message,'error'),button('Загрузить условия ещё раз','quiet',showAnswers));
        }
        const grades = OgeTeacherReview.grade(submission,rows);
        grades.forEach(({given,verdict,task},i)=>{
          const question = el('details',null,'answer');
          const summary = el('summary');
          const mark = verdict===1?'Верно':verdict===0?'Ошибка':given.trim()?'Проверить':'Нет ответа';
          summary.append(el('span','№ '+(i+1)),el('span',given.trim()||'—','given'),el('span',mark,verdict===1?'correct':verdict===0?'wrong':'muted'));
          question.append(summary);
          if (task) {
            const condition = el('div',null,'condition');
            condition.innerHTML = OgeCore.conditionHTML(task);
            question.append(condition);
            const variants = task[8]?.choices;
            if (variants) {
              const labels = el('ol');
              for (const option of variants) labels.append(el('li',option));
              question.append(labels);
            }
            if (task[4]) question.append(el('p','Ответ — '+task[4]));
          } else if (!homework) question.append(el('p','Эту работу отправили без привязки к заданию.'));
          if (given.trim()) question.append(el('p','Ответ ученика — '+given,'written'));
          body.append(question);
        });
        OgeCore.markBrokenFigures(body);
      } catch (error) {
        if (error.status===401) return fail(error);
        body.replaceChildren(el('p',error.message,'error'),button('Повторить','quiet',showAnswers));
      }
    }
    await showAnswers();
  }
  search.oninput = roster;
  const first = students.find(item=>item.unread) || students[0];
  await select(first);
}
