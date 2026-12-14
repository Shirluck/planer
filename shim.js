(function(){
  'use strict';
  const api = window.electronAPI;
  if (!api || window.planer) return;   // в обычном браузере ничего не делаем

  /* ---------- db ---------- */
  const snap = (id, d) => ({ id, exists: !!d, data: () => d || undefined, metadata: { fromCache: false, hasPendingWrites: false } });
  function docRef(path) {
    const id = path.split('/').pop();
    return {
      id, path,
      async get() { return snap(id, await api.dbGet(path)); },
      async set(data) { await api.dbSet(path, data); },
      async delete() { await api.dbDelete(path); },
      onSnapshot(next, error) {
        let alive = true;
        api.dbGet(path).then(d => { if (alive) next(snap(id, d)); },
                             e => { if (alive && error) error({ code: 'unavailable', message: String(e) }); });
        return () => { alive = false; };
      },
      collection(p) { return colRef(path + '/' + p); }
    };
  }
  const colRef = p => ({ path: p, doc: id => docRef(p + '/' + (id || Math.random().toString(36).slice(2))) });
  const db = { doc: docRef, collection: colRef };

  /* ---------- user ---------- */
  const me = { id: 'local', name: '', avatarUrl: '', color: '#888', email: null, isOwner: true, canEdit: true };
  const user = {
    id: async () => 'local', me: async () => me,
    isOwner: async () => true, canEdit: async () => true, can: async () => true
  };

  const ai=api.ai;
  function openSettings(){
    if(document.querySelector('.codex-dialog'))return;
    const dlg=document.createElement('dialog');
    dlg.className='pattern-box codex-dialog';
    dlg.innerHTML='<h2>ChatGPT · Codex</h2><p role="status">Проверяем вход…</p><p>Чат отправляет в ChatGPT запрос и контекст планера. Для генерации оформления отправляются только описание и выбранные изображения. Используются лимиты Codex.</p><button class="tb-btn login">Войти в ChatGPT</button><button class="tb-btn check">Проверить</button><button class="tb-btn pick">Указать Codex</button><button class="tb-btn done">Готово</button>';
    const status=dlg.querySelector('p'),login=dlg.querySelector('.login');
    let timer;
    async function check(){
      const s=await ai.ccStatus();
      status.textContent=s.loggedIn?'Вход через ChatGPT выполнен':s.found?'Войдите в Codex через аккаунт ChatGPT.':'Установите Codex или укажите файл codex.exe.';
      login.disabled=!s.found||s.loggedIn;
      if(s.loggedIn)clearInterval(timer);
    }
    login.onclick=async()=>{await ai.ccLogin();status.textContent='Завершите вход в браузере.';clearInterval(timer);timer=setInterval(check,3500);};
    dlg.querySelector('.check').onclick=check;
    dlg.querySelector('.pick').onclick=async()=>{await ai.ccPickPath();check();};
    dlg.querySelector('.done').onclick=()=>dlg.close();
    dlg.onclose=()=>{clearInterval(timer);dlg.remove();};
    document.body.append(dlg);dlg.showModal();check();
  }
  ai.onSettings(openSettings);
  const MAX_STEPS = 10;
  const fail = (code, message, text) => Object.assign(new Error(message), { code, message, text });

  // Выполнить инструмент: строка-результат (обрезанная) или готовые блоки (__content, например картинка).
  async function runTool(tools, name, input) {
    const tool = tools.find(t => t.name === name);
    try {
      if (!tool) throw new Error('Unknown tool: ' + name);
      const out = await tool.execute(input || {});
      if (out && Array.isArray(out.__content)) return { blocks: out.__content };
      let s = typeof out === 'string' ? out : JSON.stringify(out === undefined ? { ok: true } : out);
      if (s.length > 12000) s = s.slice(0, 12000) + '…[обрезано]';
      return { text: s };
    } catch (e) { return { text: String((e && e.message) || e), error: true }; }
  }


  const flat = c => typeof c === 'string' ? c : (Array.isArray(c) ? c.filter(b => b && b.type === 'text').map(b => b.text).join('\n') : '');
  function ccSystem(tools) {
    return 'Ты — ассистент внутри десктопного приложения «Планер» (личный планировщик). Ты работаешь не в терминале: ' +
      'у тебя нет доступа к файлам, командам и интернету — только к инструментам Планера из списка ниже. Их выполняет само приложение.\n\n' +
      'Каждый твой ответ — структурированный JSON по заданной схеме:\n' +
      '- "reply": текст для пользователя по-русски (можно простой Markdown: **жирный**, списки «- »);\n' +
      '- "tool_calls": вызовы инструментов [{"name": "...", "input": "JSON-строка объекта аргументов"}], они выполняются по порядку.\n' +
      'Если нужно что-то сделать или прочитать — перечисли вызовы в "tool_calls" (можно несколько сразу), а "reply" оставь пустым. ' +
      'Результаты придут следующим сообщением, и ты продолжишь. Когда всё сделано или действия не нужны — верни "tool_calls": [] и итоговый ответ в "reply".\n' +
      'Не придумывай результаты и id: используй только то, что видишь в состоянии планировщика и в результатах инструментов. Не повторяй уже выполненные вызовы.\n\n' +
      'Инструменты Планера:\n' +
      tools.map(t => '- ' + t.name + ': ' + t.description + '\n  input (JSON Schema): ' + JSON.stringify(t.inputSchema || { type: 'object', properties: {} })).join('\n');
  }
  async function sampleCodex(convo, tools, opts) {
    const system = ccSystem(tools), names = tools.map(t => t.name);
    const last = convo[convo.length - 1];
    const earlier = convo.slice(0, -1).map(m => (m.role === 'assistant' ? 'Ассистент: ' : 'Пользователь: ') + flat(m.content)).join('\n\n');
    const head = (earlier ? '<предыдущий разговор>\n' + earlier + '\n</предыдущий разговор>\n\n' : '') + flat(last && last.content);
    const steps = [];
    let rid = null, acc = '';
    const aborted = () => opts.signal && opts.signal.aborted;
    const onAbort = () => { if (rid) ai.ccCancel(rid); };
    if (opts.signal) opts.signal.addEventListener('abort', onAbort, { once: true });
    try {
      for (let step = 0; step < MAX_STEPS; step++) {
        if (aborted()) throw fail('aborted', 'aborted', acc);
        rid = 'cc' + Math.random().toString(36).slice(2) + step;
        const content = [{ type: 'text', text: head }].concat(steps,
          step ? [{ type: 'text', text: 'Продолжай по результатам выше: верни JSON — следующие вызовы в "tool_calls" или итоговый ответ в "reply" с пустым "tool_calls".' }] : []);
        const res = await ai.ccRun(rid, { system, content, toolNames: names });
        if (aborted() || (res && res.code === 'aborted')) throw fail('aborted', 'aborted', acc);
        if (!res || !res.ok) {
          const code = res && res.code, msg = (res && res.error) || 'Codex недоступен';
          if (code === 'not_found') throw fail('cc_missing', msg, acc);
          if (code === 'not_logged_in') throw fail('cc_login', msg, acc);
          if (code === 'rate_limited') throw fail('rate_limited', msg, acc);
          throw fail('unavailable', msg, acc);
        }
        let out = res.structured;
        if (!out && res.text) { try { out = JSON.parse(String(res.text).replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '')); } catch (_) { out = { reply: res.text, tool_calls: [] }; } }
        const reply = String((out && out.reply) || '').trim();
        const calls = (out && Array.isArray(out.tool_calls) ? out.tool_calls : []).filter(c => c && typeof c.name === 'string').slice(0, 16);
        if (reply) { const delta = (acc ? '\n\n' : '') + reply; acc += delta; if (opts.onText) opts.onText({ text: acc, delta }); }
        if (!calls.length) return { text: acc, truncated: false };
        const parts = [{ type: 'text', text: '<шаг ' + (step + 1) + '>\nТвой ответ: ' + JSON.stringify({ reply, tool_calls: calls }) + '\nРезультаты инструментов:' }];
        for (let i = 0; i < calls.length; i++) {
          if (aborted()) throw fail('aborted', 'aborted', acc);
          const c = calls[i], r = await runTool(tools, c.name, c.input && typeof c.input === 'object' ? c.input : {});
          if (r.blocks) {
            parts.push({ type: 'text', text: (i + 1) + '. ' + c.name + ' → (вложение ниже)' });
            r.blocks.forEach(b => { if (b && (b.type === 'image' || b.type === 'text')) parts.push(b); });
          } else parts.push({ type: 'text', text: (i + 1) + '. ' + c.name + (r.error ? ' → ОШИБКА: ' : ' → ') + r.text });
        }
        parts.push({ type: 'text', text: '</шаг ' + (step + 1) + '>' });
        steps.push(...parts);
      }
      return { text: acc, truncated: true };
    } finally {
      if (opts.signal) opts.signal.removeEventListener('abort', onAbort);
    }
  }

  async function sample(input, opts) {
    opts = opts || {};
    const convo = (typeof input === 'string' ? [{ role: 'user', content: input }] : input).map(m => ({ role: m.role, content: m.content }));
    const tools = opts.tools || [];
    return sampleCodex(convo,tools,opts);
  }
  const caps={db,user,sample,assistant:{get:ai.get,openSettings}};
  window.planer={use:async name=>caps[name]||null};
})();
