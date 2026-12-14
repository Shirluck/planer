(() => {
  const api = window.electronAPI;
  const button = document.querySelector('#developmentBtn');
  button.append(icon('globe', 17), h('span', {class:'tm-btn-name'}, 'Развитие'));
  const path = 'data/users/local/planner-research';
  const sections = [
    ['design', 'Дизайн и визуальные коммуникации'],
    ['science', 'Восприятие и мышление'],
    ['trend', 'Искусство и технологии']
  ];
  const ocad = {
    design:{title:'Как объяснить сложную процедуру без общего языка',summary:'Автор предлагает создавать инфографику вместе с людьми, которые будут ею пользоваться. Сначала участники разбирают шаги процедуры, затем дизайнеры и сотрудники службы собирают схему и уточняют её по отзывам. Это проект методики, проверка ещё предстоит.',source:'OCAD University · Магистерская работа, 2026',url:'https://openresearch.ocadu.ca/id/eprint/5191/'},
    science:{title:'Что останется от интерфейса без различий в цвете',summary:'У разных зрителей могут сливаться разные пары оттенков. Руководство предлагает проверять контраст текста и фона уже при подборе палитры. Попробуйте убрать цвет из макета и проверить, различимы ли состояния элементов.',source:'OCAD University · Руководство, 2021',url:'https://openresearch.ocadu.ca/id/eprint/3416/'},
    trend:{title:'Как проектировать жесты в VR',summary:'Вместо переноса плоского меню в виртуальную среду автор исследует управление через ощущение положения собственных рук. Для проверки взаимодействий он использует игру в VR и предлагает сопоставлять отзывы участников с данными об их движениях.',source:'OCAD University · Исследовательская работа, 2026',url:'https://openresearch.ocadu.ca/id/eprint/5007/'}
  };
  function displayDate(key) {
    return new Date(key + 'T12:00:00').toLocaleDateString('ru-RU', {day:'numeric', month:'long'});
  }
  function galleryEntries(xml, used){
    if (/<!DOCTYPE/i.test(xml))return [];
    const doc=new DOMParser().parseFromString(xml,'application/xml');
    if(doc.querySelector('parsererror'))return [];
    const entries=[];
    for(const item of doc.querySelectorAll('channel > item')){
      const field=name=>item.querySelector(name)?.textContent.trim()||'';
      const url=field('link').replace(/\/$/,'');
      if(!/^https:\/\/www\.behance\.net\/gallery\/\d+\/[\w%.-]+$/i.test(url))continue;
      const title=field('title').replace(/&amp;/g,'&').slice(0,240);
      const html=field('description');
      const imageUrl=html.match(/<img\b[^>]*?\ssrc\s*=\s*["']([^"']+)["']/i)?.[1].replace(/&amp;/g,'&')||'';
      const text=title+' '+html.replace(/<[^>]*>/g,' ');
      const group=/\b(motion|animation|animated|showreel|vfx|mograph)\b/i.test(title) ||
        /\b(motion (graphics?|design|identity)|[23]d animation|animated (film|short|logo)|showreel|kinetic typography|vfx|mograph)\b|анимаци|моушн/i.test(text)?0:
        /\b(design\w*|brand\w*|rebrand\w*|identity|typography|packaging|poster\w*|ui|ux|webdesign)\b|дизайн|айдентик/i.test(text)?1:2;
      if(title&&!/\?{3}/.test(title)&&!entries.some(p=>p.url===url))entries.push({url,title,imageUrl,group});
    }
    if(!entries.length)return [];
    const picks=[];
    function pick(pool,label,random=false){
      const fresh=pool.filter(x=>!used.has(x.url));
      const options=fresh.length?fresh:pool;
      const entry=options[random?Math.floor(Math.random()*options.length):0];
      if(entry){picks.push({...entry,label});used.add(entry.url);}
    }
    pick(entries.filter(x=>x.group===0).concat([
      {title:'Showreel 2025 · Denis Driancourt',url:'https://www.behance.net/gallery/241860171/Showreel-2025-Motion-Design'},
      {title:'Motion Showreel 2025',url:'https://www.behance.net/gallery/227882403/Motion-Showreel-2025'}
    ]),'Моушн-дизайн');
    pick(entries.filter(x=>x.group===1).concat([
      {title:'Aurne Hotel · Branding Project',url:'https://www.behance.net/gallery/259563573/Aurne-Hotel-Branding-Project'},
      {title:'Vanilla · Rebranding',url:'https://www.behance.net/gallery/255391653/Vanilla-Rebranding'}
    ]),'Дизайн');
    pick(entries.filter(x=>!picks.some(p=>p.url===x.url)),'Случайная работа',true);
    return picks;
  }
  function picture(card) {
    if (!/^[a-f0-9]{64}$/.test(card.imageId || '')) return null;
    const img = h('img', {class:'dev-cover', src:'media://'+card.imageId, loading:'lazy', alt:''});
    img.onerror=()=>img.remove();
    return img;
  }
  let pending = null;
  async function load(day) {
    const history = await api.dbGet(path) || {};
    const cards = {...history[day]};
    const used = new Set(Object.values(history).flatMap(row => Object.values(row).flat().map(card => card.url)));
    const missing=[...sections.map(([key])=>key),'behance'].filter(key=>!cards[key]);
    let changed=false;
    await Promise.all(missing.map(async key=>{
      let feed;
      try{feed=await api.developmentFeed(key);}catch{return;}
      if(key==='behance'){
        const picks=galleryEntries(feed,used);
        if(picks.length)cards.behance=picks;
      }else{
        const article=feed.find(x=>!used.has(x.url));
        if(article){cards[key]=article;used.add(article.url);}
      }
      if(cards[key])changed=true;
    }));
    const featured=sections[Math.floor(Date.parse(day)/86400000)%sections.length][0];
    for(const [key] of sections){
      if((!cards[key] || (key===featured&&!history[day]?.[key]))&&!used.has(ocad[key].url)){
        cards[key]=ocad[key];changed=true;
      }
    }
    await Promise.all(Object.values(cards).flat().map(async article=>{
      if(article.imageUrl && !article.imageId){
        const id=await api.developmentCover(article.imageUrl).catch(()=>null);
        if(id){article.imageId=id;changed=true;}
      }
    }));
    if (changed) {
      history[day] = cards;
      const keys = Object.keys(history).sort().slice(-90);
      await api.dbSet(path, Object.fromEntries(keys.map(key => [key, history[key]])));
    }
    return history;
  }
  button.onclick = () => {
    if (document.querySelector('.dev-dialog')) return;
    const dlg = h('dialog', {class:'st-box dev-dialog', 'aria-label':'Развитие'});
    const body = h('div', {class:'st-body'});
    const date = h('span', {class:'dev-date'});
    dlg.append(h('header', {class:'st-head'}, h('h2', {}, 'Развитие'), date,
      h('span', {class:'spacer'}), tool('x','Закрыть',()=>dlg.close())), body);
    let showing = '';
    async function render() {
      const day = todayKey();
      showing = day;
      date.textContent = displayDate(day);
      body.replaceChildren(h('p', {role:'status'}, 'Загружаем подборку…'));
      try {
        if (!pending) pending = load(day).finally(() => { pending = null; });
        const history = await pending;
        if (!dlg.open || showing !== day) return;
        const today = history[day] || {};
        body.replaceChildren();
        const previous = Object.keys(history).filter(k => k < day).sort().reverse();
        for (const [key, label] of sections) {
          const from = today[key] ? day : previous.find(k => history[k][key]);
          const article = from && history[from][key];
          const card = h('section', {class:'dev-card'}, h('small', {}, label));
          if (article) {
            const image=picture(article); if(image)card.append(image);
            card.append(h('h3', {}, article.title), h('p', {}, article.summary));
            if (from !== day) card.append(h('p', {class:'st-note'}, 'Сохранено за '+displayDate(from)));
            card.append(h('button', {type:'button', class:'tb-btn', onclick:()=>api.openUrl(article.url)},
              article.source+' ↗'));
          } else card.append(h('p', {}, 'Свежий материал пока недоступен.'));
          body.append(card);
        }
        const galleryDay=today.behance?day:previous.find(k=>history[k].behance);
        const gallery=h('section',{class:'dev-gallery'},h('h3',{},'Работы с Behance'));
        if(galleryDay){
          if(galleryDay!==day)gallery.append(h('p',{class:'st-note'},'Сохранено за '+displayDate(galleryDay)));
          const projects=h('div',{class:'dev-projects'});
          for(const p of history[galleryDay].behance){
            projects.append(h('button',{type:'button',class:'dev-project',onclick:()=>api.openUrl(p.url)},picture(p),h('small',{},p.label),h('strong',{},p.title)));
          }
          gallery.append(projects);
        }else gallery.append(h('p',{},'Подборка работ пока недоступна.'));
        body.append(gallery);
        if (!today.behance || sections.some(([key]) => !today[key])) retry();
      } catch {
        if (!dlg.open) return;
        body.replaceChildren(h('p', {role:'status'}, 'Не удалось открыть подборку.'));
        retry();
      }
    }
    function retry() {
      body.append(h('button', {type:'button', class:'tb-btn', onclick:render}, 'Попробовать ещё раз'));
    }
    document.body.append(dlg);
    dlg.showModal();
    const timer = setInterval(() => { if (!pending && showing !== todayKey()) render(); }, 15000);
    dlg.onclose = () => {
      clearInterval(timer); dlg.remove(); (button.offsetWidth ? button : headerMore).focus();
    };
    render();
  };
})();
