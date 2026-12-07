const {test,expect}=require('@playwright/test');
const {launch,tmpDataDir,closeApp,rmDir}=require('./helpers');
test('ручной обмен и проверка доступности общей папки',async()=>{
  const data=tmpDataDir('manual-sync'),share=tmpDataDir('shared-folder');
  const {app,page}=await launch(data);
  try{
    await app.evaluate(({dialog},folder)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[folder]});},share);
    await page.click('#settingsBtn');
    await page.getByRole('button',{name:'Синхронизация двух ПК',exact:true}).click();
    await page.getByRole('button',{name:'Выбрать общую папку…'}).click();
    await page.getByRole('button',{name:'Проверить подключение'}).click();
    await expect(page.getByText(/Чтение и запись работают/)).toContainText('Файл второго ПК отсутствует');
    await page.getByRole('button',{name:'Синхронизировать сейчас'}).click();
    await expect(page.getByRole('dialog').getByRole('status').filter({hasText:'Ожидаем второй ПК'})).toBeVisible();
  }finally{await closeApp(app);rmDir(data);rmDir(share);}
});
