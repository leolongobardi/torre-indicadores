const alphabet=/^[a-f0-9]{64}$/;
const enc=new TextEncoder();
const hex=a=>Array.from(new Uint8Array(a),n=>n.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const digest=async value=>hex(await crypto.subtle.digest('SHA-256',enc.encode(value)));
const same=(a,b)=>{if(!a||!b||a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return !diff};
const emailOk=e=>typeof e==='string'&&e.length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e);
const reply=(body,status=200,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const error=(message,status=400)=>reply({error:message},status);
export const denied=()=>error('Seu perfil não permite esta ação.',403);
const loginRequired=()=>error('Entre novamente para continuar.',401);
const conflict=()=>error('Cadastro alterado ou e-mail em uso. Atualize a página.',409);
const cookie=(key,age)=>'__Host-torre='+key+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
const modules=['fuel','tempo','cycle','schedule','trucks','loading','patio','realizado'];
export function allowed(user,kind,action='view'){
 const list=user?.rights?.[kind==='fence'?'cycle':kind==='status-carga'?'tempo':kind];
 return !!user&&(user.role==='admin'||(Array.isArray(list)&&list.includes('view')&&list.includes(action)));
}
function profile(u){
 return {id:u.id,name:u.name,email:u.email,role:u.role,rights:JSON.parse(u.rights),revision:u.revision};
}
const schema=[
 'CREATE TABLE IF NOT EXISTS portal_users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,role TEXT NOT NULL,rights TEXT NOT NULL,secret TEXT,invite TEXT UNIQUE,deadline INTEGER,disabled INTEGER DEFAULT 0,last_login INTEGER,revision INTEGER NOT NULL DEFAULT 1)',
 'CREATE TABLE IF NOT EXISTS portal_sessions(sid TEXT PRIMARY KEY,uid TEXT NOT NULL,revision INTEGER NOT NULL,expires INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS portal_events(id INTEGER PRIMARY KEY,at INTEGER NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS portal_limits(k TEXT PRIMARY KEY,n INTEGER NOT NULL,until_at INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS portal_requests(id TEXT PRIMARY KEY,verifier TEXT NOT NULL,deadline INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS portal_settings(id INTEGER PRIMARY KEY,hours INTEGER NOT NULL)',
 'INSERT OR IGNORE INTO portal_settings VALUES(1,12)'
];
const ready=new WeakSet();
async function init(db){
 if(ready.has(db))return;
 try{await db.prepare('SELECT hours FROM portal_settings WHERE id=1').first()}
 catch{await db.batch(schema.map(sql=>db.prepare(sql)))}
 ready.add(db);
}
export async function audit(db,user,action,target=''){
 await db.prepare('INSERT INTO portal_events(at,actor,action,target) VALUES(?,?,?,?)').bind(Date.now(),user.email,action,target).run();
}
// The browser first derives a login key with PBKDF2-SHA256, 600k iterations.
// Salt the stored verifier independently, never store that key or a session token.
async function verifier(key,salt=random()){
 const material=await crypto.subtle.importKey('raw',enc.encode(key),'PBKDF2',false,['deriveBits']);
 return salt+'.'+hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:10000},material,256));
}
async function limit(db,key,max,now){
 const hit=await db.prepare('INSERT INTO portal_limits VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN until_at<=? THEN 1 ELSE n+1 END,until_at=CASE WHEN until_at<=? THEN excluded.until_at ELSE until_at END RETURNING n').bind(key,now+900000,now,now).first();
 return hit.n>max;
}
async function issue(db,u,reason){
 const token=random(), now=Date.now();
 const age=(await db.prepare('SELECT hours FROM portal_settings WHERE id=1').first()).hours*3600;
 const result=await db.batch([
  db.prepare('DELETE FROM portal_sessions WHERE expires<=?').bind(now),
  db.prepare('DELETE FROM portal_limits WHERE until_at<=? OR k=?').bind(now,await digest('mail:'+u.email)),
  db.prepare('UPDATE portal_users SET last_login=? WHERE id=?').bind(now,u.id),
  db.prepare('INSERT INTO portal_sessions SELECT ?,id,revision,? FROM portal_users WHERE id=? AND revision=? AND disabled=0 AND secret IS NOT NULL').bind(await digest(token),now+age*1000,u.id,u.revision)
 ]);
 if(!result[3].meta.changes)return loginRequired();
 await audit(db,u,reason);
 return reply({user:profile(u)},200,{'Set-Cookie':cookie(token,age)});
}
// The challenge id is public and unrelated to the private activation code.
// To authorize the first invitation, the repository maintainer must create a
// matching branch in this deployment's GitHub repository within 30 minutes.
async function setup(db,action,data,req){
 const now=Date.now();
 if(await db.prepare("SELECT id FROM portal_users WHERE id='owner' AND (secret IS NOT NULL OR deadline>?)").bind(now).first())return denied();
 if(await limit(db,'setup:'+await digest(req.headers.get('CF-Connecting-IP')||'local'),12,now))return denied();
 if(action==='request'){
  if(!alphabet.test(data.verifier)||typeof data.verifier!=='string')return error('Solicitação inválida.');
  const id=random();
  await db.batch([db.prepare('DELETE FROM portal_requests WHERE deadline<=?').bind(now),
   db.prepare('INSERT INTO portal_requests VALUES(?,?,?)').bind(id,data.verifier,now+1800000)]);
  return reply({id});
 }
 if(typeof data.id!=='string'||!alphabet.test(data.id))return denied();
 const pending=await db.prepare('SELECT * FROM portal_requests WHERE id=? AND deadline>?').bind(data.id,now).first();
 if(!pending)return denied();
 const ref='portal-approval-'+pending.id;
 const repo='leolongobardi/torre-indicadores';
 // Workers supports manual and follow redirect modes. Never follow a redirect
 // to a different repository. Both checks require the exact server-issued ref.
 const options={redirect:'manual',headers:{'User-Agent':'torre-indicadores'}};
 let approved=false;
 try{
  const raw=await fetch('https://raw.githubusercontent.com/'+repo+'/refs/heads/'+ref+'/wrangler.jsonc',options);
  approved=raw.status===200&&(await raw.json()).name==='torre-indicadores';
 }catch{}
 if(!approved){
  try{
   const response=await fetch('https://api.github.com/repositories/1473135802/git/ref/heads/'+ref,options);
   if(response.status!==200)return error('Confirmação do repositório indisponível ('+response.status+').',403);
   const git=await response.json();
   approved=git.ref==='refs/heads/'+ref&&git.object?.type==='commit';
  }catch{return error('Não foi possível consultar o GitHub.',503)}
 }
 if(!approved)return denied();
 const deadline=now+7*86400000;
 try{
 const r=await db.prepare("INSERT INTO portal_users(id,email,name,role,rights,invite,deadline) VALUES('owner','','Leonardo Longobardi','admin','{}',?,?) ON CONFLICT(id) DO UPDATE SET invite=excluded.invite,deadline=excluded.deadline WHERE portal_users.secret IS NULL AND portal_users.deadline<=?").bind(pending.verifier,deadline,now).run();
 if(!r.meta.changes)return denied();
 }catch{return error('Não foi possível reservar a conta.',503)}
 await db.prepare('DELETE FROM portal_requests').run();
 return reply({approved:true,deadline});
}
async function enter(db,action,data,req){
 const now=Date.now(),email=String(data.email||'').trim().toLowerCase(),key=data.key;
 const ip=await digest('ip:'+(req.headers.get('CF-Connecting-IP')||'local'));
 if(await limit(db,ip,80,now))return error('Muitas tentativas. Aguarde 15 minutos.',429);
 if(!emailOk(email)||typeof key!=='string'||!alphabet.test(key))return error('Confira o e-mail e a senha.');
 const bad=()=>error('Dados inválidos ou convite expirado.',401);
 const byEmail=()=>db.prepare('SELECT * FROM portal_users WHERE email=?').bind(email).first();
 if(action==='login'){
  if(await limit(db,await digest('mail:'+email),8,now))return error('Muitas tentativas. Aguarde 15 minutos.',429);
  const u=await byEmail();
  const proof=await verifier(key,u?.secret?.split('.')[0]);
  if(!u||u.disabled||!same(proof,u.secret))return bad();
  return issue(db,u,'Login');
 }
 const code=await digest(String(data.code||'').trim());
 const secret=await verifier(key);
 const r=await db.prepare("UPDATE portal_users SET email=?,secret=?,invite=NULL,deadline=NULL,revision=revision+1 WHERE (email=? OR (id='owner' AND email='' AND secret IS NULL)) AND invite=? AND deadline>? AND disabled=0").bind(email,secret,email,code,now).run();
 if(!r.meta.changes)return bad();
 const u=await byEmail();
 if(!u||!same(u.secret,secret))return bad();
 return issue(db,u,'Ativação');
}
async function admin(db,user,action,data){
 if(user.role!=='admin')return denied();
 if(action==='users'){
  const users=await db.prepare('SELECT id,name,email,role,rights,revision,disabled,last_login,deadline,secret IS NOT NULL AS active FROM portal_users ORDER BY name').all();
  const settings=await db.prepare('SELECT hours FROM portal_settings WHERE id=1').first();
  return reply({users:users.results.map(u=>({...u,rights:JSON.parse(u.rights)})),hours:settings.hours});
 }
 if(action==='history')return reply((await db.prepare('SELECT at,actor,action,target FROM portal_events ORDER BY id DESC LIMIT 500').all()).results);
 if(action==='hours'){
  if(![1,4,8,12,24].includes(data.hours))return error('Duração inválida.');
  await db.batch([db.prepare('UPDATE portal_settings SET hours=? WHERE id=1').bind(data.hours),db.prepare('UPDATE portal_sessions SET expires=MIN(expires,?)').bind(Date.now()+data.hours*3600000)]);
  await audit(db,user,'Duração das sessões',data.hours+' h');return reply({ok:true});
 }
 const {id,revision,role}=data;
 const code=random(),until=Date.now()+48*3600000;
 let stmt,label,target,invite=false;
 if(action==='create'||action==='edit'){
  const name=String(data.name||'').trim(),email=String(data.email||'').trim().toLowerCase();
  if(!name||name.length>100||!emailOk(email)||!['viewer','supervisor','admin'].includes(role))return error('Confira o nome, o e-mail e o perfil.');
  const rights={};
  for(const mod of modules){
   const list=data.rights?.[mod];
   if(Array.isArray(list)&&list.includes('view'))rights[mod]=['view','import','remove','export','edit'].filter(k=>list.includes(k)).concat(list.filter(v=>typeof v==='string'&&/^hide:#[a-zA-Z]+\/[a-zA-Z]+$/.test(v)));
  }
  if(role!=='admin'&&!Object.keys(rights).length)return error('Selecione ao menos um painel.');
  if(action==='create'){
   label='Cadastro';target=email;invite=true;
   stmt=db.prepare('INSERT OR IGNORE INTO portal_users(id,email,name,role,rights,invite,deadline) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),email,name,role,JSON.stringify(rights),await digest(code),until);
  }else{
   label='Permissões e perfil';
   stmt=db.prepare('UPDATE portal_users SET name=?,role=?,rights=?,revision=revision+1 WHERE id=? AND revision=?').bind(name,role,JSON.stringify(rights),id,revision);
  }
 }
 if(action!=='create'){
  if(!id||!Number.isInteger(revision)||id===user.id||id==='owner'&&user.id!=='owner')return denied();
  const row=await db.prepare('SELECT email,role FROM portal_users WHERE id=?').bind(id).first();
  if(!row||row.role==='admin'&&user.id!=='owner'||role==='admin'&&user.id!=='owner')return denied();
  target=row.email;
  if(action==='reset'){
   label='Redefinição de senha';invite=true;
   stmt=db.prepare('UPDATE portal_users SET invite=?,deadline=?,secret=NULL,revision=revision+1 WHERE id=? AND revision=? AND disabled=0').bind(await digest(code),until,id,revision);
  }
  if(action==='delete'){label='Exclusão de conta';stmt=db.prepare('DELETE FROM portal_users WHERE id=? AND revision=?').bind(id,revision)}
  if(['block','unblock','revoke'].includes(action)){
   label={block:'Bloqueio',unblock:'Desbloqueio',revoke:'Fim das sessões'}[action];
   stmt=db.prepare('UPDATE portal_users SET revision=revision+1'+(action==='revoke'?'':',disabled='+(action==='block'?1:0))+' WHERE id=? AND revision=?').bind(id,revision);
  }
 }
 if(role==='admin'&&user.id!=='owner')return denied();
 if(!stmt)return denied();
 const r=await stmt.run();
 if(!r.meta.changes)return conflict();
 await audit(db,user,label,target);
 return reply(invite?{code,email:target}:{ok:true});
}
export async function authorize(req,db,path){
 const action=path.startsWith('/api/data/access/')?path.slice(17):'';
 const write=req.method!=='GET';
 if(write&&req.headers.get('Origin')!==new URL(req.url).origin)return denied();
 await init(db);
 const raw=req.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-torre=([a-f0-9]{64})(?:;|$)/)?.[1];
 const sid=raw?await digest(raw):'';
 const u=sid?await db.prepare('SELECT u.* FROM portal_sessions s JOIN portal_users u ON u.id=s.uid AND s.revision=u.revision WHERE s.sid=? AND s.expires>? AND u.disabled=0 AND u.secret IS NOT NULL').bind(sid,Date.now()).first():null;
 const user=u?profile(u):null;
 if(!action)return user||loginRequired();
 if(!write&&action==='me')return reply({user});
 let data={};
 if(write){
  if(req.method!=='POST'||!req.headers.get('Content-Type')?.startsWith('application/json')||Number(req.headers.get('Content-Length')||Infinity)>16000)return error('Formato inválido.');
  data=await req.json().catch(()=>null);
  if(!data||typeof data!=='object')return error('Dados inválidos.');
  if(['request','approve'].includes(action))return setup(db,action,data,req);
  if(['login','activate'].includes(action))return enter(db,action,data,req);
  if(action==='logout'){
   await db.prepare('DELETE FROM portal_sessions WHERE sid=?').bind(sid).run();
   return reply({ok:true},200,{'Set-Cookie':cookie('',0)});
  }
 }
 if(!user)return loginRequired();
 if(write&&['password','recovery'].includes(action)){
  if(await limit(db,'pw:'+sid,8,Date.now()))return error('Aguarde 15 minutos.',429);
  if((action==='password'&&!alphabet.test(data.key))||!alphabet.test(data.previous)||!same(await verifier(data.previous,u.secret.split('.')[0]),u.secret))return error('Confira a senha atual.');
  if(action==='recovery'){
   const code=random();
   await db.prepare('UPDATE portal_users SET invite=?,deadline=? WHERE id=? AND revision=?').bind(await digest(code),Date.now()+365*86400000,u.id,u.revision).run();
   await audit(db,user,'Geração de código de recuperação');
   return reply({code});
  }
  const result=await db.prepare('UPDATE portal_users SET secret=?,invite=NULL,deadline=NULL,revision=revision+1 WHERE id=? AND revision=?').bind(await verifier(data.key),u.id,u.revision).run();
  if(!result.meta.changes)return conflict();
  return issue(db,{...u,revision:u.revision+1},'Troca de senha');
 }
 if(write===['users','history'].includes(action))return denied();
 return admin(db,user,action,data);
}
