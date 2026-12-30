const LESSONS={"1":["Путь, перемещение, равномерное движение",["v = s / t","x = x₀ + vₓt","1 м/с = 3,6 км/ч","|перемещение| ≤ путь"]],"2":["Урок закрыт",[]],"3":["Урок закрыт",[]],"4":["Урок закрыт",[]],"5":["Урок закрыт",[]],"6":["Урок закрыт",[]],"7":["Урок закрыт",[]],"8":["Урок закрыт",[]],"9":["Урок закрыт",[]],"10":["Урок закрыт",[]],"11":["Урок закрыт",[]],"12":["Урок закрыт",[]],"13":["Урок закрыт",[]],"14":["Урок закрыт",[]],"15":["Урок закрыт",[]],"16":["Урок закрыт",[]],"17":["Урок закрыт",[]],"18":["Урок закрыт",[]],"19":["Урок закрыт",[]],"20":["Урок закрыт",[]],"21":["Урок закрыт",[]],"22":["Урок закрыт",[]],"23":["Урок закрыт",[]],"X":["Урок закрыт",[]]};
const EXTRA=window.OGE_EXTRA_PHYSICS;
const FIPI=window.OGE_FIPI;
const NATIVE_FIPI=window.OGE_FIPI_NATIVE;
const COVERAGE=window.OgeBlockPractice;
const closedLessons=new Set(Object.keys(LESSONS).filter(l=>l!=='1'));
const MODULES=[
 {n:"Кинематика",s:"как движутся тела",l:["1","2","3","4","5"]},
 {n:"Динамика",s:"почему движутся",l:["6","7","8","9","10","11"]},
 {n:"Законы сохранения",s:"импульс, работа, энергия",l:["12","13","14","15"]},
 {n:"Давление и Архимед",s:"жидкости, газы, механизмы",l:["16","17","18","19","20"]},
 {n:"Колебания и итог",s:"маятники, звук, повторение",l:["21","22","23","X"]}
].map(module=>({...module,section:"mechanics"})).concat(
 EXTRA.modules.map(module=>({...module,l:[...module.l,...Object.values(FIPI.recaps).filter(recap=>module.l.includes(recap.after)).map(recap=>recap.id)]})),
 {...FIPI.methodModule,l:[...FIPI.methodModule.l,'47']},
);
const TYPES={b:"Базовые",m:"Соответствие и утверждения",terms:"Заполнение пропусков",r:"Развёрнутые",e:"Эксперимент",q:"Качественные и текст"};
const taskGroup=row=>OgeCore.isTerms(row)?'terms':row[3];
const SRC={F:"ФИПИ",D:"ДЕМО",K:"К-2026",S:"ШКОЛКОВО",A:"АВТОРСКАЯ"};
const byId={},byL={};
const combinedBlocks=new Map();
const titleFor=id=>COVERAGE.titles[id]||FIPI.titles[id];
const nativeRows=COVERAGE.nativeRows(NATIVE_FIPI);
for(const row of [...nativeRows,...Object.values(COVERAGE.rows).flat().filter(row=>+row[2]>=24)]){
 const id=row[2];
 if(!combinedBlocks.has(id))combinedBlocks.set(id,{title:titleFor(id),rows:[]});
 combinedBlocks.get(id).rows.push(row);
 byId[row[0]]=row;
}
for(const block of combinedBlocks.values()){
 block.rows.sort((a,b)=>Object.keys(TYPES).indexOf(taskGroup(a))-Object.keys(TYPES).indexOf(taskGroup(b)));
}
function addRows(rows,temporary=false){
 for(const row of rows){
  byId[row[0]]=row;
  if(!temporary)(byL[row[2]] ||= []).push(row);
 }
}
const publicIntro=COVERAGE.numberLegacy(DATA.splice(0));
addRows(publicIntro);
Object.assign(LESSONS,EXTRA.lessons);
for(const [id,title] of Object.entries(COVERAGE.titles))LESSONS[id]=[title,[]];
Object.assign(COUNTS,EXTRA.counts);
for(const [id,rows] of Object.entries(COVERAGE.rows)) {
 COUNTS[id]=(COUNTS[id]||0)+rows.length;
}
COUNTS['8']--;
for(const rows of Object.values(EXTRA.rows))addRows(rows);
for(const [id,rows] of Object.entries(COVERAGE.rows)) if(id==='1'||+id>=24)addRows(rows);
const isOpen=l=>!!byL[l];
let keys=LS0("mk_keys",{});
function LS0(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}}
const lessonDownloads = new Map();
const lockedLesson = l => closedLessons.has(l);
function loadLesson(l) {
 if (!lockedLesson(l)) throw new Error('Такого урока нет');
 if (!lessonDownloads.has(l)) {
  const request = fetch(`bank/${l}.json`).then(r => {
   if (!r.ok) throw new Error('Не удалось загрузить блок. Проверь интернет и попробуй снова.');
   return r.json();
  }).catch(error => { lessonDownloads.delete(l); throw error; });
  lessonDownloads.set(l, request);
 }
 return lessonDownloads.get(l);
}
async function decryptLesson(l, code) {
 const [encrypted, hash] = await Promise.all([loadLesson(l), crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))]);
 const key = await crypto.subtle.importKey('raw', hash, 'AES-GCM', false, ['decrypt']);
 const raw = Uint8Array.from(atob(encrypted), c => c.charCodeAt(0));
 const text = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0,12) }, key, raw.slice(12));
 return JSON.parse(new TextDecoder().decode(text));
}
function openLesson(l, data) {
 if (isOpen(l)) return;
 LESSONS[l] = [data.t, data.f];
 addRows([...COVERAGE.numberLegacy(data.r),...(COVERAGE.rows[l]||[])]);
}
const CODE_RE=/(?:^|[^A-Za-z0-9])((?:\d{1,2}|X)-[A-Za-z0-9]{6})(?![A-Za-z0-9])/;
async function unlockCode(text){const m=String(text).toUpperCase().match(CODE_RE);if(!m)return {err:"Введи код в формате 3-AB12CD."};const code=m[1];const l=code.split("-")[0];
 if(!lockedLesson(l))return {err:"Такого урока нет"};if(isOpen(l))return {l,already:true};
 try{const p=await decryptLesson(l,code);openLesson(l,p);keys[l]=code;try{localStorage.setItem("mk_keys",JSON.stringify(keys))}catch(e){}return {l}}catch(e){return {err:e.name === "OperationError" ? "Код не подошёл. Проверь буквы и цифры." : "Не удалось загрузить блок. Проверь интернет и попробуй снова."}}}
