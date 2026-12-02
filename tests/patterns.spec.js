const {test,expect}=require('@playwright/test');
const {launch,tmpDataDir,closeApp,rmDir}=require('./helpers');
test('ежедневный набор, шаблон блоков и перенос значка с папкой',async()=>{
  const dir=tmpDataDir('patterns');let {app,page}=await launch(dir);
  try{
    await page.getByRole('button',{name:'Ежедневные задачи и шаблоны',exact:true}).click();
    await page.getByLabel('Ежедневные задачи',{exact:true}).fill('Разминка\nЧтение');
    await page.getByText('Сохранить задачи',{exact:true}).click();
    await expect(page.locator('.col[data-key=day] .txt')).toHaveCount(2);
    await page.evaluate(()=>{
      S.cal.days[todayKey()].blocks=[{id:'early',from:'09:00',to:'10:00',title:'Утро',color:'blue'}];
      for(const [k,id] of [['plans','src'],['ideas','dst']]){
        S[k].nodes=[{id,type:'folder',title:id,open:true,children:[]}];touch(k);refreshTree(k);
      }
    });
    await page.getByRole('button',{name:'Ежедневные задачи и шаблоны',exact:true}).click();
    await page.getByLabel('Название шаблона').fill('Рабочий день');
    await page.getByText('Сохранить блоки этого дня').click();
    await page.getByText('Закрыть',{exact:true}).click();
    await page.evaluate(()=>{openDay(addDays(todayKey(),1));});
    await page.getByLabel('Шаблоны дня').click();await page.getByRole('button',{name:'Рабочий день',exact:true}).click();
    expect(await page.evaluate(()=>dayBlocks(addDays(todayKey(),1))[0].title)).toBe('Утро');
    await page.keyboard.press('Escape');
    const src=page.locator('.node[data-id=src]'),dst=page.locator('.node[data-id=dst]');
    await src.hover();await src.locator('.n-more').click();await page.getByText('Значок и цвет',{exact:true}).click();
    await page.getByLabel('Видео',{exact:true}).click();await page.getByLabel('Цвет значка').fill('#ab2345');await page.getByText('Сохранить',{exact:true}).click();
    await src.dragTo(dst);
    await expect(page.locator('.col[data-key=ideas] .node[data-id=src]')).toBeVisible();
    await closeApp(app);({app,page}=await launch(dir));
    const state=await page.evaluate(()=>({node:findNode('ideas','src')?.node,parent:findNode('ideas','src')?.path[0].id,tasks:dayItems(todayKey()).length,templates:S.cal.blockTemplates.length}));
    expect(state).toMatchObject({node:{glyph:'film',tint:'#ab2345'},parent:'dst',tasks:2,templates:1});
  }finally{await closeApp(app);rmDir(dir);}
});
