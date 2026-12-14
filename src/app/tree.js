/* Планер — колонки «Основные планы» и «Идеи»: папки, текстовые документы и доски.
   Классический скрипт: общие объявления видны остальным файлам src/app/*.js (порядок подключения — в index.html). */
'use strict';

/* ---------- tree columns ---------- */
function buildTreeCol(k, folder=null){
  const cfg = folder ? {...SECTIONS[k],title:folder.title} : SECTIONS[k];
  const list = h('div', { class:'list tree', 'data-key':k });
  const sub = h('div', { class:'col-sub' });
  const root = h('section', { class:'col', 'data-key':k, 'aria-label':cfg.title },
    h('div', { class:'col-head' },
      h('div', { class:'col-title' }, h('span', { class:'ico' }, icon(cfg.icon, 19)), h('h2', {}, cfg.title)),
      h('div', { class:'col-tools' }, tool('fileplus', 'Новый файл: текст или доска', e => newFileMenu(e.currentTarget, k, folder?.id || null)), tool('folderplus', 'Новая папка', () => addNode(k, folder?.id || null, 'folder')))),
    sub, h('div', { class:'prog', style:'padding-bottom:2px' }), list);

  enableTreeDrag(list,k,folder?.id);
  list.addEventListener('click', e => {
    const row = e.target.closest('.node'); if (!row || e.target.closest('.rename')) return;
    const id = row.dataset.id, loc = findNode(k, id); if (!loc) return; const n = loc.node;
    const add = e.target.closest('.n-add'), more = e.target.closest('.n-more');
    if (add) { newFileMenu(add, k, id); return; }
    if (more) { nodeMenu(k, n, more); return; }
    if (e.target.closest('.n-title')) { row.focus({preventScroll:true}); return; }
    if (n.type === 'folder') { if (e.detail <= 1) { n.open = !n.open; touch(k); refreshTree(k, id); } return; }
    openFile(k,id);
  });
  list.addEventListener('dblclick', e => {
    const row = e.target.closest('.n-title')?.closest('.node');
    if (row) startRename(k, row.dataset.id);
  });
  list.addEventListener('keydown', e => {
    if (!e.target.classList.contains('node')) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (e.target.classList.contains('page')) openFile(k, e.target.dataset.id); else e.target.click();
    } else if (e.key === 'F2') { e.preventDefault(); startRename(k, e.target.dataset.id); }
  });
  return { root, list, sub };
}
function countKinds(nodes, acc = { text:0, board:0 }){ nodes.forEach(x => { if (x.type === 'folder') countKinds(x.children, acc); else acc[x.kind === 'board' ? 'board' : 'text']++; }); return acc; }
function refreshTree(k, focusId){
  const c = cols[k], nodes = S[k].nodes;
  const fid = focusId || (document.activeElement && document.activeElement.closest && c.list.contains(document.activeElement) && document.activeElement.dataset.id);
  const cnt = countKinds(nodes);
  c.sub.textContent = [cnt.text ? cnt.text + ' ' + plural(cnt.text, 'текст', 'текста', 'текстов') : '', cnt.board ? cnt.board + ' ' + plural(cnt.board, 'доска', 'доски', 'досок') : ''].filter(Boolean).join(' · ');
  c.list.replaceChildren();
  if (!nodes.length) c.list.append(h('div', { class:'empty' }, SECTIONS[k].empty));
  nodes.filter(n=>!n.column).forEach(n => renderNode(k, n, 0, c.list));
  if(k==='plans') paintColumnLayout();
  if (fid) { const r = c.list.querySelector('.node[data-id="' + fid + '"]'); if (r) r.focus({ preventScroll:true }); }
  if (boardApi) { const id = boardApi.openTaskId(); if (id && !findOwner(id)) boardApi.close(); }
}
// Файл открывается по своему типу: текст — редактор страницы, доска — холст.
function openFile(k, id){
  const loc = findNode(k, id); if (!loc || loc.node.type !== 'page') return;
  if (loc.node.kind === 'board') openNodeBoard(k, id); else openPage(k, id);
}
function newFileMenu(anchor, k, parentId){
  openMenu(anchor, [
    { icon:'file', label:'Текстовый документ', run:() => addNode(k, parentId, 'page', 'text') },
    { icon:'board', label:'Доска (заметки, фото, видео, зарисовки)', run:() => addNode(k, parentId, 'page', 'board') },
    parentId ? null : { sep:true },
    parentId ? { icon:'folderplus', label:'Подпапка', run:() => addNode(k, parentId, 'folder') } : { icon:'folderplus', label:'Папка', run:() => addNode(k, null, 'folder') }
  ]);
}
function setFileKind(k, id, kind){
  const loc = findNode(k, id); if (!loc || loc.node.type !== 'page' || loc.node.kind === kind) return;
  const undo = undoer([k]);
  loc.node.kind = kind; touch(k); refreshTree(k, id);
  if (editing && editing.id === id && kind === 'board') { closeEditor(true); openNodeBoard(k, id); }
  toast(kind === 'board' ? 'Теперь это доска — текст страницы сохранён' : 'Теперь это текстовый документ — доска сохранена', undo);
}
const ownerKey = n => n.boardId || n.id;
function findOwner(key){
  const walk = (k, arr) => { for (const n of arr) { if (n.type === 'page' && ownerKey(n) === key) return { k, node:n }; if (n.type === 'folder') { const r = walk(k, n.children); if (r) return r; } } return null; };
  return walk('plans', S.plans.nodes) || walk('ideas', S.ideas.nodes);
}
function openNodeBoard(k, id, focusTitle){
  const loc = findNode(k, id); if (!loc || loc.node.type !== 'page') return;
  if (!boardApi) { toast('Доска недоступна.'); return; }
  closeMenu(); closeEditor(true);
  Promise.resolve(boardApi.open(ownerKey(loc.node))).then(() => { if (focusTitle) { const t = document.querySelector('.bd-title'); if (t) t.focus(); } });
}
function treeSymbol(n,skin=n.brand){
  const primary=skin&&n.brand===skin;
  const glyph=skin?.intensity&&(primary?!skin.manual&&skin.glyph:!n.logoId&&!n.glyph&&(n.type==='folder'?null:n.kind==='board'?skin.boardGlyph:skin.fileGlyph));
  if(glyph==='planner')return h('span',{class:'logo planner-mark','aria-hidden':'true'},...[1,2,3,4].map(()=>h('i')));
  if(glyph==='custom'&&skin.path){
    const svg=icon('file',20),p=document.createElementNS(svg.namespaceURI,'path');
    p.setAttribute('d',skin.path);svg.replaceChildren(p);svg.setAttribute('stroke-width','1.8');
    return svg;
  }
  if(glyph&&Object.hasOwn(IC,glyph))return icon(glyph,19);
  if(!glyph&&n.glyph==='planner'&&!n.logoId)return h('span',{class:'logo planner-mark','aria-hidden':'true'},...[1,2,3,4].map(()=>h('i')));
  const fallback=()=>icon(Object.hasOwn(IC,n.glyph)?n.glyph:n.type==='folder'?'folder':n.kind==='board'?'board':'file',19);
  if(!n.logoId)return fallback();
  const img=h('img',{src:'media://'+n.logoId,alt:'',loading:'lazy',draggable:'false'});
  img.onerror=()=>img.replaceWith(fallback());
  return img;
}
function renderNode(k, n, depth, parent, inherited=null){
  const isF = n.type === 'folder', isBoard = !isF && n.kind === 'board';
  const todos = isF || isBoard ? [] : n.blocks.filter(b => b.t === 'todo');
  const meta = isF ? (countNodes(n.children) || '') : isBoard ? (n.boardCount ? String(n.boardCount) : '') : (todos.length ? todos.filter(b => b.done).length + '/' + todos.length : '');
  const skin=n.brand||inherited;
  const kindName = isBoard ? 'Доска' : 'Текстовый документ';
  const row = h('div', { class:'node ' + n.type + (isBoard ? ' kind-board' : isF ? '' : ' kind-text') + (isF && n.open ? ' open' : ''), draggable:'true', 'data-id':n.id, style:'--d:' + depth, tabindex:'0', role:'treeitem',
      title:isF ? 'Свернуть или раскрыть' : 'Открыть · '+kindName, 'aria-label':(isF?'Папка':kindName) + ': ' + (n.title || 'Без названия'), 'aria-expanded':isF?String(!!n.open):null },
    h('span', { class:'caret' }, icon('chev', 14)),
    h('span', { class:'n-ico' }, treeSymbol(n,skin)),
    h('span', { class:'n-title' + (n.title ? '' : ' ph'),title:(n.title||'Без названия')+' · Двойной щелчок для переименования' }, n.title || 'Без названия'),
    !isF && (n.logoId || n.glyph || skin?.glyph || skin?.boardGlyph || skin?.fileGlyph) ? h('span',{class:'tile-type','data-count':meta||null},isBoard?'Доска':'Текст') : null,
    meta !== '' ? h('span', { class:'n-meta', title:isBoard ? 'Карточек на доске' : null }, meta) : null,
    h('span', { class:'n-acts' },
      isF ? h('button', { class:'n-add', type:'button', 'aria-label':'Новый файл в папке', title:'Новый файл в папке' }, icon('plus', 15)) : null,
      h('button', { class:'n-more', type:'button', 'aria-label':'Ещё', title:'Ещё' }, icon('more', 16))));
  if(!isF&&skin)PlanerBrand.apply(row,skin);
  if(n.tint&&(!n.brand?.glyph||n.brand.manual))row.style.setProperty('--symbol',n.tint);
  if(isF){
    const group=h('div',{class:'folder-group','data-folder-id':n.id});
    if(skin)PlanerBrand.apply(group,skin);
    parent.append(group);parent=group;
  }
  parent.append(row);
  if (isF && n.open) {
    const grid=h('div',{class:'tree-tiles'});
    parent.append(grid);parent=grid;
    if (n.children.length) n.children.forEach(ch => renderNode(k, ch, depth + 1, parent, ch.type==='folder'&&!skin?.inherit?null:skin));
    else parent.append(h('div', { class:'node-empty', style:'--d:' + (depth + 1) }, 'Пока пусто'));
  }
}
function nodeMenu(k, n, anchor){
  const other = k === 'plans' ? 'ideas' : 'plans';
  const isF = n.type === 'folder', isBoard = !isF && n.kind === 'board';
  const textLeft = !isF && isBoard && (n.blocks.some(b => b.text.trim()));
  openMenu(anchor, [
    {icon:'palette',label:'Оформление',run:()=>nodeAppearance(k,n)},
    {sep:true},
    isF ? { icon:'file', label:'Новый текстовый документ', run:() => addNode(k, n.id, 'page', 'text') } : { icon:isBoard ? 'board' : 'file', label:'Открыть', run:() => openFile(k, n.id) },
    isF ? { icon:'board', label:'Новая доска', run:() => addNode(k, n.id, 'page', 'board') } : null,
    isF ? { icon:'folderplus', label:'Новая подпапка', run:() => addNode(k, n.id, 'folder') } : null,
    !isF && !isBoard ? { icon:'board', label:'Сделать доской', run:() => setFileKind(k, n.id, 'board') } : null,
    isBoard ? { icon:'file', label:'Сделать текстовым документом', run:() => setFileKind(k, n.id, 'text') } : null,
    !isF && !isBoard && n.boardCount ? { icon:'board', label:'Открыть прежнюю доску (' + n.boardCount + ')', run:() => openNodeBoard(k, n.id) } : null,
    textLeft ? { icon:'file', label:'Открыть прежний текст', run:() => openPage(k, n.id) } : null,
    { icon:'pencil', label:'Переименовать', run:() => startRename(k, n.id) },
    { icon:'arrow', label:'Перенести в «' + SECTIONS[other].title + '»', run:() => moveNode(k, n.id, other) },
    { sep:true },
    { icon:'trash', danger:true, label:'Удалить', run:() => deleteNode(k, n.id) }
  ]);
}
function addNode(k, parentId, type, kind){
  const n = type === 'folder' ? { id:newId(), type:'folder', title:'Новая папка', open:true, children:[] }
    : { id:newId(), type:'page', kind:kind === 'board' ? 'board' : 'text', title:'', blocks:[newBlock('p')] };
  let arr = S[k].nodes;
  if (parentId) { const p = findNode(k, parentId).node; p.open = true; arr = p.children; }
  arr.push(n); touch(k); refreshTree(k);
  if (type === 'folder') startRename(k, n.id);
  else if (n.kind === 'board') openNodeBoard(k, n.id, true);
  else openPage(k, n.id, { focusTitle:true });
}
function startRename(k, id){
  const row = board.querySelector('.node[data-id="' + id + '"]'); const loc = findNode(k, id);
  if (!row || !loc) return;
  const t = row.querySelector('.n-title');
  const inp = h('input', { class:'rename', type:'text', 'aria-label':'Название', maxlength:'120' }); inp.value = loc.node.title;
  let done = false;
  const commit = ok => { if (done) return; done = true; if (ok) { const v = inp.value.trim(); loc.node.title = v || (loc.node.type === 'folder' ? 'Без названия' : ''); touch(k); } refreshTree(k); };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); commit(true); } else if (e.key === 'Escape') { e.stopPropagation(); commit(false); } });
  inp.addEventListener('blur', () => commit(true));
  inp.addEventListener('click', e => e.stopPropagation());
  t.replaceWith(inp); inp.focus(); inp.select();
}
function deleteNode(k, id){
  const loc = findNode(k, id); if (!loc) return;
  const undo = undoer([k]);
  loc.arr.splice(loc.index, 1);
  if (editing && editing.k === k && !findNode(k, editing.id)) closeEditor();
  touch(k); refreshTree(k); toast(loc.node.type === 'folder' ? 'Папка удалена' : loc.node.kind === 'board' ? 'Доска удалена' : 'Документ удалён', undo);
}
function moveNode(k, id, toKey){
  const loc = findNode(k, id); if (!loc) return;
  const undo = undoer([k, toKey]);
  loc.arr.splice(loc.index, 1); S[toKey].nodes.push(loc.node);
  if (editing && editing.id === id) closeEditor();
  touch(k); touch(toKey); refreshTree(k); refreshTree(toKey);
  toast('Перенесено в «' + SECTIONS[toKey].title + '»', undo);
}

