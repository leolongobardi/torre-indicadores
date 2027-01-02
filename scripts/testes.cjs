const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const { DatabaseSync }=require('node:sqlite');
const {gunzipSync,gzipSync}=require('node:zlib');
const vm=require('node:vm');
const path=require('node:path');
global.JSZip=require('../vendor/jszip.min.js');
const Fonte=require('../importacao.js');
const TempoCiclo=require('../tempo-ciclo.js');
const {seedSql,read}=require('./seed-sql.cjs');
const root=path.resolve(__dirname,'..');
const seeds=fs.existsSync(path.join(root,'seed/bases.json'))?read():[];
const sources=seeds.map(({content,...s})=>({...s,rows:JSON.parse(gunzipSync(Buffer.from(content,'base64')))}));
const context=(source)=>({
 window:{torreData:Fonte.consolidate(source),addEventListener(){},scrollTo(){}},
 document:{querySelectorAll(){return [];},getElementById(id){return id==='main'?this.main:{setAttribute(){},removeAttribute(){},toggleAttribute(){}};},main:{innerHTML:'',addEventListener(){},querySelectorAll(){return [];}}},
 location:{hash:'#postos'}, requestAnimationFrame(){},Intl,AbortController,assert,
 Fonte,TempoCiclo,Repositorio:{sources:source},Gerencia:{html(kind){return 'Gerenciar '+kind;}},console
});

test('As bases iniciais preservam os indicadores e a exclusão muda só o painel correspondente',{skip:!seeds.length},()=>{
 const all=Fonte.consolidate(sources);
 assert.equal(all.fuel.day[0][0],'2026-07-01');
 assert.equal(all.fuel.day.at(-1)[0],'2026-10-31');
 assert.equal(all.fuel.movements.filter(r=>r[8]).length,16588);
 assert.equal(all.fuel.movements.filter(r=>r[9]).length,11562);
 assert.equal(all.cycle.trips.length,19521);
 assert.equal(all.cycle.trips.filter(r=>r[9]===15).length,9176);
 assert.equal(all.cycle.audit.invalidMinutes,107);
 const removed=Fonte.consolidate(sources.filter(s=>s.name!=='Resumo (8).xlsx'));
 assert.equal(removed.fuel.day.at(-1)[0],'2026-09-30');
 assert.deepEqual(removed.cycle,all.cycle);
 const restored=Fonte.consolidate([...sources,sources.find(s=>s.name==='Resumo (8).xlsx')]);
 assert.equal(restored.fuel.movements.length,all.fuel.movements.length);
});

test('Importação XLSX aceita endereços explícitos e cabeçalho correto',async()=>{
 const zip=new JSZip();
 const names=['Data','ID','Transportadora','Nome','Prefixo','Entrada Cerca','Entrada IONICS','Dif Entrada','Saída IONICS','Saída Cerca','Dif Saída','Tempo Cerca'];
 const row=a=>'<row>'+a.map((v,i)=>`<c r="${String.fromCharCode(65+i)}1" t="inlineStr"><is><t>${v}</t></is></c>`).join('')+'</row>';
 const vals=['2026-11-24','1','AFL','Posto Combustível Puma','AFL051','2026-11-24T12:12:00','2026-11-24T12:00:00','','2026-11-24T12:20:00','2026-11-24T12:20:00','','8'];
 zip.file('xl/worksheets/sheet1.xml','<worksheet>'+row(names)+row(vals)+'</worksheet>');
 const file=new File([await zip.generateAsync({type:'uint8array'})],'entrada.xlsx');
 const s=await Fonte.spreadsheet('fuel',file);
 assert.equal(s.count,1);assert.equal(s.start,'2026-11-24');
 assert.equal(Fonte.consolidate([s]).fuel.pump[0][3],8);
 await assert.rejects(()=>Fonte.spreadsheet('cycle',file),/cabeçalhos/);
});

test('Menus de indicadores e importação renderizam com e sem bases',()=>{
 const code=fs.readFileSync(path.join(root,'painel.js'),'utf8');
 for(const src of [sources,[]]){
  const c=vm.createContext(context(src));
  vm.runInContext(code,c);
  for(const [hash,heading] of [['#postos','Postos de combustível'],['#ciclo','Análises Ciclo'],['#postos/importacao','Gerenciar fuel'],['#ciclo/importacao','Gerenciar cycle'],['#tempo/importacao','Gerenciar tempo']]){
   vm.runInContext(`location.hash=${JSON.stringify(hash)};startDashboard();`,c);
   assert(c.document.main.innerHTML.includes(heading),hash);
  }
 }
});

test('D1 importa novos conteúdos com qualquer nome e protege o catálogo',async()=>{
 const sqlite=new DatabaseSync(':memory:');
 const sample=(id,kind)=>({id:id.repeat(64),kind,name:id+'.xlsx',start:'2026-10-01',end:'2026-10-01',imported:'2026-11-26T12:00:00.000Z',count:1,skipped:0,content:gzipSync(JSON.stringify([[id]])).toString('base64')});
 const workerSeeds=seeds.length?seeds:[sample('a','fuel'),sample('b','fuel'),sample('c','cycle')];
 sqlite.exec(fs.readFileSync(path.join(root,'migrations/0001_bases.sql'),'utf8'));
 sqlite.exec(seedSql(workerSeeds));
 class SQL{
  constructor(query,args=[]){this.query=query;this.args=args;}
  bind(...args){return new SQL(this.query,args);}
  async all(){return this.run();}
  async first(){return this.run().results[0]??null;}
  run(){
   const s=sqlite.prepare(this.query);
   if(this.query.startsWith('SELECT')||this.query.includes(' RETURNING '))return {results:s.all(...this.args),meta:{changes:0}};
   return {results:[],meta:s.run(...this.args)};
  }
 }
 const DB={prepare:q=>new SQL(q),async batch(items){
  sqlite.exec('BEGIN');
  try{const out=items.map(x=>x.run());sqlite.exec('COMMIT');return out;}
  catch(e){sqlite.exec('ROLLBACK');throw e;}
 }};
 const worker=(await import('../worker.mjs')).default;
 const raw=(suffix='',opts={})=>worker.fetch(new Request('https://torre.example/api/data'+suffix,opts),{DB});
 assert.equal((await raw()).status,401);
 const post=(action,fields,token='')=>{
  const body=JSON.stringify(fields);
  return raw('/access/'+action,{method:'POST',headers:{Origin:'https://torre.example','Content-Type':'application/json','Content-Length':String(body.length),Cookie:token},body});
 };
 const ticket=res=>res.headers.get('Set-Cookie').split(';')[0];
 const key='f'.repeat(64),email='admin@example.org';
 const invite='c'.repeat(64);
 const hash=require('node:crypto').createHash('sha256').update(invite).digest('hex');
 sqlite.prepare("INSERT INTO portal_users(id,email,name,role,rights,invite,deadline) VALUES('owner',?,'Admin','admin','{}',?,?)").run(email,hash,Date.now()+60000);
 assert.equal((await post('activate',{email,key,code:'wrong'})).status,401);
 const activated=await post('activate',{email,key,code:invite});
 assert.equal(activated.status,200);
 const token=ticket(activated);
 assert.equal((await post('activate',{email,key,code:invite})).status,401);
 const send=(suffix='',opts={})=>raw(suffix,{...opts,headers:{Origin:'https://torre.example',Cookie:token,...opts.headers}});
 const viewer={name:'Leitor',email:'viewer@example.org',role:'viewer',rights:{fuel:['view']}};
 const entry=await post('create',viewer,token);
 assert.equal(entry.status,200);
 const code=(await entry.json()).code;
 const signed=await post('activate',{email:viewer.email,key,code});
 assert.equal(signed.status,200);
 const limited=ticket(signed);
 const read=path=>raw(path,{headers:{Cookie:limited}});
 const subset=await (await read('')).json();
 assert.equal(subset.sources.length,2);
 assert.equal((await read('/'+'c'.repeat(64))).status,403);
 assert.equal((await read('/'+'a'.repeat(64))).status,200);
 assert.equal((await read('/access/users')).status,403);
 assert.equal((await post('create',viewer,limited)).status,403);
 assert.equal((await read('/tempo-config')).status,403);
 assert.equal((await raw('/'+'a'.repeat(64),{method:'DELETE',headers:{Cookie:limited,Origin:'https://torre.example'}})).status,403);
 const account=(await signed.json()).user;
 assert.equal((await post('block',account,token)).status,200);
 assert.equal((await read('')).status,401);
 assert.equal((await post('login',{email:viewer.email,key})).status,401);
 assert.equal((await post('unblock',account,token)).status,409);
 assert.equal((await post('unblock',{...account,revision:account.revision+1},token)).status,200);
 assert.equal((await post('login',{email:viewer.email,key})).status,200);
 assert.equal((await post('delete',{id:'owner',revision:1},token)).status,403);
 const catalog=await (await send()).json();
 assert.equal(catalog.sources.length,3);
 const seed=catalog.sources[0];
 const stored=await (await send('/'+seed.id)).json();
 assert.equal(stored.content,workerSeeds[0].content);
 const mutate=(method,id,body)=>send('/'+id,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await raw('/'+seed.id,{method:'DELETE',headers:{Cookie:token}})).status,403);
 const visibility=(suffix,method,revision)=>send('/'+seed.id+suffix,{method,headers:{Origin:'https://torre.example','Content-Type':'application/json'},body:JSON.stringify({revision})});
 assert.equal((await visibility('','DELETE',1)).status,200);
 const archived=await (await send()).json();
 assert.equal(archived.sources.length,2);
 assert.equal(archived.archived[0].id,seed.id);
 assert.equal((await visibility('/restaurar','POST',1)).status,409);
 assert.equal((await visibility('/restaurar','POST',2)).status,200);
 assert.equal((await (await send()).json()).sources.length,3);
 for(const [kind,row] of [
  ['status-carga',['2026-12-01','G01','Aberto','2026-12-01T23:50:00','2026-12-02T00:50:00']],
  ['fuel',['2026-12-01','id',0,'T','P',1,'2026-12-01T01:30:00',null,null,null,9]],
  ['cycle',['2026-12-01','viagem','B','M',null,null,'P','Modal',10,1,'Carga',null,null,10,null]],
  ['tempo',['2026-12-01','klaze','max','2026-12-01T12:00:00',...Array(32).fill(null)]],
  ['tempo',['2026-12-01','klaze','max','2026-12-01T12:00:00',...Array(32).fill(null),'CF01']],
  ['tempo',['2026-12-01','viagem','G','P',2,'Carregamento',null,null,10,20,40,0,30,'Não','Com ID','Sem Fila Crítica']],
  ['realizado',['2026-12-01',null,'T1','B1',38.51,'D1']],
  ['realizado',['2026-12-01','r2','T2','B2',35,'D1','G1']],
  ['realizado',['2026-12-01','r3','T2','B2',35,'D1','G1','M1','P1','2026-12-01T12:30:00']],
  ['realizado',['2026-12-01','r4','T2','B2',35,'D1','G1','M1','P1','2026-12-01T12:30:00','EUC']]
 ]){
  const source=await Fonte.make(kind,'Arquivo novo dezembro.xlsm',[row]);
  const content=gzipSync(JSON.stringify(source.rows)).toString('base64');
  const revision=(await (await send()).json()).revision;
  assert.equal((await mutate('PUT',source.id,{revision,source,content})).status,201);
  assert.equal((await (await send()).json()).sources.find(s=>s.id===source.id).kind,kind);
  assert.equal((await mutate('PUT',source.id,{revision,source,content})).status,409);
  assert.equal((await mutate('PUT',source.id,{revision:revision+1,source:{...source,name:'Outro nome.xlsx'},content})).status,409);
 }
 // Exercita o contrato completo entre o Excel, o Worker e a leitura do D1.
 {
  const {fields,row,r,alt}=destinationFixture();
  const zip=new JSZip();
  zip.file('xl/worksheets/sheet1.xml','<worksheet>'+row([...fields,'destino_klaze','destino_realizado'])+
   row([...r,'K1','R1'])+row([...alt,'K2',' '])+row(['c',...r.slice(1),'',''])+'</worksheet>');
  const file=new File([await zip.generateAsync({type:'uint8array'})],'Novo extrato (1).xlsx');
  const source=await Fonte.spreadsheet('tempo',file);
  const revision=(await (await send()).json()).revision;
  const upload=({rows,...meta})=>mutate('PUT',meta.id,{revision,source:meta,content:gzipSync(JSON.stringify(rows)).toString('base64')});
  const conflict=source.rows[0].slice();
  conflict[37]='K1';
  assert.equal((await upload(await Fonte.make('tempo',file.name,[conflict]))).status,400);
  assert.equal((await upload(source)).status,201);
  const saved=await (await send('/'+source.id)).json();
  const rows=JSON.parse(gunzipSync(Buffer.from(saved.content,'base64')));
  assert.deepEqual(rows,source.rows);
  assert.deepEqual(rows.map(r=>r[37]),['R1','K2',null]);
 }
 {
  const {fields,row,r,alt}=destinationFixture();
  const zip=new JSZip();
  zip.file('xl/worksheets/sheet1.xml','<worksheet>'+row([...fields,'destino_klaze','destino_realizado','T1 programado (km)','T1 realizado (km)','T3 programado (km)','T3 realizado (km)'])+
   row([...r,'K1','R1',100,110,50,45])+row([...alt,'R1','',100,90,50,''])+'</worksheet>');
  const source=await Fonte.spreadsheet('tempo',new File([await zip.generateAsync({type:'uint8array'})],'Trechos.xlsx'));
  const {rows,...meta}=source;
  assert.deepEqual(rows.map(r=>r.slice(44)),[[100,110,50,45],[100,90,50,null]]);
  const revision=(await (await send()).json()).revision;
  assert.equal((await mutate('PUT',source.id,{revision,source:meta,content:gzipSync(JSON.stringify(rows)).toString('base64')})).status,201);
  const saved=await (await send('/'+source.id)).json();
  assert.deepEqual(JSON.parse(gunzipSync(Buffer.from(saved.content,'base64'))),rows);
 }
 const grid=[TempoCiclo.limits,[['MA1','Campo','Curta']]];
 const write=(revision=0)=>{const body=JSON.stringify({revision,grid});return send('/tempo-config',{method:'PUT',body,headers:{Origin:'https://torre.example','Content-Type':'application/json','Content-Length':String(body.length)}});};
 assert.equal((await write()).status,200);
 assert.equal((await write()).status,409);
 assert.deepEqual(await (await send('/tempo-config')).json(),{revision:1,grid});
 grid.push([241,15]);
 assert.equal((await write(1)).status,400);
 grid[2]=[20,215];
 assert.equal((await write(1)).status,200);
 assert.deepEqual(await (await send('/tempo-config')).json(),{revision:2,grid});
 grid.push([['MA23','Pátio de Castro'],['ZZ1','Teste']]);
 assert.equal((await write(2)).status,200);
 assert.deepEqual(await (await send('/tempo-config')).json(),{revision:3,grid});
 grid[3].push(['ma23','Duplicado']);
 assert.equal((await write(3)).status,400);
 grid[3].pop();
 grid[3][0].push(10,90);
 grid.push([['Fila','Trabalhando']]);
 assert.equal((await write(3)).status,200);
 assert.deepEqual(await (await send('/tempo-config')).json(),{revision:4,grid});
 for(const pair of [[95,90],[-1,5],[10,null],['10',30],[1]]){
  grid[3][0]=['MA23','Castro',...pair];
  assert.equal((await write(4)).status,400);
 }
 sqlite.close();
});

