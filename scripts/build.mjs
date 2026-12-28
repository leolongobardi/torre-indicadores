import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=p=>readFile(resolve(root,p),'utf8');
const values={'/*PROD*/':'produtividade.js','/*ACCESS*/':'acesso.js','/*STYLE*/':'estilo.css','/*SCRIPT*/':'painel.js','/*TEMPO*/':'tempo-ciclo.js','/*ZIP*/':'vendor/jszip.min.js','/*IMPORT*/':'importacao.js','/*STORAGE*/':'bases.js','/*MANAGER*/':'gerenciar.js','/*EXPORT*/':'exportacao.js'};
let html=await read('pagina.html');
for(const [slot,path] of Object.entries(values)){
 const source=await read(path);
 html=html.replace(slot,()=>source.replace(/<\/script/gi,'<\\/script'));
}
const offline=process.argv.includes('--offline');
const output=resolve(root,offline?'offline/Torre_Indicadores.html':'dist/index.html');
await mkdir(dirname(output),{recursive:true});
if(!offline)await writeFile(resolve(root,'dist/_headers'),"/*\n  X-Frame-Options: DENY\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  Content-Security-Policy: frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'\n");
const seed=offline?'<script id="seed-bases" type="application/json">'+(await read('seed/bases.json')).replace(/</g,'\\u003c')+'</script>':'';
await writeFile(output,html.replace('<!--SEED-->',()=>seed));
console.log(output);

await copyFile(resolve(root,'docs/Guia_Tempo_de_Ciclo.pdf'),resolve(dirname(output),'Guia_Tempo_de_Ciclo.pdf'));
await copyFile(resolve(root,'docs/Guia_T2.pdf'),resolve(dirname(output),'Guia_T2.pdf'));
await copyFile(resolve(root,'docs/T2_OLD_NEW.pdf'),resolve(dirname(output),'T2_OLD_NEW.pdf'));
