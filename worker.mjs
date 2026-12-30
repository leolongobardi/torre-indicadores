import {authorize,allowed,denied,audit} from './auth.mjs';
import {telemetria} from './telemetria.mjs';
const maxBody=11_000_000;
const idPattern=/^[a-f0-9]{64}$/;
const calendar=/^\d{4}-\d{2}-\d{2}$/;
const commitCondition='EXISTS (SELECT 1 FROM catalogue WHERE stamp = ?)';
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(error,status)=>json({error},status);
const headers='id, kind, name, date_start AS start, date_end AS end, imported_at AS imported, row_count AS count, skipped';

function goodMeta(s,id){
 return s?.id===id&&['fuel','cycle','status-carga','fence','loading','patio','tempo','realizado'].includes(s.kind)&&typeof s.name==='string'&&s.name.length>0&&s.name.length<260&&
 calendar.test(s.start)&&calendar.test(s.end)&&s.start<=s.end&&[s.count,s.skipped].every(n=>Number.isSafeInteger(n)&&n>=0)&&s.count>0&&s.count<=500000;
}
const chunk=(db,id,seq,encoded,stamp)=>db.prepare(
 'INSERT INTO source_chunks SELECT ?, ?, ? WHERE '+commitCondition
).bind(id,seq,encoded,stamp);

