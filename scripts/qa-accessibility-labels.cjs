const ts = require('typescript');
const fs = require('node:fs');
const paths = process.argv.length > 2 ? process.argv.slice(2) : ['app/dashboard/casos/[id]/ModalEditarExpediente.tsx', 'app/dashboard/casos/[id]/CrearInformeModal.tsx', 'app/dashboard/perfil/page.tsx', 'components/plantillas/PlantillaModal.tsx'];
for (const path of paths) {
 const text=fs.readFileSync(path,'utf8');
 const file=ts.createSourceFile(path,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const edits=[]; let counter=0;
 function visit(node) {
  if (ts.isJsxElement(node) && node.openingElement.tagName.getText(file)==='label' && !node.openingElement.attributes.properties.some(p=>p.name?.getText(file)==='htmlFor')) {
   const siblings=node.parent.children;
   if(siblings) {
    const next=siblings.slice(siblings.indexOf(node)+1).find(n=>!ts.isJsxText(n)&&!ts.isJsxExpression(n));
    let field;
    function find(n) { if(!n||field)return; if(ts.isJsxSelfClosingElement(n)||ts.isJsxOpeningElement(n)) { if(['input','textarea','select'].includes(n.tagName.getText(file)))field=n; } if(!field)ts.forEachChild(n,find); }
    if(next)find(next);
    if(field) {
     const attr=field.attributes.properties.find(p=>p.name?.getText(file)==='id');
     const id=attr?.initializer?.getText(file)??JSON.stringify(`qa-${path.split('/').at(-1).replace('.tsx','').toLowerCase()}-${++counter}`);
     edits.push([node.openingElement.tagName.end,` htmlFor=${id}`]);
     if(!attr)edits.push([field.tagName.end,` id=${id}`]);
    }
   }
  }
  ts.forEachChild(node,visit);
 }
 visit(file); let output=text;
 for(const [pos,insert]of edits.sort((a,b)=>b[0]-a[0]))output=output.slice(0,pos)+insert+output.slice(pos);
 fs.writeFileSync(path,output); console.log(path,edits.length,'atributos');
}