const checkable=OgeCore.checkable;
const norm=OgeCore.norm;
const isRight=OgeCore.correct;
function taskNumber(r){return r[8]?.number||r[8]?.label||'?'}
function taskLabel(r){return r[8]?.label||`Блок ${r[2]} · №${taskNumber(r)}`}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function fmtRow(r){let k=0;const imgs=r[7]||[];let body=r[6];
 if([80176,35380,38211].includes(r[0])){body=body.split("|")[0].trim();if(r[0]===35380)body=body.replace("2t2","2t²");body+="\nВ ответе запиши сначала номер изменения "+(r[0]===38211?"модуля скорости, затем — модуля ускорения.":"модуля ускорения, затем — модуля скорости.")}
 if(r[8]?.fipi)body=body.replace(/\n*\[рисунок\]\n*/g,'[рисунок]');
 const html=esc(body).replace(/\[рисунок\]/g,()=>{
  const src=imgs[k++];
  return src?`<button type="button" class="fig-trigger" aria-label="Увеличить рисунок ${k}"><img class="fig" src="${src}" alt="Рисунок к задаче" loading="lazy"></button>`:'<span class="pic">рисунок</span>';
 }).replace(/\[формула\]/g,'<span class="pic">формула</span>');
 return r[8]?.fipi||r[8]?.skill?html.replace(/\n/g,'<br>'):html;
}
const link=r=>`https://3.shkolkovo.online/catalog/${r[1]}/${r[0]}`;
/* storage */
const LS={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
let solved=new Set(LS.get("mk_solved",[]));      // ids solved correctly (or marked)
let tries=LS.get("mk_tries",{});                  // id -> [attempts, correct]
let history=LS.get("mk_hist",[]);                 // results
let myName=LS.get("mk_name","");
const saveAll=()=>{LS.set("mk_solved",[...solved]);LS.set("mk_tries",tries);LS.set("mk_hist",history)};
/* codes */
function toast(msg){const t=document.getElementById("toast");t.textContent=msg;t.classList.add("show");clearTimeout(toast._t);toast._t=setTimeout(()=>t.classList.remove("show"),2200)}
async function copy(text,ta){try{await navigator.clipboard.writeText(text);toast("Скопировано")}catch(e){if(ta){ta.focus();ta.select()}toast("Выдели текст и скопируй вручную")}}
/* ====== state ====== */
let view = 'bank';
const bankParams=new URLSearchParams(location.search);
const personalWork=bankParams.has('assignment');
const sectionParam=bankParams.get('section');
const blockRef=bankParams.get('block');
const codeParam=(bankParams.get('code')||'').slice(0,32);
const codeTask=Object.hasOwn(NATIVE_FIPI,codeParam.toUpperCase())?byId[-(0x10000000+parseInt(codeParam,16))]:null;
const blockParam=FIPI.byGroup.get(blockRef)?.parent||blockRef||codeTask?.[2];
const nativeBlockParam=codeTask?.[2]||blockParam;
const requestedSource=bankParams.get('source');
const routeBlock=requestedSource==='practice'?blockParam:nativeBlockParam;
const linkedBlock=Object.hasOwn(FIPI.titles,blockParam)||Object.hasOwn(COVERAGE.titles,blockParam);
const exactModule=linkedBlock
 ? MODULES.findIndex(module=>module.l.includes(routeBlock))
 : MODULES.findIndex(module=>module.section===sectionParam);
const linkedModule=exactModule>=0?exactModule:linkedBlock
 ? MODULES.findIndex(module=>module.section===FIPI.blockSection(+blockParam))
 : -1;
const savedModule=Number(LS.get('mk_mod',0));
const initialModule=linkedModule>=0?linkedModule:(MODULES[savedModule]?savedModule:0);
const defaultBankSource=section=>section==="mechanics"?"practice":"fipi";
const initialSection=MODULES[initialModule].section;
const initialSource=initialSection==="mechanics"?"practice":initialSection==="methods"||requestedSource!=="practice"?"fipi":"practice";
const bank = {
 mod:initialModule, source:initialSource, type:'all',
 q:initialSource==='fipi'?codeParam:'',
 open:new Set(linkedBlock?[initialSource==='fipi'?nativeBlockParam:blockParam]:[]),
};
let fipiSolved=new Set(LS.get('mk_fipi_solved',[]));
const runs = { test: null, hw: null };
const practiceDrafts = OgeDrafts.store({
 get length(){return localStorage.length}, key:i=>localStorage.key(i),
 getItem:key=>localStorage.getItem(key), setItem:(key,value)=>localStorage.setItem(key,value), removeItem:key=>localStorage.removeItem(key),
});
let drafts = practiceDrafts;
let testTimer;

let boardRequest;
function loadBoard() {
 if (!boardRequest) boardRequest = new Promise((resolve, reject) => {
  const script = document.createElement('script');
  script.src = 'task-board.js?v=native-fipi';
  script.onload = () => resolve(BD);
  script.onerror = () => { script.remove(); boardRequest = null; reject(new Error('Доска не загрузилась. Проверь интернет и попробуй ещё раз.')); };
  document.body.append(script);
 });
 return boardRequest;
}
function openBoard(...args) { loadBoard().then(board => board.open(...args)).catch(error => toast(error.message)); }
const V=document.getElementById("view");
const studyTopbar=document.querySelector('.study-site .topbar');
new ResizeObserver(()=>document.body.style.setProperty('--topbar-height',`${studyTopbar.offsetHeight}px`)).observe(studyTopbar);

const tabs=document.getElementById('tabs');
const studyTabs=[...tabs.querySelectorAll('.tab')];
function setView(next){
 if (personalWork) return;
 const focusWasInView=V.contains(document.activeElement);
 view=next;
 for(const tab of studyTabs){
  const selected=tab.dataset.v===view;
  tab.setAttribute('aria-selected',selected);
  tab.tabIndex=selected?0:-1;
  if(selected)V.setAttribute('aria-labelledby',tab.id);
 }
 render();
 if(focusWasInView)V.focus({preventScroll:true});
 window.scrollTo(0,0);
}
tabs.addEventListener('click',event=>{
 const tab=event.target.closest('.tab');
 if(tab&&tab.dataset.v!==view)setView(tab.dataset.v);
});
tabs.addEventListener('keydown',event=>{
 const index=studyTabs.indexOf(event.target);
 if(index===-1)return;
 const destinations={
  ArrowLeft:(index+studyTabs.length-1)%studyTabs.length,
  ArrowRight:(index+1)%studyTabs.length,
  Home:0,
  End:studyTabs.length-1,
 };
 if(!Object.hasOwn(destinations,event.key))return;
 event.preventDefault();
 const tab=studyTabs[destinations[event.key]];
 tab.focus();
 if(tab.dataset.v!==view)setView(tab.dataset.v);
});
function render(){document.body.dataset.frogAssessment=runs.test && !runs.test.done?"active":"inactive";window.dispatchEvent(new Event("oge-study-state"));({bank:renderBank,test:renderTest,hw:renderHw,prog:renderProg})[view]()}
/* ====== BANK ====== */
function lessonStats(l){const a=(byL[l]||[]).filter(r=>!r[8]?.archived);return [a.filter(r=>solved.has(r[0])).length,a.length]}
const formatCount=new Intl.NumberFormat('ru-RU').format;
function renderBank(){
  const fipi=bank.source==="fipi";
  const section=MODULES[bank.mod].section;
  const catalog=section==="mechanics"?"fipi-mechanics.html":`fipi-mechanics.html?section=${section}`;
  const homework=runs.hw && !runs.hw.done ? runs.hw : null;
  V.innerHTML=`<div class="bank-view">
   <div class="bank-heading">
    <h1 id="bank-title">ОГЭ по физике</h1>
    <a class="bank-text-link" href="${catalog}">Банк ФИПИ</a>
   </div>
   ${homework?`<button class="linkbtn bank-resume" type="button" data-continue="hw">Продолжить домашку<span> · ${esc(homework.title)}</span></button>`:''}
   <div class="bank-topics" id="bank-topics" role="group" aria-label="Разделы физики">${FIPI.sections.map(([id,name])=>`<button class="chip" data-section="${id}" aria-pressed="${section===id}">${name}</button>`).join('')}</div>
   ${!['mechanics','methods'].includes(section)?`<div class="bank-source" id="bank-source" role="group" aria-label="Источник задач">
    <button class="chip" data-source="fipi" aria-pressed="${fipi}">Подборка ФИПИ</button>
    <button class="chip" data-source="practice" aria-pressed="${!fipi}">Авторская практика</button>
   </div>`:''}
   <div class="bank-workspace">
    <section class="bank-module-list" aria-labelledby="bank-module-title">
     <h2 id="bank-module-title">Темы</h2>
     <div class="mods" id="mods">${MODULES.map((module,i)=>module.section===section
      ? `<button type="button" class="mod" data-i="${i}" aria-pressed="${i===bank.mod}">${module.n}</button>` : '').join('')}</div>
    </section>
    <section class="bank-lessons" aria-labelledby="bank-lessons-title">
     <div class="bank-lesson-heading">
      <h2 id="bank-lessons-title" tabindex="-1">${MODULES[bank.mod].n}</h2>
      <button class="btn small" id="freeBd" type="button">Чистая доска</button>
     </div>
     <div class="bank-search">
      <div class="field">
       <label for="bq">${fipi?'Условие или номер ФИПИ':'Поиск по условию'}</label>
       <input type="search" id="bq" name="task-search" value="${esc(bank.q)}" autocomplete="off">
      </div>
      <div class="field bank-types">
       <label for="bt">Тип задачи</label>
       <select id="bt" name="task-type" autocomplete="off">${[['all','Все типы'],...Object.entries(TYPES)].map(([value,label])=>`<option value="${value}"${bank.type===value?' selected':''}>${label}</option>`).join('')}</select>
      </div>
     </div>
     <details class="bank-unlock">
      <summary>Открыть урок по коду</summary>
      <form class="unlock" id="unlock-form"><label for="uc">Код урока</label><input type="text" id="uc" name="lesson-code" placeholder="Например, 3-AB12CD…" aria-describedby="um" autocomplete="off" spellcheck="false"><button class="btn" type="submit" id="ub">Открыть урок</button><span id="um" role="status"></span></form>
     </details>
     <div id="lessons"></div>
     ${section!=='mechanics'?'<a class="bank-text-link bank-external" href="https://3.shkolkovo.online/catalog?SubjectId=33" target="_blank" rel="noopener">Банк «Школково» <span aria-hidden="true">↗</span></a>':''}
    </section>
   </div>
  </div>`;
  renderLessons();
  V.querySelector('[data-continue="hw"]')?.addEventListener('click', () => setView('hw'));
  V.querySelector("#bank-topics").onclick=e=>{
   const b=e.target.closest("[data-section]");
   if(!b||b.dataset.section===section)return;
   bank.mod=MODULES.findIndex(module=>module.section===b.dataset.section);
   bank.source=defaultBankSource(b.dataset.section);
   LS.set("mk_mod",bank.mod);clearBankFilters();
   renderBank();
   V.querySelector(`[data-section="${b.dataset.section}"]`).focus({preventScroll:true});
  };
  V.querySelector("#bank-source")?.addEventListener('click',e=>{
   const b=e.target.closest('[data-source]');
   if(!b||bank.source===b.dataset.source)return;
   bank.source=b.dataset.source;clearBankFilters();renderBank();
   V.querySelector(`[data-source="${bank.source}"]`).focus({preventScroll:true});
  });
  V.querySelector("#mods").onclick=e=>{
   const button=e.target.closest('.mod');
   if(!button)return;
   bank.mod=Number(button.dataset.i);
   LS.set('mk_mod',bank.mod);
   for(const topic of V.querySelectorAll('.mod'))topic.setAttribute('aria-pressed',topic===button);
   const heading=V.querySelector('#bank-lessons-title');
   heading.textContent=MODULES[bank.mod].n;
   bank.open.clear();
   renderLessons();
   if(matchMedia('(max-width: 830px)').matches){
    heading.focus({preventScroll:true});
    heading.scrollIntoView({block:'start'});
   }
  };
  V.querySelector('#unlock-form').onsubmit=async event=>{
   event.preventDefault();
   const form=event.currentTarget;
   const input=form.querySelector('#uc');
   const submit=form.querySelector('#ub');
   const status=form.querySelector('#um');
   submit.disabled=true;
   input.removeAttribute('aria-invalid');
   status.textContent='Проверяем код…';
   const result=await unlockCode(input.value);
   if(!form.isConnected)return;
   submit.disabled=false;
   if(result.err){
    status.textContent=result.err;
    input.setAttribute('aria-invalid','true');
    input.focus();
    return;
   }
   bank.mod=MODULES.findIndex(module=>module.l.includes(result.l));
   bank.source='practice';
   clearBankFilters();
   LS.set('mk_mod',bank.mod);
   bank.open.add(result.l);
   renderBank();
   toast(result.already?'Этот урок уже открыт':result.l==='X'?'Бонус открыт':`Урок ${result.l} открыт`);
   const lesson=V.querySelector(`.lesson[data-l="${result.l}"]`);
   if(lesson){
    lesson.querySelector('summary').focus({preventScroll:true});
    lesson.scrollIntoView({block:'start'});
   }
  };
  V.querySelector("#bq").oninput=e=>{bank.q=e.target.value.trim();renderLessons()};
  V.querySelector('#bt').onchange=event=>{
   bank.type=event.target.value;
   renderLessons();
  };
}
function clearBankFilters(){
 bank.q="";
 bank.type="all";
 bank.open.clear();
}
function fipiStats(rows){
 return [rows.filter(row=>row[8]?.fipi?fipiSolved.has(row[8].fipi):solved.has(row[0])).length,rows.length];
}
function fipiLessonBody(block,rows){
 const formulas=EXTRA.lessons[block]?.[1]||[];
 return groupedTaskCards(rows,formulas);
}
function renderFipiLessons(box,module){
 const query=bank.q.toLocaleLowerCase('ru');
 const blocks=query?MODULES.filter(item=>item.section===module.section).flatMap(item=>item.l):module.l;
 const visible=new Map();
 const content=[];
 for(const id of blocks){
  const block=combinedBlocks.get(id);
  if(!block)continue;
  const rows=block.rows.filter(row=>
   (bank.type==='all'||bank.type===taskGroup(row))&&(!query||
   row[8].fipi?.toLowerCase().includes(query)||row[6].toLocaleLowerCase('ru').includes(query)||
   block.title.toLocaleLowerCase('ru').includes(query))
  );
  if(!rows.length)continue;
  const [done,total]=fipiStats(block.rows);
  const open=bank.open.has(id)||!!query||bank.type!=='all';
  visible.set(id,rows);
  content.push(`<details class="lesson" data-fipi-block="${id}" ${open?'open':''}>
   <summary><span class="ln">БЛОК ${id}</span><span class="lt">${esc(block.title)}<span class="chev">›</span></span>
    <span class="lm"><span class="lmt">${done} / ${total}</span><div class="meter"><i style="width:${done/total*100}%"></i></div></span>
   </summary><div class="lb">${open?fipiLessonBody(id,rows):''}</div></details>`);
 }
 const possible=FIPI.byCode.has(query.toUpperCase());
 const missing=possible?'У этого номера пока нет условия в задачнике.':'Не нашлось задач по этому фильтру.';
 const catalog=new URLSearchParams({section:module.section});
 if(possible)catalog.set('code',query.toUpperCase());
 box.innerHTML=content.join('')||`<div class="panel t2" role="status">${missing} <a href="fipi-mechanics.html?${esc(catalog.toString())}">Каталог ФИПИ ↗</a></div>`;
 box.querySelectorAll('[data-fipi-block]').forEach(details=>{
  const id=details.dataset.fipiBlock;
  details.addEventListener('toggle',()=>{
   if(!details.isConnected)return;
   if(!details.open){bank.open.delete(id);return}
   bank.open.add(id);
   const wrapper=details.querySelector('.lb');
   if(!wrapper.innerHTML)wrapper.innerHTML=fipiLessonBody(id,visible.get(id));
  });
 });
}
function filtered(l){if(!isOpen(l))return [];const q=bank.q.toLowerCase();return byL[l].filter(r=>!r[8]?.archived&&(bank.type==="all"||taskGroup(r)===bank.type)&&(!q||r[6].toLowerCase().includes(q)))}
function taskCard(row,number){
 const code=row[8]?.fipi;
 const done=code?fipiSolved.has(code):solved.has(row[0]);
 const auto=checkable(row);
 return `<li class="task${done?' ok':''}" data-id="${row[0]}"${code?` data-fipi-code="${code}"`:''}>
  <div class="task-top"><span class="tn">${esc(taskLabel(row))}</span><b class="src ${row[5]}"${code?` title="Условие переоформлено по заданию ФИПИ ${code}"`:''}>${SRC[row[5]]}</b></div>
  <p class="tt">${fmtRow(row)}</p>
  <div class="tr task-controls">
   ${auto?`<span class="ansbox"><input type="text" inputmode="${['m','terms'].includes(taskGroup(row))?'text':'decimal'}" placeholder="Ответ" aria-label="Ответ к задаче ${number}" id="a${row[0]}"><button class="btn small" data-act="check">Проверить</button></span>`:''}
   <button class="btn small board" data-act="board" data-n="${number}">Решить на доске <span aria-hidden="true">↗</span></button>
   <button class="btn small" type="button" data-frog-task>Спросить лягушку</button>
   <span class="vslot" role="status"></span>
  </div>
  <div class="tr task-links">
   ${code?`<a href="${FIPI.officialUrl(code)}" target="_blank" rel="noopener">ФИПИ ${code} ↗</a>`:row[1]?`<a href="${link(row)}" target="_blank" rel="noopener">Условие ↗</a>`:''}
   ${auto||(row[4]&&row[4].length<14)?'<button class="linkbtn" data-act="show">Показать ответ</button>':`<span class="muted">${row[1]?'Ответ — в решении по ссылке':'Разбор с преподавателем'}</span>`}
   <button class="linkbtn" data-act="mark">${done?'Снять отметку':'Отметить решённой'}</button>
  </div>
 </li>`;
}
function renderLessons(){const box=V.querySelector("#lessons");const m=MODULES[bank.mod];const q=bank.q;
 if(bank.source==="fipi"){renderFipiLessons(box,m);return}
 const parts=m.l.map(l=>{if(!isOpen(l)){if(q||bank.type!=="all")return "";return `<div class="lesson locked"><div class="lsum"><span class="ln">${l==="X"?"Бонус":"Урок "+l}</span><span class="lt">Нужен код</span><span class="lm">${COUNTS[l]||0} задач</span></div></div>`}const list=filtered(l);if(!list.length&&(q||bank.type!=="all"))return "";const [s,n]=lessonStats(l);const open=bank.open.has(l)||!!q||bank.type!=="all";
   return `<details class="lesson" data-l="${l}" ${open?"open":""}><summary><span class="ln">${l==="X"?"БОНУС":(EXTRA.lessons[l]?"БЛОК ":"УРОК ")+l}</span><span class="lt">${LESSONS[l][0]}<span class="chev">›</span></span><span class="lm"><span class="lmt">${s} / ${n}</span><div class="meter"><i style="width:${n?s/n*100:0}%"></i></div></span></summary><div class="lb">${open?lessonBody(l):""}</div></details>`}).join("");
 box.innerHTML=parts||`<div class="panel t2">${q||bank.type!=="all"?"Ничего не нашлось в открытых уроках.":"В этом модуле пока нет открытых уроков."}</div>`;
 box.querySelectorAll(".lesson").forEach(d=>d.addEventListener("toggle",()=>{const l=d.dataset.l;if(d.open){bank.open.add(l);const b=d.querySelector(".lb");if(!b.innerHTML)b.innerHTML=lessonBody(l)}else bank.open.delete(l)}));
}
function groupedTaskCards(rows,formulas,notes=''){
 const chips=formulas.length?`<div class="formulas">${formulas.map(f=>`<span>${esc(f)}</span>`).join('')}${notes}</div>`:notes;
 const cards=Object.entries(TYPES).map(([type,label])=>{
  const items=rows.filter(row=>taskGroup(row)===type);
  if(!items.length)return '';
  return `<div class="gh">${label} · ${items.length}</div><ol class="tasks">${items.map(row=>taskCard(row,taskNumber(row))).join('')}</ol>`;
 }).join('');
 return chips+cards;
}
function lessonBody(l){
 const formulas=LESSONS[l][1].map(f=>l==="4"&&f.startsWith("s =")?f.replace(/^s =/,"Δx ="):f);
 const notes=l==="4"?"<p>По оси формулы дают перемещение Δx. Путь s равен |Δx| только без разворота; при развороте сложи пути отдельных участков.</p>":"";
 const related=EXTRA.lessons[l]?`<p class="block-reference"><a class="bank-text-link" href="fipi-mechanics.html?section=${MODULES[bank.mod].section}&amp;block=${l}">Задания ФИПИ по этой теме ↗</a></p>`:'';
 return related+groupedTaskCards(filtered(l),formulas,notes);
}
function refreshLessonProgress(lesson){
 const fipi=bank.source==='fipi';
 const details=V.querySelector(fipi?`[data-fipi-block="${lesson}"]`:`.lesson[data-l="${lesson}"]`);
 if(!details)return;
 const [done,total]=fipi?fipiStats(combinedBlocks.get(lesson).rows):lessonStats(lesson);
 details.querySelector('.lmt').textContent=`${done} / ${total}`;
 details.querySelector('.meter i').style.width=`${total?done/total*100:0}%`;
}
function verdict(li,cls,txt){const v=li.querySelector(".vslot");v.innerHTML=`<span class="verdict ${cls}">${txt}</span>`}
V.addEventListener("click",e=>{
 const button=e.target.closest("[data-act]");
 if(!button||view!=="bank")return;
 const card=button.closest(".task");
 const id=Number(card?.dataset.id), row=byId[id];
 if(!row)return;
 const code=row[8]?.fipi;
 const marks=code?fipiSolved:solved;
 const markId=code||id;
 const block=row[2];
 const saveProgress=()=>{
  saveAll();
  if(code){
   LS.set('mk_fipi_solved',[...fipiSolved]);
  }
  refreshLessonProgress(block);
 };
 switch(button.dataset.act){
  case 'check':{
   const input=card.querySelector("input");
   const value=input.value.trim();
   if(!value){input.focus();return}
   const attempts=tries[id]||[0,0];
   attempts[0]++;
   if(isRight(row,value)){
    attempts[1]++;marks.add(markId);card.classList.add("ok");
    verdict(card,"ok","✓ верно");
    card.querySelector('[data-act="mark"]').textContent="Снять отметку";
   }else{
    verdict(card,"no","✗ пока нет");
   }
   tries[id]=attempts;
   saveProgress();
   break;
  }
  case 'show':{
   const seen=LS.get("mk_seen_answers",{});
   seen[id]=Date.now();
   LS.set("mk_seen_answers",seen);
   verdict(card,"show","ответ: "+esc(row[4]));
   break;
  }
  case 'board':
   openBoard(code?'fipi-'+code:id,row,(!code&&row[8]?.label)||((block==="X"?"Бонус":"Блок "+block)+" · задача "+button.dataset.n));
   break;
  case 'mark':{
   const done=!marks.has(markId);
   if(done)marks.add(markId);else marks.delete(markId);
   card.classList.toggle("ok",done);
   button.textContent=done?"Снять отметку":"Отметить решённой";
   saveProgress();
   break;
  }
 }
});
V.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.matches(".ansbox input")){e.preventDefault();e.target.parentElement.querySelector('[data-act="check"]').click()}});
/* ====== TEST ENGINE (test + homework) ====== */
let testCfg={lessons:new Set(["1"]),count:10,timer:true};
function renderTest(){const run=runs.test;if(run)return run.done?renderResult(run):renderRun(run);
 testCfg.lessons=new Set([...testCfg.lessons].filter(isOpen));if(!testCfg.lessons.size)Object.keys(LESSONS).filter(isOpen).forEach(l=>testCfg.lessons.add(l));
 const avail=[...testCfg.lessons].reduce((a,l)=>a+(byL[l]||[]).filter(row=>!row[8]?.archived&&checkable(row)).length,0);
 const testTopics=MODULES.map(module=>module.section==='methods'?[]:module.l.filter(lesson=>
  (byL[lesson]||[]).some(row=>!row[8]?.archived&&checkable(row))
 ));
 V.innerHTML=`<section class="view"><div class="hero"><h1>Тренировочный вариант</h1></div>
 <div class="panel" style="display:grid;gap:16px">
  <div class="field"><label for="nm">Твоё имя</label><input type="text" id="nm" name="student-name" autocomplete="given-name" value="${esc(myName)}" maxlength="40"></div>
  <fieldset class="test-lessons"><legend>Уроки</legend>${testTopics.map((lessons,index)=>lessons.length?`
   <div class="test-topic">
    <div><strong>${MODULES[index].n}</strong>${lessons.length>1?`<button class="linkbtn" type="button" data-mod="${index}">Выбрать все уроки темы</button>`:''}</div>
    <div class="lessonpick">${lessons.map(lesson=>`<button type="button" class="chip" data-l="${lesson}" aria-pressed="${testCfg.lessons.has(lesson)}">${esc(LESSONS[lesson][0])}</button>`).join('')}</div>
   </div>`:'').join('')}</fieldset>
  <div class="grid2"><div class="field"><label>Сколько задач</label><div class="seg" id="cnt">${[5,10,15,20].map(n=>`<button data-n="${n}" aria-pressed="${testCfg.count===n}">${n}</button>`).join("")}</div></div>
  <div class="field"><label>Таймер</label><div class="seg" id="tm"><button data-t="1" aria-pressed="${testCfg.timer}">2 мин / задача</button><button data-t="0" aria-pressed="${!testCfg.timer}">без таймера</button></div></div></div>
  <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><button class="btn primary" id="go" ${avail?"":"disabled"}>Начать вариант</button><span class="muted">Задач с автопроверкой в выбранных уроках: ${avail}</span></div>
 </div></section>`;
 V.querySelector("#nm").onchange=e=>{myName=e.target.value.trim();LS.set("mk_name",myName)};
 V.querySelectorAll(".lessonpick .chip").forEach(c=>c.onclick=()=>{const l=c.dataset.l;testCfg.lessons.has(l)?testCfg.lessons.delete(l):testCfg.lessons.add(l);renderTest()});
 V.querySelectorAll("[data-mod]").forEach(button=>button.onclick=()=>{
  for(const lesson of testTopics[Number(button.dataset.mod)])testCfg.lessons.add(lesson);
  renderTest();
 });
 V.querySelectorAll("#cnt button").forEach(b=>b.onclick=()=>{testCfg.count=+b.dataset.n;renderTest()});
 V.querySelectorAll("#tm button").forEach(b=>b.onclick=()=>{testCfg.timer=b.dataset.t==="1";renderTest()});
 V.querySelector("#go").onclick=()=>{myName=V.querySelector("#nm").value.trim();LS.set("mk_name",myName);
   const pool=[...testCfg.lessons].flatMap(block=>byL[block]||[]).filter(row=>!row[8]?.archived&&checkable(row));
   for (let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
   // prefer not-yet-solved
   pool.sort((a,b)=>solved.has(a[0])-solved.has(b[0]));
   const ids=pool.slice(0,testCfg.count).map(r=>r[0]).sort((a,b)=>Object.keys(LESSONS).indexOf(byId[a][2])-Object.keys(LESSONS).indexOf(byId[b][2]));
   startTest(ids,testCfg.timer?ids.length*120:0)}}
function saveRun(run) {
 try {
  drafts.save(run);
  run.persistError = false;
  return true;
 } catch {
  run.persistError = true;
  return false;
 }
}
function startTest(ids, limit) {
 const run = { kind:'test', title:'Тестовый вариант', ids, answers:{}, unsaved:{}, start:Date.now(), limit, done:false, draftId:crypto.randomUUID() };
 runs.test = run;
 saveRun(run);
 updateTimer();
 render();
}
function updateTimer() {
 clearInterval(testTimer);
 if (runs.test?.limit && !runs.test.done) testTimer = setInterval(tick, 1000);
}
function tick() {
 const run = runs.test;
 if (!run || run.done) return updateTimer();
 const left = timeLeft(run);
 if (view === 'test') {
  const timer = document.getElementById('timer');
  if (timer) timer.textContent = fmtTime(left);
 }
 if (!left) { finish(run); toast('Время вышло. Вариант сдан.'); }
}
const timeLeft = run => Math.max(0, run.limit - Math.floor((Date.now() - run.start) / 1000));
const fmtTime = seconds => `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
const answer = (run, id) => run.answers[id] || '';
const runTask = (run,id) => run.kind==='hw' ? run.taskRows?.[id] : byId[id];
function savedNotice(run) {
 if (run.cloudAssignmentId) return run.persistError
  ? 'Не удалось сохранить черновик. Не закрывай страницу до отправки.'
  : 'Черновик хранится в этой вкладке до выхода из аккаунта.';
 return run.persistError ? 'Браузер не сохранил все ответы. Оставь страницу открытой и скопируй результат после сдачи.' : 'Ответы сохраняются в этом браузере.';
}
function syncAnswers(run) {
 try {
  drafts.restoreAnswers(run);
  Object.assign(run.answers, run.unsaved);
 } catch {
  run.persistError = true;
 }
}
function updateFilled(run) {
 const filled = run.ids.filter(id => answer(run,id).trim()).length;
 V.querySelector('#bp').style.width = `${filled/run.ids.length*100}%`;
 V.querySelector('#fc').textContent = `${filled} из ${run.ids.length}`;
 V.querySelector('#answer-progress').setAttribute('aria-valuenow',filled);
 V.querySelector('#save-run').textContent = savedNotice(run);
}
// Keep large uploaded files outside the serializable run and its answer code.
let assignmentImages = {};
function questionText(row, options) {
 const display = row.slice();
 if (options) display[6]=options.prompt;
 if (row[8]?.attachment) display[7]=[assignmentImages[row[0]]];
 return fmtRow(display);
}
function choiceFields(options,id,number,value) {
 const {choices,multiple,numbersOnly}=options;
 const items=choices.map((choice,i)=>{
  const key=String(i+1);
  const label=numbersOnly ? key : `<span>${key}.</span> ${esc(choice)}`;
  if (multiple) return `<button type="button" class="answer-choice" data-choice="${key}" aria-pressed="${value.includes(key)}">${label}</button>`;
  return `<label class="answer-choice"><input type="radio" name="answer-${id}" value="${key}" autocomplete="off" ${value===key?'checked':''}>${label}</label>`;
 }).join('');
 return `<div class="answer-options${numbersOnly?' compact-options':''}" role="group" aria-label="Варианты ответа к заданию ${number}">${items}</div>`;
}
function displayAnswer(options,value) {
 const text=String(value ?? '');
 if (!options || options.numbersOnly || options.multiple || !/^(?:[1-9]|10)$/.test(text)) return esc(text);
 const option=options.choices[Number(text)-1];
 return option ? `${text}. ${esc(option)}` : esc(text);
}
function answerKey(row) {
 if (!checkable(row)) return '<p class="answer-key">Проверит преподаватель</p>';
 return `<p class="answer-key">Правильный ответ — <strong>${displayAnswer(OgeCore.answerOptions(row),row[4])}</strong></p>`;
}
function syncChoiceButtons(question,value) {
 for (const button of question.querySelectorAll('[data-choice]')) {
  button.setAttribute('aria-pressed',String(value.includes(button.dataset.choice)));
 }
}
function renderQuestion(run,id,index) {
 const row=runTask(run,id), value=answer(run,id), number=index+1;
 const personal=!!run.cloudAssignmentId;
 const title=personal ? `Задание ${number}` : `№${number} · ${taskLabel(row)}`;
 const options=OgeCore.answerOptions(row);
 const field=options && !options.multiple ? '' : checkable(row)
  ? `<input type="text" inputmode="${['m','terms'].includes(taskGroup(row))?'text':'decimal'}" autocomplete="off" name="answer-${id}" maxlength="150" placeholder="${options?'Номера ответов':'Ответ'}" value="${esc(value)}" aria-label="Ответ к задаче ${number}" id="q${id}">`
  : `<label class="study-written">${personal?'Решение':'Решение — проверит преподаватель'}
    <textarea rows="4" name="solution-${id}" autocomplete="off" maxlength="2000" placeholder="${personal?'Запиши ход решения…':'Рисунок словами, закон, вычисления и вывод'}" aria-label="Решение задачи ${number}" id="q${id}">${esc(value)}</textarea></label>`;
 const resources=personal ? '' : `
  ${row[1]?`<a href="${esc(link(row))}" target="_blank" rel="noopener">Условие ↗</a>`:''}
  <b class="src ${row[5]}">${SRC[row[5]]}</b>
  ${run.kind==='hw'?'<button class="btn small" type="button" data-frog-task>Спросить лягушку</button>':''}`;
 return `<div class="q${value.trim()?' filled':''}" data-id="${id}">
  <div class="qn">${esc(title)}</div><p class="tt">${questionText(row,options)}</p>
  ${options?choiceFields(options,id,number,value):''}
  ${field||resources?`<div class="tr">${field}${resources}</div>`:''}</div>`;
}
function renderRun(run) {
 syncAnswers(run);
 const personal = !!run.cloudAssignmentId;
 V.innerHTML = `<section class="view study-run">
  <div class="hero study-heading">
  <h1>${esc(run.title)}</h1>${personal ? '' : '<p class="lead">В коротких заданиях введи число без единиц или номера утверждений. В развёрнутых запиши ход решения. Если решаешь на бумаге, укажи «решение на фото».</p>'}</div>
  ${run.kind==='hw' && !personal ? `<label class="study-name" for="study-name">Твоё имя<input id="study-name" maxlength="40" value="${esc(myName)}" autocomplete="given-name"></label>` : ''}
  <p id="save-run" class="study-save" role="status"></p>
  <div class="testhead">
   <div class="study-progress"><span class="study-progress-label">Ответы <strong id="fc"></strong></span><div class="bigprog" id="answer-progress" role="progressbar" aria-label="Заполненные ответы" aria-valuemin="0" aria-valuemax="${run.ids.length}"><i id="bp"></i></div></div>
   ${run.limit?`<span class="timer" id="timer" aria-label="Оставшееся время">${fmtTime(timeLeft(run))}</span>`:''}
   <button class="btn primary small" id="fin" ${personal&&run.ids.length<=2?'hidden':''}>${personal?'Отправить':'Сдать'}</button>
   <p id="submit-top" class="study-warning" role="status" hidden></p>
  </div>
  <div class="study-questions">${run.ids.map((id,i)=>renderQuestion(run,id,i)).join('')}</div>
  <p id="submit-bottom" class="study-warning" role="status" hidden></p>
  <div class="study-actions"><button class="btn primary" id="fin2">${personal?'Отправить на проверку':'Сдать и проверить'}</button>${personal?'':`<button class="btn ghost" id="quit">${run.kind==='hw'?'Сменить домашку':'Закончить без сдачи'}</button>`}</div>
 </section>`;
 const name = V.querySelector('#study-name');
 if (name) name.oninput = () => { myName=name.value.trim(); LS.set('mk_name',myName); };
 V.querySelectorAll('[data-choice]').forEach(button=>button.onclick=()=>{
  const question=button.closest('.q');
  const input=question.querySelector('input');
  button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed')!=='true'));
  input.value=[...question.querySelectorAll('[data-choice][aria-pressed=true]')].map(item=>item.dataset.choice).join('');
  input.dispatchEvent(new Event('input',{bubbles:true}));
 });
 V.querySelectorAll('.q input,.q textarea').forEach(input => input.oninput = () => {
  const question = input.closest('.q'), id = Number(question.dataset.id);
  run.answers[id] = input.value;
  syncChoiceButtons(question,input.value);
  try {
   drafts.write(run,id,input.value);
   delete run.unsaved[id];
   if (run.persistError && !Object.keys(run.unsaved).length) saveRun(run);
  } catch { run.unsaved[id] = input.value; run.persistError = true; }
  question.classList.toggle('filled',!!input.value.trim());
  clearConfirmation();
  updateFilled(run);
 });
 for (const [id, noticeId] of [['fin','submit-top'],['fin2','submit-bottom']]) {
  const button = V.querySelector(`#${id}`), warning = V.querySelector(`#${noticeId}`);
  button.dataset.label = button.textContent;
  button.onclick = () => {
   syncAnswers(run);
   const blanks = run.ids.flatMap((taskId,i) => answer(run,taskId).trim() ? [] : [i+1]);
   const signature = blanks.join(', ');
   if (blanks.length && button.dataset.confirm !== signature) {
    clearConfirmation();
    button.dataset.confirm = signature;
    warning.textContent = `Без ответа ${blanks.length===1?'задание':'задания'} № ${signature}.`;
    warning.hidden = false;
    button.textContent = 'Всё равно сдать';
    return;
   }
   finish(run);
  };
 }
 if (!personal) V.querySelector('#quit').onclick = event => {
  if (run.kind === 'test' && !event.currentTarget.dataset.confirm) {
   event.currentTarget.dataset.confirm = 'yes';
   event.currentTarget.textContent = 'Сбросить этот вариант';
   return;
  }
  leaveRun(run);
 };
 updateFilled(run);
}
function clearConfirmation() {
 for (const button of V.querySelectorAll('#fin,#fin2')) {
  delete button.dataset.confirm;
  button.textContent = button.dataset.label;
 }
 for (const warning of V.querySelectorAll('.study-warning')) warning.hidden = true;
}
function finish(run) {
 if (run.done) return;
 const previous = run.kind === 'hw' && drafts.homework(run.draftId);
 if (previous?.done) {
  runs.hw = previous;
  if (view === 'hw') render();
  return;
 }
 syncAnswers(run);
 run.done = true;
 run.name = myName;
 run.dur = Math.round((Date.now()-run.start)/1000);
 run.res = run.ids.map(id => {
  const value = answer(run,id), ok = isRight(runTask(run,id),value);
  if (!run.cloudAssignmentId && ok !== null && value.trim()) {
   const attempt = tries[id] || [0,0];
   attempt[0]++;
   if (ok) { attempt[1]++; solved.add(id); }
   tries[id] = attempt;
  }
  return [id,value,ok===null?null:ok?1:0];
 });
 const stats = OgeCore.summary(run.res);
 run.code = OgeAssignments.encode('RES-', {v:3,n:run.name,k:run.kind,t:run.title,s:run.start,d:run.dur,h:run.assignment||undefined,
  f:run.kind==='hw'?(run.homeworkHash||run.draftId):undefined,
  r:run.res.map(([id,value,ok])=>[id.toString(36),value.slice(0,2000),ok])});
 if (!run.cloudAssignmentId) {
  history = LS.get('mk_hist', history);
  if (!history.some(record => record.code === run.code)) history.unshift({k:run.kind,t:run.title,s:run.start,d:run.dur,sc:stats.correct,n:stats.automatic,pending:stats.pending,code:run.code});
  history = history.slice(0,60);
  saveAll();
 }
 if (saveRun(run)) {
  try { drafts.discardAnswers(run); } catch {}
 }
 if (run.kind === 'test') updateTimer();
 if (view !== run.kind) document.body.dataset.frogAssessment = runs.test && !runs.test.done?'active':'inactive';
 if (view === run.kind) {
  render();
  if (run.cloudAssignmentId) sendAssignedWork(run);
  V.querySelector('h1')?.focus({preventScroll:true});
  window.scrollTo(0,0);
 }
}
const resultStates={
 correct:{label:'Верно',symbol:'✓'},
 error:{label:'Ошибка',symbol:'×'},
 empty:{label:'Пропущено',symbol:'–'},
 pending:{label:'Ждёт проверки',symbol:'◷'},
};
function renderResult(run) {
 if (run.cloudAssignmentId) return renderAssignedResult(run);
 const answers=(run.res||[]).map(([id,value,ok])=>({id,value,state:!String(value||'').trim()?'empty':ok===null?'pending':ok?'correct':'error'}));
 const counts={correct:0,error:0,empty:0,pending:0};
 for(const answer of answers)counts[answer.state]++;
 const stats=OgeCore.summary(run.res||[]);
 const msg=`${run.name||myName||'Ученик'}: ${run.title}. Автопроверка: ${stats.correct}/${stats.automatic}. На проверке у преподавателя: ${stats.pending}. Пропущено: ${counts.empty}. Время ${fmtTime(run.dur)}.\nКод результата: ${run.code}`;
 V.innerHTML=`<section class="view study-result"><div class="hero"><h1 tabindex="-1">${esc(run.title)}</h1><p class="lead">Автопроверка: <b>${stats.correct} из ${stats.automatic}</b></p></div>
 <dl class="result-overview">${Object.entries(resultStates).map(([state,{label,symbol}])=>`<div class="result-${state}"><dt><span aria-hidden="true">${symbol}</span>${label}</dt><dd>${counts[state]}</dd></div>`).join('')}</dl>
 <div class="panel result-share"><h2>Отправь преподавателю</h2><p>${run.persistError?'Браузер не сохранил результат. Скопируй сообщение сейчас.':'Скопируй сообщение и приложи фотографии бумажных решений.'}</p><textarea id="msg" rows="4" aria-label="Сообщение преподавателю" readonly>${esc(msg)}</textarea><button class="btn primary" id="cp">Скопировать сообщение</button>${window.OgeCloud?.session()?.role==='student'?'<button class="btn" id="save-in-cloud">Сохранить в кабинете</button><p id="cloud-save-status" role="status"></p>':''}</div>
 <div class="rlist">${answers.map(({id,value,state},i)=>{
  const row=runTask(run,id), {label,symbol}=resultStates[state];
  return `<article class="ri result-${state}"><div class="result-card-heading"><b>№${i+1} · ${esc(row?taskLabel(row):'Задание')}</b><span class="result-status"><span aria-hidden="true">${symbol}</span>${label}</span></div>${row?`<p>${questionText(row)}</p>`:''}${state==='empty'?'':`<p class="result-answer">Твой ответ — ${displayAnswer(OgeCore.answerOptions(row),value)}</p>`}${answerKey(row)}${row?.[1]?`<a href="${esc(link(row))}" target="_blank" rel="noopener">Разбор ↗</a>`:''}</article>`;
 }).join('')}</div>
 <div class="study-actions"><button class="btn" id="again">${run.kind==='hw'?'К домашкам':'Новый вариант'}</button><button class="btn" id="toprog">Мой прогресс</button></div></section>`;
 V.querySelector('#cp').onclick=()=>copy(msg,V.querySelector('#msg'));
 const cloudSave=V.querySelector('#save-in-cloud');
 if (cloudSave) cloudSave.onclick=async()=>{
  const status=V.querySelector('#cloud-save-status');
  cloudSave.disabled=true;
  try {
   const assignmentId=run.cloudAssignmentId||null;
   await OgeCloud.request('me/results',{method:'POST',data:{code:run.code,assignmentId,...stats}});
   status.textContent='Результат сохранён. Он доступен в кабинете и в журнале преподавателя.';
  } catch(error) {
   status.textContent=error.message;
   cloudSave.disabled=false;
  }
 };
 V.querySelector('#again').onclick=()=>leaveRun(run);
 V.querySelector('#toprog').onclick=()=>leaveRun(run,'prog');
}
function leaveRun(run, target) {
 try {
  if (run.kind==='test'&&!run.done) drafts.discardTest(run);
  else drafts.detach(run);
 } catch {}
 runs[run.kind] = null;
 if (run.kind === 'test') updateTimer();
 if (run.kind === 'hw' && ['hw','set'].some(key => new URLSearchParams(location.hash.slice(1)).has(key))) {
  historyReplace();
 }
 if (target) setView(target);
 else render();
}
function historyReplace() { window.history.replaceState(null,'',location.pathname+location.search); }
async function homeworkRows(hw) {
 const blocks = await Promise.all(hw.keys.map(async code => {
  const l = code.split('-')[0];
  if (!lockedLesson(l) || isOpen(l)) return [];
  try {
   return COVERAGE.numberLegacy((await decryptLesson(l,code)).r).map(row=>OgeCore.snapshotRow(row,taskLabel(row)));
  }
  catch { throw new Error(`Не удалось загрузить блок ${l}. Проверь интернет и попроси преподавателя проверить ссылку.`); }
 }));
 const supplied=new Map([...blocks.flat(),...hw.rows].map(row=>[row[0],row]));
 return Object.fromEntries(hw.ids.map((id,i)=>{
  const bankRow=byId[id];
  const row=supplied.get(id) || (bankRow&&(isOpen(bankRow[2])||bankRow[8]?.fipi)?bankRow:null);
  if (!row) throw new Error(`Загрузились не все задания. Задание №${i+1} (ID ${id}) недоступно. Попроси преподавателя проверить ссылку.`);
  return [id,OgeCore.snapshotRow(row,taskLabel(row))];
 }));
}
let homeworkOpenRequest=0;
async function openHomework(text, assigned = null) {
 const cloudAssignmentId = assigned?.id || null;
 const request=++homeworkOpenRequest;
 const hw=OgeAssignments.homework(text);
 const homeworkHash = await OgeAssignments.homeworkHash(hw.code);
 const draftId = cloudAssignmentId ? `${homeworkHash}_${cloudAssignmentId}` : homeworkHash;
 const legacy = cloudAssignmentId ? null : drafts.legacyHomework(hw.code);
 const active = drafts.active('hw');
 const saved = drafts.homework(draftId) || (cloudAssignmentId
  ? practiceDrafts.assignedLegacy(homeworkHash, cloudAssignmentId)
  : active?.hw === hw.code ? active : null);
 const taskRows=hw.ids.every(id=>saved?.taskRows?.[id]?.[0]===id)?saved.taskRows:await homeworkRows(hw);
 if(request!==homeworkOpenRequest)return null;
 const run = {kind:'hw',title:hw.title,answers:{},start:legacy?.start||Date.now(),limit:0,done:false,...saved,
  ids:hw.ids,taskRows,hw:hw.code,draftId,homeworkHash,cloudAssignmentId,assignment:hw.assignment,unsaved:{}};
 if (assigned) run.title = assigned.title;
 if (!saved && legacy?.answers) run.answers = {...legacy.answers};
 syncAnswers(run);
 runs.hw = run;
 saveRun(run);
 return run;
}
function renderHw() {
 const run = runs.hw;
 if (run) {
  const saved = !run.done && drafts.homework(run.draftId);
  if (saved?.done) {runs.hw=saved;return renderResult(saved);}
  return run.done ? renderResult(run) : renderRun(run);
 }
 V.innerHTML=`<section class="view"><div class="hero"><h1>Домашняя работа</h1></div>
 <form id="homework-form" class="panel study-form"><div class="field"><label for="nm2">Твоё имя</label><input type="text" id="nm2" name="student-name" value="${esc(myName)}" maxlength="40" autocomplete="given-name"></div>
 <div class="field"><label for="hwc">Код или ссылка от репетитора</label><textarea id="hwc" name="homework-code" rows="3" autocomplete="off" spellcheck="false" required></textarea></div><div><button class="btn primary" id="open">Открыть работу</button></div><p id="herr" class="study-warning" role="status"></p></form></section>`;
 const form = V.querySelector('#homework-form');
 form.onsubmit = async event => {
  event.preventDefault();
  const button = form.querySelector('#open'), status = form.querySelector('#herr');
  button.disabled = true;
  status.textContent = 'Загружаем задания…';
  myName = form.querySelector('#nm2').value.trim();
  LS.set('mk_name',myName);
  try {
   await openHomework(form.querySelector('#hwc').value);
   if (form.isConnected) setView('hw');
  } catch (error) { status.textContent=error.message; button.disabled=false; }
 };
}
/* ====== PROGRESS ====== */
function renderProg(){
 const publicHistory=practiceDrafts.practiceHistory(history);
 const att=Object.values(tries).reduce((a,t)=>a+t[0],0),cor=Object.values(tries).reduce((a,t)=>a+t[1],0);
 const [fipiDone]=fipiStats([...combinedBlocks.values()].flatMap(block=>block.rows));
 V.innerHTML=`<section class="view"><div class="hero"><h1>Прогресс</h1><p class="lead">Занятия в этом браузере</p>
 <dl class="stats">
  <div><dt>Решено в практике</dt><dd>${formatCount(solved.size)}</dd></div>
  <div><dt>Решено в подборке ФИПИ</dt><dd data-fipi-progress>${formatCount(fipiDone)}</dd></div>
  <div><dt>Попытки</dt><dd>${formatCount(att)}</dd></div>
  <div><dt>Точность</dt><dd>${att?Math.round(cor/att*100):0}%</dd></div>
  <div><dt>Тесты и домашки</dt><dd>${formatCount(publicHistory.length)}</dd></div>
 </dl></div>
 <div class="grid2"><div class="panel"><h2 class="h2">По открытым урокам</h2>${Object.keys(LESSONS).filter(isOpen).map(l=>{const [s,n]=lessonStats(l);return `<div class="prow"><span>${l==="X"?"Бонус":"Урок "+l} · ${LESSONS[l][0]}</span><div class="meter"><i style="width:${n?s/n*100:0}%"></i></div><span class="num muted" style="text-align:right">${s}/${n}</span></div>`}).join("")}</div>
 <div class="panel"><h2 class="h2">История</h2>${publicHistory.length?`<div class="tablewrap"><table><thead><tr><th>Дата</th><th>Работа</th><th>Итог</th><th></th></tr></thead><tbody>${publicHistory.map((h,i)=>`<tr><td class="num">${new Date(h.s).toLocaleDateString("ru-RU",{day:"2-digit",month:"2-digit"})}</td><td>${esc(h.t)}</td><td class="num">${h.n?`${h.sc}/${h.n}`:"ручная проверка"}${h.pending?` · ждут: ${h.pending}`:""}</td><td><button class="linkbtn" data-code="${i}">Код</button></td></tr>`).join("")}</tbody></table></div>`:`<p class="t2">Здесь появятся результаты тестов и домашних работ.</p>`}
 <div id="codebox"></div></div></div>
 <div style="margin-top:18px"><button class="btn ghost small pink" id="reset">Очистить практику и историю</button></div></section>`;
 V.querySelectorAll("[data-code]").forEach(b=>b.onclick=()=>{const h=publicHistory[+b.dataset.code];V.querySelector("#codebox").innerHTML=`<textarea rows="3" readonly style="margin-top:10px">${esc(h.code)}</textarea>`;copy(h.code,V.querySelector("#codebox textarea"))});
 V.querySelector("#reset").onclick=e=>{const b=e.currentTarget;if(!b.dataset.sure){b.dataset.sure=1;b.textContent="Точно сбросить? Нажми ещё раз";return}solved=new Set();tries={};history=[];saveAll();renderProg();toast("Прогресс сброшен")}}
