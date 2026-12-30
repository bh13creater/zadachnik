/* Shared answer rules. Pending manual work is never an incorrect numeric answer. */
(function(root){
'use strict';
const norm=v=>String(v??'').trim().replace(/−/g,'-').replace(/,/g,'.');
const numeric=v=>/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(norm(v))&&Number.isFinite(Number(norm(v)));
const isTerms=r=>r?.[8]?.format==='terms'||((r?.[3]==='m'||(r?.[2]==='23'&&r[3]==='q'))&&/^\d+$/.test(String(r[4]))&&/пропуск/i.test(r[6]));
const checkable=r=>!!r&&(['b','m'].includes(r[3])||isTerms(r))&&numeric(r[4]);
const unorderedAnswer=r=>!isTerms(r)&&(r[8]?.answerOrder==='any'||(r[1]>=10112&&r[1]<=10116));
function answerOptions(r) {
 if (!checkable(r) || isTerms(r)) return null;
 const multiple=r[3]==='m' && unorderedAnswer(r);
 if (!multiple && r[3]!=='b') return null;
 let prompt=r[6], choices=r[8]?.choices;
 if (!choices) {
  // A numbered list alone could be measurements or subquestions, not answers.
  if (!multiple && !/Запиши номер ответа\.?\s*$/i.test(prompt)) return null;
  const text=prompt.replace(/\s*Запиши номер ответа\.?\s*$/i,'');
  const markers=[...text.matchAll(/(?:^|\s)(\d{1,2})\)\s+/gu)];
  if (markers.length<2 || markers.some((m,i)=>m[1]!==String(i+1))) return null;
  prompt=text.slice(0,markers[0].index).trim();
  choices=markers.map((m,i)=>text.slice(m.index+m[0].length,markers[i+1]?.index).trim().replace(/;$/,''));
  if (!prompt || choices.some(text=>/\[рисунок\]|\[формула\]/i.test(text))) return null;
 }
 if (!Array.isArray(choices) || choices.length<2 || choices.length>(multiple?9:10) ||
     !choices.every(text=>typeof text==='string' && text.trim())) return null;
 const keys=multiple?[...String(r[4])]:[String(r[4])];
 if (keys.some(key=>!/^([1-9]|10)$/.test(key)||Number(key)>choices.length) || new Set(keys).size!==keys.length) return null;
 return {prompt,choices,multiple,numbersOnly:choices.every((text,i)=>text.trim()===String(i+1))};
}
function correct(r,value){
 if(!checkable(r))return null;
 const g=norm(value),a=norm(r[4]);
 if(r[3]==='m'||isTerms(r)){
  const digits=String(value??'').trim().replace(/[\s;,]/g,'');
  if(!/^\d+$/.test(digits))return false;
  const unordered=unorderedAnswer(r);
  return unordered?digits.split('').sort().join('')===a.split('').sort().join(''):digits===a;
 }
 if (r[8]?.answerDecimals===2) return numeric(g)&&Number(g).toFixed(2)===Number(a).toFixed(2);
 const threshold=r[8]?.numericTolerance===0.01?Math.max(1e-6,Math.abs(Number(a))*0.01):1e-9*Math.max(1,Math.abs(Number(a)));
 return numeric(g)&&Math.abs(Number(g)-Number(a))<=threshold;
}
function summary(rows){return {correct:rows.filter(r=>r[2]===1).length,automatic:rows.filter(r=>r[2]!==null).length,pending:rows.filter(r=>r[2]===null&&String(r[1]??'').trim()).length};}
function snapshotRow(r,label){return [r[0],r[1],r[2],r[3],r[4],r[5],r[6],Array.isArray(r[7])?[...r[7]]:[],{...(r[8]||{}),...(label?{label}:{})}];}
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function isFigure(src){
 return typeof src==='string' && (
  /^data:image\/(?:svg\+xml|png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(src) ||
  /^data:image\/svg\+xml;charset=utf-8,%3Csvg[\w!~*'().%+-]+$/i.test(src) ||
  /^bank\/figures\/[a-z0-9_-]+\.(?:svg|png|jpe?g|webp)$/i.test(src)
 );
}
function conditionHTML(row){
 let index=0;
 const figures=Array.isArray(row[7])?row[7]:[];
 const figure=src=>isFigure(src)
  ? `<img class="review-figure" src="${escapeHtml(src)}" alt="Рисунок к задаче"><span class="review-figure-error" hidden>Рисунок не загрузился</span>`
  : '<span class="review-figure-error">Рисунок отсутствует или повреждён</span>';
 const body=escapeHtml(row[6]).replace(/\[рисунок\]/g,()=>figure(figures[index++]));
 return body.replace(/\r?\n/g,'<br>')+figures.slice(index).map(figure).join('');
}
function markBrokenFigures(container) {
 for (const img of container.querySelectorAll('img.review-figure')) {
  const showError=()=>{img.hidden=true;img.nextElementSibling.hidden=false};
  img.addEventListener('error',showError,{once:true});
  if(img.complete&&!img.naturalWidth)showError();
 }
}
const api={norm,numeric,isTerms,checkable,answerOptions,correct,summary,snapshotRow,isFigure,conditionHTML,markBrokenFigures,escapeHtml};root.OgeCore=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
