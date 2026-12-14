const {test,expect}=require('@playwright/test');
const fs=require('fs'),path=require('path');
const {launch,tmpDataDir,closeApp,rmDir,fx}=require('./helpers');

test('ChatGPT: вход, ответ и остановка',async()=>{
  const dir=tmpDataDir('codex'),cc=tmpDataDir('fake');
  const {app,page}=await launch(dir,{env:{FAKE_CC_DIR:cc}});
  try{
    fs.writeFileSync(path.join(cc,'script.json'),JSON.stringify([{reply:'На связи',tool_calls:[]},{delayMs:18000,reply:'Лишний',tool_calls:[]}]));
    await page.click('#aiBtn');await page.click('.ai-mode');
    await expect(page.locator('.codex-dialog .login')).toBeEnabled();
    await page.click('.codex-dialog .login');
    await expect(page.locator('.codex-dialog')).toContainText('выполнен');
    await page.click('.codex-dialog .done');
    for(const text of ['Привет','Стоп']){
      await page.fill('.ai-in',text);await page.keyboard.press('Enter');
      if(text==='Привет')await expect(page.locator('.msg.bot').last()).toContainText('На связи');
    }
    await expect.poll(()=>fs.readFileSync(path.join(cc,'log.jsonl'),'utf8').trim().split('\n').length).toBe(2);
    await page.evaluate(()=>aiCtrl.abort());
    await expect(page.locator('.msg.bot').last()).toContainText('Остановлено',{timeout:5000});
    const rows=fs.readFileSync(path.join(cc,'log.jsonl'),'utf8').trim().split('\n').map(l=>JSON.parse(l));
    expect(rows[1].system).toContain('На связи');
    expect(rows[0].args).toEqual(expect.arrayContaining(['read-only','--ignore-user-config','--ephemeral']));
    await expect.poll(()=>fs.existsSync(rows[1].cwd)).toBe(false);
  }finally{await closeApp(app);rmDir(dir);rmDir(cc);}
});

test('ChatGPT: стиль из PDF и фото, выбор, библиотека и перезапуск',async()=>{
  const dir=tmpDataDir('style'),cc=tmpDataDir('fake');
  const start=()=>launch(dir,{size:[1440,940],env:{FAKE_CC_DIR:cc}});
  let {app,page}=await start();
  try{
    fs.writeFileSync(path.join(cc,'logged-in'),'1');
    const variants=['Тихий','Ритм','Импульс'].map((name,i)=>({name,background:'#19181b',header:['#2d2042','#731125','#202726'][i],tile:'#262529',canvas:'#193738',badge:'#071010',fileGlyph:'pencil',boardGlyph:'palette',glyph:['custom','film','planner'][i],path:'M3 16L12 4L21 16Z',gradient:'#562228',ink:'#ffffff',accent:'#ff374d',motif:['plain','slash','stripes'][i],angle:123,radius:12,outline:1,bold:true}));
    fs.writeFileSync(path.join(cc,'script.json'),JSON.stringify([{variants},{variants:variants.map(v=>({...v,background:'#171920'}))}]));
    await page.evaluate(()=>{
      S.plans.nodes=[{id:'brand1',type:'folder',open:true,title:'Работа',children:['text','board'].map((kind,i)=>({id:'ex'+i,type:'page',kind,title:i?'Референсы':'Личный бриф',blocks:[]}))}];touch('plans');refreshTree('plans');
    });
    const pdf=await app.evaluate(async({BrowserWindow})=>[...await BrowserWindow.getAllWindows().find(w=>w.isVisible()).webContents.printToPDF({})]);
    await page.click('.node.folder .n-more');await page.locator('.menu-it').filter({hasText:'Оформление'}).click();
    await expect(page.locator('.tree-style')).not.toContainText('Iconify');
    await page.click('.brand-editor summary');
    await page.fill('.brand-editor textarea','Графит с диагоналями');
    const file=page.getByLabel('Референс или брендбук');
    await file.setInputFiles({name:'test.pdf',mimeType:'application/pdf',buffer:Buffer.from(pdf)});
    await page.getByText('Создать 3 варианта').click();
    await expect(page.locator('.brand-editor [role=status]')).toContainText('Выберите вариант',{timeout:7000});
    await page.locator('.brand-options button').first().click();
    await expect(page.locator('.brand-preview .folder .n-ico path')).toHaveAttribute('d','M3 16L12 4L21 16Z');
    await file.setInputFiles(fx('photo.png'));await page.getByText('Создать 3 варианта').click();
    await expect(page.locator('.brand-editor [role=status]')).toContainText('Выберите вариант');
    await page.locator('.brand-options button').last().click();
    await expect(page.locator('.style-preview .planner-mark')).toBeVisible();
    await expect(page.locator('.brand-preview .planner-mark')).toBeVisible();
    await page.getByText('В библиотеку').click();
    await page.locator('.tree-style').screenshot({path:'tests/screens/brand-editor.png'});
    await page.locator('.tree-style').getByText('Сохранить',{exact:true}).click();
    await closeApp(app);({app,page}=await start());
    await expect(page.locator('.tree .folder-group.branded')).toHaveAttribute('data-motif','stripes');
    await expect(page.locator('.tree .page.branded')).toHaveCount(2);
    await expect(page.locator('.tree .folder .planner-mark')).toBeVisible();
    const surfaces=await page.locator('.tree .page.branded').evaluateAll(els=>els.map(el=>getComputedStyle(el).backgroundColor));
    expect(surfaces[0]).not.toBe(surfaces[1]);
    expect(await page.evaluate(()=>S.plans.brands[0].name)).toBe('Импульс');
    await page.locator('.folder-group.branded').screenshot({path:'tests/screens/brand-folder.png'});
    const rows=fs.readFileSync(path.join(cc,'log.jsonl'),'utf8').trim().split('\n').map(l=>JSON.parse(l));
    expect(rows).toHaveLength(2);
    for(const r of rows){expect(r.images).toHaveLength(1);expect(r.system).not.toContain('Личный бриф');expect(fs.existsSync(r.cwd)).toBe(false);}
  }finally{await closeApp(app);rmDir(dir);rmDir(cc);}
});
