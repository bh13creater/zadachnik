/* The original physics bank keeps its existing IDs, files and protected lessons. */
(() => {
  'use strict';
  const base = new URL('.',document.currentScript.src);
  const defaultId = 'physics-oge';
  const list = [
    {id:defaultId, subject:'Физика', exam:'ОГЭ'},
    {id:'physics-ege', subject:'Физика', exam:'ЕГЭ'},
    {id:'math-oge', subject:'Математика', exam:'ОГЭ'},
    {id:'math-ege', subject:'Математика', exam:'ЕГЭ'},
  ].map(item=>({...item,label:item.subject+' · '+item.exam}));
  const cache = new Map();

  function parse(id,data) {
    const group = list.findIndex(course=>course.id===id);
    const invalid = () => { throw new Error('В файле раздела есть ошибка. Проверьте названия, номера и условия заданий.'); };
    const text = value => typeof value==='string' && value.trim();
    if (group<1 || !Array.isArray(data?.materials) || !Array.isArray(data.blocks)) invalid();
    const seen = new Set();
    const materials = data.materials.map(item=>{
      if (!text(item?.title) || !text(item?.url)) invalid();
      const url = new URL(item.url,base);
      if (url.protocol!=='https:' && url.origin!==base.origin) invalid();
      return {title:item.title, url:url.href};
    });
    const blocks = data.blocks.map((block,i)=>{
      if (!text(block?.title) || !Array.isArray(block.tasks)) invalid();
      const rows = block.tasks.map((task,j)=>{
        if (!Number.isSafeInteger(task?.id) || task.id<1 || task.id>999999 || seen.has(task.id) ||
            !text(task.question) || task.question.length>10000) invalid();
        seen.add(task.id);
        const images = task.images ?? [];
        if (!Array.isArray(images) || !images.every(OgeCore.isFigure)) invalid();
        const key = String(task.answer ?? '');
        const type = task.type || (OgeCore.numeric(key) ? 'b' : 'q');
        if (!['b','q','m'].includes(type) || (type!=='q'&&!OgeCore.numeric(key))) invalid();
        if (task.choices && (type!=='b' || !Array.isArray(task.choices) || task.choices.length<2 ||
            task.choices.length>10 || !task.choices.every(text) || !/^(?:[1-9]|10)$/.test(key) ||
            +key>task.choices.length)) invalid();
        const number = -(50000000 + 1000000 * group + task.id);
        const meta = {label:block.title+' · № '+(j+1), solution:String(task.solution || '')};
        if (task.choices) meta.choices = task.choices;
        return [number,0,id+'-'+(i+1),type,key,'A',task.question,images,meta];
      });
      return {title:block.title,rows};
    }).filter(block=>block.rows.length);
    return {blocks,materials};
  }

  async function load(id) {
    if (!list.some(course=>course.id===id && id!==defaultId)) throw new Error('Раздел не найден.');
    if (!cache.has(id)) {
      const job = fetch(new URL('bank/courses/'+id+'.json',base),{cache:'no-cache'})
        .then(async response=>{
          if (!response.ok) throw new Error('Не удалось загрузить раздел.');
          return parse(id,await response.json());
        }).catch(error=>{
          cache.delete(id);
          if (error instanceof SyntaxError) throw new Error('Не удалось прочитать файл раздела.');
          if (error instanceof TypeError) throw new Error('Проверьте соединение и попробуйте ещё раз.');
          throw error;
        });
      cache.set(id,job);
    }
    return cache.get(id);
  }
  window.StudyCourses = {defaultId,list,load};
})();