test('Descarga distingue excesso positivo do saldo e usa dias sem chegadas',()=>{
 const c=vm.createContext(context([]));
 const trip=(date,t)=>[date,'id'+t,'modal','meso','bloco','grua','','',0,8,null,null,null,t,null,null,null,null,null,null,null,null,'A',date+'T07:00:00'];
 c.window.torreData.cycle.trips=[trip('2026-11-01',30),trip('2026-11-01',120),trip('2026-11-03',60)];
 c.location.hash='#ciclo/descarga';
 vm.runInContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
 const html=c.document.main.innerHTML;
 assert.match(html,/A · 0,5 h em 3 registros/);
 assert.match(html,/Horas perdidas<\/span><strong>1,0 h/);
 assert.match(html,/01\/11 · 2 registros às 07h/);
 assert.match(html,/Chegadas por hora e destino/);
 assert.doesNotMatch(html,/Desempenho por modal/);
});

test('Cercas respeitam prefixo, limites da etapa 4, lacunas e simultaneidade',()=>{
 const t=m=>'2026-11-13T12:'+String(m).padStart(2,'0')+':00';
 const rows=[[0,'JSL255','A',t(0),t(30)],[0,'JSL255','A',t(0),t(30)],[0,'JSL255','B',t(20),t(50)],[0,'XYZ','C',t(0),t(40)]];
 const trip=[];trip[13]=30;trip[24]=[['jsl-255',t(10),t(25)],['JSL255',t(35),t(50)]];
 const result=Fonte.fenceBreakdown([trip],Fonte.fenceIndex([{rows}]));
 assert.equal(result.matched,1);assert.equal(result.minutes,30);
 assert.deepEqual([...result.totals],[['A',10],['A + B',5],['B',15]]);
});

test('Análises de carregamento conserva zeros, ignora ausências por etapa e simula o corte por AE',()=>{
 const c=context([]);c.location.hash='#analises/carregamento';
 const row=(id,q,load,tie,total)=>['2026-10-01',id,'2026-10-01T12:00:00',q,load,tie,total,'G1'];
 c.Repositorio={sources:[{kind:'loading',rows:[row('A',0,20,10,30),row('B',100,null,30,130)]}]};
 vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
 assert.match(c.document.main.innerHTML,/Tempo de campo<\/span><strong>90,00 min/);
 assert.match(c.document.main.innerHTML,/Média após expurgo<\/span><strong>30,00 min/);
});

test('Tempo de Ciclo aplica filtros do MAX antes da soma e distingue as duas médias',()=>{
 const row=(id,step,op,min,flag='Não',queue='Sem Fila Crítica')=>
  ['2026-11-01',id,'G1','T-001',step,op,null,null,min,20,100,10,30,flag,id?'Com ID':'Sem ID',queue];
 const rows=[
  row('a',1,'Vazio',10),row('a',2,'Fila',10,'Sim','Com Fila Crítica'),
  row('a',2,'Carregamento',20),row('a',3,'Carregado',30),row('a',4,'Fábrica',10),
  row('b',1,'Vazio',10),row('b',2,'Carregamento',40),row('b',3,'Carregado',30),row('b',4,'Fábrica',10),
  row(null,2,'Amarração',50),row('c',2,'Fila',100)
 ];
 const resolve=p=>p==='T-001'?'Operador A':'Sem vínculo';
 const all=TempoCiclo.trips(rows,{operator:'Operador A'},resolve);
 const steps=[1,2,3,4];
 assert.equal(TempoCiclo.summarize(all,steps,'trip').steps[1],35);
 assert.equal(TempoCiclo.summarize(all,steps,'process').steps[1],40);
 assert.equal(TempoCiclo.summarize(all,[2],'trip').selectedIds,3);
 assert.equal(TempoCiclo.summarize(all,[1],'trip').selectedIds,2);
 assert.equal(TempoCiclo.summarize(all,[],'process').noId,1);
 assert.equal(TempoCiclo.trips(rows,{queue:'Com Fila Crítica'},resolve)[0].time[1],10);
 assert.equal(TempoCiclo.trips(rows,{outlier:'Não'},resolve)[0].time[1],20);
 assert.equal(TempoCiclo.trips(rows,{id:'Sem ID'},resolve).length,1);
 assert.equal(TempoCiclo.trips(rows,{operator:'Outro'},resolve).length,0);
 const c=context([{kind:'tempo',id:'max',rows}]);
 const script=fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()';
 for(const [hash,expected] of [['#tempo/diario','Tempo e distância por dia'],['#tempo/viagem','Tempo médio T1']]){
  c.location.hash=hash;
  vm.runInNewContext(script,{...c});
  assert.match(c.document.main.innerHTML,new RegExp(expected));
  assert.match(c.document.main.innerHTML,/Filtro Fila Crítica/);
  assert.match(c.document.main.innerHTML,/Soma das médias por processo/);
 }
});

test('Aderência classifica IDs repetidos, erros e viagens sem envio',()=>{
 const {daily,reasons}=TempoCiclo.integration([['2026-12-01','A'],['2026-12-02','a'],['2026-12-02','b'],['2026-12-02','c']],
  [[null,'a','nao','Timeout'],[null,'A','sim',null],[null,'b','nao','Campo obrigatório']]);
 assert.deepEqual(daily,[['2026-12-01',[1,0,0]],['2026-12-02',[0,1,1]]]);
 assert.deepEqual(reasons,[['Dados inválidos ou obrigatórios',1],['Não enviado para MAX',1]]);
});

test('Completude cruza só IDs integrados, reúne etapas entre dias e aparece só em Qualidade',()=>{
 const first='2026-12-01', second='2026-12-02';
 const klaze=[[first,'A'],[second,'a'],[second,'b'],[second,'c'],[second,'d'],[second,'e']];
 const max=[[null,'a','sim'],[null,'b','sim'],[null,'c','nao'],[null,'e','sim']];
 const rows=[1,2,2,3,4].map(step=>[second,' a ',null,null,step]);
 rows.push([second,'b',null,null,3],[second,'b',null,null,5],[second,'c',null,null,1]);
 const report=TempoCiclo.integration(klaze,max);
 const {byId,...coverage}=TempoCiclo.cycleCoverage(report.integrated,rows);
 assert.deepEqual([...byId.get('a')],[1,2,3,4]);
 assert.deepEqual(coverage,{
  daily:[{period:first,total:1,complete:1,coverage:[1,1,1,1]},{period:second,total:2,complete:0,coverage:[0,0,1,0]}],
  monthly:[{period:'2026-12',total:3,complete:1,coverage:[1,1,2,1]}]
 });
 const testCatalog=[{kind:'klaze-integracao',rows:klaze},{kind:'max-integracao',rows:max}];
 const source=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('adherenceCatalog=[]','adherenceCatalog=testCatalog');
 const sources=[{kind:'tempo',id:'ciclo',rows}];
 for(const route of ['aderencia','aderenciaDia','qualidade']){
  const c=context(sources);
  c.testCatalog=testCatalog;
  c.location.hash='#tempo/'+route;
  vm.runInNewContext(source+';startDashboard()',c);
  const html=c.document.main.innerHTML;
  if(route==='qualidade'){
   assert.doesNotMatch(html,/Motivos da não integração/);
   assert.match(html,/Completude no recorte<\/span><strong>33,3%/);
   assert.match(html,/T3 · 2 de 3 viagens integradas · 66,7%/);
  }else assert.doesNotMatch(html,/Completude das viagens integradas/);
 }
});

test('Por Caminhão recorta na meia-noite e une registros sobrepostos do mesmo prefixo',()=>{
 const r=(prefix,start,end)=>['2026-12-01',null,null,prefix,1,'Vazio',start,end];
 const rows=[
  r('ABC-1','2026-11-30T22:00:00','2026-12-01T05:00:00'),
  r('ABC1','2026-12-01T04:00:00','2026-12-01T08:00:00'),
  r('ABC-1','2026-12-01T10:00:00','2026-12-01T11:00:00'),
  r('ABC-1','2026-12-01T23:00:00','2026-12-02T02:00:00'),
  r('ABC-1','2026-12-01T12:00:00',null),
  r('DEF-2',null,null),
  r('GHI-3','2026-12-02T00:00:00','2026-12-02T01:00:00')
 ];
 const trucks=TempoCiclo.truckDay(rows,'2026-12-01',p=>p.replaceAll('-',''));
 assert.deepEqual(trucks,[
  {prefix:'ABC-1',service:600,without:840,invalid:1},
  {prefix:'DEF-2',service:null,without:null,invalid:1}
 ]);
 const c=context([{id:'max',kind:'tempo',rows}]);
 c.location.hash='#tempo/caminhao';
 vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
 assert.match(c.document.main.innerHTML,/type="date" required data-change="truck-date"/);
 assert.match(c.document.main.innerHTML,/Sem serviço registrado/);
});


test('Peso Desvio separa o impacto do período da meta diária por talhão',()=>{
 const rows=[
  ['2026-12-08','r1','T1','B1',40,'D1'],['2026-12-08','r2','T1','B1',30,'D1'],
  ['2026-12-09','r3','T1','B1',37,'D1'],['2026-12-09','r4',null,'B1',36,'D1','G2'],
  ['2026-12-09','r5','T2','B2',38,'D1','G3'],
  ['2026-12-09','r6','T2','B2',30,'D1','G3','M1','P1','2026-12-09T13:30:00'],
  ['2026-12-09','r7','T3','B1',35,'D1','G4'],['2026-12-09','r8','T3','B1',37,'D1','G4']
 ];
 const entity={id:'pesos',kind:'realizado',rows};
 const reimport={id:'novo',kind:'realizado',rows:[['2026-12-08','r2','T1','B1',30,'D1','G1']]};
 const source=fs.readFileSync(path.join(root,'painel.js'),'utf8')
  .replace("const weightFilters={dia:'',inicio:'',fim:''};","const weightFilters={dia:'2026-12-09',inicio:'2026-12-07',fim:'2026-12-09'};");
 for(const [route,impact] of [['peso','23,00'],['diario','7,0']]){
  const c=context([entity,reimport]);
  c.location.hash='#realizado/'+route;
  vm.runInNewContext(source+';startDashboard()',c);
  const html=c.document.main.innerHTML;
  assert.ok(html.includes('Impacto total · '+impact+' t'));
  assert.match(html,/Faixas de peso das cargas/);
  assert.match(html,/Regras de cálculo[\s\S]*Gerenciar realizado/);
  assert.doesNotMatch(html,/Dispersão de peso|Faixas abaixo do melhor peso/);
  if(route==='peso'){
   assert.match(html,/data-change="peso-inicio".*data-change="peso-fim"/);
   assert.match(html,/Grua: <strong>G1 · 8,00 t/);
  }else{
   assert.match(html,/Peso Desvio Diário/);
   assert.match(html,/data-change="peso-dia"/);
   assert.doesNotMatch(html,/data-change="peso-inicio"/);
   assert.match(html,/Grua · <strong>G3 \(B2\) · 7,0 t/);
   assert.match(html,/Bloco · <strong>B2 \(M1\) · 7,0 t/);
   assert.match(html,/Talhão · <strong>T2 \(B2\) · 7,0 t/);
   assert.match(html,/09\/12 13:30<\/td><td>G3<\/td><td>B2<\/td><td>P1/);
   assert.match(html,/Até 10 talhões de maior impacto/);
   assert.match(html,/Até 40 talhões/);
   assert.doesNotMatch(html,/data-change="peso-talhao"/);
   assert.ok(html.indexOf('Mesmo talhão, gruas diferentes')<html.indexOf('Maiores desvios padrão por local'));
   assert.match(html,/Abaixo potencial<\/td><td>1<\/td><td>16,7%/);
   assert.match(html,/Faixas de peso por empresa[\s\S]*100,0%/);
   assert.match(html,/Impacto abaixo do peso por empresa/);
   assert.match(html,/Soma somente as cargas com impacto individual superior a 1 t/);
   assert.match(html,/Média 7 dias · 2,0/);
   assert.match(html,/value="patio">Pátio/);
   assert.match(html,/rotate\(-90\)/);
   assert.doesNotMatch(html,/Dia anterior · 08\/12/);
   const scatter=html.slice(html.indexOf('Dispersão do peso por talhão e grua'),html.indexOf('Regras de cálculo'));
   assert.match(scatter,/Abaixo.*Ok.*Acima/);
   assert.doesNotMatch(scatter,/>G3<\/span>/);
   assert.doesNotMatch(html,/Blocos sem talhão/);
  }
 }
});

test('Exportação XLSX preserva tipos, IDs e texto sem fórmulas',async()=>{
 const {workbook}=require('../exportacao.js');
 const name='Viagens | análise: mensal / diária';
 const buffer=await workbook([
  {title:name,headers:['ID','Tempo min','Considerado','Texto'],rows:[['000071',62.125,true,'=Teste<&']]},
  {title:name,headers:['Campo','Valor'],rows:[['Ausente',null]]}
 ],JSZip);
 const zip=await JSZip.loadAsync(buffer);
 const data=await zip.file('xl/worksheets/sheet1.xml').async('string');
 const manifest=await zip.file('xl/workbook.xml').async('string');
 assert.match(data,/<v>62\.125<\/v>/);
 assert.match(data,/<c r="C2" t="b"><v>1<\/v>/);
 assert.match(data,/000071/);
 assert.match(data,/=Teste&lt;&amp;/);
 assert.doesNotMatch(data,/<f>/);
 const names=[...manifest.matchAll(/<sheet name="([^"]+)"/g)].map(r=>r[1]);
 assert.equal(new Set(names).size,2);
 assert.ok(names.every(x=>x.length<=31));
});