const lightbox=document.getElementById('lb');
document.addEventListener('click',event=>{
 const figure=event.target.closest('.fig-trigger');
 if(figure&&!lightbox.open){
  const image=figure.querySelector('img');
  lightbox.querySelector('img').src=image.currentSrc||image.src;
  lightbox.hidden=false;
  lightbox.showModal();
 }else if(event.target===lightbox)lightbox.close();
});
lightbox.addEventListener('close',()=>{lightbox.hidden=true});
function openLinkedBoard() {
 const params = new URLSearchParams(location.hash.slice(1));
 if (params.has('board') && params.has('room')) loadBoard().then(board => board.fromHash()).catch(error => toast(error.message));
}
document.addEventListener('click', event => { if (event.target.closest('#freeBd')) openBoard('free',null); });
async function openLinkedHomework() {
 const params = new URLSearchParams(location.hash.slice(1));
 const code = params.get('hw'), preset = params.get('set');
 if (!code && !preset) return false;
 setView('hw');
 V.innerHTML='<section class="view"><div class="hero"><h1>Домашка</h1></div><div class="panel study-form"><p id="study-loading" role="status">Загружаем задания…</p><div><button class="btn primary" id="retry-homework" hidden>Попробовать снова</button></div></div></section>';
 const status = V.querySelector('#study-loading'), retry=V.querySelector('#retry-homework');
 try {
  await openHomework(code || (await OgePublished.load(preset)).code);
  if (status.isConnected) render();
 } catch (error) {
  if (status.isConnected) {status.textContent=error.message;retry.hidden=false;retry.onclick=openLinkedHomework;}
 }
 return true;
}
if (!personalWork) window.addEventListener('hashchange', () => { openLinkedBoard(); openLinkedHomework(); });
if (!personalWork) window.addEventListener('storage', event => {
 const run = runs[view];
 if (!run || run.done || !event.key) return;
 if (run.kind === 'hw' && event.key === `mk_hwa_${run.draftId}`) {
  const saved = drafts.homework(run.draftId);
  if (saved?.done) { runs.hw = saved; render(); return; }
 }
 const id = run.ids.find(id => drafts.answerKey(run,id) === event.key);
 if (id === undefined || event.newValue === null || Object.hasOwn(run.unsaved,id)) return;
 run.answers[id] = event.newValue;
 const question=V.querySelector(`.q[data-id="${id}"]`);
 if (question) {
  syncChoiceButtons(question,event.newValue);
  question.querySelectorAll('input[type=radio]').forEach(option=>option.checked=option.value===event.newValue);
  question.classList.toggle('filled',!!event.newValue.trim());
 }
 const input = document.getElementById(`q${id}`);
 if (input && document.activeElement !== input) {
  input.value = event.newValue;
  input.closest('.q').classList.toggle('filled',!!input.value.trim());
 }
 clearConfirmation();
 updateFilled(run);
});

