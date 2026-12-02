function applyDailyTasks(){
  const cal=S.cal, date=todayKey(), tasks=cal.dailyTasks||[];
  if(!tasks.length)return;
  if(cal.routineDay!==date){cal.routineDay=date;cal.routineAdded=[];}
  const missing=tasks.filter(t=>!cal.routineAdded.includes(t));
  if(!missing.length)return;
  const day=cal.days[date] ||= {items:[]};
  for(const text of missing){
    if(!day.items.some(t=>t.text===text))day.items.push({id:newId(),text,done:false,pri:0,note:''});
    cal.routineAdded.push(text);
  }
  touch('cal');
}
function plannerPatterns(date){
  const button=(label,fn)=>h('button',{class:'tb-btn',type:'button',onclick:fn},label);
  const dlg=h('dialog',{class:'pattern-box','aria-label':'Ежедневные задачи и шаблоны'});
  const daily=h('textarea',{rows:4,'aria-label':'Ежедневные задачи',placeholder:'По одной задаче на строку'});
  daily.value=(S.cal.dailyTasks||[]).join('\n');
  const title=h('input',{'aria-label':'Название шаблона',placeholder:'Название шаблона'});
  const list=h('div',{class:'pattern-list'});
  function paint(){
    list.replaceChildren();
    for(const t of S.cal.blockTemplates||[]){
      const add=button(t.title,()=>{
        const blocks=dayBlocks(date);
        const fresh=t.blocks.filter(b=>!blocks.some(v=>v.from===b.from&&v.to===b.to&&v.title===b.title));
        if(!fresh.length){toast('Эти блоки уже есть в расписании');return;}
        const undo=undoer(['cal']),day=S.cal.days[date] ||= {items:[]};
        day.blocks=[...blocks,...fresh.map(b=>({...b,id:newId()}))];
        touch('cal');refreshCal();dlg.close();toast('Блоки добавлены',undo);
      });
      list.append(h('div',{},add,h('small',{},t.blocks.map(b=>b.from+'–'+b.to).join(', ')),button('Удалить',()=>{
        const undo=undoer(['cal']);S.cal.blockTemplates=S.cal.blockTemplates.filter(x=>x.id!==t.id);touch('cal');dlg.close();toast('Шаблон удалён',undo);
      })));
    }
  }
  dlg.append(h('h2',{},'Ежедневные задачи'),h('p',{},'Каждый день эти дела появятся в «Сегодня». По одной задаче на строку.'),daily,
    button('Сохранить задачи',()=>{S.cal.dailyTasks=[...new Set(daily.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];touch('cal');refreshCal();dlg.close();toast('Ежедневные задачи сохранены');}),
    h('h2',{},'Шаблоны блоков времени'),h('p',{},'Нажмите на шаблон, чтобы добавить блоки на '+fmtDate(date,{day:'numeric',month:'long'})+'.'),list,title,
    button('Сохранить блоки этого дня',()=>{
      if(!title.value.trim()){title.focus();return;}
      if(!dayBlocks(date).length){toast('Сначала добавьте блоку время в расписании дня');return;}
      (S.cal.blockTemplates ||= []).push({id:newId(),title:title.value.trim(),blocks:clone(dayBlocks(date))});
      title.value='';touch('cal');paint();
    }),button('Закрыть',()=>dlg.close()));
  paint();dlg.onclose=()=>dlg.remove();document.body.append(dlg);dlg.showModal();
}