test('Aderência Diário dá prioridade a rota.areaDestino, separa pátio e agrupa em seis horas',async()=>{
 const csv='timestamp;dispatchId;responseData.success;responseData.message;message\n'+
  '2026-12-09T10:00:00;rota;Sim;OK;rota.areaDestino obrigatório\n2026-12-09T11:00:00;rota;Sim;OK;\n2026-12-09;ok;Sim;rota.areaDestino;OK';
 const log=await Fonte.spreadsheet('max-integracao',new File([csv],'max.csv'));
 assert.equal(log.rows[0][6],'rota.areaDestino obrigatório');
 const legacy=await Fonte.make('max-integracao','Antigo.csv',log.rows.map(r=>r.slice(0,6)));
 assert.equal(log.id,legacy.id);
 const day='2026-12-09';
 const trip=(id,plot,crane,time)=>[day,id,plot,null,crane,null,null,null,time&&day+'T'+time+':00'];
 const rows=[trip('rota','T01','MQG1','05:59'),trip('ok','T01','MA24','06:00'),
  trip('p','T02',' ma24 ','12:30'),trip('c','T02','MQG1','23:59'),trip('s',null,null,null)];
 const daily=TempoCiclo.integration(rows,log.rows,null,true);
 assert.deepEqual(daily.daily,[[day,[1,1,2,1]]]);
 assert.deepEqual(daily.byTalhao,[['T01',1]]);
 assert.deepEqual(daily.hourly,[
  [day+'T00',[0,1,0,0]],[day+'T06',[1,0,0,0]],[day+'T12',[0,0,0,1]],[day+'T18',[0,0,1,0]],[day+'Tsem hora',[0,0,1,0]]
 ]);
 assert.deepEqual(TempoCiclo.integration(rows,log.rows).daily,[[day,[2,0,3]]]);
 const c=context([]);
 c.location.hash='#tempo/aderenciaDia';
 c.testCatalog=[{kind:'klaze-integracao',rows},log];
 const source=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('adherenceCatalog=[]','adherenceCatalog=testCatalog');
 vm.runInNewContext(source+';startDashboard()',c);
 const html=c.document.main.innerHTML;
 assert.match(html,/Viagens não enviadas - Pátio/);
 assert.match(html,/00h–06h/);
 assert.match(html,/18h–24h/);
 assert.match(html,/Não enviado para MAX<\/h2>[\s\S]*?<th scope="col">Talhão<\/th>/);
 assert.doesNotMatch(html,/Detalhamento de dados inválidos ou obrigatórios|Demais rotas/);
});

test('Klaze e Maxtrack · limites inclusivos, médias por ID e dia, cobertura e integração sem log',()=>{
 const make=(id,d,crit,queue,load,tie)=>{
  const r=Array(36).fill(null);
  Object.assign(r,{0:d,1:id,2:id+'M',3:d+'T00:00:00',4:'MTE01',5:'P',13:20,16:crit,19:queue,22:load,25:tie,28:15,31:30,33:90,35:100});
  return r;
 };
 const day='2026-12-01';
 const rows=[make('a',day,120,100,10,4),make('b',day,121,101,50,40),make('c','2026-12-02',5,null,10,5)];
 const calc=(filters,method='model2')=>TempoCiclo.summarize(TempoCiclo.trips(TempoCiclo.expand(rows,TempoCiclo.limits,new Map(),filters),{},()=>''),[],method);
 const base={critical:'off',trim:'on'};
 assert.equal(calc(base).steps[1],((110+90)/2+15)/2);
 assert.equal(calc({...base,critical:'on'}).steps[1],((230+90)/2+20)/2);
 assert.equal(calc(base,'trip').steps[1],(110+90+15)/3);
 assert.equal(calc(base).kmDelta,10);
 assert.equal(calc(base).complete,3);
 assert.equal(calc({...base,trim:'off'}).steps[1],((114+191)/2+15)/2);
 const report=TempoCiclo.integration([[day,'a',,,,,,,null,'Campo','Longa','other'],[day,'b',,,,,,,null,'Campo','Longa',null]],[[day,'b','true']]);
 assert.deepEqual(report.integrated,[[day,'a']]);
 assert.deepEqual(report.daily,[[day,[1,1,0]]]);
 assert.deepEqual(TempoCiclo.classify([,,,, 'MA02'],new Map()),['Pátio','Longa']);
 assert.deepEqual(TempoCiclo.classify(rows[0],new Map([['MTE01',['Pátio','Curta']]])),['Pátio','Curta']);
});

test('Carregamento Diário separa contratações, integração e validade e prioriza Grua Klabin',()=>{
 const make=(id,linked,minutes)=>{
  const r=Array(37).fill(null);
  Object.assign(r,{0:'2026-12-15',1:id,2:linked?id:null,3:'2026-12-15T01:00:00',4:'MA10',34:'GR99',36:'CF01'});
  if(minutes!=null)Object.assign(r,{20:'2026-12-15T05:00:00',21:'2026-12-15T05:20:00',22:minutes});
  return r;
 };
 const rows=[make('a',true,20),make('b',true,55),make('c',true,null),make('d',false,null)];
 rows[1][36]=null;
 assert.equal(TempoCiclo.craneFor(rows[1]),'MA10');
 assert.equal(TempoCiclo.expand(rows,TempoCiclo.limits,new Map())[0][2],'CF01');
 const page=(list)=>{
  const c=context([{kind:'tempo',rows:list}]);
  c.location.hash='#tempo/carga';
  let change;
  c.document.main.addEventListener=(event,fn)=>{if(event==='change')change=fn;};
  vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
  change({target:{hasAttribute:()=>false,dataset:{change:'date-model'},value:'allocation'}});
  return c.document.main.innerHTML;
 };
 const html=page(rows);
 assert.match(html,/Nº de registros<\/span><strong>4<\/strong>/);
 assert.match(html,/integrados<\/span><strong>3<\/strong><small>Aderência da integração · 75%/);
 assert.match(html,/excluídos<\/span><strong>2<\/strong>/);
 assert.match(html,/válidos<\/span><strong>1<\/strong><small>Aderência total · 25%/);
 assert.match(page([rows[3]]),/integrados<\/span><strong>0<\/strong>/);
 assert.match(html,/CF01/);
});

test('Carregamento Diário consolida a chegada por grua e preserva retornos do caminhão',()=>{
 const make=(id,programada,bloco,hora,minutos)=>{
  const row=Array(37).fill(null);
  Object.assign(row,{0:'2026-12-02',1:id,2:id,3:'2026-12-02T09:00:00',4:programada,5:'ABC01',6:'ABC01',
   7:bloco,8:'Região Leste',17:'2026-12-02T'+hora,19:minutos,36:'GR01'});
  return row;
 };
 const rows=[make('a','GR08','B08','10:00:00',80),make('b','GR01','B01','10:00:00',80),
  make('c','GR08','B08','15:00:00',10)];
 for(const data of [rows,rows.slice().reverse()]){
  const c=context([{kind:'tempo',rows:data}]);c.location.hash='#tempo/carga';
  const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',"window.abrir=()=>{selectedCrane='GR01';return agenda(tempoAgenda.rows,tempoAgenda.day,true)};const loadOptions=");
  vm.runInNewContext(src+';startDashboard()',c);
  const page=c.document.main.innerHTML, modal=c.window.abrir();
  assert.match(page,/registros válidos<\/span><strong>2</);
  assert.match(page,/1 chegada duplicada/);
  assert.match(page.split("Top 5 ofensores por mesorregião")[0],/Top 5 ofensores por grua[\s\S]*GR01[\s\S]*0,2 h perdidas/);
  assert.match(page,/Top 5 ofensores por mesorregião[\s\S]*Região Leste[\s\S]*0,2 h perdidas/);
  assert.match(modal,/Bloco B01/);
  assert.doesNotMatch(modal,/B08/);
  assert.equal((modal.match(/>10:00:00</g)||[]).length,1);
  assert.equal((modal.match(/class="agenda-track"/g)||[]).length,2);
 }
});

test('Top 5 por grua usa o bloco mais frequente das viagens mesmo com troca de grua',()=>{
 const blocks=['A','B','C','D',' a ',null];
 const rows=blocks.map((block,i)=>{
  const row=Array(37).fill(null);
  Object.assign(row,{0:'2026-12-02',1:'V'+i,2:'M'+i,3:'2026-12-02T09:00:00',4:'OUTRA',5:'ABC01',6:'ABC01',
   7:block,8:'Região Leste',17:'2026-12-02T'+(10+i)+':00:00',19:80,36:'CF0008'});
  return row;
 });
 const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/carga';
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',"window.block=offenderBlock;const loadOptions=");
 vm.runInNewContext(src+';startDashboard()',c);
 const chart=c.document.main.innerHTML.split('Top 5 ofensores por grua')[1].split('Top 5 ofensores por mesorregião')[0];
 assert.ok(chart.includes('CF0008</strong><small> · Bloco A (predominante)'));
 const label=(...values)=>c.window.block(values.map(b=>({4:b})));
 assert.equal(label('B','A'),'Blocos A, B (empate)');
 assert.equal(label('Sem bloco','B',null),'Bloco B');
 assert.equal(label('—',null),'Bloco não informado');
});

test('Modelo de Data aplica o fim do pátio sem alterar a alocação e sem inferir integração',()=>{
 const make=(id,end)=>{
  const r=Array(37).fill(null);
  Object.assign(r,{0:'2026-12-31',1:id,2:'max'+id,3:'2026-12-31T21:00:00',4:'CF01',5:id,
    20:'2026-12-31T23:00:00',21:'2026-12-31T23:20:00',22:20,29:'2026-12-31T23:50:00',30:end,31:20});
  return r;
 };
 const rows=[make('a','2027-01-01T00:10:00'),make('b',null),make('c','2026-12-31T23:59:59')];
 const selected=TempoCiclo.byDate(rows,'end');
 assert.deepEqual(selected.map(r=>r[0]),['2027-01-01','2026-12-31']);
 assert.equal(selected[0][20],rows[0][20]);
 assert.equal(TempoCiclo.byDate(rows,'allocation')[0][0],'2026-12-31');
 assert.deepEqual(TempoCiclo.trips(TempoCiclo.expand(selected,TempoCiclo.limits,new Map()),{from:'2027-01-01'},()=>'' ).map(t=>t.id),['a']);
 const c=context([{kind:'tempo',rows}]);
 let handler;
 c.document.main.addEventListener=(event,fn)=>{if(event==='change')handler=fn;};
 c.location.hash='#tempo/carga';
 vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
 const change=value=>{
  handler({target:{hasAttribute:()=>false,dataset:{change:'date-model'},value}});
  return c.document.main.innerHTML;
 };
 assert.match(c.document.main.innerHTML,/value="loading" selected>Data Carregamento/);
 for(const route of ['carga','descarga','caminhao','diario','viagem','aderencia','aderenciaDia']){
  c.location.hash='#tempo/'+route;
  const html=change('end');
  assert.match(html,/value="end" selected>Data Fim da Viagem/);
  assert.doesNotMatch(html,/Aderência da integração ·|Aderência total ·|NaN/);
  if(route==='carga')assert.match(html,/Registros com fim de T4<\/span><strong>1</);
 }
 c.location.hash='#tempo/carga';
 assert.match(change('allocation'),/Nº de registros<\/span><strong>3</);
});

test('Data Carregamento usa o menor início de T2.1 a T2.4, independente dos filtros de duração',()=>{
 const r=Array(37).fill(null);
 Object.assign(r,{0:'2026-12-30',1:'ABC',2:'MAX',3:'2026-12-30T20:00:00',4:'CF01',5:'CM01',
  14:'2027-01-01T02:00:00',17:'2026-12-31T23:59:00',20:'2027-01-01T00:20:00',22:20,23:'2027-01-01T00:40:00',30:'2027-01-02T04:00:00'});
 const empty=r.slice();
 for(const i of [14,17,20,23])empty[i]=null;
 assert.equal(TempoCiclo.byDate([empty],'loading').length,0);
 for(const i of [14,17,20,23]){
  const single=empty.slice();
  single[i]='2026-12-31T00:00:00';
  assert.equal(TempoCiclo.loadingStart(single),single[i]);
 }
 assert.equal(TempoCiclo.loadingStart(r),r[17]);
 const rows=TempoCiclo.byDate([r],'loading');
 assert.equal(rows[0][0],'2026-12-31');
 assert.equal(r[0],'2026-12-30');
 assert.equal(TempoCiclo.byDate([r],'end')[0][0],'2027-01-02');
 const c=context([{kind:'tempo',rows:[r]}]);
 let change;
 c.document.main.addEventListener=(k,fn)=>{if(k==='change')change=fn;};
 c.location.hash='#tempo/carga';
 vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
 for(const route of ['carga','descarga','diario','viagem','caminhao','aderencia','aderenciaDia']){
  c.location.hash='#tempo/'+route;
  change({target:{hasAttribute:()=>false,dataset:{change:'date-model'},value:'loading'}});
  const html=c.document.main.innerHTML;
  assert.match(html,/value="loading" selected>Data Carregamento/);
  if(route==='carga')assert.match(html,/value="2026-12-31" selected/);
  if(route==='aderenciaDia')assert.match(html,/18h–24h/);
 }
});