if (personalWork) {
 setupAssignedWork();
} else {
 render();
 openLinkedBoard();
}
const embedded = new URLSearchParams(location.search).has('workspace');
if (!personalWork && !embedded) (async () => {
 const savedLessons = Promise.all(Object.entries(keys).map(async ([l,code]) => {
  if (!lockedLesson(l) || isOpen(l)) return;
  try { openLesson(l,await decryptLesson(l,code)); } catch (error) { console.warn(`Блок ${l} недоступен`,error.name); }
 }));
 const savedTest = drafts.active('test');
 await Promise.all([
  savedLessons.then(() => {
   if (!runs.test && savedTest && !savedTest.done && Array.isArray(savedTest.ids) && savedTest.ids.length) {
    if (savedTest.ids.every(id => byId[id])) {
     runs.test = {...savedTest,answers:savedTest.answers||{},unsaved:{},draftId:savedTest.draftId||crypto.randomUUID()};
     syncAnswers(runs.test);
     if (!savedTest.draftId) saveRun(runs.test);
     updateTimer();
    } else toast('Часть заданий варианта недоступна. Обнови страницу, когда появится интернет.');
   }
  }),
  (async () => {
   if (await openLinkedHomework()) return;
   const saved = drafts.active('hw');
   if (!runs.hw && saved?.hw && !saved.done) {
    try { await openHomework(saved.hw); }
    catch (error) { toast(error.message); }
   }
  })(),
 ]);
 if (view === 'bank' && !new URLSearchParams(location.hash.slice(1)).has('board')) {
  if (runs.hw && !runs.hw.done) setView('hw');
  else if (runs.test && !runs.test.done) setView('test');
  else render();
 } else if (view==='test' && runs.test) render();
})().catch(error=>toast(error.message));

