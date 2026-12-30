(async () => {
  'use strict';
  const main = document.querySelector('.library');
  const content = document.querySelector('#catalog');
  const status = document.querySelector('#catalog-status');
  const {list,load,defaultId} = StudyCourses;
  const id = new URLSearchParams(location.search).get('course');
  const current = list.find(entry=>entry.id===id);
  function node(tag,text,className) {
    const item = document.createElement(tag);
    if (text) item.textContent = text;
    if (className) item.className = className;
    return item;
  }
  function link(href,label,className) {
    return Object.assign(node('a',label,className),{href});
  }
  function question(row,i) {
    const item = node('article',null,'exercise');
    const condition = node('div');
    condition.innerHTML = OgeCore.conditionHTML(row);
    const form = node('form');
    const verdict = node('p');
    verdict.setAttribute('role','status');
    item.append(node('h3','Задание '+(i+1)),condition,form,verdict);
    if (OgeCore.checkable(row)) {
      if (row[8].choices) {
        const choices = node('fieldset');
        choices.append(node('legend','Выберите ответ'));
        row[8].choices.forEach((value,index)=>{
          const label = node('label');
          label.append(Object.assign(node('input'),{type:'radio',name:'answer',value:String(index+1),required:true}),value);
          choices.append(label);
        });
        form.append(choices);
      } else {
        const label = node('label','Ответ');
        label.append(Object.assign(node('input'),{name:'answer',type:'text',required:true,autocomplete:'off',inputMode:'decimal'}));
        form.append(label);
      }
      form.append(Object.assign(node('button','Проверить','primary'),{type:'submit'}));
      form.onsubmit = event=>{
        event.preventDefault();
        const value = new FormData(form).get('answer');
        const ok = OgeCore.correct(row,value);
        const key = row[8].choices?.[Number(row[4])-1] || row[4];
        verdict.textContent = ok?'Верно.':'Правильный ответ — '+key;
        verdict.className = ok?'correct':'wrong';
      };
      form.oninput = () => { verdict.textContent=''; };
    }
    const solution = row[8].solution || (!OgeCore.checkable(row) && row[4]);
    if (solution) {
      const details = node('details');
      details.append(node('summary','Показать решение'),node('p',solution));
      item.append(details);
    }
    return item;
  }
  if (!current) {
    const grid = node('div',null,'subject-list');
    for (const subject of new Set(list.map(item=>item.subject))) {
      const section = node('section');
      const heading = node('h2',subject);
      section.append(heading);
      for (const course of list.filter(item=>item.subject===subject)) {
        const original = course.id===defaultId;
        const row = link(original?'practice.html':'courses.html?course='+course.id,null,'course-link');
        const info = node('span',original?'Открыть задачи':'Загружаем…','muted');
        row.append(node('strong',course.exam),info);
        row.setAttribute('aria-label',course.label);
        section.append(row);
        if (!original) load(course.id).then(({blocks,materials})=>{
          info.textContent = blocks.length?'Открыть задачи':materials.length?'Открыть материалы':'Пока нет материалов';
        }).catch(()=>{info.textContent='Не удалось загрузить';});
      }
      grid.append(section);
    }
    content.append(grid);
    status.remove();
    return;
  }
  if (current.id===defaultId) { location.replace('practice.html'); return; }
  main.prepend(link('courses.html','Все предметы','subtle-action'));
  document.title = current.label+' · INVARIANT';
  main.querySelector('h1').textContent = current.label;
  try {
    const {blocks,materials} = await load(id);
    if (!blocks.length && !materials.length) {
      status.textContent = 'Здесь пока нет материалов и заданий.';
      return;
    }
    if (materials.length) {
      const resources = node('section',null,'resources');
      resources.append(node('h2','Материалы'));
      for (const item of materials) resources.append(link(item.url,item.title,'subtle-action'));
      content.append(resources);
    }
    for (const {title,rows} of blocks) {
      const block = node('details',null,'topic');
      block.append(node('summary',title+' · '+rows.length));
      block.ontoggle = ()=>{
        if (!block.open || block.childElementCount>1) return;
        block.append(...rows.map(question));
        OgeCore.markBrokenFigures(block);
      };
      content.append(block);
    }
    status.remove();
  } catch (error) {
    status.replaceChildren(error.message,' ',link(location.href,'Повторить','subtle-action'));
  }
})();