function nodeAppearance(k,n){
  const dlg=h('dialog',{class:'pattern-box tree-style','aria-label':'Оформление'});
  const choices={planner:'Планер',folder:'Папка',file:'Документ',board:'Доска',target:'Цель',bulb:'Идея',film:'Видео',palette:'Дизайн',globe:'Сайт',clock:'Время',cal:'Календарь',code:'Код'};
  let glyph=n.glyph||'',tint=n.tint,logoId=n.logoId,request=0;
  const preview=h('div',{class:'style-preview'});
  const picker=h('input',{type:'color',value:tint||'#638edb','aria-label':'Цвет значка',oninput:e=>{tint=e.target.value;brand.tint(tint);paint(false);}});
  const grid=h('div',{class:'glyph-grid'}),status=h('p',{role:'status'});
  const saveBtn=h('button',{class:'tb-btn',onclick:save},'Сохранить');
  function draft(){return {...n,glyph,logoId,tint};}
  function paint(manual=true){
    if(manual)brand.override();
    const skin=brand.value();
    preview.style.color=skin?.glyph&&!skin.manual?skin.accent:tint||'var(--text)';
    preview.replaceChildren(treeSymbol({...draft(),brand:skin}),h('strong',{},n.title||'Без названия'));
    grid.replaceChildren(...Object.entries(choices).map(([id,label])=>h('button',{type:'button',title:label,'aria-label':label,'aria-pressed':String(!logoId&&glyph===id&&(!skin?.glyph||skin.manual)),style:tint?'color:'+tint:null,onclick:()=>{request++;saveBtn.disabled=false;status.textContent='';glyph=id;logoId=null;paint();}},id==='planner'?treeSymbol({glyph:id}):icon(id,20))));
  }
  async function loadLogo(load){
    const seq=++request;
    status.textContent='Загружаем…';saveBtn.disabled=true;
    try{
      const id=await load();
      if(seq!==request)return;
      if(!id)throw Error();
      logoId=id;glyph='';paint();status.textContent='Цвет меняет акцент, логотип сохраняет свои цвета.';
    }catch{if(seq===request)status.textContent='Не удалось загрузить логотип. Проверьте формат изображения.';}
    finally{if(seq===request)saveBtn.disabled=false;}
  }
  const file=h('input',{type:'file',accept:'image/png,image/jpeg,image/svg+xml,image/webp,image/gif,image/avif','aria-label':'Свой логотип',onchange:()=>{
    const f=file.files[0];file.value='';if(!f)return;
    if(f.size>5*1024*1024){status.textContent='Выберите изображение до 5 МБ.';return;}
    loadLogo(async()=>{
      const [r]=await window.electronAPI.media.importFiles([f],newId());
      return r?.ok&&r.meta.kind==='image'?r.meta.id:null;
    });
  }});
  const brand=PlanerBrand.editor(n,draft,()=>paint(false));
  function save(){
    const node=findNode(k,n.id)?.node;if(!node){dlg.close();return;}
    const undo=undoer([k]);delete node.brand;if(brand.value())node.brand=brand.value();delete node.glyph;delete node.tint;delete node.logoId;
    if(glyph)node.glyph=glyph;if(tint)node.tint=tint;if(logoId)node.logoId=logoId;
    touch(k);refreshTree(k,n.id);dlg.close();toast('Оформление изменено',undo);
  }
  const actions=h('div',{class:'style-actions'},
    h('button',{class:'tb-btn',onclick:()=>{request++;glyph='';tint=null;logoId=null;brand.reset();save();}},'По умолчанию'),
    saveBtn,h('button',{class:'tb-btn',onclick:()=>dlg.close()},'Отмена'));
  dlg.append(h('h2',{},'Оформление'),preview,brand.root,grid,
    h('div',{class:'style-colors'},...['#eb8153','#eda83b','#4db879','#30bdbc','#638edb','#a389ed','#e56ea3'].map(c=>h('button',{style:'background:'+c,'aria-label':c,onclick:()=>{picker.value=tint=c;brand.tint(c);paint(false);}})),picker),
    h('h2',{},'Свой логотип'),file,
    status,actions);
  paint(false);dlg.onclose=()=>{brand.stop();dlg.remove();};document.body.append(dlg);dlg.showModal();
}
let draggedTreeNode=null,treeMarker=null;
function clearTreeMarker(){if(treeMarker)delete treeMarker.dataset.drop;treeMarker=null;}
function enableTreeDrag(list,k,rootId){
  list.addEventListener('dragstart',e=>{
    const row=e.target.closest('.node');
    if(!row||row.querySelector('input')||e.target.closest('button')){e.preventDefault();return;}
    draggedTreeNode={k,id:row.dataset.id};
    e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/x-planer-tree',row.dataset.id);
  });
  function target(e){
    if(!draggedTreeNode)return null;
    const source=findNode(draggedTreeNode.k,draggedTreeNode.id);
    const row=e.target.closest('.node');
    const group=e.target.closest('.folder-group');
    const destId=row?.dataset.id||group?.dataset.folderId||rootId;
    const dest=destId?findNode(k,destId):null;
    if(!source || (dest&&(dest.node===source.node||dest.path.includes(source.node))))return null;
    const rect=row?.getBoundingClientRect(),part=rect?(e.clientY-rect.top)/rect.height:0.5;
    const inside=!row || (dest?.node.type==='folder'&&part>=0.25&&part<=0.75);
    const arr=inside?(dest?dest.node.children:S[k].nodes):dest.arr;
    return {source,dest,arr,mark:row||group||list,where:inside?'inside':part<0.5?'before':'after'};
  }
  list.addEventListener('dragover',e=>{
    const t=target(e);clearTreeMarker();if(!t)return;
    e.preventDefault();e.dataTransfer.dropEffect='move';treeMarker=t.mark;t.mark.dataset.drop=t.where;
  });
  list.addEventListener('dragleave',e=>{if(!list.contains(e.relatedTarget))clearTreeMarker();});
  list.addEventListener('dragend',()=>{draggedTreeNode=null;clearTreeMarker();});
  list.addEventListener('drop',e=>{
    const t=target(e),from=draggedTreeNode?.k;clearTreeMarker();draggedTreeNode=null;
    if(!t)return;e.preventDefault();
    const keys=[...new Set([from,k])],undo=undoer(keys),{source,dest,arr,where}=t;
    source.arr.splice(source.index,1);
    if(where==='inside'){arr.push(source.node);if(dest)dest.node.open=true;}
    else arr.splice(arr.indexOf(dest.node)+(where==='after'?1:0),0,source.node);
    for(const key of keys){touch(key);refreshTree(key);}
    toast('Положение сохранено',undo);
  });
}
