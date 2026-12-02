import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { useModalDialog } from '../../components/ui/useModalDialog';

function Dialog({close,nested=false}:{close:()=>void;nested?:boolean}) {
 const [child,setChild]=useState(false);
 const [value,setValue]=useState('');
 const ref=useModalDialog(true,close,{lockScroll:true});
 return createPortal(<div ref={ref} role="dialog" aria-label={nested?'Secundario':'Principal'} tabIndex={-1}>
   <label>Nombre<input value={value} onChange={e=>setValue(e.target.value)} /></label>
   {!nested&&<button onClick={()=>setChild(true)}>Abrir segundo</button>}
   <button onClick={close}>Cerrar</button>
   {child&&<Dialog nested close={()=>setChild(false)}/>}
 </div>,document.body);
}
function App(){const [open,setOpen]=useState(false);return <><button id="abrir" onClick={()=>setOpen(true)}>Abrir</button><button id="fondo">Fondo</button>{open&&<Dialog close={()=>setOpen(false)}/>}</>;}
createRoot(document.getElementById('root')!).render(<App/>);
