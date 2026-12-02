const { createRequire }=require('node:module');
const { createServer }=require('node:http');
const { readFileSync,writeFileSync }=require('node:fs');
const assert=require('node:assert/strict');
const { build }=require('esbuild');
const runtime=createRequire('C:/Users/Fabricio/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/package.json');
const { chromium }=runtime('playwright');
(async()=>{
 await build({entryPoints:['tests/browser/modal-harness.tsx'],bundle:true,outfile:'reports/qa-2026-11-30/modal.js',platform:'browser',jsx:'automatic'});
 const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':'text/html');res.end(req.url==='/app.js'?readFileSync('reports/qa-2026-11-30/modal.js'):'<!doctype html><html lang="es"><body><div id="root"></div><script src="/app.js"></script></body></html>');});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try {
  const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByRole('button',{name:'Abrir',exact:true}).click();
  await page.getByLabel('Nombre').fill('Prueba');
  assert.equal(await page.getByLabel('Nombre').inputValue(),'Prueba');
  assert.equal(await page.locator('#root').evaluate(el=>el.inert),true);
  await page.getByLabel('Nombre').focus();await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Cerrar');
  await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.tagName),'INPUT');
  await page.getByRole('button',{name:'Abrir segundo'}).click();
  await page.getByRole('dialog',{name:'Secundario'}).waitFor();await page.waitForTimeout(40);
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog').count(),1);
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Abrir segundo');
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog').count(),0);
  assert.equal(await page.locator('#root').evaluate(el=>el.inert),false);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'abrir');
  assert.equal(await page.evaluate(()=>document.body.style.overflow),'');
  const result={focusTrap:true,backgroundInert:true,nestedEscape:true,restoreFocus:true,typingPreserved:true,scrollRestored:true};
  writeFileSync('reports/qa-2026-11-30/modal-browser.json',JSON.stringify(result,null,2));console.log(result);
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
