'use strict';
const Portal=(()=>{
 const $=s=>document.querySelector(s);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const roles={viewer:'Visualizador',supervisor:'Supervisor',admin:'Administrador'};
 const modules={fuel:'Postos de combustível',tempo:'Tempo de Ciclo',schedule:'Despachos',trucks:'Cadastro de caminhões',realizado:'Realizado',loading:'Extrato Carregamento',patio:'Extrato Pátio',cycle:'Análises Ciclo'};
 const operations={view:'Consultar',import:'Importar',remove:'Excluir',export:'Exportar',edit:'Parâmetros'};
 const date=n=>n?new Date(n).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'—';
 const root=$('#main');
 const rail=$('.rail');
 let user,users=[],hours,activeTab='',busy=false;
 const mod=hash=>hash.startsWith('#tempo')?'tempo':hash.startsWith('#realizado')?'realizado':hash.startsWith('#cadastro')?'trucks':hash.startsWith('#analises/patio')?'patio':hash.startsWith('#analises')?'loading':hash.startsWith('#ciclo/agendamento')?'schedule':hash.startsWith('#ciclo')?'cycle':'fuel';
 const can=(m,op='view')=>!Repositorio.hosted||user?.role==='admin'||!!user?.rights[m]?.includes(op);
 const visible=h=>can(mod(h))&&!user?.rights[mod(h)]?.includes('hide:'+h)&&(!/\/(importacao|cercas)$/.test(h)||can(mod(h),'import')||can(mod(h),'remove'));
 const accessUrl='/api/data/access/';
 async function api(path,data){
  const res=await fetch(accessUrl+path,{cache:'no-store',...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
  const value=await res.json();
  if(!res.ok){if(res.status===401&&user)location.reload();throw Error(value.error||'Falha na operação.')}
  return value;
 }
 async function derive(password,email){
  const enc=new TextEncoder();
  const k=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
  const result=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:enc.encode('torre-v1/'+email.trim().toLowerCase())},k,256);
  return Array.from(new Uint8Array(result),b=>b.toString(16).padStart(2,'0')).join('');
 }
 const password='<label>Nova senha<input type="password" required name="pass" minlength="12" maxlength="200" autocomplete="new-password" placeholder="Pelo menos 12 caracteres"></label><label>Confirme a senha<input name="repeat" type="password" required autocomplete="new-password"></label>';
 const message='<p class="acc-msg" role="status"></p>';
 function notice(s){const el=$('.acc-msg');if(el)el.textContent=s}
 function login(activate=false,code=''){
  document.body.classList.add('locked');
  root.innerHTML='<section class="login-box"><div class="acc-logo"><span class="mark"><i></i><i></i><i></i></span>Torre Indicadores</div><h1>'+(activate?'Ative sua conta':'Acesse o portal')+'</h1><p class="sub">'+(activate?'Informe o código individual e defina sua senha.':'Entre com seu e-mail e senha.')+'</p>'+
   '<form class="acc-form" id="signin">'+(activate?'<label>Código de ativação<input required name="code" autocomplete="off" value="'+esc(code)+'"></label>':'')+
   '<label>E-mail<input name="email" required type="email" autocomplete="username"></label>'+
   (activate?password:'<label>Senha<input name="pass" type="password" autocomplete="current-password" required maxlength="200"></label>')+
   '<button class="primary">'+(activate?'Ativar e entrar':'Entrar')+'</button>'+message+'</form><button id="switch-login">'+(activate?'Voltar ao login':'Primeiro acesso ou redefinição')+'</button></section>';
  $('#switch-login').onclick=()=>login(!activate);
  submit('#signin',async f=>{
   if(activate&&f.pass!==f.repeat)throw Error('As senhas não coincidem.');
   const key=await derive(f.pass,f.email);
   const session=await api(activate?'activate':'login',{email:f.email,key,code:f.code});
   if(activate&&session.user.role==='admin')history.replaceState(null,'','#admin');
   location.reload();
  });
 }
 function submit(sel,fn){
  $(sel).onsubmit=async e=>{
   e.preventDefault();if(busy)return;
   const b=e.submitter;busy=true;if(b)b.disabled=true;
   notice('Aguarde…');
   try{await fn(Object.fromEntries(new FormData(e.currentTarget)))}
   catch(err){notice(err.message)}
   finally{busy=false;if(b)b.disabled=false}
  };
 }
 function prepare(){
  document.body.classList.remove('locked');
  const links=[...rail.querySelectorAll('nav a')];
  links.forEach(a=>a.hidden=!visible(a.hash));
  [...rail.querySelectorAll('details')].reverse().forEach(d=>d.hidden=!d.querySelector('a:not([hidden])'));
  const start=links.find(a=>!a.hidden)?.hash||'#conta';
  $('.brand').href=start;
  $('.rail-foot').innerHTML=(user.role==='admin'?'<a href="#admin">Administração</a>':'')+'<a href="#conta">Minha conta</a><small>'+esc(user.name)+' · '+roles[user.role]+'</small><button id="exit-torre">Sair</button>';
  $('#exit-torre').onclick=async()=>{try{await api('logout',{});location.reload()}catch{alert('Não foi possível sair. Tente novamente.')}};
  if(!location.hash||(!['#conta','#admin'].includes(location.hash)&&!visible(location.hash)))history.replaceState(null,'',start);
 }
 async function boot(){
  if(!Repositorio.hosted){document.body.classList.remove('locked');return iniciarPainel();}
  let code='';
  if(location.hash.startsWith('#ativar/')){code=location.hash.slice(8);history.replaceState(null,'',location.pathname)}
  try{
   user=(await api('me')).user;
   if(code&&user){
    if(confirm('Sair da sessão atual para ativar a conta convidada?')){await api('logout',{});user=null}
   }
   if(!user)return login(!!code,code);
   prepare();
   const check=async()=>{try{const next=(await api('me')).user;if(!next||user.id!==next.id||user.revision!==next.revision)location.reload()}catch{}};
   setInterval(check,60000);window.addEventListener('pageshow',e=>{if(e.persisted)check()});
   document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
   if(['#conta','#admin'].includes(location.hash)){
    route();
    window.addEventListener('hashchange',function enter(){
     if(!route()){
      window.removeEventListener('hashchange',enter);
      root.innerHTML='<p role="status">Carregando indicadores…</p>';iniciarPainel();
     }
    });
   }else await iniciarPainel();
  }catch{root.innerHTML='<section class="login-box"><h1>Serviço indisponível</h1><p>Não foi possível consultar sua sessão.</p><button>Recarregar</button></section>';root.querySelector('button').onclick=()=>location.reload()}
 }
 const action=(op,label,id='')=>'<button type="button" data-account="'+op+'" data-uid="'+esc(id)+'">'+label+'</button>';
 const matrix=(role,rights)=>{
  const admin=role==='admin';
  return '<div class="tablewrap"><table class="access-matrix"><thead><tr><th>Painel</th>'+Object.values(operations).map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+
   Object.entries(modules).map(([m,name])=>{
    const pages=[...rail.querySelectorAll('nav a')].filter(a=>mod(a.hash)===m&&!/\/(importacao|cercas)$/.test(a.hash));
    const options=pages.length>1&&!admin?'<details><summary>Abas</summary>'+pages.map(a=>'<label><input type="checkbox" data-page="'+esc(a.hash)+'" '+(!rights?.[m]?.includes('hide:'+a.hash)?'checked':'')+'>'+esc(a.textContent)+'</label>').join('')+'</details>':'';
    return '<tr data-module="'+m+'"><td>'+name+options+'</td>'+Object.keys(operations).map(k=>{
     if(k==='edit'&&!['tempo','cycle','fuel'].includes(m)||k==='remove'&&['trucks','schedule'].includes(m))return '<td>—</td>';
     const checked=admin||(rights?rights[m]?.includes(k):k==='view'||role==='supervisor'&&['export','import'].includes(k));
     return '<td><input aria-label="'+name+' · '+operations[k]+'" type="checkbox" data-right="'+k+'" '+(checked?'checked ':'')+(admin?'disabled':'')+'></td>';
    }).join('')+'</tr>';
   }).join('')+'</tbody></table></div>';
 };
 function editor(row){
  const role=row?.role||'viewer';
  $('#admin-body').innerHTML='<section class="panel"><h2>'+(row?'Editar acesso':'Novo usuário')+'</h2><form id="edit-user"><div class="filters">'+
   '<label>Nome<input name="name" required maxlength="100" value="'+esc(row?.name)+'"></label><label>E-mail<input name="email" type="email" required '+(row?'readonly':'')+' value="'+esc(row?.email)+'"></label>'+
   '<label>Perfil<select name="role">'+Object.entries(roles).filter(([k])=>k!=='admin'||user.id==='owner').map(([k,v])=>'<option value="'+k+'" '+(k===role?'selected':'')+'>'+v+'</option>').join('')+'</select></label></div>'+
   '<p class="note">O perfil preenche as permissões iniciais. Ajuste por pessoa. Consultar dá acesso à base do painel. Abas e exportações controlam os recursos da interface. As abas de um mesmo painel compartilham dados.</p>'+
   '<div id="matrix">'+matrix(role,row?.rights)+'</div><div class="filters"><button class="primary">'+(row?'Salvar alterações':'Criar convite')+'</button>'+action('users','Cancelar')+'</div></form></section>';
  $('#edit-user select').onchange=e=>$('#matrix').innerHTML=matrix(e.target.value);
  submit('#edit-user',async f=>{
   const rights={};
   for(const tr of root.querySelectorAll('[data-module]')){
    const list=[...tr.querySelectorAll('[data-right]:checked')].map(a=>a.dataset.right);
    const pages=tr.querySelectorAll('[data-page]');
    if(list.includes('view')&&pages.length&&!tr.querySelector('[data-page]:checked'))throw Error('Marque ao menos uma aba em '+modules[tr.dataset.module]+'.');
    if(list.includes('view'))rights[tr.dataset.module]=list.concat([...tr.querySelectorAll('[data-page]:not(:checked)')].map(a=>'hide:'+a.dataset.page));
   }
   const response=await api(row?'edit':'create',{...f,id:row?.id,revision:row?.revision,rights});
   if(response.code)invitation(response);else await admin('users','Alterações salvas. As sessões anteriores foram encerradas.');
  });
 }
 function invitation({email,code}){
  const link=location.origin+'/#ativar/'+code;
  notice('');
  $('#admin-body').innerHTML='<section class="panel"><h2>Convite para '+esc(email)+'</h2><p>Compartilhe este link em privado. Vale por 48 horas e funciona uma vez. O destinatário escolhe a própria senha.</p><input class="invite" readonly value="'+esc(link)+'"><div class="filters">'+action('copy','Copiar link')+action('users','Concluir')+'</div></section>';
 }
 async function admin(tab='users',info=''){
  activeTab=tab;
  root.innerHTML='<div class="acc-page"><h1>Administração</h1><div class="tabs">'+[['users','Usuários e permissões'],['history','Histórico'],['security','Segurança']].map(([k,v])=>'<button data-account="'+k+'" aria-pressed="'+(k===tab)+'">'+v+'</button>').join('')+'</div>'+message+'<div id="admin-body">Carregando…</div></div>';
  const box=$('#admin-body');notice(info);
  if(tab==='history'){
   const events=await api('history');
   box.innerHTML='<section class="panel"><h2>Últimos 500 eventos</h2><div class="tablewrap"><table><thead><tr><th>Data e hora</th><th>Usuário</th><th>Ação</th><th>Detalhe</th></tr></thead><tbody>'+events.map(e=>'<tr><td>'+date(e.at)+'</td><td>'+esc(e.actor)+'</td><td>'+esc(e.action)+'</td><td>'+esc(e.target)+'</td></tr>').join('')+'</tbody></table></div></section>';return;
  }
  const data=await api('users');users=data.users;hours=data.hours;
  if(tab==='security'){
   box.innerHTML='<section class="panel"><h2>Duração máxima da sessão</h2><p>Reduzir o período também limita as sessões abertas. Após oito tentativas de entrada sem sucesso, o login fica temporariamente bloqueado.</p><select id="hours">'+[1,4,8,12,24].map(n=>'<option '+(n===hours?'selected':'')+' value="'+n+'">'+n+' h</option>').join('')+'</select> '+action('hours','Salvar')+'</section>';return;
  }
  box.innerHTML='<section class="panel"><div class="top"><h2>Contas · '+users.length+'</h2>'+action('new','+ Novo usuário')+'</div><div class="tablewrap"><table class="users"><thead><tr><th>Nome e e-mail</th><th>Perfil</th><th>Estado</th><th>Último acesso</th><th>Ações</th></tr></thead><tbody>'+users.map(u=>{
   const state=u.disabled?'Bloqueado':u.active?'Ativo':u.deadline<Date.now()?'Expirado':'Pendente';
   const actions=u.id===user.id?'<a href="#conta">Minha conta</a>':u.role==='admin'&&user.id!=='owner'?'—':[['edit','Editar'],[u.disabled?'unblock':'block',u.disabled?'Desbloquear':'Bloquear'],...(!u.disabled?[[ 'reset',u.active?'Redefinir senha':'Novo convite'],['revoke','Encerrar sessões']]:[]),['delete','Excluir']].map(([op,label])=>action(op,label,u.id)).join(' ');
   return '<tr><td><b>'+esc(u.name)+'</b><br>'+esc(u.email)+'</td><td>'+roles[u.role]+'</td><td><span class="account-state">'+state+'</span></td><td>'+date(u.last_login)+'</td><td>'+actions+'</td></tr>';
  }).join('')+'</tbody></table></div></section>';
 }
 root.addEventListener('click',async e=>{
  const btn=e.target.closest('[data-account]');
  if(!btn||busy||user?.role!=='admin')return;
  const {account:op,uid}=btn.dataset,row=users.find(u=>u.id===uid);
  busy=true;
  try{
   if(['users','history','security'].includes(op))return await admin(op);
   if(op==='copy'){await navigator.clipboard.writeText($('.invite').value);btn.textContent='Copiado';return}
   if(op==='hours'){await api('hours',{hours:Number($('#hours').value)});notice('Duração atualizada.');return}
   if(['edit','new'].includes(op)){notice('');editor(row);return}
   if(!row||!confirm(btn.textContent+' · '+row.email+'?'+(op==='reset'?' A senha e os convites anteriores deixarão de funcionar.':'')))return;
   const result=await api(op,{id:uid,revision:row.revision});
   if(result.code)invitation(result);else await admin('users','Cadastro atualizado.');
  }catch(err){notice(err.message)}finally{busy=false}
 });
 function account(){
  root.innerHTML='<section class="acc-page"><h1>Minha conta</h1><p>'+esc(user.email)+' · '+roles[user.role]+'</p><section class="panel"><h2>Alterar senha</h2><form id="my-account" class="acc-form"><label>Senha atual<input type="password" name="current" autocomplete="current-password" required></label>'+password+'<button class="primary">Salvar senha</button>'+message+'</form></section><section class="panel"><h2>Recuperar acesso</h2><p>Guarde um código de uso único para recuperar sua conta sem depender de outro administrador. Válido por um ano ou até trocar a senha ou gerar outro código.</p><form id="recovery" class="acc-form"><label>Senha atual<input name="current" type="password" required autocomplete="current-password"></label><button>Gerar código de recuperação</button><output style="overflow-wrap:anywhere"></output></form></section></section>';
  submit('#recovery',async f=>{
   const result=await api('recovery',{previous:await derive(f.current,user.email)});
   $('#recovery output').textContent=result.code;$('#recovery input').value='';notice('Código gerado. Guarde-o em local seguro.');
  });
  submit('#my-account',async f=>{
   if(f.pass!==f.repeat)throw Error('As senhas não coincidem.');
   await api('password',{previous:await derive(f.current,user.email),key:await derive(f.pass,user.email)});
   location.reload();
  });
 }
 function route(){
  if(!Repositorio.hosted)return false;
  if(location.hash==='#conta'||location.hash==='#admin'&&user.role==='admin'){
   if(!root.querySelector('.acc-page')||activeTab===''){
    if(location.hash==='#conta'){activeTab='account';account()}else admin().catch(e=>notice(e.message));
   }else if(location.hash==='#conta'&&activeTab!=='account'){activeTab='account';account()}
   else if(location.hash==='#admin'&&activeTab==='account')admin().catch(e=>notice(e.message));
   return true;
  }
  activeTab='';
  if(!visible(location.hash)||location.hash==='#admin'){
   root.innerHTML='<section class="panel"><h1>Acesso restrito</h1><p>Selecione um painel autorizado no menu.</p></section>';return true;
  }
  return false;
 }
 function filter(){
  if(!Repositorio.hosted)return;
  const m=mod(location.hash);
  const hide=selector=>root.querySelectorAll(selector).forEach(el=>el.hidden=true);
  if(!can(m,'export'))hide('[data-export],[data-export-html],[data-export-base]');
  if(!can(m,'edit'))hide('[data-add-yard],[data-save-tempo],[data-save-cap],[data-goal],[data-tab="parametros"],[data-tab="meta"]');
  if(!can(m,'remove'))hide('[data-remove-source],[data-restore-source],[data-adherence-action="archive"],[data-adherence-action="restore"]');
  if(!can(m,'import'))hide('input[type=file],.upload,[data-adherence-file]');
  if(!can(m,'import')&&!can(m,'remove'))hide('[data-tab="importacao"],[data-tab="cercas"],.report-private:has([data-source-kind])');
  if(!can(m,'import')&&!can(m,'remove'))for(const box of root.querySelectorAll('details:has([data-source-kind])'))box.hidden=true;
  if(location.hash.startsWith('#ciclo'))for(const t of root.querySelectorAll('[data-tab]'))if(!visible('#ciclo/'+t.dataset.tab))t.hidden=true;
 }
 return {boot,route,filter,can,mod,key:()=>user?.id||'local'};
})();