test('Agenda usa os quatro horários brutos, preserva a virada do dia e separa a programação da grua',()=>{
 const r=Array(37).fill(null);
 Object.assign(r,{0:'2026-12-16',1:'id1',2:'m1',3:'2026-12-16T10:00:00',4:'GR01',5:'CM01',7:'BL01',36:'GR01',
  14:'2026-12-16T23:40:00',15:'2026-12-16T23:43:00',16:3,17:'2026-12-16T23:43:00',18:'2026-12-16T23:50:00',19:7,
  20:'2026-12-16T23:50:00',21:'2026-12-17T00:10:00',22:20,23:'2026-12-17T00:10:00',25:10});
 const fallback=Object.assign(r.slice(),{1:'id2',2:'m2',5:'CM02',7:'BL02',36:' '});
 const other=Object.assign(r.slice(),{1:'id3',2:'m3',5:'CM03',4:'GR02',7:'BL03'});
 const c=context([{kind:'tempo',rows:[r,fallback,other]}]);
 c.location.hash='#tempo/carga';
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',"window.abrir=()=>{selectedCrane='GR01';return agenda(tempoAgenda.rows,tempoAgenda.day,true)};const loadOptions=");
 vm.runInNewContext(src+';startDashboard()',c);
 const modal=c.window.abrir();
 assert.match(modal,/Agenda · GR01 · 16\/12 · Bloco BL01<\/h2>/);
 assert.match(modal,/3 chegadas únicas/);
 assert.doesNotMatch(modal,/Chegada · início da etapa 2/);
 for(const stage of ['Fila crítica','Fila de carga','Carregamento','Amarração'])assert.ok(modal.includes('aria-label="'+stage+' · Início:'));
 assert.equal((modal.match(/aria-label="Carregamento ·/g)||[]).length,6);
 assert.match(modal,/Fim estimado pela duração/);
});

test('Descarga Diário trata ausência de destino como outlier e preserva AE, AC e AD ao incluir',()=>{
 const r=Array(37).fill(null);
 Object.assign(r,{0:'2026-12-14',1:'x',2:'y',3:'2026-12-14T22:30:00',20:'2026-12-15T04:20:00',
  29:'2026-12-15T23:35:00',30:'2026-12-16T00:15:00',31:42});
 const c=context([{kind:'tempo',rows:[r]}]);c.location.hash='#tempo/descarga';
 let change;
 c.document.main.addEventListener=(k,fn)=>{if(k==='change')change=fn;};
 vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
 assert.doesNotMatch(c.document.main.innerHTML,/23h · Tempo de pátio · 42,0 min/);
 assert.match(c.document.main.innerHTML,/Nº registros outliers<\/span><strong>1</);
 c.document.main.querySelector=()=>null;
 change({target:{hasAttribute:()=>false,dataset:{change:'tempo-operation-outliers'},value:'incluir'}});
 for(const [value,d] of [['allocation',14],['loading',15],['end',16]]){
  change({target:{hasAttribute:()=>false,dataset:{change:'date-model'},value}});
  const html=c.document.main.innerHTML;
  assert.ok(html.includes('value="2026-12-'+d+'" selected'));
  assert.match(html,/23h · Tempo de pátio · 42,0 min/);
  assert.match(html,/16\/12\/2026 00:15:00/);
  assert.doesNotMatch(html,/Sem destino informado|NaN/);
 }
});

test('Carregamento diário · T2.3 anterior, fila até cinco, comboio, produtividade e agenda sem sobreposição',()=>{
 const make=(i,q)=>{
  const r=Array(37).fill(null);
  const d=i?'2026-12-16':'2026-12-15',t=d+'T11:';
  Object.assign(r,{0:d,1:'id'+i,2:'m'+i,3:t+'00:00',4:'GR01',5:'CM'+i,7:'B01',36:'GR01',
   17:q==null?null:t+'39:00',18:q==null?null:d+'T12:50:00',19:q,20:t+'50:00',21:d+'T12:10:00',22:i?20:37,23:d+'T12:10:00',25:7});
  return r;
 };
 const rows=[make(0,15),make(1,null),make(2,5),make(3,6),make(4,10),make(5,150)];
 const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/carga';
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',"window.abrir=()=>{selectedCrane='GR01';return agenda(tempoAgenda.rows,tempoAgenda.day,true)};const loadOptions=");
 vm.runInNewContext(src+';startDashboard()',c);
 const page=c.document.main.innerHTML,modal=c.window.abrir();
 assert.match(page,/15\/12 \(T2\.3\).*GR01.*37,0 min · Bloco B01/);
 assert.match(page,/Chegaram sem fila<\/span><strong>40,0%<\/strong><small>2 de 5 válidos/);
 assert.match(page,/0,24 cm\/h/);
 assert.match(page,/4 ou mais · 31,2 min/);
 assert.match(page,/Fila ou velocidade de carga\?/);
 assert.match(page,/Limites por apontamento · Aplicados/);
 assert.match(modal,/Fila de carga · Início: 16\/12\/2026 11:39:00 · Fim: 16\/12\/2026 11:50:00/);
 assert.doesNotMatch(modal,/Fim: 16\/12\/2026 12:50:00/);
});

function destinationFixture(){
 const fields=['id_klaze','id_maxtrack','inicio_viagem_klaze','grua_programada_klaze','prefixo_klaze','prefixo_maxtrack','bloco','meso','talhao','progresso_viagem_klaze',
  ...['T1 Trajeto Vazio','T2.1 Fila Crítica','T2.2 Fila','T2.3 Carregamento','T2.4 Amarração de Carga','T3 Trajeto Carregado','T4 Tempo de Pátio'].flatMap(k=>['Início','Fim','Tempo Decorrido'].map(v=>k+' - '+v+'_maxtrack')),
  'Tempo Estimado de Ciclo','DMT TOTAL','Grua_maxtrack','Grua Klabin','Distância Total (Km)_maxtrack','Destino_SMART','Origem_SMART','Placa_maxtrack','Transportadora'];
 const row=a=>'<row>'+a.map(v=>'<c t="inlineStr"><is><t>'+v+'</t></is></c>').join('')+'</row>';
 const r=Array(37).fill('');
 const stamp='2026-12-16T07:00:00',end='2026-12-16T07:45:00';
 Object.assign(r,{0:'a',1:'m1',2:stamp,3:'G1',28:stamp,29:end,30:45,34:'G2',35:123,36:'MA01',37:'Area 1',38:'ABC1234',39:'Transportadora A'});
 const alt=Object.assign(r.slice(),{0:'b',1:'m2',2:'G1',3:stamp,28:end,29:stamp,36:'OR01'});
 return {fields,row,r,alt,stamp,end};
}

test('Destino SMART preserva grua e distância e normaliza os horários no trecho com colunas trocadas',async()=>{
 const {fields,row,r,alt,stamp,end}=destinationFixture();
 const zip=new JSZip();
 zip.file('xl/worksheets/sheet1.xml','<worksheet>'+row(fields)+row(r)+row(alt)+'</worksheet>');
 const s=await Fonte.spreadsheet('tempo',new File([await zip.generateAsync({type:'uint8array'})],'destinos.xlsx'));
 assert.equal(s.rows.length,2);
 assert.deepEqual(s.rows[0].slice(38),['Area 1','ABC1234','Transportadora A']);
 assert.deepEqual(s.rows.map(r=>r[37]),['MA01','OR01']);
 for(const x of s.rows){
  assert.deepEqual(x.slice(3,5),[stamp,'G1']);
  assert.deepEqual(x.slice(29,32),[stamp,end,45]);
  assert.deepEqual(x.slice(35,37),[123,'G2']);
 }
 assert.deepEqual(TempoCiclo.expand(s.rows,TempoCiclo.limits,new Map()).map(r=>r[19]),['MA01','OR01']);
 const newSheet=new JSZip();
 newSheet.file('xl/worksheets/sheet1.xml','<worksheet>'+row([...fields,'destino_klaze','destino_realizado'])+
  row([...r,'K1','R1'])+row([...alt,'K2','  '])+row([...r,'',''])+'</worksheet>');
 const fresh=await Fonte.spreadsheet('tempo',new File([await newSheet.generateAsync({type:'uint8array'})],'modelo.xlsx'));
 assert.deepEqual(fresh.rows.map(x=>x[37]),['R1','K2',null]);
 assert.deepEqual(fresh.rows[0].slice(41),['K1','R1','MA01']);
 assert.equal(fresh.rows[1][30],end);
});

test('Descarga por destino separa os comboios, inclui 45 minutos exatos e respeita o filtro',()=>{
 const make=(id,d,h,m)=>{
  const r=Array(38).fill(null);
  return Object.assign(r,{0:'2026-12-16',1:id,2:'m'+id,3:'2026-12-16T00:00:00',29:'2026-12-16T'+h+':00',30:'2026-12-16T10:00:00',31:m,37:d});
 };
 const rows=[make('a','A','07:00',30),make('b','A','07:45',80),make('c','B','07:30',50),make('d','A','08:31',40)];
 const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/descarga';
 let change;
 c.document.main.addEventListener=(k,fn)=>{if(k==='change')change=fn;};
 c.document.main.querySelector=()=>null;
 vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
 const html=c.document.main.innerHTML;
 assert.match(html,/Chegadas por hora e destino/);
 assert.match(html,/Distribuição das viagens por faixa de T4/);
 assert.match(html,/1 \(só ele\) · 40,0 min/);
 assert.match(html,/2 · 80,0 min/);
 change({target:{hasAttribute:()=>false,dataset:{change:'tempo-operation-dimension'},value:'B'}});
 assert.match(c.document.main.innerHTML,/Nº de registros<\/span><strong>1</);
 assert.match(c.document.main.innerHTML,/1 \(só ele\) · 50,0 min/);
});

test('Modelo por viagem e média dos dias com volumes diferentes e guia histórico',()=>{
 const inputs=[[10,20,30,10],[null,10,20,null],[5,10,55,5],[null,null,40,10]];
 const rows=inputs.map((parts,i)=>{
  const r=Array(38).fill(null);
  r[0]=i===3?'2026-12-02':'2026-12-01';
  r[1]='ABCD'[i];r[2]='max'+i;r[3]=r[0]+'T00:00:00';
  r[13]=i===3?90:100;r[28]=i===3?100:120;r[31]=i===2?null:i===3?40:50;
  parts.forEach((x,j)=>r[16+3*j]=x);
  return r;
 });
 const calc=(method,critical='on',trim='on')=>{
  const events=TempoCiclo.expand(rows,TempoCiclo.limits,new Map(),{critical,trim});
  return TempoCiclo.summarize(TempoCiclo.trips(events,{},()=>''),[],method);
 };
 assert.equal(calc('trip').steps[1],42.5);
 assert.equal(calc('trip').cycle,920/3);
 assert.equal(calc('model2').steps[1],45);
 assert.equal(calc('model2').cycle,((340+300)/2+280)/2);
 assert.equal(calc('trip','off').steps[1],38.75);
 assert.equal(calc('model2','off').steps[1],42.5);
 assert.equal(calc('trip','on','off').selected[2].time[1],75);
 const c=context([]);c.location.hash='#tempo/documentacao';
 vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
 assert.match(c.document.main.innerHTML,/href="Guia_Tempo_de_Ciclo.pdf" download="Guia_Tempo_de_Ciclo.pdf"/);
 const pdf=fs.readFileSync(path.join(root,'docs/Guia_Tempo_de_Ciclo.pdf'),'latin1');
 assert.ok(pdf.startsWith('%PDF-'));
 assert.equal(pdf.match(/\/Type\s*\/Page\b/g).length,1);
});

test('Guia T2 · a viagem B mantém a fila e C só participa quando os limites estão desligados',()=>{
 const data=[[10,20,30,10],[null,10,60,4],[null,null,55,null],[null,10,40,10]].map((values,i)=>{
  const r=Array(38).fill(null);
  r[0]=i===3?'2026-12-02':'2026-12-01';
  r[1]='ABCD'[i];r[2]='max'+i;r[3]=r[0]+'T00:00:00';
  values.forEach((v,j)=>{if(v!=null){r[14+3*j]=r[0]+'T0'+(i+1)+':00:00';r[16+3*j]=v;}});
  return r;
 });
 for(const [trim,critical,totals,m1,m2] of [
  ['on','on',[70,10,null,60],46.67,50],
  ['on','off',[60,10,null,60],43.33,47.5],
  ['off','on',[70,74,55,60],64.75,63.17]
 ]){
  const events=TempoCiclo.expand(data,TempoCiclo.limits,new Map(),{critical,trim});
  const trips=TempoCiclo.trips(events,{},()=>'');
  assert.deepEqual(trips.map(t=>t.time[1]),totals);
  for(const [method,expected] of [['trip',m1],['model2',m2]])
   assert.equal(+TempoCiclo.summarize(trips,[],method).steps[1].toFixed(2),expected);
 }
 const c=context([]);c.location.hash='#tempo/documentacao';
 vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
 assert.match(c.document.main.innerHTML,/href="Guia_T2.pdf" download="Guia_T2.pdf"/);
 const pdf=fs.readFileSync(path.join(root,'docs/Guia_T2.pdf'),'latin1');
 assert.ok(pdf.startsWith('%PDF-'));
 assert.equal(pdf.match(/\/Type\s*\/Page\b/g).length,1);
});

test('Documentação oferece o comparativo OLD e NEW em uma página',()=>{
 const c=context([]);c.location.hash='#tempo/documentacao';
 vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
 assert.match(c.document.main.innerHTML,/href="T2_OLD_NEW.pdf" download="T2_OLD_NEW.pdf"/);
 const pdf=fs.readFileSync(path.join(root,'docs/T2_OLD_NEW.pdf'),'latin1');
 assert.ok(pdf.startsWith('%PDF-'));
 assert.equal(pdf.match(/\/Type\s*\/Page\b/g).length,1);
});

test('Amarração isolada permanece na própria viagem, sem multiplicar pelos outros IDs',()=>{
 const rows=Array.from({length:21},(_,i)=>Object.assign(Array(38).fill(null),{
  0:'2026-12-16',1:'id'+i,2:'m'+i,4:'X',5:'CM'+i,20:'2026-12-16T06:36:00',22:i?26:23,25:i?null:10
 }));
 const trips=TempoCiclo.trips(TempoCiclo.expand(rows,TempoCiclo.limits,new Map(),{trim:'on',critical:'off'}),{},()=>'');
 const s=TempoCiclo.summarize(trips,[],'model2');
 assert.equal(s.contributions.get(trips[0]),33);
 assert.equal(s.steps[1],(33+20*26)/21);
 for(const t of trips)assert.equal(s.contributions.get(t),t.time[1]);
 assert.deepEqual(TempoCiclo.modelParts(trips.map(t=>TempoCiclo.parts(t.rows))),[0,0,543/21,10/21]);
});
test('Datas invertidas, exportação do dia e busca parcial por IDs Klaze e Maxtrack',()=>{
 const rows=['abc1','abc2','abc3'].map((id,i)=>{
  const r=Array(38).fill(null);
  Object.assign(r,{0:'2026-12-15',1:id,2:'max'+i,3:'2026-12-15T22:00:00',4:'GR01',5:'CM'+i,
   20:'2026-12-17T00:10:00',21:'2026-12-16T23:50:00',22:20,25:i?1:15,36:'GR02'});
  return r;
 });
 const data=TempoCiclo.records([{kind:'tempo',rows}]);
 assert.equal(data[0][20],rows[0][21]);
 assert.equal(rows[0][20],'2026-12-17T00:10:00');
 const c=context([{kind:'tempo',rows}]);
 c.location.hash='#tempo/carga';
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',`window.inspect=(route,id,method)=>{
  location.hash='#tempo/'+route;dateModel='loading';tempoFilters.tripSearch=id;tempoFilters.method=method;
  tempoFilters.from=tempoFilters.to=tempoDayFilters.carga.day='2026-12-16';
  baseAudit={sheets:[],params:[],figures:[]};const html=tempoReport();return {html,sheets:baseAudit.sheets};
 };const loadOptions=`);
 vm.runInNewContext(src+';startDashboard()',c);
 for(const [method,avg] of [['model2',25],['trip',25]]){
  const {html,sheets}=c.window.inspect('carga','',method);
  const data=sheets.find(s=>s.title==='Viagens consolidadas');
  assert.equal(data.rows.length,3);
  assert.equal(data.rows.reduce((s,r)=>s+r[0],0)/3,avg);
  assert.equal(data.rows[1][1],20);
  assert.ok(html.includes('Tempo de campo (med)</span><strong>'+avg+',00 min'));
 }
 const result=c.window.inspect('viagem','ABC1, max2','model2');
 assert.match(result.html,/data-change="tempo-tripSearch"/);
 assert.equal(result.sheets.find(s=>s.title==='Viagens Tempo de Ciclo').rows.map(r=>r[2]).join(','),'abc1,abc3');
 assert.match(c.window.inspect('viagem','zzz','model2').html,/Nenhum ID correspondente/);
});

test('Despachos · histogramas por recorte e mapa de atrasos semanal apenas no período',()=>{
 const c=context([]);
 const rows=[-61,-60,-30,-10,10,30,60,61,null].map((d,i)=>{
  const r=Array(23).fill(null);
  r[0]=i===8?'2026-12-15':'2026-12-16';r[1]='G';r[2]=r[0]+'T08:00:00';r[3]='X'+i;
  r[5]=i%2?"Indicada atrasada":"Indicada no prazo";r[11]=i%2?-11:-10;
  r[16]=d===null?null:new Date(Date.parse(r[2]+'Z')+d*60000).toISOString().slice(0,19);return r;
 });
 c.window.items=rows;
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('let scheduleRows=[];',`let scheduleRows=window.items;
 window.testSchedule=d=>{baseAudit={sheets:[],params:[],figures:[]};return {html:scheduleReport(d),s:baseAudit.sheets}};`);
 vm.runInNewContext(src+';startDashboard()',c);
 for(const d of [true,false]){
  const {html,s}=c.window.testSchedule(d);
  assert.match(html,/Histograma do desvio/);
  assert.equal(html.includes('Evolução diária dos candidatos'),!d);
  assert.equal(html.includes('Atrasos por dia da semana'),!d);
  assert.equal(s.find(x=>x.title==='Histograma do desvio').rows.map(r=>r.at(-1)).join(','),'0,0,0,1,1,1,1,1,1,0,2,0,0,0,0,0,0');
  assert.deepEqual(Array.from(s.find(x=>x.title==="Histograma do desvio").rows[10].slice(4)),[1,1,2]);
  if(!d){const a=s.find(x=>x.title==="Evolução dos candidatos").rows;assert.deepEqual(Array.from(a[1]),["2026-12-16",8,25,25,(200+2*(100*30/45))/8,50,50]);assert.deepEqual(Array.from(a[0]),["2026-12-15",1,null,0,0,100,100]);}
  if(!d)assert.equal(s.find(x=>x.title==='Atrasos por dia e faixa').rows.find(r=>r[0]==='Qua'&&r[1]==='08–11h').join(','),'Qua,08–11h,3,8,37.5');
 }
});
test('Grua Carregada é o único filtro e preserva a origem em Por viagem e no Excel',()=>{
 const rows=['A1','A2','A3','A4'].map((id,i)=>Object.assign(Array(38).fill(null),{
  0:'2026-12-15',1:id,2:id,3:'2026-12-15T23:00:00',4:['P1','G1','P2',null][i],5:'CM'+i,
  20:'2026-12-16T04:30:00',22:22,34:'OUTRA',36:[' G1 ',' ',null,null][i]}));
 assert.deepEqual(rows.map(TempoCiclo.craneFor),['G1','G1','P2','Sem grua']);
 const c=context([{kind:'tempo',rows}]);
 c.location.hash='#tempo/carga';
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',`window.testSearch=route=>{
 location.hash='#tempo/'+route;dateModel='loading';tempoFilters.from=tempoFilters.to=tempoDayFilters.carga.day='2026-12-16';
 tempoFilters.tripSearch=tempoDayFilters.carga.search='a1,a2,a3,a5';tempoFilters.grua=tempoDayFilters.carga.dimension='G1';
 baseAudit={sheets:[],params:[],figures:[]};const html=tempoReport();return {html,sheets:baseAudit.sheets};
 };const loadOptions=`);
 vm.runInNewContext(src+';startDashboard()',c);
 for(const route of ['viagem','carga','diario','aderencia','aderenciaDia']){
  const {html,sheets}=c.window.testSearch(route);
  assert.match(html,/Grua Carregada/);
  assert.doesNotMatch(html,/tempo-(operation-)?planned|Grua do painel|Grua programada/i);
  if(route==='viagem')assert.match(html,/Grua Klabin[\s\S]*grua_programada_klaze/);
  else assert.doesNotMatch(html,/Grua Klabin|grua_programada_klaze|>P1</);
  if(!['viagem','carga'].includes(route))continue;
  const data=sheets.find(x=>x.title==='Conferência de IDs').rows;
  assert.equal(data.map(r=>r[4]).join('|'),'Incluída|Incluída|Filtro de grua|Nenhum ID correspondente na base ativa.');
  const sheet=sheets.find(x=>x.title===(route==='viagem'?'Viagens Tempo de Ciclo':'Viagens consolidadas'));
  assert.equal(sheet.rows.length,2);
  for(const row of sheet.rows)assert.equal(row[sheet.headers.indexOf('Grua Carregada')],'G1');
  assert.equal(sheet.rows[0][sheet.headers.indexOf('Grua Klabin')],' G1 ');
  assert.equal(sheet.rows[0][sheet.headers.indexOf('grua_programada_klaze')],'P1');
 }
});

test('O cartão e o Excel de T2 usam as mesmas chegadas válidas, com peso igual por dia no modelo 2',()=>{
 const rows=[[1,'A',20,10],[1,'A',20,10],[1,'B',30,null],[1,'C',4,null],[2,'D',15,5]].map(([day,cm,load,tie],i)=>{
  const date='2026-12-0'+day;
  return Object.assign(Array(38).fill(null),{0:date,1:'id'+i,2:'m'+i,3:date+'T01:00:00',4:'G',5:cm,20:date+'T06:36:00',22:load,25:tie});
 });
 const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/carga';
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',`window.testT2=(route,method,to)=>{
  location.hash='#tempo/'+route;dateModel='loading';tempoFilters.method=method;
  tempoFilters.from=tempoDayFilters.carga.day='2026-12-01';tempoFilters.to=to;
  baseAudit={sheets:[],params:[],figures:[]};const html=tempoReport();
  return {html,sheet:baseAudit.sheets.find(x=>x.title===(route==='carga'?'Viagens consolidadas':'Viagens Tempo de Ciclo'))};
 };const loadOptions=`);
 vm.runInNewContext(src+';startDashboard()',c);
 for(const method of ['trip','model2'])for(const route of ['carga','viagem']){
  const expected=route==='carga'?35:30;
  const {html,sheet}=c.window.testT2(route,method,'2026-12-01');
  const col=sheet.headers.indexOf('T2 para média do painel (min)');
  const vals=sheet.rows.map(r=>r[col]).filter(Number.isFinite);
  assert.equal(vals.length,2);
  assert.equal(vals.reduce((a,b)=>a+b,0)/2,expected);
  assert.ok(html.includes(expected+',00 min'));
  if(route==='viagem'){
   assert.equal(sheet.rows.length,4);
   assert.match(html,/chegada duplicada/);
   assert.match(html,/sem duração válida/);
  }
 }
 const {sheet,html}=c.window.testT2('viagem','model2','2026-12-02');
 const vals=sheet.rows.map(r=>r[sheet.headers.indexOf('T2 para média do painel (min)')]).filter(Number.isFinite);
 assert.deepEqual(Array.from(vals).sort(),[20,30,30]);
 assert.match(html,/25,00 min/);
});

test('Caminhões por hora e grua respeita cortes, prefixos únicos, virada de dia e exportação',()=>{
 const day='2026-12-16', at=t=>day+'T'+t+':00';
 const rows=[
  ['A','00:00','04:00'],['A','01:10','02:00'],['B','02:46','04:15'],
  ['C','02:45','03:14'],['D','02:46','03:15'],['E','23:00','00:16'],
  ['F','02:46','03:14'],['G','02:46','04:00']
 ].map(([prefix,start,end],i)=>Object.assign(Array(38).fill(null),{
  0:day,1:'i'+i,2:'m'+i,3:at('00:00'),4:i===7?'G2':'G1',5:prefix,
  17:at(start),18:prefix==='E'?'2026-12-17T00:16:00':at(end),19:20
 }));
 rows.push(Object.assign(Array(38).fill(null),{0:'2026-12-15',1:'prev',2:'m8',3:'2026-12-15T22:00:00',4:'G1',5:'Z',20:'2026-12-15T23:59:00',21:at('00:19'),22:20}));
 const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/carga';
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',`window.truckTest=(dimension,search)=>{
  dateModel='loading';Object.assign(tempoDayFilters.carga,{day:'2026-12-16',dimension,search});
  baseAudit={sheets:[],params:[],figures:[]};const html=tempoReport();
  return {html,sheet:baseAudit.sheets.find(x=>x.title==='Caminhões por hora e grua')};
 };const loadOptions=`);
 vm.runInNewContext(src+';startDashboard()',c);
 const {html,sheet}=c.window.truckTest('','');
 assert.ok(html.indexOf('Caminhões por hora e grua')>html.indexOf('Gruas por tempo de campo'));
 assert.equal(sheet.headers.length,26);
 assert.deepEqual(Array.from(sheet.rows[0]),['G1',2,1,2,3,2,...Array(18).fill(0),1,11]);
 assert.deepEqual(Array.from(sheet.rows[1].slice(0,6)),['G2',0,0,0,1,1]);
 assert.equal(c.window.truckTest('G2','').sheet.rows.length,1);
 assert.deepEqual(Array.from(c.window.truckTest('G1','i0').sheet.rows[0].slice(1,7)),[1,1,1,1,1,0]);
});

test('Descarga destaca excessos por origem, conta prefixos distintos e preserva placa e horários',()=>{
 const d='2026-12-16';
 const rows=[['Norte','A',120],['Norte','A',10],['Norte','B',90],['Sul','C',130]].map(([origin,cm,m],i)=>
  Object.assign(Array(40).fill(null),{0:d,1:'id'+i,2:'max'+i,3:d+'T03:00:00',6:cm,7:'X',29:d+'T07:10:00',30:d+'T09:10:00',31:m,37:i===3?'MA':'PUMA',38:origin,39:'ABC1234'}));
 const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/descarga';
 vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
 const html=c.document.main.innerHTML;
 assert.match(html,/Norte · 1,50 h/);
 assert.match(html,/Norte · 07h · 2 veículos/);
 assert.match(html,/Placa ABC1234 · Início 16\/12\/2026 07:10:00 · Fim 16\/12\/2026 09:10:00/);
 assert.match(html,/Tempo médio de descarga por destino[\s\S]+Tempo médio de descarga por hora/);
 assert.doesNotMatch(html,/Viagens do dia/);
});

test('Importação de ciclo separa os arquivos e logs e mantém as listas recolhidas',()=>{
 const c=context([]);c.location.hash='#tempo/importacao';c.Repositorio.archived=[];
 vm.runInNewContext(fs.readFileSync(path.join(root,'gerenciar.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
 const html=c.document.main.innerHTML;
 assert.match(html,/Log de integração MAXTRACK/);
 assert.equal(html.match(/data-source-kind="tempo"/g).length,1);
 assert.doesNotMatch(html,/Extrato neste navegador|data-adherence-file="tempo"|<details[^>]* open/);
 assert.match(html,/Bases importadas[\s\S]*Bases excluídas[\s\S]*Logs importados/);
});

test('Despachos usa tolerância inclusiva de 15 min nas chegadas e preserva 10 min nas saídas',()=>{
 const c=context([]),day='2026-12-20';
 c.window.items=[-16,-15,15,16].map(d=>Object.assign(Array(23).fill(null),{
  0:day,1:'G',2:day+'T08:00:00',3:'JSL247',9:day+'T07:00:00',10:day+'T08:00:00',15:day+'T07:11:00',
  16:new Date(Date.parse(day+'T08:00:00Z')+d*60000).toISOString().slice(0,19),22:day+'T06:30:00'}));
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('let scheduleRows=[];',`let scheduleRows=window.items;
 window.run=d=>{baseAudit={sheets:[],params:[],figures:[]};return [scheduleReport(d),baseAudit.sheets.find(x=>x.title==='Agendamentos consolidados').rows]};`);
 vm.runInNewContext(src+';startDashboard()',c);
 for(const d of [true,false]){
  const [html,rs]=c.window.run(d);
  assert.deepEqual(Array.from(rs,r=>r[26]),['Antecipada','No prazo','No prazo','Atrasada']);
  assert.ok(rs.every(r=>r[27]==='Atrasada'));
  assert.match(html,/JSL-247 · Contratação: 20\/12 06:30h\nPrevisão de chegada: 20\/12 08:00h\nChegada real: 20\/12 07:44h\nAntecipada - 16 min/);
 }
});

test('T4 diário exclui extremos, mantém os limites e separa o dia do histórico de saturação',()=>{
 const rows=[14,15,60,90,91,95,100,115,240,241,70,70,70].map((v,i)=>{
  const d=i<10?'2026-12-20':'2026-12-'+(i+6);
  return Object.assign(Array(41).fill(null),{0:d,1:'id'+i,2:'m'+i,3:d+'T00:00:00',6:'JSL-'+i,7:'VTR01',29:d+'T09:13:00',30:i===9?'2026-12-21T00:03:00':null,31:v,37:'MA01',38:'Floresta',40:i===8?'OUT':null});
 });
 const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/descarga';
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',`window.run=(min,max,mode='excluir')=>{dateModel='allocation';tempoDayFilters.descarga.outliers=mode;yardLimits=[min,max];baseAudit={sheets:[],params:[],figures:[]};return [tempoReport(),Object.fromEntries(baseAudit.sheets.map(x=>[x.title,x.rows]))]};const loadOptions=`);
 vm.runInNewContext(src+';startDashboard()',c);
 const [html,s]=c.window.run(15,240);
 assert.match(html,/MA01 · 09h · 8 veículos/);
 assert.doesNotMatch(html,/Bloco VTR01|Causa provável/);
 assert.match(html,/Viagens dentro da meta<\/span><strong>25,0%/);
 assert.match(html,/Viagens acima de 90 min<\/span><strong>5/);
 assert.match(html,/Nº registros outliers<\/span><strong>2/);
 assert.deepEqual(Array.from(s['Top 05 descargas ofensores'],r=>r[5]),[180,55,40,35,31]);
 assert.equal(s['Saturação do pátio'].length,4);
 assert.equal(s['Quadrante por transportador'].find(r=>r[0]==='JSL')[1],7);
 assert.equal(s['Descarga T4'].length,10);
 assert.equal(c.window.run(15,90)[1]['Top 05 descargas ofensores'].length,1);
 assert.match(html,/Outliers T4.*Excluir outliers.*Incluir outliers/);
 assert.match(html,/Muito volume e lento: prioridade/);
 assert.match(html,/Pouco volume e rápido/);
 assert.match(html,/NOTA · Parâmetros e cálculos[\s\S]*Outliers excluídos/);
 assert.equal(s['Descarga T4'].filter(r=>r.at(-1)).length,8);
 const [all,x]=c.window.run(15,240,'incluir');
 assert.match(all,/MA01 · 09h · 10 veículos/);
 assert.match(all,/Nº registros outliers<\/span><strong>2/);
 assert.match(all,/Outliers incluídos/);
 assert.match(all,/21\/12 00:03/);
 assert.equal(x['Descarga T4'].filter(r=>r.at(-1)).length,10);
 assert.equal(x['Top 05 descargas ofensores'][0][3],'2026-12-21T00:03:00');
 assert.equal(x['Quadrante por transportador'].find(r=>r[0]==='JSL')[1],9);
 assert.ok(x['Saturação do pátio'].some(r=>r[2]===10));
 assert.match(c.window.run(20,100)[0],/20 a 100 min/);
});

test('T4 MA01 · limites antes da média horária, em todo o histórico e nas séries diárias',()=>{
 const values=[0,14.99,15,20,45,60,89,90,90.1,120,150,180,210,215,216,240,241,300];
 const rows=Array.from({length:31},(_,d)=>{
  const day=new Date(Date.UTC(2026,11,20-d)).toISOString().slice(0,10);
  return values.map((v,i)=>Object.assign(Array(38).fill(null),{
   0:day,1:'id'+d+'-'+i,2:'max'+d+'-'+i,3:day+'T00:00:00',6:'JSL'+i,
   30:day+'T18:00:00',29:day+'T'+String(i===13?16:i%5).padStart(2,'0')+':05:00',31:v,37:'MA01'}));
 }).flat();
 const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/descarga';
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',`window.simulate=(lo,hi,include)=>{
  yardLimits=[lo,hi];tempoDayFilters.descarga.outliers=include?'incluir':'excluir';
  baseAudit={sheets:[],params:[],figures:[]};tempoReport();
  return Object.fromEntries(baseAudit.sheets.map(x=>[x.title,x.rows]));
 };const loadOptions=`);
 vm.runInNewContext(src+';startDashboard()',c);
 for(const lo of [0,15,30,60])for(const hi of [90,120,180,210,215,240])for(const include of [false,true]){
  const s=c.window.simulate(lo,hi,include);
  const expected=rows.filter(r=>r[0]>='2026-11-21'&&(include||r[31]>=lo&&r[31]<=hi));
  const cells=s['Saturação do pátio'];
  assert.equal(cells.reduce((a,r)=>a+r[2],0),expected.length);
  assert.equal(cells.some(r=>r[1].includes('T16:')),include||hi>=215);
  for(const [,stamp,n,mean,min,max] of cells){
   const a=expected.filter(r=>r[29].slice(0,13)===stamp.slice(0,13)).map(r=>r[31]);
   assert.equal(n,a.length);assert.equal(mean,a.reduce((s,v)=>s+v,0)/a.length);
   assert.equal(min,Math.min(...a));assert.equal(max,Math.max(...a));
  }
  assert.deepEqual(Array.from(s['Auditoria da saturação'].filter(r=>r[6]),r=>r[2]).sort(),expected.map(r=>r[1]).sort());
  assert.equal(s['Descarga T4'].filter(r=>r.at(-1)).length,expected.length/30);
  assert.equal(s['Quadrante por transportador'][0][1],expected.length/30);
  assert.ok(s['Top 05 descargas ofensores'].every(r=>include||r[4]<=hi));
 }
});

test('Distância compara pares positivos, preserva sinais e exclui KM incompleto',()=>{
 const rows=[[100,130],[100,80],[0,500],[null,50],[200,null]].map(([p,r],i)=>{
  const row=Array(37).fill(null);
  return Object.assign(row,{0:'2026-12-21',1:'id'+i,3:'2026-12-21T08:00:00',7:'B01',8:'M1',30:'2026-12-21T11:00:00',33:p,35:r});
 });
 const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/distancia';
 vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
 const html=c.document.main.innerHTML;
 assert.match(html,/3 sem par de km positivo/);
 assert.match(html,/210,0 km/);
 assert.match(html,/\+10,0 km/);
 assert.match(html,/\+5,0% do plano/);
 assert.match(html,/30,0 km excedentes/);
 assert.doesNotMatch(html,/NaN|Infinity/);
});

test('Log externalApiLogs vincula dispatchId a id_klaze e recupera o erro apesar de reenvio',async()=>{
 const csv='id;dispatchId;responseData.success;responseData.message;timestamp\n'+
  'x; ABC ;false;Campo obrigatório;2026-12-20\nx;abc;true;OK;2026-12-21\nx;def;false;Campo inválido;2026-12-21';
 const log=await Fonte.spreadsheet('max-integracao',new File([csv],'externalApiLogs_2026.csv'));
 const rows=['abc','def','xyz'].map(id=>Object.assign(Array(37).fill(null),{0:'2026-12-21',1:id,2:id==='def'?'real':null,3:'2026-12-21T08:00:00',9:'Talhao'+id,36:'GR1'}));
 for(const route of ['aderencia','aderenciaDia','qualidade']){
  const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/'+route;c.testCatalog=[log];
  vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('adherenceCatalog=[]','adherenceCatalog=testCatalog')+';startDashboard()',c);
  const html=c.document.main.innerHTML;
  if(route==='qualidade'){
   assert.match(html,/Completude das viagens integradas/);
   assert.doesNotMatch(html,/Motivos da não integração/);
  }else{
   assert.match(html,/2 de 3 IDs com log/);
   assert.match(html,/Talhaoabc/);
   assert.match(html,/Campo obrigatório/);
   assert.doesNotMatch(html,/Completude das viagens integradas|Campo inválido/);
  }
 }
});

test('Visão diária compara por ID, inclui fila crítica e soma somente excessos',()=>{
 const rows=[100,200,0].map((plan,i)=>Object.assign(Array(38).fill(null),{
  0:'2026-12-21',1:'id'+i,2:'m'+i,3:'2026-12-21T06:00:00',4:'G1',5:'A',7:'B'+i,
  13:30,14:'2026-12-21T07:00:00',16:10,22:20,28:30,30:'2026-12-21T10:00:00',31:70,32:plan
 }));
 const c=context([{kind:'tempo',rows}]);
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8');
 c.location.hash='#tempo/diario';
 vm.runInNewContext(src+';startDashboard()',c);
 const html=c.document.main.innerHTML;
 assert.match(html,/Incluir fila crítica/);
 assert.match(html,/Ciclo Planejado<\/span><strong>150,0 min/);
 assert.match(html,/Ciclo médio no período<\/span><strong>160,0 min/);
 assert.match(html,/T4 médio<\/span><strong>70,0 min/);
 assert.match(html,/Horas perdidas<\/span><strong>1,00 h/);
 assert.equal(html.split('Δ +10,0').length-1,2);
 for(const title of ['Cascata do ciclo médio','Distribuição do ciclo','Real x estimado por bloco','Desvio por bloco · Top 5 acima','Desvio por bloco · Top 5 abaixo','Faixas de desvio','Pareto de blocos (horas perdidas)','Horas perdidas por grua'])
  assert.ok(html.includes(title));
 assert.doesNotMatch(html,/NaN|Infinity/);
});

test('Data inicial por tela e alternância de configuração',()=>{
 const rows=[Object.assign(Array(38).fill(null),{0:'2026-12-21',1:'id',2:'m',3:'2026-12-21T06:00:00',4:'G1',5:'A',14:'2026-12-21T07:00:00',16:10,30:'2026-12-21T10:00:00',31:30})];
 const c=context([{kind:'tempo',rows}]);
 let change;
 c.window.addEventListener=(ev,fn)=>{if(ev==='hashchange')change=fn;};
 c.location.hash='#tempo/carga';
 vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
 for(const [route,model] of Object.entries({carga:'loading',descarga:'end',distancia:'end',aderencia:'allocation',aderenciaDia:'allocation',qualidade:'allocation',diario:'allocation'})){
  c.location.hash='#tempo/'+route;change();
  assert.ok(c.document.main.innerHTML.includes('value="'+model+'" selected'),route);
 }
 for(const route of ['documentacao','parametros']){
  c.location.hash='#tempo/'+route;change();
  assert.ok(c.document.main.innerHTML.includes('href="#tempo/'+route+'" aria-current="page"'));
 }
});

test('Distância por trecho mantém amostras independentes e detalha até o prefixo',()=>{
 const rows=[[100,110,50,45],[100,90,50,null],[null,null,0,45]].map((leg,i)=>{
  const row=Object.assign(Array(44).fill(null),{0:'2026-12-21',1:'id'+i,3:'2026-12-21T08:00:00',6:'CM'+i,7:'B01',8:'M1',30:'2026-12-21T11:00:00',37:'P1'});
  return row.concat(leg);
 });
 const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/distancia';
 const source=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('let distanceFilters={};',`window.matrices=()=>{baseAudit={sheets:[],params:[],figures:[]};distanceReport();return Object.fromEntries(baseAudit.sheets.map(s=>[s.title,s.rows]));};let distanceFilters={};`);
 vm.runInNewContext(source+';startDashboard()',c);
 const sheets=c.window.matrices(),tree=sheets['Matriz por mesorregião'];
 assert.equal(tree.length,5);
 assert.deepEqual(Array.from(tree[0].slice(9)),[2,100,100,90,0,10,1,50,45,90,-5,0]);
 assert.deepEqual(Array.from(tree[1].slice(0,3)),['M1','B01',null]);
 assert.deepEqual(Array.from(tree[2].slice(0,3)),['M1','B01','CM0']);
 assert.deepEqual(Array.from(sheets['Matriz por destino'][0].slice(7)),Array.from(tree[0].slice(9)));
 assert.doesNotMatch(c.document.main.innerHTML,/NaN|Infinity/);
});

test('Status Carregamento · Operando, limite por hora, empate e virada do dia',async()=>{
 const z=new JSZip(),day='2026-12-27';
 const rows=[['Regiões','Máquina','TP','Início','Fim','Status','Operando']];
 const push=(a,b,status)=>rows.push(['X','te-01','TP',day+'T'+a+':00',day+'T'+b+':00','Outro',status]);
 push('00:00','00:31','Trabalhando S/ Envios');
 push('00:31','01:00','Fechada');
 push('01:00','01:30','Trabalhando');
 push('01:30','02:00','Reserva');
 push('02:00','02:14','Trabalhando');
 push('03:00','03:15','Reserva');
 push('04:00','04:30','Desconhecido');
 rows.push(['X','TE01','TP','27/12/2026 23:46','28/12/2026 00:16','Outro','Trabalhando']);
 z.file('xl/worksheets/sheet1.xml',rows.map(r=>'<row>'+r.map((v,i)=>'<c r="'+String.fromCharCode(65+i)+'1" t="inlineStr"><is><t>'+v+'</t></is></c>').join('')+'</row>').join(''));
 const file=new File([await z.generateAsync({type:'nodebuffer'})],'Teste.xlsx');
 const src=await Fonte.spreadsheet('status-carga',file);
 assert.equal(src.skipped,1);assert.equal(src.end,'2026-12-28');
 const a=TempoCiclo.statusAgenda([src,src],day).get('TE01');
 assert.deepEqual(a[0],{state:'Aberto',open:31,closed:29});
 assert.deepEqual(a.slice(1,5).map(x=>x.state),['','','Fechado','']);
 assert.equal(a[23].state,'');
 assert.equal(TempoCiclo.statusAgenda([src],'2026-12-28').get('TE01')[0].open,16);
 assert.equal(TempoCiclo.statusAgenda([{...src,archived:true}],day).size,0);
});
test('Status Carregamento · mesmo fundo, contagem e grua pela data do T2',()=>{
 const r=Array(44).fill(null),d='2026-12-27';
 Object.assign(r,{0:'2026-12-26',1:'x',2:'y',3:'2026-12-26T23:00:00',4:'G',36:'TE01',20:d+'T00:05:00',21:d+'T00:25:00',22:20,29:d+'T01:00:00',30:d+'T02:00:00',31:60,37:'MA23',42:'MA23'});
 function view(route,rows){
  const c=context([{kind:'tempo',rows:[r]},{kind:'status-carga',rows}]);c.location.hash='#tempo/'+route;
  vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
  return c.document.main.innerHTML;
 }
 const rows=[[d,'TE01','Aberto',d+'T00:00:00',d+'T00:30:00'],[d,'TE01','Fechado',d+'T01:00:00',d+'T01:30:00']];
 const a=view('carga',rows),b=view('carga',[]);
 const cells=html=>html.match(/class="field-arrivals".*?<\/table>/s)[0];
 assert.match(cells(a),/solid #45b800[^>]*>1</);
 assert.match(cells(a),/solid #ed302c[^>]*>0</);
 const plain=s=>cells(s).replace(/title="[^"]+"/g,'').replace(/outline:2px solid #[a-f0-9]+;outline-offset:-2px;/g,'');
 assert.equal(plain(a),plain(b));
 assert.match(view('descarga',rows),/title="MA23">Pátio de Castro/);
 const cargo=view('parametros',rows);
 assert.match(cargo,/Carregamento T2/);
 assert.doesNotMatch(cargo,/data-yard-code|data-crane=|data-status-from/);
 const yard=view('parametros/descarga',rows);
 assert.match(yard,/Adicionar destino/);
 assert.match(yard,/data-yard-code[^]*MA23[^]*data-yard-bound/);
 assert.doesNotMatch(yard,/data-crane=|data-status-from|data-limit /);
 assert.match(view('parametros/gruas',rows),/data-crane="TE01"/);
 assert.match(view('parametros/status',rows),/data-status-from/);
});

test('Distorções dão o mesmo peso a cada grua por coluna',()=>{
 const result=TempoCiclo.distortions([{name:'A',parts:[0,0,10,10],n:100},{name:'C',parts:[0,10,20,30],n:1}]);
 assert.equal(result.length,2);
 assert.equal(result[0].label,'Amarração');
 assert.equal(result[0].reference,20);
 assert.equal(result[0].percent,50);
 assert.equal(result[1].percent,100/3);
});
test('Duração por status respeita meia-noite, reimportação e de/para',()=>{
 const a='2026-12-28',b='2026-12-29';
 const file={kind:'status-carga',rows:[[a,'G1','Aberto',a+'T23:45:00',b+'T00:45:00','Fila',40]]};
 const minutes=(x,y,p,k)=>TempoCiclo.statusTotals([file,file],x,y,p).byMachine.get('G1').values.get(k);
 assert.equal(minutes(a,a,TempoCiclo.statusPairs,'Trabalhando'),10);
 assert.equal(minutes(b,b,TempoCiclo.statusPairs,'Trabalhando'),30);
 assert.equal(minutes(a,b,[['Fila','Outra']],'Outra'),40);
});
test('Diário e acumulado usam a mesma média de campo em 28/12 (exemplo sintético)',()=>{
 const data=(()=>{let rows=Array.from({length:50},(_,i)=>{let r=Array(44).fill(null),d=i<25?'2026-12-28':'2026-12-29';Object.assign(r,{0:d,1:'v'+i,2:'m'+i,3:d+'T00:00:00',4:'G'+i%3,5:'P'+i,6:'P'+i,8:'M',17:d+'T07:00:00',19:10,20:d+'T07:10:00',22:i<25?(i<12?25:24):15,23:d+'T07:35:00',25:10,29:d+'T10:00:00',30:d+'T11:00:00',31:i+35,37:'MA01',38:'RF01'});return r});return [{kind:'tempo',rows},{kind:'status-carga',rows:[['2026-12-29','G1','Aberto','2026-12-29T07:00:00','2026-12-29T07:30:00','Fila',30]]}]})();
 data[0].rows.length=25;
 function render(route){
  const c=context(data);c.location.hash='#tempo/'+route;
  vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
  return c.document.main.innerHTML;
 }
 assert.match(render('carga'),/44,48/);
 assert.match(render('carga/acumulado'),/44,48/);
 assert.match(render('descarga/acumulado'),/Tempo de descarga mensal[\s\S]*Tempo de descarga diário/);
});
test('Distorções por percentual excluem nulos e zeros em todas as etapas',()=>{
 const rows=Array.from({length:25},(_,i)=>({name:'G'+i,parts:[0,15,25,i===0?6.7:6.5]}));
 rows.push({name:'G25',parts:[0,20,30,37]},{name:'CF0009',parts:[0,0,null,18.6]},{name:'B',parts:[0,null,0,0]});
 const result=TempoCiclo.distortions(rows);
 assert.equal(result[0].label,'Amarração');
 assert.equal(result[1].n,27);
 assert.equal(result[1].reference.toFixed(2),'8.09');
 assert.equal(result[1].actual,18.6);
 assert.equal(Math.round(result[1].percent),130);
 assert.equal(result[2].label,'Fila de carga');
 assert.equal(result[3].label,'Carregamento');
});
test('Detalhe e participação por grua e Modal nas duas visões de descarga',()=>{
 const d='2026-12-28',rows=['G1','G2','G3'].map((name,i)=>{
  const r=Array(44).fill(null);
  Object.assign(r,{0:d,1:'v'+i,2:'m'+i,3:d+'T00:00:00',4:name,5:'P'+i,6:'P'+i,20:d+'T07:10:00',22:25,29:d+'T10:00:00',30:d+'T11:00:00',31:35+i,37:'MA01'});
  return r;
 });
 const c=context([{kind:'tempo',rows},{kind:'status-carga',rows:[
  [d,'G1','Aberto',d+'T00:00:00',d+'T00:30:00','Fila',30],
  [d,'G1','Fechado',d+'T00:30:00',d+'T02:00:00','Lavagem',90],
  [d,'G2','Fechado',d+'T00:30:00',d+'T02:00:00','Lavagem',90]
 ]}]);
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',`window.view=route=>{
  location.hash='#tempo/'+route;
  mapping.set('G2',['Campo','Madeira']);
  tempoDayFilters.descarga.modal=accFilters.descarga.modal='Madeira';
  if(route==='carga/acumulado')accFilters.carga.dimension='G1';
  baseAudit={sheets:[],params:[],figures:[]};
  return [tempoReport(),baseAudit.sheets,statusReport('2026-12-28','2026-12-28','G1')];
 };const loadOptions=`);
 vm.runInNewContext(src+';startDashboard()',c);
 const [html,,detail]=c.window.view('carga');
 assert.doesNotMatch(html,/Horas por grua e status/);
 assert.match(html,/>%H Trab\./);
 assert.match(html,/data-agenda="G1"[^]*?<td>25,0%<\/td>/);
 assert.match(html,/data-agenda="G2"[^]*?<td>0,0%<\/td>/);
 assert.match(html,/data-agenda="G3"[^]*?<td>—<\/td>/);
 assert.match(detail,/G1.*0:30.*1:30.*2:00/);
 assert.doesNotMatch(detail,/G2/);
 assert.match(c.window.view('carga/acumulado')[0],/data-hours="G1"/);
 for(const route of ['descarga','descarga/acumulado']){
  const [html,sheets]=c.window.view(route);
  assert.match(html,/Modal<select[^]*?value="Madeira" selected/);
  const trips=sheets.find(s=>s.title===(route==='descarga'?'Descarga T4':'Viagens do acumulado')).rows;
  assert.equal(trips.length,1);
  assert.ok(trips[0].includes('v1'));
 }
});
test('Disponibilidade com duas abas, exportação de intervalos e dispersão local por destino',()=>{
 const day='2026-12-28',rows=['MA01','MA23'].map((site,i)=>{
  const r=Array(44).fill(null);
  Object.assign(r,{0:day,1:'v'+i,2:'m'+i,3:day+'T00:00:00',4:'G1',6:'F'+i,29:day+'T10:00:00',30:day+'T11:00:00',31:60+i*60,37:site,39:'AAA'+i,40:'Operador'});
  return r;
 });
 const c=context([{kind:'tempo',rows}]);c.Produtividade=require('../produtividade.js');
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',`window.timeline=(i,parts)=>pfTimeline({...pf.visible[i],parts:parts||pf.visible[i].parts});window.testView=(route,v=0)=>{
  location.hash='#tempo/'+route;pf.ready=true;pf.events=[];pf.view=v;
  tempoDayFilters.descarga.scatter='MA01';
  baseAudit={sheets:[],params:[],figures:[]};
  return [tempoReport(),Object.fromEntries(baseAudit.sheets.map(s=>[s.title,s.rows]))];
 };const loadOptions=`);
 vm.runInNewContext(src+';startDashboard()',c);
 const [page,sheets]=c.window.testView('produtividade');
 assert.equal((page.match(/class="kpi"/g)||[]).length,8);
 assert.equal((page.match(/data-pf-view=/g)||[]).length,2);
 assert.match(page,/Visão Gerencial.*Dados Bruto/);
 assert.match(page,/Meta de 80%/);
 assert.equal(sheets['Intervalos por frota e dia'].length,6);
 assert.equal(sheets['Frota por dia'][0][17],24);
 const raw=c.window.testView('produtividade',1)[0];
 assert.match(raw,/T0 improdutivo/);
 assert.match(raw,/data-pf-time="1"/);
 const timeline=c.window.timeline(1);
 assert.match(timeline,/Linha do tempo · F1/);
 assert.match(timeline,/class="av-time-track"/);
 assert.match(timeline,/class="av-time-legend"/);
 assert.doesNotMatch(timeline,/class="av-(track|legend)"/);
 assert.match(page,/class="av-track"/);
 assert.match(page,/class="av-legend"/);
 const keys=[...timeline.matchAll(/<span><i class="([^"]*)" style="background-color:(#[a-f0-9]+)"><\/i>(T[0-4] (?:im)?produtivo)/g)];
 assert.equal(keys.length,8);
 assert.equal(new Set(keys.map(m=>m[2])).size,8);
 for(const [,cls,,label] of keys)assert.equal(cls==='av-hatch',label.includes('improdutivo'));
 const swatch=label=>keys.find(m=>m[3]===label)[2];
 const colors=[...timeline.matchAll(/height:100%;background-color:(#[a-f0-9]+)/g)].map(m=>m[1]);
 assert.deepEqual(colors,['T0 improdutivo','T4 produtivo','T0 improdutivo'].map(swatch));
 assert.equal((timeline.match(/class="av-span"/g)||[]).length,3);
 assert.equal((timeline.match(/<span>\d{2}h<\/span>/g)||[]).length,24);
 assert.match(timeline,/T0 · 00:00:00 – 10:00:00/);
 assert.match(timeline,/T4 · 10:00:00 – 11:00:00/);
 assert.match(timeline,/T0 · 11:00:00 – 24:00:00/);
 const midnight=c.Produtividade.stamp(day+'T00:00:00');
 const split=c.window.timeline(1,[
  {stage:'T1',a:midnight,b:midnight+3600,prod:2700,lost:900},
  {stage:'T3',a:midnight+3600,b:midnight+86400,prod:3600,lost:79200}
 ]);
 assert.equal((split.match(/class="av-span"/g)||[]).length,4);
 assert.match(split,/T1 · 00:00:00 – 00:45:00 · Fim estimado/);
 assert.match(split,/T1 · 00:45:00 – 01:00:00 · Início estimado/);
 assert.match(split,/T3 · 01:00:00 – 02:00:00 · Fim estimado/);
 assert.match(split,/T3 · 02:00:00 – 24:00:00 · Início estimado/);
 assert.deepEqual([...split.matchAll(/height:100%;background-color:(#[a-f0-9]+)/g)].map(m=>m[1]),
  ['T1 produtivo','T1 improdutivo','T3 produtivo','T3 improdutivo'].map(swatch));
 assert.equal((raw.match(/class="kpi"/g)||[]).length,6);
 assert.match(raw,/4,2%/);assert.match(raw,/95,8%/);
 assert.doesNotMatch(raw,/h improdutivas<\/small>/);
 assert.equal(sheets['Frota por dia'][0][10],1);
 assert.equal(sheets['Frota por dia'][0][12],23);
 assert.match(page,/4,2% produtivo/);
 const [yard,audit]=c.window.testView('descarga');
 assert.match(yard,/over-goal/);assert.match(yard,/\(1 registro\)/);
 assert.doesNotMatch(yard,/Com quatro ou mais/);
 assert.match(yard,/data-scatter="MA01" aria-pressed="true"/);
 assert.match(yard,/data-scatter="MA23" aria-pressed="false"/);
 assert.equal(audit['Descarga T4'].length,2);
});
test('Carregamento · filas zeradas, média de amarração por dia e conferência dos outliers',()=>{
 const make=(i,d,queue,load,tie,critical=null)=>{
  const day='2026-12-'+d;
  return Object.assign(Array(44).fill(null),{0:day,1:'id'+i,2:'m'+i,3:day+'T01:00:00',4:'G'+i,5:'CM'+i,16:critical,19:queue,20:day+'T05:00:00',22:load,25:tie});
 };
 const rows=[make(1,27,null,21,12),make(2,27,20,21,15),make(3,27,null,21,null,151),
  make(4,28,null,20,8),make(5,28,null,20,null),make(6,29,101,51,41),make(7,29,100,50,null)];
 const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/carga';
 const onInput=[];
 c.document.main.addEventListener=(type,fn)=>{if(type==='input')onInput.push(fn)};
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',`window.bands=outlierBands;window.inspectT2=(mode,all=false,crit='off',stage='')=>{
  location.hash='#tempo/carga'+mode;tempoDayFilters.carga.day='2026-12-27';dateModel='loading';tempoOptions.critical=crit;
  outFilter.stage=stage;outFilter.view=all==='none'?'none':all?'all':'only';charts.length=0;baseAudit={sheets:[],params:[],figures:[]};
  const html=tempoReport();return {html,draw:charts[0],s:Object.fromEntries(baseAudit.sheets.map(x=>[x.title,x.rows]))}
 };const loadOptions=`);
 vm.runInNewContext(src+';startDashboard()',c);
 const daily=c.window.inspectT2('');
 assert.match(daily.html,/41,17 min/);
 const item=daily.s['Viagens consolidadas'].find(r=>r[2]==='id3');
 assert.deepEqual([item[0],item[1],item[10],item[11],item[14],item[21],item[22]],[34.5,21,0,0,13.5,null,true]);
 const acc=c.window.inspectT2('/acumulado').s['Viagens do acumulado'];
 assert.deepEqual(Array.from(acc,r=>r[5]),[33,56,34.5,28,28,150]);
 const audit=c.window.inspectT2('/outlier');
 assert.match(audit.html,/Apenas outliers/);
 assert.equal(audit.s['Auditoria T2'].length,1);
 assert.equal(audit.s['Auditoria T2'][0][10],null);
 assert.equal(c.window.inspectT2('/outlier',false,'on').s['Auditoria T2'].length,2);
 const all=c.window.inspectT2('/outlier',true);
 assert.equal(all.s['Auditoria T2'].length,7);
 assert.match(all.html,/<mark>13,50/);
 assert.equal(rows[2][25],null);

 const show=(stage,view=false)=>c.window.inspectT2('/outlier',view,'off',stage);
 assert.equal(show('','none').s['Auditoria T2'].length,6);
 assert.equal(show('0').s['Auditoria Fila crítica'][0][5],151);
 assert.equal(show('3',true).s['Auditoria Amarração'].length,4);
 assert.equal(show('3','none').s['Auditoria Amarração'].length,3);
 assert.equal(show('3').s['Auditoria Amarração'][0][5],41);
 assert.equal(show('1','none').s['Auditoria Fila de carga'].length,2);
 const loading=show('2','none');
 assert.equal(loading.s['Auditoria Carregamento'].length,6);
 assert.match(loading.html,/5 \(83%\)/);
 assert.doesNotMatch(loading.html,/Etapa fora do limite/);
 const axis=[],ys=[],ctx=new Proxy({fillText:t=>axis.push(t),arc:(x,y)=>ys.push(y)},{get:(o,k)=>o[k]||(()=>{})});
 const canvas={getBoundingClientRect:()=>({width:600,height:320}),getContext:()=>ctx};
 loading.draw(canvas);
 assert.deepEqual(axis.slice(0,8),['0','10','20','30','40','50','60','>60']);
 axis.length=ys.length=0;
 audit.draw(canvas);
 assert.equal(axis[7],'>180');
 assert.equal(ys[0],12);
 const bands=c.window.bands([0,15,30,45,60,90,120,180,240,300,360,480,600,710,720,721,5000,null].map(total=>({total})));
 assert.deepEqual(Array.from(bands,b=>b[1]),[2,1,1,1,1,1,1,1,1,1,1,1,2,2]);
 assert.ok(Math.abs(bands.reduce((a,b)=>a+b[2],0)-100)<1e-9);

 assert.equal(bands.at(-1)[3],100);
 assert.equal(bands[1][3],300/17);
 assert.equal(c.window.bands([{total:null}])[0][3],null);
 assert.match(loading.html,/5 \(83%\)<\/b><b>83%/);
 assert.match(loading.html,/Acumulado/);
 assert.match(all.html,/Limites, ocorrências e impacto dos outliers por etapa/);
 assert.match(all.html,/Viagens afetadas/);
 assert.match(all.html,/Máximo fora/);
 const input={dataset:{otAxis:'2'},validity:{},closest:()=>({querySelector:()=>canvas})};
 canvas.dataset={chart:'0'};
 const calibrate=value=>{
  axis.length=ys.length=0;
  input.value=value;input.valueAsNumber=Number(value);
  for(const listener of onInput)listener({target:input});
 };
 calibrate('21');
 assert.equal(axis[7],'>21');
 assert.equal(ys.filter(y=>y===12).length,1);
 assert.equal(show('2','none').s['Auditoria Carregamento'].length,6);
 assert.match(show('2','none').html,/Linha >21 min · 1 viagem/);
 assert.match(show('',true).html,/Linha >180 min/);
 assert.match(show('2','none').html,/data-ot-axis="2" value="21"/);
 calibrate('0');
 assert.equal(axis.length,0);
 calibrate('3');
 assert.deepEqual(axis.slice(0,5),['0','1','2','3','>3']);
 calibrate('');
 assert.equal(axis[7],'>60');
});

test('Descarga · acumulado por pátio, dias sem chegada, dispersão e auditoria T4',()=>{
 const make=(i,site,m,d=1)=>{
  const day='2026-12-0'+d;
  return Object.assign(Array(44).fill(null),{0:day,1:'id'+i,2:'max'+i,3:day+'T01:00:00',6:'CM'+i,29:day+'T06:00:00',30:day+'T07:00:00',31:m,37:site});
 };
 const rows=[make(1,'MA01',15),make(2,'OR01',240),make(3,'MA23',30.5,3),make(4,null,40),
  make(5,'   ',800),make(6,'MA01',14),make(7,'MA23',241),make(8,'MA01',null),make(9,null,null)];
 const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/descarga/acumulado';
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',`window.inspectYard=(mode,view='only',cause='',include=false)=>{
  location.hash='#tempo/descarga/'+mode;
  yardAuditFilter.view=view;yardAuditFilter.cause=cause;
  accFilters.descarga.outliers=include?'incluir':'excluir';
  accFilters.descarga.scatter='MA01';
  baseAudit={sheets:[],params:[],figures:[]};
  const html=tempoReport();return {html,s:Object.fromEntries(baseAudit.sheets.map(x=>[x.title,x.rows]))};
 };const loadOptions=`);
 vm.runInNewContext(src+';startDashboard()',c);
 const run=c.window.inspectYard;
 const {html,s}=run('acumulado');
 assert.match(html,/class="kpis"[^]*Tempo de descarga mensal[^]*Dez-26[^]*Tempo de descarga diário/);
 assert.doesNotMatch(html,/Resultados mensais|Horas perdidas por origem|Sem destino|NaN/);
 const plots=html.slice(html.indexOf('Tempo de descarga mensal'),html.indexOf('Tempo diário por origem'));
 assert.doesNotMatch(plots.replace(/<[^>]*>/g," "),/\d,\d/);
 assert.match(plots,/95 min · 3 viagens/);
 assert.match(html,/Fábricas[^]*Monte Alegre[^]*Puma[^]*Pátios externos[^]*Pátio de Castro/);
 assert.match(html,/Chegadas por hora e destino · média diária[^]*Distribuição das viagens por faixa de T4[^]*Dispersão · hora de início/);
 assert.match(html,/data-scatter="MA01" aria-pressed="true"/);
 assert.equal(s['Viagens do acumulado'].length,3);
 assert.equal(s['Chegadas médias por hora'].find(r=>r[0]==='Monte Alegre')[7],2/3);
 assert.equal(s['T4 diário · Pátios externos'][1][1],null);
 assert.equal(s['T4 diário · Pátios externos'][2][1],30.5);
 assert.equal(run('acumulado','all','',true).s['Viagens do acumulado'].length,7);
 const audit=run('outlier');
 assert.match(audit.html,/data-ot-axis="5"[^]*Acumulado[^]*Conferência por viagem/);
 assert.equal(audit.s['Auditoria T4'].length,5);
 assert.equal(audit.s['Auditoria T4'].find(r=>r[11]==='id5')[10],'Sem destino · Acima do máximo');
 assert.equal(run('outlier','all').s['Auditoria T4'].length,9);
 assert.equal(run('outlier','none').s['Auditoria T4'].length,3);
 assert.equal(run('outlier','only','missing').s['Auditoria T4'].length,3);
 assert.equal(run('outlier','only','high').s['Auditoria T4'].length,2);
});

test('Descarga · limites por código, herança do padrão, gráficos e filtro por modal',()=>{
 const day='2026-12-28',sites=['MA01','MA20','MA34','OR01','MA23','MA55',null];
 const rows=sites.map((site,i)=>Object.assign(Array(44).fill(null),{0:day,1:'v'+i,2:'m'+i,3:day+'T01:00:00',4:i<4?'A':'B',6:'F'+i,29:day+'T05:00:00',30:day+'T06:00:00',31:60,37:site}));
 const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/descarga';
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',`window.checkY=(mode,modal='')=>{
  applyDestinations(defaultDestinations.map(p=>p[0]==='MA01'?[...p,20,59]:p[0]==='MA23'?[...p,61,80]:p[0]==='MA20'?[...p,60,60]:p));
  mapping.set('A',['Campo','Madeira']);mapping.set('B',['Campo','Curta']);
  location.hash='#tempo/descarga/'+mode;
  accFilters.descarga.modal=modal;
  baseAudit={sheets:[],params:[],figures:[]};
  return [tempoReport(),Object.fromEntries(baseAudit.sheets.map(x=>[x.title,x.rows]))]
 };const loadOptions=`);
 vm.runInNewContext(src+';startDashboard()',c);
 const run=c.window.checkY;
 const daily=run('')[1]['Descarga T4'];
 assert.deepEqual(Array.from(daily,r=>r.at(-1)),[false,true,true,true,false,true,false]);
 const [html,acc]=run('acumulado');
 assert.equal(acc['Viagens do acumulado'].length,4);
 const charts=html.slice(html.indexOf('Tempo de descarga mensal'),html.indexOf('Tempo diário por origem'));
 assert.doesNotMatch(charts,/>min<|>viagens<|eixo direito/);
 assert.equal((charts.match(/class="bar-values"[^>]*><text[^>]*>60<\/text>/g)||[]).length,2);
 assert.match(charts,/60 min · 4 viagens/);
 const origins=html.slice(html.indexOf('Tempo diário por origem'),html.indexOf('Chegadas por hora e destino'));
 assert.match(origins,/Fábricas [^]*Balança Aeroporto[^]*Estrada E[^]*Puma[^]*class="yard-series"[^]*Pátios externos[^]*Pátio de Pitanga/);
 assert.doesNotMatch(origins,/stroke-dasharray|<rect |Meta /);
 const out=run('outlier')[1];
 assert.equal(out['Auditoria T4'].length,3);
 assert.ok(out['Auditoria T4'].some(x=>x[2]==='MA01'&&x[10]==='Acima do máximo'));
 assert.ok(out['Auditoria T4'].some(x=>x[2]==='MA23'&&x[10]==='Abaixo do mínimo'));
 const [wood]=run('acumulado','Madeira');
 assert.match(wood,/Balança Aeroporto/);assert.doesNotMatch(wood,/Pátio de Pitanga/);
});

test('Disponibilidade · filtros relacionais de transportadora, modal e frota nas duas abas',()=>{
 const c=context([]);c.Produtividade=require('../produtividade.js');
 c.fixtureFleet=[['BOBIG','Madeira','BOB01'],['BOBIG','Curta','BOB02'],['BIOMATA','Longa','BMT01']].map(([op,modal,k],i)=>({op,modal,k,day:'2026-12-28',unit:k,p:'ABC'+i,stage:'T0',a:0,len:86400,prod:0,lost:86400,plan:0,gap:86400}));
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',`window.fleetPage=(view,q)=>{
  pf.ready=true;pf.view=view;pf.filter=q;pf.mapping=mapping;pf.range='|';pf.cache=Produtividade.daily(fixtureFleet);
  return pfReport().split('</nav>')[1].split('</div>')[0]
 };const loadOptions=`);
 vm.runInNewContext(src+';startDashboard()',c);
 for(const v of [0,1]){
  const page=q=>c.window.fleetPage(v,q);
  const bob=page({op:'BOBIG'});
  assert.match(bob,/BOB01[^]*BOB02/);assert.doesNotMatch(bob,/BMT01|Longa/);
  const wood=page({modal:'Madeira'});
  assert.match(wood,/BOBIG[^]*BOB01/);assert.doesNotMatch(wood,/BIOMATA|BOB02|BMT01/);
  assert.doesNotMatch(page({k:'BMT01'}),/BOBIG|Madeira/);
  assert.match(page({}),/BMT01/);
 }
});

test('Parâmetros · salvar cada aba mantém as configurações das outras três',async()=>{
 const c=context([]);c.location.hash='#tempo/parametros';
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',`window.trySave=async route=>{
  location.hash='#tempo/parametros'+route;
  configVersion??=1;
  await saveTempo({});
 };const loadOptions=`);
 vm.runInNewContext(src+';startDashboard()',c);
 const status={},saved=[];
 c.fetch=async(url,{body})=>{saved.push(JSON.parse(body));return {ok:true,json:async()=>({revision:saved.length+1})}};
 c.document.main.querySelector=()=>status;
 const fields={
  '[data-limit]':TempoCiclo.limits.flat().map(v=>({value:String(v??''),checkValidity:()=>true})),
  '[data-yard-limit]':[15,240].map(valueAsNumber=>({valueAsNumber,checkValidity:()=>true})),
  '#yard-names tr':[{querySelector:key=>({value:key==='[data-yard-code]'?'ma01':'Monte Alegre'}),querySelectorAll:()=>[20,70].map(valueAsNumber=>({valueAsNumber}))}],
  '[data-crane]':[{value:'Campo',dataset:{crane:'G1'}}],'[data-modal]':[{value:'Madeira'}],
  '[data-status-from]':[{dataset:{statusFrom:'Fila'},value:'Trabalhando'}]
 };
 const routes=['/descarga','/gruas','/status',''];
 for(const [i,page] of routes.entries()){
  c.document.main.querySelectorAll=k=>k.includes(['yard','crane','status','limit'][i])||i===1&&k==='[data-modal]'?fields[k]||[]:[];
  await c.window.trySave(page);
  assert.equal(status.textContent,'Parâmetros salvos.');
  assert.equal(saved[i].revision,i+1);
  assert.deepEqual(saved[i].grid[3],[['MA01','Monte Alegre',20,70]]);
 }
 assert.deepEqual(saved.at(-1).grid[1],[['G1','Campo','Madeira']]);
 assert.deepEqual(saved.at(-1).grid[4],[['Fila','Trabalhando']]);
});

test('Ciclo · valores nas barras sem escalas laterais, linhas por origem e produtividade de 21 horas',()=>{
 const rows=Array.from({length:42},(_,i)=>{
  const day=i<21?'2026-12-27':'2026-12-28';
  return Object.assign(Array(44).fill(null),{0:day,1:'id'+i,2:'m'+i,3:day+'T01:00:00',4:'G1',6:'P'+i,19:10,20:day+'T06:10:00',22:25,25:8,29:day+'T09:00:00',30:day+'T10:00:00',31:60,37:i%2?'OR01':'MA23'});
 });
 const render=route=>{
  const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/'+route;
  vm.runInNewContext(fs.readFileSync(path.join(root,'painel.js'),'utf8')+';startDashboard()',c);
  return c.document.main.innerHTML;
 };
 const daily=render('carga'),load=render('carga/acumulado'),yard=render('descarga/acumulado');
 assert.match(daily,/class="crane-times"/);
 assert.match(daily,/viagens válidas ÷ 21 horas[^]*1,00 cm\/h/);
 assert.doesNotMatch(load,/Composição do tempo de campo|Resultados mensais|Desempenho por grua|Maior média diária|<span>P90</);
 assert.match(load,/Tempo médio<\/span><strong>43,00 min[^]*Fila de carga<\/span><strong>10,00 min[^]*Carregamento<\/span><strong>25,00 min[^]*Amarração<\/span><strong>8,00 min[^]*Tempo de carregamento mensal/);
 for(const [html,n] of [[render('descarga'),1],[load,4],[yard,4]]){
  const graphs=[...html.matchAll(/<svg role="img" aria-label="(?:Médias em minutos|Horas perdidas) e volume em viagens"[^]*?<\/svg>/g)].map(m=>m[0]);
  assert.equal(graphs.length,n);
  for(const g of graphs){
   assert.doesNotMatch(g,/>min<|>viagens<|<text x="26" /);
   assert.match(g,/<polyline[^]*<circle[^]*<title>\d+ viagens<\/title>[^]*class="bar-values"[^>]*><text/);
   assert.doesNotMatch(g.split('<g class="bar-values"')[0].replace(/<text [^>]*y="213">[^<]*<\/text>/g,''),/<text /);
  }
 }
 const lines=yard.slice(yard.indexOf('Tempo diário por origem'),yard.indexOf('Chegadas por hora e destino'));
 assert.equal((lines.match(/class="yard-series" d="M[^"]+L/g)||[]).length,2);
 assert.doesNotMatch(lines,/<rect /);
});

test('Descarga acumulada · mapas separam fim e início do T4 e respeitam os filtros',()=>{
 const make=(id,start,end,min,site='MA01')=>{
  const ts=v=>'2026-12-'+v+':00';
  return Object.assign(Array(44).fill(null),{0:ts(start).slice(0,10),1:'id'+id,2:'m'+id,3:ts(start),6:'CM'+id,29:ts(start),30:ts(end),31:min,37:site});
 };
 const rows=[make(1,'14T23:30','15T01:00',90),make(2,'15T06:00','15T07:00',60),
  make(3,'16T23:30','17T00:20',50),make(4,'16T12:00','16T13:00',60,'OR01'),
  make(5,'16T12:00','16T13:00',60,null),make(6,'16T12:00','16T13:00',null),
  make(7,'16T08:00','16T14:00',360)];
 const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/descarga/acumulado';
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',`window.maps=(dimension='',outliers='excluir',from='2026-12-15')=>{
  dateModel='end';Object.assign(accFilters.descarga,{from,to:'2026-12-16',dimension,outliers});
  baseAudit={sheets:[],params:[],figures:[]};
  const html=tempoReport();return {html,s:Object.fromEntries(baseAudit.sheets.map(x=>[x.title,x.rows]))};
 };const loadOptions=`);
 vm.runInNewContext(src+';startDashboard()',c);
 const {html,s}=c.window.maps();
 assert.match(html,/Tempo diário por destino[^]*1 de 1[^]*0 de 1[^]*Chegadas por hora e destino · volume acumulado[^]*terminaram nele · <b>1[^]*terminaram depois · <b>1/);
 assert.equal(html.split('Dispersão · hora de início').length,2);
 const daily=s['T4 por destino e dia'],total=s['Entradas T4 por hora'].at(-1);
 assert.equal(daily.length,2);
 assert.equal(daily.find(x=>x[0]==='MA01')[3],75);
 assert.equal(total.at(-1),3);
 for(const h of [6,12,23])assert.equal(total[h+1],1);
 assert.equal(c.window.maps('','incluir').s['Entradas T4 por hora'].at(-1).at(-1),5);
 assert.equal(c.window.maps('OR01').s['Entradas T4 por hora'].at(-1).at(-1),1);
});

test('T2 · amarração estimada usa o dia inteiro mesmo com ID, grua, tipo ou modal',()=>{
 const make=(id,grua,tie,day='2026-12-21')=>Object.assign(Array(44).fill(null),{
  0:day,1:id,2:'m'+id,3:day+'T01:00:00',4:grua,5:'CM'+id,17:day+'T04:00:00',19:40,20:day+'T05:00:00',22:14,25:tie
 });
 const rows=[make('alvo','G1',null),make('a','G1',10),make('b','MA02',24),make('c','G1',50),make('d','G2',null,'2026-12-22')];
 const c=context([{kind:'tempo',rows}]);c.location.hash='#tempo/carga';
 const src=fs.readFileSync(path.join(root,'painel.js'),'utf8').replace('const loadOptions=',`window.tieCheck=(mode='',unit='',search='',type='',modal='')=>{
  location.hash='#tempo/carga'+mode;dateModel='loading';mapping.set('MA02',['Pátio','Curta']);
  Object.assign(loadOptions,{type,modal});
  Object.assign(tempoDayFilters.carga,{day:'2026-12-21',dimension:unit,search});
  accFilters.carga.dimension=unit;outFilter.unit=unit;outFilter.view='all';
  baseAudit={sheets:[],params:[],figures:[]};const html=tempoReport();
  return {html,s:Object.fromEntries(baseAudit.sheets.map(x=>[x.title,x.rows]))}
 };const loadOptions=`);
 vm.runInNewContext(src+';startDashboard()',c);
 for(const filters of [[],['G1'],['','alvo'],['','','Campo'],['','','','Longa'],['G1','alvo','Campo','Longa']]){
  const {html,s}=c.window.tieCheck('',...filters);
  const r=s['Viagens consolidadas'].find(x=>x[2]==='alvo');
  assert.deepEqual([r[0],r[1],r[14],r[21],r[22]],[71,54,17,null,true]);
  assert.match(html,/Amarração estimada em 17,00 min/);
 }
 const acc=c.window.tieCheck('/acumulado','G1').s['Viagens do acumulado'];
 const r=acc.find(x=>x[1]==='alvo');
 assert.deepEqual([r[5],r[10],r[11],r[12],r[13]],[71,17,54,null,true]);
 assert.equal(acc.find(x=>x[1]==='a')[5],64);
 assert.equal(acc.find(x=>x[1]==='c')[13],false);
 const d=c.window.tieCheck('/acumulado').s['Viagens do acumulado'].find(x=>x[1]==='d');
 assert.deepEqual([d[5],d[10],d[13]],[54,null,false]);
 const audit=c.window.tieCheck('/outlier','G1').s['Auditoria T2'].find(x=>x[14]==='alvo');
 assert.deepEqual([audit[10],audit[11]],[71,17]);
});
