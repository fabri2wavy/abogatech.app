const {createRequire}=require('node:module');
const {writeFile}=require('node:fs/promises');
const assert=require('node:assert/strict');
const runtime=createRequire('C:/Users/Fabricio/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/package.json');
const {chromium}=runtime('playwright');
(async()=>{
 const browser=await chromium.connectOverCDP('http://127.0.0.1:9223');
 const context=browser.contexts()[0];
 const page=context.pages().find(p=>p.url().includes('/dashboard'));
 if(!page)throw new Error('No se encontró la pestaña autenticada.');
 const results=[];
 try {
 await page.setViewportSize({width:375,height:812});
 if(!process.argv.includes('--reports')) {
 for(const name of ['clientes','reportes','agenda','casos','equipo','configuracion','perfil','seguridad']) {
  await page.goto('http://127.0.0.1:3000/dashboard/'+name,{waitUntil:'domcontentloaded'});
  await page.waitForTimeout(1800);
  assert.ok(page.url().includes('/dashboard/'),name+': sesión requerida');
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  await page.screenshot({path:`reports/qa-2026-11-30/movil-${name}.png`,fullPage:true});
  results.push({pantalla:name,overflow,alertas:await page.locator('[role="alert"]:not(#__next-route-announcer__)').count()});
 }
 await page.goto('http://127.0.0.1:3000/dashboard/clientes',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(1500);
 await page.getByRole('button',{name:'Nuevo Cliente',exact:true}).click();
 const dialog=page.getByRole('dialog');await dialog.waitFor();
 const field=page.getByLabel(/^Nombres/);assert.equal(await field.count(),1);
 await field.fill('Prueba sin guardar');assert.equal(await field.inputValue(),'Prueba sin guardar');
 const unnamed=await dialog.locator('input:not([type=hidden]),select,textarea').evaluateAll(els=>els.filter(e=>!e.getAttribute('aria-label')&&!e.getAttribute('aria-labelledby')&&!e.labels?.length).map(e=>({tag:e.tagName,type:e.type,id:e.id})));
 await page.screenshot({path:'reports/qa-2026-11-30/movil-cliente-modal.png',fullPage:true});
 await page.keyboard.press('Escape');assert.equal(await page.getByRole('dialog').count(),0);
 results.push({formularioCliente:{nombreAccesible:true,escrituraEstable:true,escape:true,camposSinNombre:unnamed}});
 }
 await page.goto('http://127.0.0.1:3000/dashboard/reportes',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(1200);
 await page.getByLabel('Desde',{exact:true}).fill('1900-01-02');
 await page.getByLabel('Hasta',{exact:true}).fill('1900-01-01');
 assert.equal(await page.getByLabel('Desde',{exact:true}).inputValue(),'1900-01-02');
 assert.equal(await page.getByLabel('Hasta',{exact:true}).inputValue(),'1900-01-01');
 await page.getByRole('button',{name:'Consultar período'}).click();await page.getByText('La fecha final no puede ser anterior a la inicial.',{exact:true}).waitFor();
 await page.getByLabel('Desde',{exact:true}).fill('1900-01-01');
 await page.getByLabel('Hasta',{exact:true}).fill('1900-01-02');
 await page.getByRole('button',{name:'Consultar período'}).click();
 await page.getByRole('button',{name:'Descargar Excel'}).waitFor({timeout:60000});
 await page.evaluate(()=>{const original=URL.createObjectURL;URL.createObjectURL=function(blob){window.__qaExportBlob=blob;return original.call(URL,blob);};});
 const downloadPromise=page.waitForEvent('download');
 await page.getByRole('button',{name:'Descargar Excel'}).click();
 await downloadPromise;
 const bytes=await page.evaluate(async()=>Array.from(new Uint8Array(await window.__qaExportBlob.arrayBuffer())));
 await writeFile('reports/qa-2026-11-30/reporte-prueba-1900.xlsx',Buffer.from(bytes));
 const XLSX=require('xlsx');const book=XLSX.readFile('reports/qa-2026-11-30/reporte-prueba-1900.xlsx');
 const rows=XLSX.utils.sheet_to_json(book.Sheets.Reporte,{header:1});
 assert.equal(rows[1][1],'1900-01-01');assert.equal(rows[2][1],'1900-01-02');
 await page.evaluate(()=>{const original=window.open;window.open=function(...args){const w=original.apply(window,args);if(w)w.print=()=>{w.__qaPrinted=true;};return w;};});
 const popupPromise=page.waitForEvent('popup');
 await page.getByRole('button',{name:'Imprimir o guardar PDF'}).click();
 const popup=await popupPromise;
 assert.equal(await popup.evaluate(()=>window.__qaPrinted),true);
 assert.ok((await popup.locator('body').innerText()).includes('1900-01-01'));
 await popup.close();
 await page.screenshot({path:'reports/qa-2026-11-30/movil-reporte-resultados.png',fullPage:true});
 results.push({reporte:{fechaInvalidaRechazada:true,consultaAutenticada:true,excelDescargadoConPeriodo:true,impresionSolicitadaConPeriodo:true,overflow:await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)}});
 }catch(e){await page.screenshot({path:'reports/qa-2026-11-30/browser-error.png',fullPage:true});results.push({error:e.message});process.exitCode=1;}
 finally{await writeFile(`reports/qa-2026-11-30/${process.argv.includes('--reports')?'reporte-browser':'browser-verificado'}.json`,JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));await page.setViewportSize({width:1280,height:800});await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