/* Personal assignments are resolved only against the authenticated student's dashboard. */
function setupAssignedWork() {
 view='hw';
 document.documentElement.classList.add('assigned-work');
 document.documentElement.dataset.theme='light';
 document.querySelector('meta[name="theme-color"]').content='#f3f6fc';
 document.title='Домашняя работа · INVARIANT';
 studyTopbar.innerHTML='<a class="to-assignments" href="index.html">К заданиям</a>';
 V.removeAttribute('role');
 V.removeAttribute('aria-labelledby');
 V.tabIndex=-1;
 if (location.hash) historyReplace();
 window.addEventListener('pagehide',()=>{
  homeworkOpenRequest++;
  if (lightbox.open) lightbox.close();
  lightbox.querySelector('img').removeAttribute('src');
  V.replaceChildren();
  runs.hw=null;
  assignmentImages={};
 });
 window.addEventListener('pageshow',event=>{ if (event.persisted) location.reload(); });
 loadAssignedWork();
}

async function loadAssignedWork() {
 V.innerHTML='<div class="assigned-loading"><p role="status">Загружаем задания…</p><button class="btn" type="button" hidden>Попробовать снова</button></div>';
 const status=V.querySelector('[role="status"]');
 const retry=V.querySelector('button');
 const id=bankParams.get('assignment');
 try {
  if (!OgeCloud.session()) throw new Error('Войди в кабинет и выбери работу в списке заданий.');
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) throw new Error('Проверь ссылку на задание.');
  const {student,item,result}=await OgeCloud.request('me/assignments/'+id);
  if (!status.isConnected) return;
  myName=student.name;
  drafts=OgeDrafts.store(sessionStorage,student.id);
  const fragment=new URLSearchParams(item.fragment.slice(1));
  const code=fragment.get('hw') || (await OgePublished.load(fragment.get('set'))).code;
  if (!status.isConnected) return;
  const run=await openHomework(code,item);
  if (!run || !status.isConnected) return;
  assignmentImages=item.images || {};
  for (const task of Object.values(run.taskRows)) {
   if (task[8]?.attachment && !OgeCore.isFigure(assignmentImages[task[0]])) {
    throw new Error('Не загрузился рисунок к заданию. Попробуй снова.');
   }
  }
  if (result) {
   run.done=true;
   run.submitted=result;
  }
  render();
 } catch (error) {
  status.textContent=error.status===401 ? 'Войди в кабинет ещё раз и открой работу.' : error.message;
  retry.hidden=!OgeCloud.session();
  retry.onclick=loadAssignedWork;
 }
}

