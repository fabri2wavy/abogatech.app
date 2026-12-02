(async()=>{
const p=globalThis.__qaPages[0];
await p.evaluate(()=>{
 document.title='PRUEBA QA ABOGATECH - INICIA SESIÓN AQUÍ';
 const banner=document.createElement('div');
 banner.textContent='VENTANA DE PRUEBA QA - Inicia sesión aquí para continuar la revisión local';
 banner.style.cssText='position:fixed;top:0;left:0;right:0;z-index:99999;background:#173d62;color:white;padding:14px;text-align:center;font:16px Arial';
 document.body.append(banner);
});
await p.bringToFront();
return {ventanaIdentificada:true};
})()