const textCell = value => value === null || (typeof value === 'string' && value.length <= 512 && !/[<>\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value));
const numberCell = value => value === null || Number.isFinite(value);
const timestamp = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(value);
function validRow(r,kind) {
 if (!Array.isArray(r) || typeof r[0] !== 'string' || !calendar.test(r[0])) return false;
 // Novo extrato preserva destino_klaze, destino_realizado e Destino_SMART em 41–43.
 // O destino efetivo no índice 37 deve corresponder à prioridade usada pelo importador.
 if(kind==='tempo'&&r.length===44&&r[37]!==((typeof r[42]==='string'&&r[42].trim())||(typeof r[41]==='string'&&r[41].trim())||null))return false;
 if(kind==='tempo'&&r.length===48){
  if(!r.slice(44).every(numberCell))return false;
  // Arquivos sem as duas novas colunas ainda podem usar Destino_SMART.
  if(!r[41]&&!r[42]&&r[37]===r[43])return validRow(r.slice(0,41),kind)&&textCell(r[41])&&textCell(r[42]);
  return validRow(r.slice(0,44),kind);
 }
 if(kind==='tempo'&&[36,37,38,39,40,41,44].includes(r.length))return !!r[1]&&timestamp(r[3])&&r[3].startsWith(r[0])&&
  r.every((v,i)=>i===3||(i>=11&&i<=31&&(i-11)%3!==2)?v===null||timestamp(v):i>=11&&i!==34&&i<36?numberCell(v):textCell(v));
 if(kind==='tempo')return (r.length===16||(r.length===20&&r.slice(16).every(textCell)))&&[1,2,3,5,13,14,15].every(i=>textCell(r[i]))&&Boolean(r[5])&&
  [1,2,3,4].includes(r[4])&&[6,7].every(i=>r[i]===null||timestamp(r[i]))&&r.slice(8,13).every(numberCell);
 if(kind==='realizado')return (r.length===6||r.length===7&&textCell(r[6])||(r.length===10||r.length===11&&textCell(r[10]))&&r.slice(6,9).every(textCell)&&(r[9]===null||timestamp(r[9])))&&[1,2,3,5].every(i=>textCell(r[i]))&&
  Boolean(r[2]||r[3])&&Number.isFinite(r[4])&&r[4]>0;
 if(kind==='patio')return r.length===7&&textCell(r[1])&&!!r[1]&&r.slice(2).every(numberCell)&&r.slice(2).some(Number.isFinite);
 if(kind==='loading')return r.length===8&&textCell(r[1])&&!!r[1]&&(r[2]===null||timestamp(r[2]))&&r.slice(3,7).every(numberCell)&&textCell(r[7]);
 if(kind==='status-carga')return (r.length===5||r.length===7&&textCell(r[5])&&(r[6]===null||Number.isFinite(r[6])&&r[6]>=0))&&
  textCell(r[1])&&!!r[1]?.trim()&&(['Aberto','Fechado'].includes(r[2])||r[2]===''&&r[5]&&r[6]!=null)&&
  [3,4].every(i=>timestamp(r[i])&&Number.isFinite(Date.parse(r[i]+'Z'))&&new Date(r[i]+'Z').toISOString().slice(0,19)===r[i])&&r[3]<r[4]&&r[0]===r[3].slice(0,10);
 if(kind==='fence')return r.length===5&&[1,2].every(i=>textCell(r[i])&&r[i]?.trim())&&timestamp(r[3])&&timestamp(r[4])&&r[3]<r[4]&&r[0]===r[3].slice(0,10);
 if (kind === 'fuel') return r.length === 11 && !!r[1] && [1,3,4].every(i=>textCell(r[i])) &&
  [0,1].includes(r[2]) && [0,1].includes(r[5]) && timestamp(r[6]) &&
  [7,8,9].every(i=>r[i]===null || timestamp(r[i])) && Number.isFinite(r[10]) && r[10]>=0;
 return (r.length===15 || (r.length===16 && textCell(r[15]))) && [1,2,3,4,5,6,7,10,14].every(i=>textCell(r[i])) &&
  [8,9,13].every(i=>numberCell(r[i])) && [11,12].every(i=>r[i]===null || timestamp(r[i]));
}
async function validReport(content,source,id) {
 const reader = new Blob([Uint8Array.from(atob(content),c=>c.charCodeAt(0))]).stream()
  .pipeThrough(new DecompressionStream('gzip')).getReader();
 const chunks=[];
 let bytes=0;
 for (;;) {
  const {done,value}=await reader.read();
  if(done)break;
  bytes+=value.length;
  if(bytes>26_000_000){await reader.cancel();return false;}
  chunks.push(value);
 }
 const raw=await new Blob(chunks).arrayBuffer();
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',raw));
 if(Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==id)return false;
 // Read a single normalized row at a time. Excel text may contain commas or brackets.
 const input=new TextDecoder('utf-8',{fatal:true}).decode(raw);
 if(input[0]!=='[' || input.at(-1)!==']')return false;
 const rowPattern=/\[(?:[^\[\]"\\]|"(?:[^"\\]|\\.)*")*\]/y;
 let pos=1,count=0,start=null,end=null,hasId=false;
 while(pos<input.length-1){
  rowPattern.lastIndex=pos;
  const match=rowPattern.exec(input);
  if(!match)return false;
  const row=JSON.parse(match[0]);
  if(!validRow(row,source.kind))return false;
  count++;hasId ||= Boolean(row[1]);
  if(start===null || row[0]<start)start=row[0];
  const last=source.kind==='status-carga'?new Date(Date.parse(row[4]+'Z')-1).toISOString().slice(0,10):row[0];
  if(end===null||last>end)end=last;
  pos=rowPattern.lastIndex;
  if(pos===input.length-1)break;
  if(input[pos++]!==',' || pos===input.length-1)return false;
 }
 return count===source.count && (hasId || ['tempo','realizado'].includes(source.kind)) && start===source.start && end===source.end;
}
async function update(request,db,id,user){
 const origin=request.headers.get('Origin');
 if(origin&&origin!==new URL(request.url).origin)return fail('Origem inválida.',403);
 if(!request.headers.get('Content-Type')?.startsWith('application/json'))return fail('Formato esperado: JSON.',415);
 const advertised=Number(request.headers.get('Content-Length'));
 if(advertised>maxBody)return fail('Base muito grande.',413);
 const reader=request.body?.getReader();
 if(!reader)return fail('Corpo ausente.',400);
 let size=0,encoded='';
 const decoder=new TextDecoder();
 for(;;){
  const next=await reader.read();
  if(next.done)break;
  size+=next.value.byteLength;
  if(size>maxBody){await reader.cancel();return fail('Base muito grande.',413);}
  encoded+=decoder.decode(next.value,{stream:true});
 }
 encoded+=decoder.decode();
 let body;
 try{body=JSON.parse(encoded);}catch{return fail('JSON inválido.',400);}
 if(!Number.isSafeInteger(body?.revision)||body.revision<0)return fail('Revisão inválida.',400);
 const {revision,source,content}=body;
 if(!allowed(user,source?.kind,'import'))return denied();
 if(!goodMeta(source,id)||typeof content!=='string'||!content.length||content.length%4||!/^H4sI[A-Za-z0-9+/]+={0,2}$/.test(content)){
  return fail('Dados da base inválidos.',400);
 }
 if(!/\.(xlsx|xlsm)$/i.test(source.name))return fail('Selecione um arquivo XLSX ou XLSM.',400);
 try {if(!await validReport(content,source,id))return fail('Dados incompatíveis com o painel selecionado.',400);}
 catch{return fail('Dados compactados inválidos.',400);}
 const stamp=crypto.randomUUID();
 const gate=db.prepare('UPDATE catalogue SET revision = revision + 1, stamp = ? WHERE revision = ? AND '+
  'NOT EXISTS (SELECT 1 FROM sources WHERE id = ?) AND '+
  "(SELECT COUNT(*) FROM sources WHERE imported_at >= strftime('%Y-%m-%d','now')) < 24 AND "+
  '(SELECT COALESCE(SUM(length(content)),0) FROM source_chunks) + ? <= 192000000').bind(stamp,revision,id,content.length);
 const writes=[gate];
  writes.push(db.prepare('INSERT INTO sources SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE '+commitCondition)
   .bind(id,['status-carga','loading','fence','patio','tempo','realizado'].includes(source.kind)?'cycle':source.kind,source.name,source.start,source.end,new Date().toISOString(),source.count,source.skipped,stamp));
  if(source.kind==='realizado'){
   await ensureRealizado(db);
   writes.push(db.prepare('INSERT INTO realizado_sources SELECT ? WHERE '+commitCondition).bind(id,stamp));
  }
  if(source.kind==='tempo'){
   await ensureTempo(db);
   writes.push(db.prepare('INSERT INTO tempo_sources SELECT ? WHERE '+commitCondition).bind(id,stamp));
  }
  if(source.kind==='patio'){
   await ensurePatio(db);
   writes.push(db.prepare('INSERT INTO patio_sources SELECT ? WHERE '+commitCondition).bind(id,stamp));
  }
  if(source.kind==='loading'){
   await ensureLoading(db);
   writes.push(db.prepare('INSERT INTO loading_sources SELECT ? WHERE '+commitCondition).bind(id,stamp));
  }
  if(source.kind==='status-carga'){
   await ensureStatus(db);
   writes.push(db.prepare('INSERT INTO crane_status_sources SELECT ? WHERE '+commitCondition).bind(id,stamp));
  }
  if(source.kind==='fence'){
   await ensureFenceTypes(db);
   writes.push(db.prepare('INSERT INTO fence_sources SELECT ? WHERE '+commitCondition).bind(id,stamp));
  }
  for(let i=0;i<content.length;i+=600_000)writes.push(chunk(db,id,i/600_000,content.slice(i,i+600_000),stamp));

 const [result]=await db.batch(writes);
 if(!result.meta.changes){
  const head=await db.prepare('SELECT revision FROM catalogue WHERE singleton=1').first();
  if(head.revision!==revision)return fail('As bases mudaram em outro aparelho. Recarregue antes de tentar novamente.',409);
  if(await db.prepare('SELECT id FROM sources WHERE id = ?').bind(id).first())return fail('Esta base já foi importada.',409);
  return fail('Limite de importações diárias ou de armazenamento atingido.',429);
 }
 await audit(db,user,'Importação',source.name);
 return json({revision:revision+1},201);
}

const initialCapacity = [[[16, 24, 24, 24, 20, 20, 20], [16, 24, 24, 24, 20, 20, 20], [16, 24, 24, 24, 20, 20, 20], [8, 16, 16, 16, 12, 12, 12], [8, 12, 12, 12, 12, 12, 12], [16, 20, 20, 20, 16, 16, 16], [12, 24, 24, 24, 16, 16, 16], [8, 24, 24, 24, 16, 16, 16], [24, 28, 28, 28, 28, 28, 24], [24, 28, 28, 28, 28, 28, 24], [24, 28, 28, 28, 28, 28, 24], [16, 16, 16, 16, 16, 16, 16], [16, 20, 20, 20, 20, 20, 16], [16, 20, 20, 20, 20, 20, 16], [24, 28, 28, 28, 28, 28, 24], [24, 28, 28, 28, 28, 28, 24], [24, 24, 24, 24, 24, 24, 24], [24, 24, 24, 24, 24, 24, 24], [24, 24, 24, 24, 24, 24, 24], [16, 16, 16, 16, 16, 16, 16], [16, 16, 16, 16, 16, 16, 16], [16, 16, 16, 16, 16, 16, 16], [24, 24, 24, 24, 24, 24, 24], [20, 20, 20, 20, 20, 20, 20]], [[12, 12, 12, 12, 12, 12, 12], [12, 12, 12, 12, 12, 12, 12], [12, 12, 12, 12, 12, 12, 12], [8, 8, 8, 8, 8, 8, 8], [8, 8, 8, 8, 8, 8, 8], [8, 8, 8, 8, 8, 8, 8], [12, 12, 12, 12, 12, 12, 12], [8, 12, 12, 12, 12, 12, 8], [12, 24, 24, 24, 24, 24, 20], [12, 24, 24, 24, 24, 24, 20], [12, 24, 24, 24, 24, 24, 20], [8, 16, 16, 16, 16, 16, 16], [8, 16, 16, 16, 16, 16, 12], [8, 16, 16, 16, 16, 16, 12], [12, 24, 24, 24, 24, 24, 20], [8, 24, 24, 24, 24, 24, 20], [12, 20, 20, 20, 20, 20, 20], [12, 16, 16, 16, 16, 16, 16], [12, 8, 8, 8, 8, 8, 8], [8, 12, 12, 12, 12, 12, 12], [8, 8, 8, 8, 8, 8, 8], [8, 12, 12, 12, 12, 12, 12], [12, 16, 16, 16, 16, 16, 16], [8, 12, 12, 12, 12, 12, 12]]];
async function capacity(request,db){
 await db.prepare('CREATE TABLE IF NOT EXISTS station_capacity (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, grid TEXT NOT NULL)').run();
 if(request.method==='GET'){
  const row=await db.prepare('SELECT revision,grid FROM station_capacity WHERE id=1').first();
  return json(row?{revision:row.revision,grid:JSON.parse(row.grid)}:{revision:0,grid:initialCapacity});
 }
 if(request.method!=='PUT')return fail('Método inválido.',405);
 if(request.headers.get('Origin')!==new URL(request.url).origin)return fail('Origem inválida.',403);
 if(!request.headers.get('Content-Type')?.startsWith('application/json') || Number(request.headers.get('Content-Length')||Infinity)>12000)return fail('Formato inválido.',400);
 const {revision,grid}=await request.json().catch(()=>({}));
 if(!Number.isSafeInteger(revision)||revision<0||!Array.isArray(grid)||grid.length!==2||
 !grid.every(m=>Array.isArray(m)&&m.length===24&&m.every(r=>Array.isArray(r)&&r.length===7&&r.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=9999))))return fail('Capacidade inválida.',400);
 const stmt=revision===0?db.prepare('INSERT OR IGNORE INTO station_capacity VALUES(1,1,?)').bind(JSON.stringify(grid)):
 db.prepare('UPDATE station_capacity SET grid=?,revision=revision+1 WHERE id=1 AND revision=?').bind(JSON.stringify(grid),revision);
 const result=await stmt.run();
 return result.meta.changes?json({revision:revision+1}):fail('Os parâmetros mudaram em outro aparelho. Recarregue a página.',409);
}

async function fieldGoal(request,db,drop=false){
 const table=drop?"drop_goal":"field_goal";
 await db.prepare(`CREATE TABLE IF NOT EXISTS ${table} (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, grid TEXT NOT NULL)`).run();
 if(request.method==='GET'){
  const row=await db.prepare(`SELECT revision,grid FROM ${table} WHERE id=1`).first();
  return json(row?{revision:row.revision,grid:JSON.parse(row.grid)}:{revision:0,grid:drop?60:69});
 }
 if(request.method!=='PUT')return fail('Método inválido.',405);
 if(request.headers.get('Origin')!==new URL(request.url).origin)return fail('Origem inválida.',403);
 if(!request.headers.get('Content-Type')?.startsWith('application/json') || Number(request.headers.get('Content-Length')||Infinity)>12000)return fail('Formato inválido.',400);
 const {revision,grid}=await request.json().catch(()=>({}));
 if(!Number.isSafeInteger(revision)||revision<0||!Number.isFinite(grid)||grid<=0||grid>1440)return fail('Capacidade inválida.',400);
 const stmt=revision===0?db.prepare(`INSERT OR IGNORE INTO ${table} VALUES(1,1,?)`).bind(JSON.stringify(grid)):
 db.prepare(`UPDATE ${table} SET grid=?,revision=revision+1 WHERE id=1 AND revision=?`).bind(JSON.stringify(grid),revision);
 const result=await stmt.run();
 return result.meta.changes?json({revision:revision+1}):fail('Os parâmetros mudaram em outro aparelho. Recarregue a página.',409);
}

async function truckRegistry(request,db,tempo=false){
 const name=tempo?'tempo_settings':'truck_registry';
 await db.prepare(`CREATE TABLE IF NOT EXISTS ${name} (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, grid TEXT NOT NULL)`).run();
 if(request.method==='GET'){
  const row=await db.prepare(`SELECT revision,grid FROM ${name} WHERE id=1`).first();
  return json(row?{revision:row.revision,grid:JSON.parse(row.grid)}:{revision:0,grid:[]});
 }
 if(request.method!=='PUT')return fail('Método inválido.',405);
 if(request.headers.get('Origin')!==new URL(request.url).origin)return fail('Origem inválida.',403);
 if(!request.headers.get('Content-Type')?.startsWith('application/json') || Number(request.headers.get('Content-Length')||Infinity)>500000)return fail('Formato inválido.',400);
 const {revision,grid}=await request.json().catch(()=>({}));
 const valid=tempo?Array.isArray(grid)&&(grid.length===2||[3,4,5].includes(grid.length)&&
  (grid.length<5||Array.isArray(grid[4])&&grid[4].length<=1000&&grid[4].every(r=>Array.isArray(r)&&r.length===2&&r.every(v=>typeof v==='string'&&v.trim()&&textCell(v)))&&
   new Set(grid[4].map(r=>r[0].trim().toUpperCase())).size===grid[4].length)&&
  (grid.length===3||Array.isArray(grid[3])&&grid[3].length<=1000&&grid[3].every(r=>Array.isArray(r)&&
    (r.length===2||r.length===4&&r.slice(2).every(v=>Number.isFinite(v)&&v>=0)&&r[2]<=r[3])&&
    r.slice(0,2).every(v=>typeof v==='string'&&v.trim()&&textCell(v)))&&
  new Set(grid[3].map(r=>r[0].trim().toUpperCase())).size===grid[3].length)&&
  Array.isArray(grid[2])&&grid[2].length===2&&grid[2].every(v=>Number.isFinite(v)&&v>=0)&&grid[2][0]<=grid[2][1])&&Array.isArray(grid[0])&&grid[0].length===4&&
  grid[0].every(r=>Array.isArray(r)&&r.length===2&&r.every(numberCell)&&(r[0]==null||r[1]==null||r[0]<=r[1]))&&
  Array.isArray(grid[1])&&grid[1].length<=5000&&grid[1].every(r=>Array.isArray(r)&&r.length===3&&['Campo','Pátio'].includes(r[1])&&r.every(v=>typeof v==='string'&&textCell(v)&&v.trim())):
  Array.isArray(grid)&&grid.length<=10000&&grid.every(r=>Array.isArray(r)&&r.length===2&&r.every(v=>typeof v==='string'&&textCell(v)&&v.trim()));
 if(!valid||!Number.isSafeInteger(revision)||revision<0)return fail('Cadastro inválido.',400);
 const stmt=revision===0?db.prepare(`INSERT OR IGNORE INTO ${name} VALUES(1,1,?)`).bind(JSON.stringify(grid)):
 db.prepare(`UPDATE ${name} SET grid=?,revision=revision+1 WHERE id=1 AND revision=?`).bind(JSON.stringify(grid),revision);
 const result=await stmt.run();
 return result.meta.changes?json({revision:revision+1}):fail('Os parâmetros mudaram em outro aparelho. Recarregue a página.',409);
}

async function sourceVisibility(request,db,id,archiving){
 if(request.headers.get('Origin')!==new URL(request.url).origin)return fail('Origem inválida.',403);
 const {revision}=await request.json().catch(()=>({}));
 if(!Number.isSafeInteger(revision)||revision<0)return fail('Revisão inválida.',400);
 const stamp=crypto.randomUUID();
 const condition=archiving?'NOT EXISTS':'EXISTS';
 const gate=db.prepare('UPDATE catalogue SET revision=revision+1,stamp=? WHERE singleton=1 AND revision=? AND EXISTS (SELECT 1 FROM sources WHERE id=?) AND '+condition+' (SELECT 1 FROM source_archive WHERE id=?)').bind(stamp,revision,id,id);
 const change=archiving?
  db.prepare('INSERT INTO source_archive (id) SELECT ? WHERE '+commitCondition).bind(id,stamp):
  db.prepare('DELETE FROM source_archive WHERE id=? AND '+commitCondition).bind(id,stamp);
 const [result]=await db.batch([gate,change]);
 return result.meta.changes?json({revision:revision+1}):fail('A base ou a revisão mudou. Atualize a página.',409);
}

// The original sources table restricts kind to fuel/cycle. This extension preserves existing catalogs.
const ensureRealizado=db=>db.prepare('CREATE TABLE IF NOT EXISTS realizado_sources (id TEXT PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE)').run();
const ensureTempo=db=>db.prepare('CREATE TABLE IF NOT EXISTS tempo_sources (id TEXT PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE)').run();
const ensurePatio=db=>db.prepare('CREATE TABLE IF NOT EXISTS patio_sources (id TEXT PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE)').run();
const ensureLoading=db=>db.prepare('CREATE TABLE IF NOT EXISTS loading_sources (id TEXT PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE)').run();
const ensureStatus=db=>db.prepare('CREATE TABLE IF NOT EXISTS crane_status_sources (id TEXT PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE)').run();
const ensureFenceTypes=db=>db.prepare('CREATE TABLE IF NOT EXISTS fence_sources (id TEXT PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE)').run();
const adherenceVaultLimit=1_000_000;
async function adherenceVault(request,db,id){
 const credential=request.headers.get('Authorization')?.slice(7)??'';
 if(!request.headers.get('Authorization')?.startsWith('Bearer ')||!idPattern.test(credential))return fail('Código de sincronização inválido.',403);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(credential));
 const expected=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
 if(id!==expected)return fail('Código de sincronização inválido.',403);
 if(!['GET','PUT'].includes(request.method))return fail('Método inválido.',405);
 await db.prepare('CREATE TABLE IF NOT EXISTS adherence_vault (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, encrypted BLOB NOT NULL)').run();
 if(request.method==='GET'){
  const row=await db.prepare('SELECT revision,encrypted FROM adherence_vault WHERE id=?').bind(id).first();
  return row?new Response(new Uint8Array(row.encrypted),{headers:{'Content-Type':'application/octet-stream','Cache-Control':'no-store','X-Revision':String(row.revision)}}):
   fail('Nenhuma base guardada com este código.',404);
 }
 if(request.headers.get('Origin')!==new URL(request.url).origin)return fail('Origem inválida.',403);
 const revision=request.headers.get('If-Match')??'';
 if(!/^\d{1,12}$/.test(revision)||request.headers.get('Content-Type')!=='application/octet-stream'||!request.body)return fail('Formato de sincronização inválido.',400);
 if(Number(request.headers.get('Content-Length'))>adherenceVaultLimit)return fail('Bases acima do limite de sincronização.',413);
 const buffer=new Uint8Array(adherenceVaultLimit);
 const reader=request.body.getReader();
 let size=0;
 for(;;){
  const {done,value}=await reader.read();
  if(done)break;
  if(size+value.length>buffer.length){await reader.cancel();return fail('Bases acima do limite de sincronização.',413);}
  buffer.set(value,size);size+=value.length;
 }
 if(size<30)return fail('Conteúdo de sincronização inválido.',400);
 const version=Number(revision), payload=buffer.slice(0,size).buffer;
 const statement=version===0?
  db.prepare('INSERT OR IGNORE INTO adherence_vault (id,revision,encrypted) SELECT ?,1,? WHERE (SELECT COUNT(*) FROM adherence_vault)<128').bind(id,payload):
  db.prepare('UPDATE adherence_vault SET revision=revision+1,encrypted=? WHERE id=? AND revision=?').bind(payload,id,version);
 const result=await statement.run();
 return result.meta.changes?json({revision:version+1}):fail('A base mudou em outro aparelho ou o limite de novos códigos foi atingido.',409);
}
const typedHeaders=headers.replace('id, kind,',"id, CASE WHEN id IN (SELECT id FROM crane_status_sources) THEN 'status-carga' WHEN id IN (SELECT id FROM fence_sources) THEN 'fence' WHEN id IN (SELECT id FROM loading_sources) THEN 'loading' WHEN id IN (SELECT id FROM patio_sources) THEN 'patio' WHEN id IN (SELECT id FROM tempo_sources) THEN 'tempo' WHEN id IN (SELECT id FROM realizado_sources) THEN 'realizado' ELSE kind END AS kind,");
async function api(request,env,path,user){
 const write=request.method!=='GET';
 const telemetry=path.match(/^\/api\/data\/telemetria(?:\/(config|[a-f0-9]{64}))?$/);
 if(telemetry){
  if(!allowed(user,'tempo',write?(telemetry[1]==='config'?'edit':'import'):'view'))return denied();
  return telemetria(request,env.DB,telemetry[1]);
 }
 const scope=new Map([['tempo-config','tempo'],['meta-campo','cycle'],['meta-descarga','cycle'],['capacidade','fuel'],['caminhoes','trucks'],['aderencia','tempo']]).get(path.split('/')[3]);
 if(scope){
  const permission=path.includes('/aderencia/')?'import':scope==='trucks'?'import':'edit';
  if(!allowed(user,scope,write?permission:'view')&&!(!write&&path.startsWith('/api/data/meta-')&&allowed(user,'tempo')))return denied();
 }
 if(path==='/api/data/versao' && request.method==='GET')return json({importacaoPublica:false,formatos:['xlsx','xlsm'],validacao:'estrutura'});
 if(!env.DB)return fail('Banco de dados do Torre Indicadores indisponível.',503);
 const vaultMatch=path.match(/^\/api\/data\/aderencia\/([a-f0-9]{64})$/);
 if(vaultMatch)return adherenceVault(request,env.DB,vaultMatch[1]);
 if(path==='/api/data/tempo-config')return truckRegistry(request,env.DB,true);
 if(path==='/api/data/caminhoes')return truckRegistry(request,env.DB);
 if(path==='/api/data/meta-descarga')return fieldGoal(request,env.DB,true);
 if(path==='/api/data/meta-campo')return fieldGoal(request,env.DB);
 if(path==='/api/data/capacidade')return capacity(request,env.DB);
 if(request.method==='DELETE'&&request.headers.get('Origin')!==new URL(request.url).origin)return fail('Origem inválida.',403);
 if(path==='/api/data'||request.method==='DELETE'||path.endsWith('/restaurar'))await env.DB.prepare('CREATE TABLE IF NOT EXISTS source_archive (id TEXT PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE)').run();
 await ensureStatus(env.DB);
 if(path==='/api/data'&&request.method==='GET'){
  await ensureFenceTypes(env.DB);await ensureLoading(env.DB);await ensurePatio(env.DB);await ensureTempo(env.DB);await ensureRealizado(env.DB);
  const [h,s]=await env.DB.batch([
   env.DB.prepare('SELECT revision FROM catalogue WHERE singleton=1'),
   env.DB.prepare('SELECT '+typedHeaders+', EXISTS (SELECT 1 FROM source_archive WHERE source_archive.id=sources.id) AS archived FROM sources ORDER BY imported_at, rowid')]);
  return json({revision:h.results[0].revision,sources:s.results.filter(row=>!row.archived&&allowed(user,row.kind)),archived:s.results.filter(row=>row.archived&&allowed(user,row.kind,'remove'))});
 }
 const restore=path.endsWith('/restaurar');
 const id=path.slice('/api/data/'.length,restore?-'/restaurar'.length:undefined);
 if(!idPattern.test(id))return fail('Rota inválida.',404);
 if(request.method!=='PUT'||restore){
  const source=await env.DB.prepare('SELECT '+typedHeaders+', EXISTS(SELECT 1 FROM source_archive WHERE source_archive.id=sources.id) AS archived FROM sources WHERE id=?').bind(id).first();
  if(!source||!allowed(user,source.kind,write?'remove':'view')||(!write&&source.archived))return denied();
  if(restore||request.method==='DELETE'){
   if(restore&&request.method!=='POST')return fail('Método inválido.',405);
   const result=await sourceVisibility(request,env.DB,id,!restore);
   if(result.ok)await audit(env.DB,user,restore?'Restauração':'Exclusão de base',source.name);
   return result;
  }
 }
 if(request.method==='PUT')return update(request,env.DB,id,user);
 if(request.method==='GET'){
  const result=await env.DB.prepare('SELECT content FROM source_chunks WHERE source_id = ? ORDER BY seq').bind(id).all();
  return result.results.length?json({content:result.results.map(x=>x.content).join('')}):fail('Base não encontrada.',404);
 }
 return fail('Método inválido.',405);
}
export default {async fetch(request,env){
 const path=new URL(request.url).pathname;
 if(path!=='/api/data'&&!path.startsWith('/api/data/'))return env.ASSETS.fetch(request);
 try{
  if(!env.DB)return fail('Banco indisponível.',503);
  const user=await authorize(request,env.DB,path);
  if(user instanceof Response)return user;
  const response=await api(request,env,path,user);
  if(response.ok&&request.method==='PUT'&&!idPattern.test(path.slice(10)))await audit(env.DB,user,'Atualização',path.split('/')[3]);
  return response;
 }
 catch(error){console.error('Falha no catálogo de bases',error.message);return fail('Falha ao acessar o catálogo. Confira se a migração D1 foi aplicada.',500);}
}};

