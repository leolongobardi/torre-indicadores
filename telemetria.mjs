// Arquivos imutáveis, divididos para respeitar o limite por linha do D1.
export async function telemetria(req,db,id){
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 const error=(error,code=400)=>reply({error},code);
 await db.prepare('CREATE TABLE IF NOT EXISTS produtividade (id TEXT, parte INTEGER, dados TEXT, revisao INTEGER DEFAULT 1, PRIMARY KEY(id,parte))').run();
 if(req.method==='GET'){
  if(!id)return reply((await db.prepare("SELECT id FROM produtividade WHERE parte=0 AND id!='config' ORDER BY rowid").all()).results);
  const rows=(await db.prepare('SELECT dados,revisao FROM produtividade WHERE id=? ORDER BY parte').bind(id).all()).results;
  if(id==='config')return reply(rows.length?{...JSON.parse(rows[0].dados),revision:rows[0].revisao}:{limit:30,rules:[],revision:0});
  if(!rows.length)return error('Arquivo não encontrado.',404);
  return new Response(rows.map(r=>r.dados).join(''),{headers:{'Content-Type':'text/plain;charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(req.method!=='PUT'||!id)return error('Método inválido.',405);
 const max=id==='config'?500000:11000000;
 if(!req.headers.get('Content-Length')||Number(req.headers.get('Content-Length'))>max)return error('Arquivo acima do limite. Divida por período.',413);
 const data=await req.text();
 if(id==='config'){
  let obj;try{obj=JSON.parse(data)}catch{return error('Configuração inválida.')}
  const {rules,limit,revision}=obj||{};
  if(!Number.isSafeInteger(revision)||revision<0||!Number.isInteger(limit)||limit<0||limit>1440||!Array.isArray(rules)||!rules.every(r=>Array.isArray(r)&&typeof r[0]==='string'&&Array.isArray(r[1])&&r[1].length===2&&r[1].every((v,i)=>Number.isInteger(v)&&v>=0&&v<=(i?999:8))))return error('Revise as categorias, prioridades e minutos.');
  const value=JSON.stringify({rules,limit});
  const result=await (revision?db.prepare("UPDATE produtividade SET dados=?,revisao=revisao+1 WHERE id='config' AND revisao=?").bind(value,revision):db.prepare("INSERT OR IGNORE INTO produtividade(id,parte,dados) VALUES ('config',0,?)").bind(value)).run();
  return result.meta.changes?reply({revision:revision+1}):error('Configuração alterada em outra sessão. Recarregue.',409);
 }
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data));
 if(Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')!==id||!data.split('\n',1)[0].includes('Frota')||!data.includes(';'))return error('Verifique o CSV Maxtrack.');
 const batch=[];
 for(let i=0;i<data.length;){
  let end=Math.min(i+450000,data.length);
  if(/[\uD800-\uDBFF]/.test(data[end-1]))end--;
  batch.push(db.prepare('INSERT OR IGNORE INTO produtividade(id,parte,dados) VALUES (?,?,?)').bind(id,batch.length,data.slice(i,end)));i=end;
 }
 await db.batch(batch);
 return reply({id});
}
