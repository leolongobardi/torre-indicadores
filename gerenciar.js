'use strict';

const Gerencia=(()=>{
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const fmt=new Intl.NumberFormat('pt-BR');
 const day=x=>x.split('-').reverse().join('/');
 const date=x=>new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(x));
 const scope=kind=>kind==='status-carga'?'Status Carregamento':kind==='realizado'?'Realizado':kind==='tempo'?'Tempo de Ciclo · Klaze e Maxtrack':kind==='patio'?'Pátios':kind==='fuel'?'Postos':kind==='loading'?'Carregamento':kind==='fence'?'Tempos de Cerca':'Ciclo';
 function coverage(s){
  const days=new Set();
  for(const row of s.rows){
   const end=Date.parse(row[4]+'Z')-1;
   for(let t=Date.parse(row[0]+'T00:00:00Z');t<=end;t+=86400000)days.add(new Date(t).toISOString().slice(0,10));
  }
  return '<details><summary>'+days.size+' dias com cobertura</summary>'+[...days].sort().map(day).join(' · ')+'</details>';
 }
 function html(kind){
  const suffix=kind==='status-carga'?'-status-carga':'';
  const list=Repositorio.sources.filter(x=>x.kind===kind);
  const archived=Repositorio.archived.filter(x=>x.kind===kind);
  const fold=(title,n)=>kind==='tempo'?`<details class="file-fold"><summary>${title} <b>${n}</b></summary>`:`<section class="panel"><h2>${title}</h2>`;
  const close=kind==='tempo'?'</details>':'</section>';
  return `<div class="report-private"><section class="panel"><div class="phead"><div><h2>Importar bases de ${scope(kind)}</h2><p>Selecione uma ou mais planilhas .xlsx ou .xlsm no formato da base original.</p></div></div>
  <div class="upload"><label for="file-bases${suffix}">Arquivos de ${scope(kind)}</label><input id="file-bases${suffix}" data-source-kind="${kind}" type="file" accept=".xlsx,.xlsm" multiple></div>
  <p id="upload-status${suffix}" class="note" role="status" aria-live="polite"></p>
  <p class="note">${Repositorio.hosted?'As alterações são salvas no catálogo deste projeto e ficam disponíveis em outros aparelhos.':'Neste HTML, as alterações ficam salvas neste navegador.'}</p></section>
  ${fold('Bases importadas',list.length)}${kind==='tempo'?'':`<p>${fmt.format(list.length)} ${list.length===1?'base ativa':'bases ativas'} neste painel. Ao excluir uma base, os indicadores são recalculados.</p>`}
  ${list.length?`<div class="tablewrap"><table><thead><tr><th scope="col">Planilha</th><th scope="col">Período</th><th scope="col">Linhas lidas</th><th scope="col">Importada em</th><th scope="col">Ação</th></tr></thead><tbody>${list.map(s=>`<tr><td><strong>${esc(s.name)}</strong>${kind==='tempo'&&list.some(x=>x.rows[0]?.length>=36)&&s.rows[0]?.length<36?' · Legado fora do cálculo':''}</td><td>${day(s.start)} a ${day(s.end)}${kind==='fence'?coverage(s):''}</td><td>${fmt.format(s.count)}${s.skipped?` <small>(${fmt.format(s.skipped)} ignoradas)</small>`:''}</td><td>${date(s.imported)}</td><td><button type="button" data-remove-source="${s.id}" aria-label="Excluir ${esc(s.name)}">Excluir base</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="empty">Nenhuma planilha importada neste painel.</p>'}${close}${archived.length||kind==="tempo"?`${fold('Bases excluídas',archived.length)}${archived.length?"":"<p>Nenhuma base excluída.</p>"}${archived.map(s=>`<p>${esc(s.name)} · ${day(s.start)} a ${day(s.end)} <button data-restore-source="${s.id}">Restaurar</button></p>`).join('')}${close}`:''}</div>`;
 }
 const setMessage=(message,error=false)=>{
  const status=document.getElementById('upload-status'+suffix);
  if(status){status.textContent=message;status.dataset.error=String(error);}
 };
 let busy=false,suffix='';
 async function add(input,refresh){
  if(busy||!input.files?.length)return;
  suffix=input.dataset.sourceKind==='status-carga'?'-status-carga':'';
  busy=true;input.disabled=true;
  const messages=[];
  try{
   for(const file of Array.from(input.files)){
    setMessage('Processando '+file.name+'…');
    try{
     await Repositorio.add(await Fonte.spreadsheet(input.dataset.sourceKind,file));
     messages.push({text:file.name+' importada.',error:false});
    }catch(e){messages.push({text:file.name+': '+(e.message||'não foi possível importar.'),error:true});}
   }
  }finally{busy=false;refresh();setMessage(messages.map(x=>x.text).join(' '),messages.some(x=>x.error));}
 }
 async function remove(id,refresh){
  if(busy)return;
  const source=Repositorio.sources.find(s=>s.id===id);
  if(!source||!window.confirm('Excluir '+source.name+' e recalcular os indicadores?'))return;
  busy=true;
  suffix=source.kind==='status-carga'?'-status-carga':'';
  setMessage('Removendo '+source.name+'…');
  try{await Repositorio.remove(id);refresh();setMessage(source.name+' excluída.');}
  catch(e){setMessage(e.message,true);}
  finally{busy=false;}
 }
 return {html,add,remove};
})();