function renderAssignedResult(run) {
 const result=run.submitted;
 const summary=result?.automatic ? `<p>Автопроверка — верно ${result.correct} из ${result.automatic}</p>` : '';
 V.innerHTML=`<section class="view">
  <div class="hero"><h1 tabindex="-1">${esc(run.title)}</h1></div>
  <div class="assigned-receipt panel">
   <h2 id="cloud-save-status" role="status">${result ? 'Работа отправлена' : 'Ответы ещё не отправлены'}</h2>
   ${summary}
   ${result?.note ? `<p class="assigned-note"><strong>Комментарий преподавателя</strong><br>${esc(result.note)}</p>` : ''}
   ${result ? '<a href="index.html" class="btn primary">К заданиям</a>' : '<button class="btn primary" type="button" id="save-in-cloud">Отправить на проверку</button>'}
  </div>
  <div class="study-questions">${run.ids.map((id,i)=>{
   const reply=result?.answers?.[i] ?? run.res?.[i]?.[1];
   const row=runTask(run,id), options=OgeCore.answerOptions(row);
   return `<article class="q"><h2 class="qn">Задание ${i+1}</h2><p class="tt">${questionText(row)}</p>
    ${reply===undefined?'':`<p class="assigned-answer">${String(reply).trim()?`Твой ответ — ${displayAnswer(options,reply)}`:'Без ответа'}</p>`}
    ${result?answerKey(row):''}</article>`;
  }).join('')}</div>
 </section>`;
 const send=V.querySelector('#save-in-cloud');
 if (send) send.onclick=()=>sendAssignedWork(run);
}

async function sendAssignedWork(run) {
 const button=V.querySelector('#save-in-cloud');
 if (!button || button.disabled) return;
 const status=V.querySelector('#cloud-save-status');
 button.disabled=true;
 status.textContent='Отправляем работу…';
 const scores=OgeCore.summary(run.res);
 try {
  const data={code:run.code,assignmentId:run.cloudAssignmentId,...scores};
  await OgeCloud.request('me/results',{method:'POST',data});
  if (!button.isConnected) return;
  run.submitted=scores;
  renderAssignedResult(run);
  V.querySelector('h1').focus({preventScroll:true});
 } catch (error) {
  if (!button.isConnected) return;
  if (error.status===401 || error.status===403) {
   V.replaceChildren(document.createTextNode('Работа не отправлена. Войди в тот же аккаунт в этой вкладке и открой работу снова. '));
   const login=document.createElement('a');
   login.href='index.html';
   login.textContent='Войти в кабинет';
   V.append(login);
   return;
  }
  status.textContent=`Работа не отправлена. ${error.message}`;
  button.disabled=false;
  button.textContent='Повторить отправку';
 }
}
