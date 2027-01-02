'use strict';

function startDashboard(){
const data=window.torreData;
const main=document.getElementById('main');
const n0=new Intl.NumberFormat('pt-BR');
const n1=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
const n2=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const f=(v,d=1)=>v==null||!Number.isFinite(v)?'—':(d===2?n2:d?n1:n0).format(v);
const min=v=>v==null?'—':f(v)+' min';
const hstr=v=>v==null?'—':f(Math.floor(Math.round(v)/60),0)+'h '+String(Math.round(v)%60).padStart(2,'0')+'min';
const text=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iso=d=>d.slice(8)+'/'+d.slice(5,7);
const hour=n=>String(n%24).padStart(2,'0')+'h';
const station=['Puma','Monte Alegre'];
const stage=['Trajeto vazio','Carregamento','Movimento carregado','Descarga'];
const stageNames=['1 · Trajeto vazio','2 · Carregamento','3 · Movimento carregado','4 · Descarga'];
const parts=['Fila de carga','Fila crítica de carga','Carregamento','Amarração de carga'];
const green='#12805d', ochre='#b96b32', navy='#264e66';
const stageColors=['#6caf94','#167b55','#44778a','#bb743a'];
const xCycle={date:0,id:1,modal:2,meso:3,bloco:4,grua:5,dist:8,mask:9,steps:10};
const cycleMin=data.cycle.trips[0]?.[0]??'',cycleMax=data.cycle.trips.at(-1)?.[0]??'';
const activeFuel=data.fuel.day.at(-1)?.[0].slice(0,7)??'';
const dayRange=(a,b)=>Array.from(new Set(a.map(r=>r[0]))).filter(d=>d.startsWith(b)).sort();
const fuelDates=dayRange(data.fuel.day,activeFuel);
const cycleDates=dayRange(data.cycle.trips,'');
const fuelMonths=[...new Set(data.fuel.day.map(r=>r[0].slice(0,7)))];
const fuelYears=[...new Set(fuelMonths.map(d=>d.slice(0,4)))];
const monthLong=d=>new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(d+'-02T00:00:00Z'));
const monthShort=d=>new Intl.DateTimeFormat('pt-BR',{month:'short',timeZone:'UTC'}).format(new Date(d+'-02T00:00:00Z')).replace('.','');
const sum=(a,k)=>a.reduce((acc,r)=>acc+(r[k]??0),0);
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const percentile=(a,p)=>{
 if(!a.length)return null;
 const v=[...a].sort((x,y)=>x-y),i=(v.length-1)*p,q=Math.floor(i);
 return v[q]+(v[Math.ceil(i)]-v[q])*(i-q);
};
const series=(rows,k)=>rows.map(r=>r[k]).filter(v=>v!=null);
const validTrip=r=>r[9]===15&&r.slice(10,14).every(v=>v!=null);
const total=r=>r[10]+r[11]+r[12]+r[13];
const completeMinutes=rows=>rows.filter(validTrip).map(total);
const group=(rows,key)=>{
 const result=new Map();
 for(const r of rows){const k=key(r);if(!result.has(k))result.set(k,[]);result.get(k).push(r);}
 return result;
};
const timeHM=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(Math.floor(n%60)).padStart(2,'0');
const state={fuelTab:location.hash==='#postos/importacao'?'importacao':'visao',cycleTab:location.hash==='#ciclo/importacao'?'importacao':'visao',station:'all',basis:'all',scScope:'all',rank:'modal',loadRank:'meso',dropRank:'modal',quality:'all',page:1,
 outliers:'excluir',campoDia:cycleMax,postoDia:'',query:'',sort:'avg',up:false,modal:'',meso:'',bloco:'',grua:'',destino:'',inicio:cycleMin,fim:cycleMax};
let charts=[],lastCaseRows=[],exportingReport=false;
const controller=new AbortController();
window.stopTorreDashboard=()=>controller.abort();
const opt={signal:controller.signal};
const nav=()=>location.hash==='#realizado/diario'?'realizadoDia':location.hash.startsWith('#realizado')?'realizado':location.hash.startsWith('#tempo')?'tempo':location.hash==='#analises/patio'?'patio':location.hash.startsWith('#analises')?'analises':location.hash.startsWith('#cadastro')?'cadastro':location.hash.startsWith('#ciclo')?'ciclo':'postos';
let baseAudit=null;
const columnsOf={
 'status-carga':['Dia','Máquina','Situação','Início','Fim','Status','Duração min'],
 fuel:['Data','ID fonte','Posto código','Transportadora','Prefixo','Tipo 0 fila / 1 posto','Entrada cerca','Entrada IONICS','Saída IONICS','Saída cerca','Minutos'],
 cycle:['Data','ID viagem','Bloco','Mesorregião','Talhão','Grua','Prefixo','Modal','Distância km','Tempo logístico','Operação','Início','Fim','Minutos','Modal auxiliar','Destino'],
 fence:['Dia','Prefixo','Cerca','Entrada','Saída'],
 loading:['Dia','ID viagem','Início da fila','Fila W min','Carga Z min','Amarração AC min','Campo AE min','Grua'],
 patio:['Dia','Local','Pátio min','Pesagem min','Fila de entrada min','Fila crítica min','Fila de saída min'],
 tempo:['Data','ID viagem','Grua Carregada','Prefixo','Tempo logístico','Operação','Início','Fim','Decorrido min','Meta min','Ciclo estimado min','Distância km','KM esperado','Filtro Outlier','Filtro ID','Filtro Fila Crítica','Modal','Mesorregião','Bloco','Destino'],
 realizado:['Dia','Recebimento','Talhão','Bloco','Peso t','Destino','Grua','Mesorregião','Prefixo','Pesagem de saída','Produto'],
 klaze:['Dia','ID viagem','Talhão','Prefixo','Grua Carregada','Origem','Destino','Bloco','Início da viagem'],
 maxLog:['Dia','ID viagem','responseData.success','responseData.message','Talhão log','Prefixo log','message'],
 cycleTrip:['Dia','ID viagem','Modal','Mesorregião','Bloco','Grua','Talhão','Prefixo','Distância km','Máscara T1–T4','T1 min','T2 min','T3 min','T4 min','Fila min','Fila crítica min','Carregamento min','Amarração min','Chegada etapa 2','Campo antes do outlier','Campo sem outliers','Intervalos de carga','Destino','Chegada etapa 4','Intervalos de descarga'],
 schedule:['Dia','Grua','Início janela','Prefixo','Indicado por','Momento indicação','Antecedência min','Situação veículo','Ranking','Saída prevista','Chegada prevista','Sobra prevista min','Chegada otimizador','Otimização N','Otimização O','Saída real','Chegada real','Fim carga','Espera min','Desvio na fonte min','Resultado da carga','Fim janela','Contratação']
};
function baseSheet(title,headers,rows){
 if(baseAudit)baseAudit.sheets.push({title,headers,rows:rows.map(r=>headers.map((_,i)=>r[i]))});
}
function baseParams(values){
 if(baseAudit)baseAudit.params.push(...Object.entries(values));
}
function baseFigure(headers,rows){
 if(!baseAudit)return '';
 return '<span hidden data-base-figure="'+(baseAudit.figures.push({headers,rows})-1)+'"></span>';
}
function baseStacks(labels,items,extra=[]){
 if(!baseAudit)return '';
 return baseFigure(['Categoria',...labels,...extra],items);
}
const tabs=(values,current)=>`<div class="tabs" aria-label="Seções">${values.map(([k,l])=>`<button data-tab="${k}" aria-pressed="${current===k}">${l}</button>`).join('')}</div>`;
// Cada lista considera os demais filtros, preservando alternativas no próprio campo.
function related(rows,q,fields){
 const entries=Object.entries(fields);
 let scope=rows;
 for(const [k,get] of entries){
  if(!q[k])continue;
  const next=scope.filter(r=>get(r)===q[k]);
  if(next.length)scope=next;
  else q[k]='';
 }
 const active=entries.filter(([k])=>q[k]);
 return Object.fromEntries(entries.map(([key,get])=>{
  const data=q[key]?rows.filter(r=>active.every(([k,read])=>key===k||read(r)===q[k])):scope;
  return [key,[...new Set(data.map(get).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),'pt-BR',{numeric:true}))];
 }));
}
const asOptions=values=>[['','Todos'],...values.map(v=>[v,v])];
const select=(key,label,v,opts)=>`<label>${label}<select data-change="${key}">${opts.map(([k,l])=>`<option value="${text(k)}"${String(k)===String(v)?' selected':''}>${text(l)}</option>`).join('')}</select></label>`;
const kpis=rows=>`<div class="kpis">${rows.map(([label,v,note=''])=>`<div class="kpi"><span>${label}</span><strong>${v}</strong>${note?`<small>${note}</small>`:''}</div>`).join('')}</div>`;
const panel=(title,sub,body,tools='')=>`<section class="panel"><div class="phead"><div><h2>${title}</h2>${sub?`<p>${sub}</p>`:''}</div>${tools}</div>${body}</section>`;
const table=(headers,rows,cls='',rowClass=()=> '')=>`<div class="tablewrap"><table class="${cls}"><thead><tr>${headers.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map((row,i)=>`<tr class="${rowClass(i)}">${row.map(v=>`<td>${v}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${headers.length}" class="empty">Nenhum registro neste recorte</td></tr>`}</tbody></table></div>`;
const legend=items=>`<div class="legend">${items.map(([c,l])=>`<span><i style="background:${c}"></i>${l}</span>`).join('')}</div>`;
const heading=(title,sub,period)=>`<header class="top"><div><h1>${title}</h1><p class="sub">${sub}</p></div></header>`;
const note=s=>`<p class="note">${s}</p>`;
const footer=(s,content)=>`<footer class="sources"><details><summary>Fonte e critérios</summary>${content}</details><p>${s}</p></footer>`;
const pageRows=(rows,count=20)=>{
 if(exportingReport)return [rows,''];
 const pages=Math.max(1,Math.ceil(rows.length/count)),curr=Math.min(state.page,pages);
 return [rows.slice((curr-1)*count,curr*count),`<div class="pagination"><button data-page="${curr-1}" ${curr<=1?'disabled':''}>Anterior</button><span>${f(curr,0)} de ${f(pages,0)} · ${f(rows.length,0)} registros</span><button data-page="${curr+1}" ${curr>=pages?'disabled':''}>Próxima</button></div>`];
};
function stacked(rows,colors,daily=false,cap=null){
 const peakVolume=Math.max(1,...rows.map(r=>r[4]||0));
 const max=cap||Math.max(1,...rows.map(r=>r[1].reduce((a,v)=>a+(v||0),0)));
 return (baseAudit?baseStacks(colors.map((_,i)=>'Série '+(i+1)),rows.map(([label,vals,detail,,volume])=>[label,...colors.map((_,i)=>vals[i]),detail,volume]),['Detalhe','Volume']):'')+
 `<div class="plot-scroll"><div class="column-chart ${daily?'daily':''}">${rows.map(([label,vals,details='',annual=false,volume=null])=>{
  const total=vals.reduce((a,v)=>a+(v||0),0);
  return `<div class="column-item ${annual?'annual':''}" title="${text(details)}">${volume==null?'':'<small class="vol-num" style="background:linear-gradient(to top,#dcebf3 '+(volume/peakVolume*100)+'%,transparent 0)">'+f(volume,0)+'</small>'}<div class="column-shaft"><b>${vals.every(v=>v==null)?'—':f(total)}</b><div class="bar-stack">${vals.map((v,j)=>`<i style="height:${Math.max(0,(v||0)/max*153)}px;background:${colors[j]}"></i>`).join('')}</div></div><span>${label}</span></div>`;
 }).join('')}</div></div>`;
}
function labeledBars(items,colors,labels,ratios=null,{maximum=0,decimals=0,cell=84,format=v=>f(v,decimals)}={}){
 if(!items.length)return note('Nenhum registro no recorte.');
 const total=xs=>xs.reduce((a,b)=>a+b,0), max=Math.max(1,maximum,...items.map(([,xs])=>total(xs)));
 const top=26, height=160, base=top+height, width=items.length*cell, barWidth=Math.min(96,cell*.55);
 const x=i=>cell*(i+.5), y=v=>base-height*v/max, ry=v=>base-height*v;
 const line=ratios?'<polyline fill="none" stroke="#142d44" stroke-width="2" points="'+ratios.map((v,i)=>x(i)+','+ry(v)).join(' ')+'"/>':'';
 const labelsBelow=[];
 const bars=items.map(([label,values],i)=>{
  let n=0;
  const small=[];
  const group=values.map((v,j)=>{
   if(!v)return '';
   const bottom=y(n), end=y(n+v); n+=v;
   const inside=bottom-end>=14;
   if(!inside)small.push([j,v]);
   return `<rect x="${x(i)-barWidth/2}" y="${end}" width="${barWidth}" height="${bottom-end}" fill="${colors[j]}"><title>${text(labels[j])} ${format(v)}</title></rect>`+
    (inside?`<text x="${x(i)}" y="${(bottom+end)/2+4}" fill="#fff">${format(v)}</text>`:'');
  }).join('');
  labelsBelow.push(small);
  return group+`<text x="${x(i)}" y="${Math.max(13,y(n)-6)}" fill="#233b50">${format(n)}</text><text x="${x(i)}" y="${base+17}" fill="#294f3e">${text(label)}</text>`;
 }).join('');
 const percent=ratios?ratios.map((v,i)=>{
  const label=f(v*100)+'%';
  return `<circle cx="${x(i)}" cy="${ry(v)}" r="3" fill="#142d44"/><text x="${x(i)+18}" y="${Math.max(12,ry(v)-4)}" fill="#142d44" paint-order="stroke" stroke="#fff" stroke-width="3">${label}</text>`;
 }).join(''):'';
 return (baseAudit?baseStacks(labels,items.map(([label,values],i)=>[label,...values,...(ratios?[ratios[i]]:[])]),ratios?['Proporção linha']:[]):'')+
  '<div class="plot-scroll labeled-bars"><div style="width:'+width+'px"><svg role="img" aria-label="'+text(labels.join(', '))+
  '" viewBox="0 0 '+width+' '+(base+25)+'" width="'+width+'" height="'+(base+25)+'" style="font:11px system-ui;text-anchor:middle">'+bars+line+percent+'</svg>'+
  '<div class="stack-small-labels" style="grid-template-columns:repeat('+items.length+', '+cell+'px)">'+labelsBelow.map(list=>
   '<div>'+list.map(([j,v])=>'<span style="--key:'+colors[j]+'" title="'+text(labels[j])+'">'+format(v)+'</span>').join('')+'</div>').join('')+
  '</div></div></div>'+legend([...labels.map((label,i)=>[colors[i],label]),...(ratios?[['#142d44','Aderência (%)']]:[])]);
}
function chart(label,draw,short=false){
 const index=charts.push(draw)-1;
 return `<canvas class="chart ${short?'short':''}" data-chart="${index}" role="img" aria-label="${label}">${label}</canvas>`;
}
function plot(el,max,labels,paint,lower=0,percentAxis=false,ceiling=null){
 const rect=el.getBoundingClientRect(), w=rect.width,h=rect.height;
 if(!w||!h)return;
 const ratio=Math.min(window.devicePixelRatio||1,2);
 el.width=Math.round(w*ratio);el.height=Math.round(h*ratio);
 const c=el.getContext('2d');c.scale(ratio,ratio);
 const left=percentAxis?63:ceiling==null?43:Math.max(43,16+8*f(ceiling,0).length),right=w-(percentAxis?48:12),top=12,base=h-31,span=right-left;
 const X=x=>left+x*span,Y=y=>base-(y-lower)/((max-lower)||1)*(base-top);
 c.font='12px system-ui';c.textBaseline='middle';
 const ticks=ceiling==null?4:Math.min(6,ceiling)+1;
 for(let i=0;i<=ticks;i++){
  const tick=lower+((max-lower)||1)*i/ticks,v=ceiling==null||i===ticks?tick:Math.round(tick),y=Y(v);
  c.strokeStyle='#e1e9e3';c.beginPath();c.moveTo(left,y);c.lineTo(right,y);c.stroke();
  c.fillStyle='#4e6658';c.textAlign='right';c.fillText(ceiling==null?f(v,v%1?1:0):i===ticks?'>'+f(ceiling,0):f(Math.round(v),0),left-6,y);
  if(percentAxis){c.textAlign='left';c.fillText(i*25+'%',right+5,y);}
 }
 c.textAlign='center';c.fillStyle='#4e6658';
 for(const [x,l] of labels)c.fillText(l,X(x),base+17);
 c.save();c.beginPath();c.rect(left-1,top-2,span+2,base-top+3);c.clip();paint(c,X,Y,span);c.restore();
}
function redraw(){for(const el of main.querySelectorAll('[data-chart]'))charts[Number(el.dataset.chart)](el);}
function bars(labels,values,color,max=null,showLabels=false){
 const count=labels.length;
 return (baseAudit?baseFigure(['Categoria','Valor'],labels.map((l,i)=>[l,values[i]])):'')+chart('Gráfico de barras '+labels.join(', '),el=>plot(el,max||Math.max(1,...values)*1.15,labels.map((l,j)=>[(j+.5)/count,l]),(c,X,Y,span)=>{
  c.fillStyle=color;const w=span/count*.55;
  values.forEach((v,j)=>{const x=X((j+.5)/count);c.fillRect(x-w/2,Y(v),w,Y(0)-Y(v));if(showLabels && v!=null)c.fillText(f(v),x,Y(v)-8);});
 }));
}
function scatter(points,color,max){
 const span=new Date(Date.UTC(+activeFuel.slice(0,4),+activeFuel.slice(5),0)).getUTCDate();
 const labels=[1,5,10,15,20,25,span].map(d=>[(d-1)/span,String(d)]);
 const med=[...group(points,r=>Math.floor(r[0])).entries()].sort(([a],[b])=>a-b).map(([d,rows])=>[(d-.5)/span,percentile(rows.map(r=>r[1]),.5)]);
 return baseFigure(['Dia decimal','Minutos'],points)+chart('Dispersão por dia do mês, com mediana diária',el=>plot(el,max,labels,(c,X,Y)=>{
  c.globalAlpha=.24;c.fillStyle=color;
  for(const [d,v] of points){c.beginPath();c.arc(X((d-1)/span),Y(v),1.33,0,Math.PI*2);c.fill();}
  c.globalAlpha=1;c.strokeStyle=navy;c.lineWidth=2;c.beginPath();
  med.forEach(([d,v],i)=>i?c.lineTo(X(d),Y(v)):c.moveTo(X(d),Y(v)));c.stroke();
 }));
}

const movements=data.fuel.movements.filter(r=>r[0].startsWith(activeFuel));
const pump=data.fuel.pump.filter(r=>r[0].startsWith(activeFuel));
const fuelNames=[...station,'Total'];
const fuelStationOpts=[['all','Todos os postos'],...station.map((s,i)=>[i,s])];
const fuelSub=[['visao','Visão geral'],['chegadas','Chegadas'],['parametros','Parâmetros'],['dispersao','Dispersão'],['simulacao','Simulação dos tempos'],['diario','Posto analítico'],['importacao','Importação'],['casos','Fila sem abastecimento']];
const activeStation=r=>state.station==='all'||r[1]===Number(state.station);
function fuelStats(rows){
 const fueled=rows.filter(r=>r[8]>0),clean=fueled.filter(r=>r[9]),mins=clean.map(r=>r[5]+r[6]);
 return {fueled:fueled.length,withQueue:fueled.filter(r=>r[7]).length,noQueue:fueled.filter(r=>!r[7]).length,onlyQueue:rows.length-fueled.length,
  n:clean.length,unique:new Set(fueled.map(r=>r[2])).size,q:mean(series(clean,5)),p:mean(series(clean,6)),total:mean(mins),p90:percentile(mins,.9),med:percentile(mins,.5),elapsed:sum(rows,5)+sum(rows,6)};
}
function stageFuel(rows,filtered=state.basis==='fueled'){
 const index=filtered?6:2;
 return [sum(rows,index+1)?sum(rows,index)/sum(rows,index+1):null,sum(rows,5)?sum(rows,4)/sum(rows,5):null];
}
function fuelHistory(){
 const chosen=data.fuel.day.filter(activeStation);
 if(baseAudit)baseSheet('Permanência por dia e posto',['Dia','Posto','Fila total min','Registros fila','Posto total min','Registros posto','Fila vinculada min','Registros fila vinculada'],chosen.map(r=>[r[0],station[r[1]],...r.slice(2)]));
 const aggregate=(key,label,annual=false)=>{
  const vals=stageFuel(chosen.filter(r=>r[0].startsWith(key)));
  return [label,vals,`Fila: ${min(vals[0])} | Posto: ${min(vals[1])}`,annual];
 };
 const annual=fuelYears.map(y=>aggregate(y,y,true)),monthly=fuelMonths.map(m=>aggregate(m,monthShort(m)+'/'+m.slice(2,4)));
 const daily=fuelDates.map(d=>aggregate(d,d.slice(8)));
 const colors=state.basis==='fueled'?['#efbd72','#804566']:['#99ccba',navy];
 const cap=Math.max(1,...daily.concat(annual,monthly).map(r=>r[1].reduce((a,v)=>a+(v||0),0)))*1.13;
 const p=select('basis','Base do gráfico',state.basis,[['all','Todas as etapas registradas'],['fueled','Com abastecimento vinculado']]);
 const historic=panel('Permanência em cerca','Médias em minutos por etapa. O rótulo acima da barra é a soma das médias.',
  legend([[colors[0],'Fila'],[colors[1],'Posto']])+stacked(annual.concat(monthly),colors,false,cap)+
  note(`Acumulado de ${fuelYears.join(', ')} sobre os meses disponíveis (${monthShort(fuelMonths[0])} a ${monthShort(fuelMonths.at(-1))}). A média usa todas as linhas elegíveis de cada etapa no período.`),p);
 return historic+panel(`Detalhe diário · ${monthLong(activeFuel)}`,'Mesma escala e critério do gráfico mensal.',stacked(daily,colors,true,cap));
}
function fuelOverview(rows){
 const a=fuelStats(rows);
 const cells=kpis([
  ['Abastecimentos',f(a.fueled,0),monthLong(activeFuel)],
  ['Abastecimentos com fila',f(a.withQueue,0)],['Abastecimentos sem fila registrada',f(a.noQueue,0)],
  ['Fila sem abastecimento',f(a.onlyQueue,0)],['Fila média',min(a.q)],['Abastecimento médio',min(a.p)],['Tempo total médio',min(a.total),'Fila + posto por movimento']
 ]);
 const groups=[...station.map((_,i)=>movements.filter(r=>r[1]===i)),movements].map(fuelStats);
 const stats=[
  ['Abastecimentos','fueled',0],['Com fila','withQueue',0],['Sem fila registrada','noQueue',0],['Fila sem abastecimento','onlyQueue',0],
  ['Prefixos distintos','unique',0],['Fila média (min)','q',1],['Abastecimento médio (min)','p',1],['Tempo total médio (min)','total',1],
  ['Mediana do total (min)','med',1],['P90 do total (min)','p90',1],['Total acumulado de fila + abastecimento (h)','elapsed',1]
 ];
 const compare=table(['Indicador',...fuelNames],stats.map(([l,k,d])=>[l,...groups.map(g=>f(k==='elapsed'?g[k]/60:g[k],d))]));
 const daily=fuelDates.map(d=>{
  const r=fuelStats(rows.filter(x=>x[0]===d));
  return [iso(d),f(r.fueled,0),f(r.unique,0),f(r.withQueue,0),f(r.noQueue,0),f(r.onlyQueue,0),min(r.q),min(r.p),min(r.total),min(r.p90)];
 });
 return cells+fuelHistory()+panel(`Abastecimentos · ${monthLong(activeFuel)}`,'Os tempos observados por movimento usam uma fila e um posto registrados em ordem.',compare)+
 panel('Indicadores por dia','Volume e tempos do posto selecionado.',table(['Data','Abast.','Prefixos','Com fila','Sem fila','Só fila','Fila','Posto','Total','P90'],daily));
}
function heatColor(v,max){
 if(!v)return ['#f4f7f4','#536960'];
 const p=v/max,i=Math.floor(p*3),t=p*3-i;
 const colors=[[242,247,242],[142,216,181],[239,179,112],[154,66,52]];
 const a=colors[i], b=colors[Math.min(i+1,3)];
 return [`rgb(${a.map((c,k)=>Math.round(c+(b[k]-c)*t)).join(',')})`,p>.82?'#fff':'#1a3027'];
}
function arrivalMatrix(rows){
 const arrived=group(rows.filter(r=>r[8]>0),r=>r[0]);
 return fuelDates.map(d=>{
  const day=arrived.get(d)||[], counts=Array(24).fill(0);
  for(const r of day)counts[Math.floor(r[4]/60)]++;
  return [d,counts,fuelStats(day).total];
 });
}
let capacityData=null,capacityError='',capacityLoading=false;
const weekdays=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
function loadCapacity(){
 if(capacityLoading||capacityData||capacityError)return;
 capacityLoading=true;
 fetch('/api/data/capacidade',{cache:'no-store'}).then(async r=>{
  if(!r.ok)throw Error('Não foi possível carregar a capacidade.');
  capacityData=await r.json();
 }).catch(e=>capacityError=e.message).finally(()=>{capacityLoading=false;if(['chegadas','parametros','diario'].includes(state.fuelTab))render();});
}
function capacityEditor(){
 loadCapacity();
 if(!capacityData)return panel('Capacidade por hora',capacityError||'Carregando parâmetros…','');
 return station.map((name,i)=>panel(name,'Capacidade em veículos por hora.',
 table(['Hora',...weekdays],capacityData.grid[i].map((row,h)=>[hour(h),...row.map((n,d)=>
  `<input data-cap="${i},${h},${d}" type="number" min="0" max="9999" step="1" required value="${n}" style="width:5em" aria-label="${name}, ${weekdays[d]}, ${hour(h)}">`)])))).join('')+
 '<button data-save-cap="1">Salvar parâmetros</button> <span id="cap-status" role="status"></span>';
}
async function saveCapacity(button){
 const grid=structuredClone(capacityData.grid);
 for(const input of main.querySelectorAll('[data-cap]')){
  if(!input.reportValidity())return;
  const [s,h,d]=input.dataset.cap.split(',').map(Number);
  grid[s][h][d]=input.valueAsNumber;
 }
 const status=document.getElementById('cap-status');
 button.disabled=true;
 try{
  const r=await fetch('/api/data/capacidade',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({grid,revision:capacityData.revision})});
  const result=await r.json();
  if(!r.ok)throw Error(result.error);
  capacityData={grid,revision:result.revision};status.textContent='Parâmetros salvos.';
 }catch(e){status.textContent=e.message;}finally{button.disabled=false;}
}
function capacityHeat(name,i,rows,hdr){
 loadCapacity();
 if(!capacityData)return panel(name+' · chegadas versus capacidade',capacityError||'Carregando parâmetros…','');
 const signed=n=>n>0?'+'+n:String(n);
 const tr=rows.map(([date,counts,cycle])=>{
  const day=new Date(date+'T00:00:00Z').getUTCDay();
  let total=0;
  const cells=counts.map((n,h)=>{
   const limit=capacityData.grid[i][h][day],delta=n-limit;
   total+=delta;
   const shade=Math.min(Math.abs(delta)/20,1);
   const color=delta>0?'hsl(4 68% '+(94-59*shade)+'%)':delta<0?'hsl(152 34% '+(96-22*shade)+'%)':'#f4f5f3';
   return `<td style="background:${color};color:${delta>10?'white':'#182820'}" title="${iso(date)} · ${weekdays[day]} · ${hour(h)} · ${n} chegadas · capacidade ${limit}">${signed(delta)}</td>`;
  }).join('');
  return `<tr><td>${iso(date)}</td><td>${min(cycle)}</td>${cells}<td>${signed(total)}</td></tr>`;
 }).join('');
 return panel(name+' · chegadas versus capacidade','Chegadas menos capacidade. Vermelho indica excesso, zero indica equilíbrio e verde indica vagas disponíveis. A última coluna soma os deltas do dia.',
 `<div class="tablewrap"><table class="heat"><thead><tr>${hdr.map(h=>'<th scope="col">'+h+'</th>').join('')}</tr></thead><tbody>${tr}</tbody></table></div>`);
}
function fuelArrivals(){
 const matrices=station.map((s,i)=>arrivalMatrix(movements.filter(r=>r[1]===i)));
 const max=Math.max(1,...matrices.flatMap(a=>a.flatMap(r=>r[1])));
 return station.map((s,i)=>{
  if(state.station!=='all'&&Number(state.station)!==i)return '';
  const rows=matrices[i];
  const hdr=['Data','Ciclo médio',...Array.from({length:24},(_,j)=>hour(j)),'Dia'];
  const html=`<div class="tablewrap"><table class="heat"><thead><tr>${hdr.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(([d,counts,t])=>{
   const cells=counts.map((v,h)=>{const [bg,fg]=heatColor(v,max);return `<td style="background:${bg};color:${fg}" title="${iso(d)} às ${hour(h)}: ${v} chegadas">${v||'·'}</td>`;}).join('');
   return `<tr><td>${iso(d)}</td><td>${min(t)}</td>${cells}<td>${f(counts.reduce((a,b)=>a+b,0),0)}</td></tr>`;
  }).join('')}</tbody></table></div>`;
  return panel(s+' · chegadas por data e hora','Cada célula é a contagem de chegadas. A coluna após a data mostra a média diária de fila + posto.',html+`<div class="heat-note"><span>0</span><span class="gradient"></span><span>${max} chegadas/h</span></div>`)+capacityHeat(s,i,rows,hdr);
 }).join('');
}
function fuelScatter(){
 const totalLimit=Math.ceil(Math.max(1,...movements.filter(r=>r[9]).map(r=>r[5]+r[6]))/10)*10;
 const pumpLimit=Math.ceil(Math.max(1,...pump.map(r=>r[3]))/10)*10;
 return station.map((s,i)=>{
  if(state.station!=='all'&&Number(state.station)!==i)return '';
  const x=movements.filter(r=>r[1]===i&&r[9]).map(r=>[+r[0].slice(8)+r[4]/1440,r[5]+r[6]]), y=pump.filter(r=>r[1]===i).map(r=>[+r[0].slice(8)+r[2]/1440,r[3]]);
  return panel(s+' · dispersão por dia','Cada ponto é um registro em minutos. A linha indica a mediana diária.',
   `<div class="row2"><div><h3>Total · fila + posto</h3>${scatter(x,i?ochre:green,totalLimit)}<p class="note">${f(x.length,0)} movimentos com as duas etapas vinculadas.</p></div><div><h3>Só abastecimento · posto</h3>${scatter(y,i?ochre:green,pumpLimit)}<p class="note">${f(y.length,0)} registros de abastecimento.</p></div></div>`);
 }).join('');
}
function scenario(nums,p){
 const n=Math.round(nums.length*p/100);
 if(!n)return [mean(nums),null];
 const cap=[...nums].sort((a,b)=>a-b)[nums.length-n-1];
 return [mean(nums.map(v=>Math.min(v,cap))),cap];
}
function fuelScenarios(rows){
 const limits=[0,10,20,30,40,50];
 const values=[rows.filter(r=>r[9]).map(r=>r[5]+r[6]),pump.filter(activeStation).map(r=>r[3])];
 const all=limits.map(p=>{
  const a=values.map(v=>scenario(v,p));
  return [p?p+'% piores':'Atual',...a.flatMap(([v,c])=>[min(v),min(c)])];
 });
 return panel('Impacto dos tempos mais altos','Reduz os registros mais demorados até o maior tempo dos demais, com o mesmo volume de atendimentos.',
  `<div class="row2"><div><h3>Total · fila + posto</h3>${bars(limits.map(p=>p+'%'),limits.map(p=>scenario(values[0],p)[0]),green)}</div><div><h3>Só abastecimento · posto</h3>${bars(limits.map(p=>p+'%'),limits.map(p=>scenario(values[1],p)[0]),navy)}</div></div>`+
  table(['Cenário','Fila + posto · média','Limite do total','Só posto · média','Limite do posto'],all));
}
function caseSearch(hint){
 return `<label class="select-label">Buscar<input data-search type="search" value="${text(state.query)}" placeholder="${hint}"></label>`;
}
function fuelCases(rows){
 const items=rows.filter(r=>!r[8]&&[r[2],r[3],r[10],station[r[1]]].join(' ').toLowerCase().includes(state.query.toLowerCase()));
 lastCaseRows=items.map(r=>[r[0],timeHM(r[4]),station[r[1]],r[3],r[2],f(r[5]),r[10]]);
 if(baseAudit)baseFuelMovements(items);
 const [current,control]=pageRows(lastCaseRows,20);
 const labels=['Data','Entrada','Posto','Transportadora','Prefixo','Fila (min)','IDs da origem'];
 return panel('Fila sem abastecimento vinculado',`${f(rows.filter(r=>!r[8]).length,0)} movimentos no posto selecionado. O motivo depende da conferência operacional.`,
  `<div class="tools">${caseSearch('Prefixo, transportadora ou ID')}<button data-export="fuel">Exportar CSV</button></div>`+table(labels,current.map(a=>a.map(text)))+control);
}
const emptyDashboard=(label,sub)=>panel(label,sub,'<button data-tab="importacao">Importar bases</button>');
function fuel(){
 if(state.fuelTab==='diario')return heading('Posto analítico','Resumo diário para envio por e-mail','')+tabs(fuelSub,state.fuelTab)+fuelDay();
 if(state.fuelTab==="parametros"){baseCapacity();return heading("Postos de combustível","Capacidade operacional","Parâmetros")+tabs(fuelSub,"parametros")+capacityEditor();}
 if(state.fuelTab==='importacao')return heading('Postos de combustível','Gerencie as planilhas do painel','Importação')+tabs(fuelSub,'importacao')+Gerencia.html('fuel');
 if(!activeFuel)return heading('Postos de combustível','Permanência em cerca, volumes e chegadas','Sem dados')+tabs(fuelSub,state.fuelTab)+emptyDashboard('Nenhuma base de postos','Importe uma planilha para abrir os indicadores.');
 const filtered=movements.filter(activeStation);
 if(baseAudit){
  baseParams({'Mês mais recente':activeFuel,'Posto':state.station==='all'?'Todos':station[state.station],'Base de permanência':state.basis,'Busca':state.query});
  if(state.fuelTab!=='casos')baseFuelMovements(filtered);
  if(['dispersao','simulacao'].includes(state.fuelTab))baseSheet('Abastecimentos para análise',['Dia','Posto','Minuto do dia','Duração min'],pump.filter(activeStation).map(r=>[r[0],station[r[1]],...r.slice(2)]));
  if(state.fuelTab==='visao')baseFuelMovements(movements,'Comparativo de postos');
  if(state.fuelTab==='chegadas')baseCapacity();
 }
 const renderers={visao:()=>fuelOverview(filtered),chegadas:fuelArrivals,dispersao:fuelScatter,simulacao:()=>fuelScenarios(filtered),casos:()=>fuelCases(filtered)};
 return heading('Postos de combustível','Permanência em cerca, volumes e chegadas · Puma e Monte Alegre',monthLong(activeFuel))+
  `<div class="filters">${select('station','Posto',state.station,fuelStationOpts)}</div>`+tabs(fuelSub,state.fuelTab)+renderers[state.fuelTab]()+footer(
  'Fontes disponíveis na aba Importação de Postos.',
  '<p>O histórico de permanência usa a média da coluna L por etapa. O modo com abastecimento exclui chaves que registraram apenas fila. Os demais indicadores usam o mês mais recente coberto pelas bases.</p><p>O vínculo usa posto, transportadora, prefixo, Entrada IONICS (G) e Saída IONICS (I). A chegada usa a primeira entrada de fila anterior ao posto ou a primeira entrada no posto quando falta fila. Chaves de só fila ficam fora das chegadas.</p>');
}

const tripRows=data.cycle.trips;
const groups={modal:'Modal',meso:'Mesorregião',bloco:'Bloco',grua:'Grua'};
const tabsCycle=[['visao','Visão geral'],['carga','Carregamento'],['campoDia','Carregamento analítico'],['campoSim','Simulação de tempos'],['descarga','Descarga'],['descDia','Descarga analítica'],['meta','Parâmetros'],['viagens','Conferência de viagens'],['importacao','Importação']];
tabsCycle.push(['agendamento','Agendamento'],['agendamentoDia','Agendamento Diário'],['cercas','Tempos de Cerca'],['docs','Documentação geral']);
function cycleRoute(){const id=location.hash.split('/')[1];return tabsCycle.some(([key])=>key===id)?id:'visao';}
state.cycleTab=cycleRoute();
function tripInPeriod(r){
 return (state.cycleTab==='descDia'?r[23]?.slice(0,10)===state.campoDia:state.cycleTab==='campoDia'?r[18]?.slice(0,10)===state.campoDia:(state.cycleTab==='descarga'?dropDate(r):r[0])>=state.inicio&&(state.cycleTab==='descarga'?dropDate(r):r[0])<=state.fim);
}
function tripFilter(){
 return tripRows.filter(r=>tripInPeriod(r)
  &&(!['descDia','descarga'].includes(state.cycleTab)||!state.destino||r[22]===state.destino)
  &&['modal','meso','bloco','grua'].every(k=>!state[k]||r[xCycle[k]]===state[k])).map(r=>{const fld=r[state.outliers==='excluir'?20:19];if(!fld)return r;const copy=r.slice();copy[11]=fld[0];copy.splice(14,4,...fld.slice(1));return copy;});
}
function tripStats(rows){
 const ready=rows.filter(validTrip);
 const mins=ready.map(total), stages=stage.map((_,j)=>mean(series(ready,j+10)));
 return {all:rows.length,n:ready.length,m:mean(mins),p50:percentile(mins,.5),p90:percentile(mins,.9),
  absent:rows.filter(r=>r[9]!==15).length, invalid:rows.filter(r=>r[9]===15&&!validTrip(r)).length,
  distance:mean(series(ready,8)),stages};
}
function logisticStages(stages,cycle,values){
 return `<div class="stage-grid">${stageNames.map((label,i)=>{
  const value=stages[i],p=percentile(values(i),.9);
  return `<div class="stage"><span>${label}</span><b>${min(value)}</b><small>P90 ${min(p)}${value!=null&&cycle?` · ${f(value/cycle*100)}% do total`:''}</small></div>`;
 }).join('')}</div>`;
}
function cycleOverview(rows){
 const x=tripStats(rows);
 const summary=kpis([['Tempo total médio',hstr(x.m),'Viagens com etapas 1 a 4'],['Viagens com ID',f(x.all,0)],['Ciclos completos',f(x.n+x.invalid,0),x.invalid?f(x.invalid,0)+' com tempo inválido':f(x.n,0)+' com tempo válido'],['Ciclos incompletos',f(x.absent,0)],['P90 do ciclo',hstr(x.p90)],['Distância média',x.distance==null?'—':f(x.distance)+' km','Soma dos trechos da coluna I']]);
 const ready=rows.filter(validTrip);
 const stepHtml=logisticStages(x.stages,x.m,i=>series(ready,i+10));
 const by=group(rows,r=>r[0]);
 const days=cycleDates.filter(d=>d>=state.inicio&&d<=state.fim);
 const daily=days.map(d=>[d,tripStats(by.get(d)||[])]);
 const chartRows=daily.map(([d,r])=>[d.slice(8),r.stages,`${iso(d)} · ${f(r.n,0)} ciclos · ${hstr(r.m)}`]);
 const lines=daily.map(([d,r])=>[iso(d),f(r.all,0),f(r.n,0),f(r.absent,0),...r.stages.map(v=>f(v)),f(r.m),f(r.p90)]);
 const chartPanel=panel('Composição do ciclo por dia','Médias das quatro etapas para viagens com ciclo completo e tempo válido.',
  
  table(['Data','Viagens','Completos válidos','Incompletos','Vazio min','Carga min','Carregado min','Descarga min','Total min','P90 min'],lines));
 const rankRows=cycleRankData(rows,'modal').filter(r=>r.m!=null).slice(0,6);
 return summary+fieldHistory(rows,"cycle")+panel('Tempo logístico por etapa','Todos os valores abaixo usam a mesma amostra de ciclos completos.',stepHtml)+chartPanel+
 panel('Modais com maior tempo médio','Médias por etapa dos ciclos completos.',cycleBars(rankRows))+operatorCycle(rows)+cycleRanking(rows);
}
let fleet=null,fleetError='';
const normalizeFleet=id=>String(id??'').trim().toUpperCase().replace(/[\s-]/g,'');
function cycleBars(ranking){
 const max=Math.max(1,...ranking.map(r=>r.m));
 return legend(stage.map((label,i)=>[stageColors[i],label]))+ranking.map(r=>
  `<div class="rank-row"><span>${text(r.label)}</span><span style="display:flex;height:16px">${r.stages.map((v,i)=>`<i title="${stage[i]} · ${min(v)}" style="width:${100*v/max}%;background:${stageColors[i]}"></i>`).join('')}</span><b>${min(r.m)}</b></div>`).join('');
}
function operatorCycle(rows){
 const operators=new Map((fleet?.grid||[]).map(([id,name])=>[normalizeFleet(id),name]));
 const ranking=[...group(rows.filter(validTrip),r=>operators.get(normalizeFleet(r[7]))??'Sem vínculo no cadastro')]
  .map(([label,list])=>({label,...tripStats(list)})).sort((a,b)=>b.m-a.m);
 return panel('Tempo de ciclo por operador','Médias de ciclos completos. A barra mostra as quatro etapas.',cycleBars(ranking));
}
function trucks(){
 return heading('Caminhões','Cadastro de operadores por prefixo','')+panel('Importar Cadastro MAXTRACK','Colunas usadas: Id da Frota e Operador. Cada importação substitui o cadastro anterior.',
  `<input type="file" accept=".xlsx,.xlsm" data-truck-file aria-label="Importar cadastro" ${fleet?'':'disabled'}><p role="status" id="fleet-status">${text(fleetError||(fleet?f(fleet.grid.length,0)+' prefixos cadastrados.':'Carregando cadastro…'))}</p>`+
  table(['Id da Frota','Operador'],(fleet?.grid||[]).map(r=>r.map(text))));
}
async function importTrucks(input){
 const file=input.files[0],status=document.getElementById('fleet-status');
 if(!file)return;
 input.disabled=true;
 try{
  const records=await Fonte.spreadsheet('trucks',file),unique=new Map();
  for(const row of records){const key=normalizeFleet(row[0]);if(key)unique.set(key,row);}
  const grid=[...unique.values()].sort((a,b)=>a[0].localeCompare(b[0]));
  const r=await fetch('/api/data/caminhoes',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:fleet.revision,grid})});
  const result=await r.json();if(!r.ok)throw Error(result.error);
  fleet={revision:result.revision,grid};render();
 }catch(e){status.textContent=e.message;input.disabled=false;input.value='';}
}
function cycleRankData(rows,k){
 return [...group(rows,r=>r[xCycle[k]])].map(([label,rs])=>({label,...tripStats(rs)})).sort((a,b)=>(b.m??-1)-(a.m??-1)||b.n-a.n);
}
function rankBars(rows,key,format=min){
 const max=Math.max(1,...rows.map(r=>r[key]??0));
 return rows.length?(baseAudit?baseFigure(['Categoria','Valor'],rows.map(r=>[r.label,r[key]])):'')+`<div class="ranking">${rows.map(r=>`<div class="rank-row"><span>${text(r.label)}</span><span class="rank-bar"><i style="width:${(r[key]??0)/max*100}%${r.color?';background:'+r.color:''}"></i></span><b>${format(r[key])}</b></div>`).join('')}</div>`:'<p class="empty">Nenhuma duração válida no recorte.</p>';
}
const compareSort=(a,b,key)=>{
 const order=state.up?1:-1;
 if(a[key]==null)return b[key]==null?0:1;
 if(b[key]==null)return -1;
 if(typeof a[key]==='string')return order*a[key].localeCompare(b[key],'pt-BR');
 return order*(a[key]-b[key]);
};
const sortBy=(key,label)=>`<button class="sort" data-sort="${key}" aria-label="Ordenar por ${label}">${label}${state.sort===key?(state.up?' ↑':' ↓'):''}</button>`;
const searchFilter=(rows,key)=>rows.filter(r=>String(r[key]).toLowerCase().includes(state.query.toLowerCase()));
function cycleRanking(rows){
 const mode=state.rank;
 const all=cycleRankData(rows,mode), items=searchFilter(all,'label').sort((a,b)=>compareSort(a,b,state.sort));
 const [view,pages]=pageRows(items,16);
 const highs=all.filter(r=>r.m!=null).slice(0,8);
 const labels=[sortBy('label',groups[mode]),sortBy('all','Viagens'),sortBy('n','Ciclos válidos'),'Cobertura',sortBy('m','Média min'),sortBy('p50','Mediana min'),sortBy('p90','P90 min'),'Vazio min','Carga min','Carregado min','Descarga min','Distância km'];
 const result=view.map(r=>[text(r.label),f(r.all,0),f(r.n,0),f(r.n/r.all*100)+'%',f(r.m),f(r.p50),f(r.p90),...r.stages.map(x=>f(x)),f(r.distance)]);
 return panel(groups[mode]+' · maiores médias de ciclo','A duração usa ciclos com as quatro etapas e tempo válido. O volume indica a amostra de cada grupo.',
  rankBars(highs,'m'))+panel('Comparativo de ciclos','Ordene pelas colunas para comparar desempenho, cobertura e volume.',
  `<div class="tools">${select('rank','Agrupar por',mode,Object.entries(groups).filter(([k])=>k!=='grua'))}${caseSearch('Buscar grupo')}</div>`+table(labels,result)+pages);
}
function stepSummary(rows,k){
 const eligible=series(rows,k);
 return {n:eligible.length,m:mean(eligible),p50:percentile(eligible,.5),p90:percentile(eligible,.9)};
}
function stageRanking(rows,key,k,withSubs){
 const mode=state[key];
 const sets=[...group(rows,r=>r[xCycle[mode]])].map(([label,rs])=>({
  label,...stepSummary(rs,k),extra:withSubs?[14,15,16,17].map(q=>mean(series(rs,q))):[]
 }));
 const filtered=searchFilter(sets,'label').sort((a,b)=>compareSort(a,b,state.sort));
 const [page,pages]=pageRows(filtered,16);
 const headers=[sortBy('label',groups[mode]),sortBy('n','Viagens'),sortBy('m','Média min'),sortBy('p50','Mediana min'),sortBy('p90','P90 min'),...(withSubs?['Fila min','Fila crítica min','Carga min','Amarração min']:[])];
 return panel('Desempenho por '+groups[mode].toLowerCase(),withSubs?'As médias das subetapas consideram viagens em que o respectivo status foi registrado.':'Viagens com duração válida para a etapa 4.',
  `<div class="tools">${select(key,'Agrupar por',mode,Object.entries(groups))}${caseSearch('Buscar grupo')}</div>`+
  table(headers,page.map(r=>[text(r.label),f(r.n,0),f(r.m),f(r.p50),f(r.p90),...r.extra.map(x=>f(x))]))+pages);
}
function stepDaily(rows,k,title){
 const d=group(rows,r=>r[0]);
 const dates=cycleDates.filter(x=>x>=state.inicio&&x<=state.fim);
 const charts=dates.map(x=>{
  const r=stepSummary(d.get(x)||[],k);
  return [x.slice(8),[r.m],`${iso(x)} · ${f(r.n,0)} viagens · ${min(r.m)}`];
 });
 return panel(title,'Média por viagem com a etapa registrada e tempo válido.',
  stacked(charts,[stageColors[k-10]],true));
}
function dayInput(key,value){
 return `<label>Dia <input type="date" required data-change="${key}" value="${value}"></label>`;
}
let goal=69,goalRevision=null,selectedCrane='';
let dropGoal=60,dropRevision=null;
function goalEditor(drop=false){
 return panel(drop?'Meta de descarga':'Meta de tempo de campo','',`<label>Minutos <input id="goal-${drop}" type="number" min="0.1" max="1440" step="0.1" value="${drop?dropGoal:goal}"></label> <button data-goal="${drop?'descarga':'campo'}" ${(drop?dropRevision:goalRevision)===null?'disabled':''}>Salvar meta</button> <span id="result-${drop}" role="status"></span>`);
}
async function saveGoal(button){
 const drop=button.dataset.goal==='descarga';
 const input=document.getElementById('goal-'+drop),msg=document.getElementById('result-'+drop);
 if(!input.value||!input.reportValidity())return;
 button.disabled=true;
 try{
  const value=input.valueAsNumber;
  const reply=await fetch('/api/data/meta-'+button.dataset.goal,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:drop?dropRevision:goalRevision,grid:value})});
  const result=await reply.json();if(!reply.ok)throw Error(result.error);
  if(drop){dropGoal=value;dropRevision=result.revision;}else{goal=value;goalRevision=result.revision;}msg.textContent='Meta salva.';
 }catch(e){msg.textContent=e.message;}finally{button.disabled=false;}
}
const fieldOrder=[15,14,16,17],fieldNames=['Fila crítica','Fila de carga','Carregamento','Amarração'];
const fieldPartKeys=['fila critica de carga','fila de carga','carregamento','amarracao de carga'];
const arrivalColor='#a34413';
function combo(labels,columns,volumes,names,target=null,compact=false,hideLegend=false,yard=false,precise=false,period=false){
 if(!labels.length)return note('Sem registros no período.');
 const yardHours=yard&&labels.length===24&&names[0]==='Tempo de pátio';
 const direct=yardHours||period||precise;
 const colors=[...stageColors,'#999'],w=yardHours?680:Math.max(compact?(period?300:260):620,labels.length*(period?(compact?50:39):47)+100),base=193,top=26,left=direct?9:54,right=w-(direct?9:53);
 const totals=columns.map(c=>c.reduce((a,b)=>a+(b||0),0)),upper=Math.max(1,target||0,...totals)*1.15,vol=period?4*Math.ceil(Math.max(1,...volumes)/4):Math.max(1,...volumes);
 const x=i=>left+(right-left)*(i+.5)/labels.length,y=n=>base-(base-top)*n/upper;
 const points=volumes.map((v,i)=>[x(i),base-(base-top)*v/vol]);
 let svg='',dataLabels='';
 for(let i=0;i<=4;i++){
  const yy=base-(base-top)*i/4;
  svg+=`<path d="M${left} ${yy}H${right}" stroke="#e1e8e4"/>`;
  if(!direct)svg+=`<text x="26" y="${yy}">${f(upper*i/4,0)}</text><text x="${w-24}" y="${yy}">${f(vol*i/4,0)}</text>`;
 }
 columns.forEach((c,i)=>{let acc=0;const bw=Math.min(38,(right-left)/labels.length*.61);
  c.forEach((v,j)=>{const height=Math.max(0,v||0);acc+=height;svg+=`<rect x="${x(i)-bw/2}" y="${y(acc)}" width="${bw}" height="${base-y(height)}" fill="${colors[j]}"><title>${labels[i]} · ${names[j]} · ${period?f(Math.round(v),0)+' min · '+volumes[i]+' viagens':precise?f(v,2)+(names[j]==='Horas perdidas'?' h':' min'):min(v)}</title></rect>`;});
  const value=precise?f(totals[i],2):f(Math.round(totals[i]),0);
  if(!direct||volumes[i])dataLabels+=`<text x="${x(i)}" y="${y(acc)-6}">${direct?value:f(totals[i],0)}</text>`;
  svg+=`<text x="${x(i)}" y="213">${labels[i]}</text>`;
 });
 if(target!==null)svg+=`<path d="M${left} ${y(target)}H${right}" stroke="#ba3a36" stroke-dasharray="6 4"/>`;
 svg+=`<polyline points="${points.map(p=>p.join(',')).join(' ')}" fill="none" stroke="#403c86" stroke-width="2"/>`+points.map(([xx,yy],i)=>`<circle cx="${xx}" cy="${yy}" r="3" fill="#403c86"><title>${volumes[i]} viagens</title></circle>`).join('');
 svg+=direct?`<g class="bar-values" pointer-events="none" font-weight="650" stroke="white" stroke-width="3" paint-order="stroke" fill="#183b32">${dataLabels}</g>`:dataLabels;
 return (baseAudit?baseStacks(names,labels.map((label,i)=>[label,...columns[i],volumes[i],target]),['Volume','Meta']):'')+(hideLegend?'':legend(names.map((n,i)=>[colors[i],n]).concat([['#403c86',direct?'Volume de viagens':'Volume de viagens · eixo direito']],target===null?[]:[['#ba3a36','Meta '+(period?f(Math.round(target),0)+' min':min(target))]])))+`<div class="plot-scroll"><svg role="img" aria-label="${names[0]==='Horas perdidas'?'Horas perdidas':'Médias em minutos'} e volume em viagens" viewBox="0 0 ${w} 224" style="height:224px;width:100%;min-width:${yardHours?480:w}px;font:11px system-ui;text-anchor:middle;fill:#364e44">${direct?'':`<text x="26" y="12">min</text><text x="${w-26}" y="12">viagens</text>`}${svg}</svg></div>`;
}
function fieldHistory(rows,mode='field'){
 const cycle=mode==='cycle',drop=mode==='drop';
 const valid=rows.filter(r=>cycle?validTrip(r):r[drop?13:11]!=null);
 const names=cycle?['Trajeto vazio','Carregamento total','Trajeto carregado','Descarga']:drop?['Descarga']:[...fieldNames,'Outros'];
 const title=cycle?'Tempo de ciclo':drop?'Tempo de descarga':'Tempo de campo';
 const panels=[7,10].map(len=>{
  const period=drop&&len===10?valid.filter(r=>dropDate(r).startsWith(state.fim.slice(0,7))):valid;
  const buckets=[...group(period,r=>(drop?dropDate(r):r[0]).slice(0,len))].sort(([a],[b])=>a.localeCompare(b));
  const columns=buckets.map(([,rs])=>{const keys=cycle?[10,11,12,13]:drop?[13]:fieldOrder;
   const values=keys.map(k=>sum(rs,k)/rs.length);
   if(!cycle&&!drop)values.push(sum(rs,11)/rs.length-values.reduce((a,b)=>a+b,0));return values;});
  return panel(title+(len===7?' por mês':' por dia'),'Barras em minutos por viagem. Linha de volume no eixo direito.',combo(buckets.map(([d])=>len===7?d:iso(d)),columns,buckets.map(([,rs])=>rs.length),names,drop?dropGoal:mode==='field'?goal:null,len===7,len===7&&!cycle));
 }).join('');
 return '<div class="cycle-periods '+(cycle?'':'paired')+'">'+panels+'</div>';
}
const hh=r=>Number(r[18].slice(11,13));
function rankMean(rs,key,metric){
 return [...group(rs.filter(r=>r[metric]!=null),r=>r[key])].map(([name,list])=>({name,list,avg:mean(series(list,metric))})).sort((a,b)=>b.avg-a.avg||a.name.localeCompare(b.name));
}
function shade(value){
 if(value==null)return '#f4f6f4';
 const distance=Math.min(1,Math.abs(value-goal)/goal);
 return value>goal?`hsl(3 78% ${93-distance*24}%)`:`hsl(146 45% ${94-distance*16}%)`;
}
// A contratação tem um ID por viagem, mas a mesma passagem pode aparecer
// em vários IDs. A chave operacional exige grua, prefixo e instante completo.
function fieldExclusion(arrival,duration){
 return !arrival?'sem horário de chegada':duration==null?'sem duração válida':'';
}
// A seleção de uma viagem isolada não pode reabilitar uma chegada já descartada.
function fieldReview(events){
 const candidates=new Map(),valid=[];
 for(const r of events){
  if(r[4]!==2)continue;
  let item=candidates.get(r[1]);
  if(!item){
   item={raw:r.raw,arrival:null,duration:null};
   candidates.set(r[1],item);
  }
  if(r[6]&&(!item.arrival||r[6]<item.arrival))item.arrival=r[6];
  if(Number.isFinite(r[8]))item.duration=(item.duration??0)+r[8];
 }
 for(const [id,item] of candidates){
  item.reason=fieldExclusion(item.arrival,item.duration);
  if(!item.reason)valid.push({0:item.raw[0],1:id,5:TempoCiclo.craneFor(item.raw),18:item.arrival,raw:item.raw});
 }
 uniqueFieldArrivals(valid,candidates);
 return candidates;
}
function uniqueFieldArrivals(rows,candidates){
 const selected=new Map();
 const normalize=value=>String(value??'').trim().toUpperCase();
 const priority=r=>[
  Number(normalize(r.raw[4])===normalize(r[5])),
  Number(!!r.raw[36]),Number(r.raw[3]<=r[18]),r.raw[3],r[1]
 ];
 const prefer=(a,b)=>{
  const pa=priority(a),pb=priority(b);
  const i=pa.findIndex((v,j)=>v!==pb[j]);
  return i>=0&&pa[i]>pb[i];
 };
 for(const row of rows){
  const prefix=normalizeFleet(row.raw[6]||row.raw[5]);
  const key=prefix&&row[5]!=='Sem grua'?JSON.stringify([row[0],normalize(row[5]),prefix,row[18]]):row[1];
  const previous=selected.get(key);
  if(!previous){selected.set(key,row);continue;}
  const [winner,duplicate]=prefer(row,previous)?[row,previous]:[previous,row];
  candidates.get(duplicate[1]).reason='chegada duplicada';
  selected.set(key,winner);
 }
 return [...selected.values()];
}
// O bloco pertence à programação. Quando a máquina mudou, não atribuir
// à grua executora um bloco de outra programação.
function confirmedBlocks(list){
 const clean=v=>String(v??'').trim().toUpperCase();
 const blocks=new Set();
 for(const [crane,rows] of group(list,r=>clean(r[5]))){
  if(!rows[0].raw){
   for(const r of rows)if(r[4]&&r[4]!=='Sem bloco')blocks.add(r[4]);
   continue;
  }
  const matching=rows.filter(r=>clean(r.raw[4])===crane&&clean(r.raw[7]));
  const explicit=matching.filter(r=>clean(r.raw[36])===crane);
  const refs=explicit.length?explicit:matching;
  const counts=[...group(refs,r=>clean(r.raw[7]))].sort((a,b)=>b[1].length-a[1].length);
  if(!counts.length)continue;
  if(counts.length===1)blocks.add(counts[0][0]);
  else if(counts[0][1].length>refs.length/2)blocks.add(counts[0][0]+' (predominante)');
  else blocks.add('a confirmar');
 }
 return [...blocks].sort((a,b)=>a.localeCompare(b,'pt-BR'));
}
// A agenda usa os instantes originais, mesmo que a duração saia da média.
function fieldIntervals(r){
 if(!r.raw)return r[21]||[];
 return [14,17,20,23].map((i,part)=>[r.raw[i],r.raw[i+1],part,r.raw[i+2]]);
}
function agenda(rows,day=state.campoDia,includeBlocks=false){
 if(!selectedCrane)return '';
 const entries=rows.filter(r=>r[5]===selectedCrane);
 if(!entries.length)return '';

 const br=s=>s.slice(0,10).split('-').reverse().join('/')+' '+s.slice(11,19);
 const end=24;
 const axis='<div class="agenda-axis">'+Array.from({length:25},(_,h)=>
  `<span style="left:${100*h/end}%">${String(h).padStart(2,'0')}h</span>`).join('')+'</div>';
 const ordered=entries.slice().sort((a,b)=>a[18].localeCompare(b[18])||String(a[1]).localeCompare(String(b[1])));
 const lines=ordered.map(r=>{
  const arrival=r[18],description='Chegada: '+br(arrival)+' · '+r[7]+' · '+r[3]+' · ID '+r[1];
  const actualDay=arrival.slice(0,10);
  const ms=stamp=>stamp?Date.parse(stamp+'Z'):NaN;
  const origin=ms(actualDay+'T00:00:00'),dayMs=86400000;
  const fmt=t=>br(new Date(t).toISOString());
  const source=r.raw?' · Grua Carregada · '+r[5]:'';
  const marker='<b title="'+text(description+source)+'" style="position:absolute;z-index:1;top:1px;height:26px;left:calc('+100*(ms(arrival)-origin)/dayMs+'% - 1px);width:2px;background:'+arrivalColor+'"></b>';
  const spans=fieldIntervals(r);
  const ranges=spans.map(([s,e,part,minutes],index)=>{
   let start=ms(s),finish=ms(e),estimated='';
   if(minutes>0&&!(finish>start)){
    if(Number.isFinite(start)){finish=start+minutes*60000;estimated=' · Fim estimado pela duração';}
    else if(Number.isFinite(finish)){start=finish-minutes*60000;estimated=' · Início estimado pela duração';}
   }
   // Não deixar uma fase anterior reaparecer por trás de outra mais curta.
   if(r.raw){
    for(const [nextStart,nextEnd,,nextMin] of spans.slice(index+1)){
     const next=nextStart?ms(nextStart):nextEnd&&nextMin>0?ms(nextEnd)-nextMin*60000:NaN;
     if(next<finish){finish=next;estimated=' · Faixa limitada pelo início da próxima etapa';}
    }
   }
   if(!(finish>start))return '';
   const elapsed=(finish-start)/60000;
   const title=(includeBlocks?(fieldNames[part]??'Outro apontamento')+' · ':'')+
    'Início: '+fmt(start)+' · Fim: '+fmt(finish)+' · Intervalo: '+min(elapsed)+estimated+
    (minutes!=null&&Math.abs(elapsed-minutes)>.01?' · Tempo apontado: '+min(minutes):'');
   const color=includeBlocks?(stageColors[part]??'#687c75'):'#28775f';
   const left=((start-origin)%dayMs+dayMs)%dayMs,span=Math.min(dayMs,finish-start);
   const bar=(x,length)=>'<i tabindex="0" aria-label="'+text(title)+'" title="'+text(title)+'" style="position:absolute;display:block;top:7px;height:14px;border-radius:2px;background:'+color+';left:'+100*x/dayMs+'%;width:'+100*length/dayMs+'%"></i>';
   return bar(left,Math.min(span,dayMs-left))+(left+span>dayMs?bar(0,left+span-dayMs):'');
  }).join('');
  return [text(r[7]),'<time title="'+text(description+source)+'">'+(actualDay!==day?iso(actualDay)+' ':'')+text(arrival.slice(11,19))+'</time>',
   ...(includeBlocks?[min(r[11])]:[]),'<div class="agenda-track">'+ranges+marker+'</div>'];
 });
 const blocks=confirmedBlocks(entries);
 const blockTitle=includeBlocks&&blocks.length?' · '+(blocks.length===1?'Bloco ':'Blocos ')+blocks.map(text).join(', '):'';
 const entriesLegend=includeBlocks
  ?fieldNames.map((name,i)=>[stageColors[i],name]).concat(entries.some(r=>(r[21]||[]).some(([, ,part])=>part<0))?[['#687c75','Outros apontamentos']]:[])
  :[['#28775f','Intervalo de carregamento registrado']];
 return panel('Agenda · '+text(selectedCrane)+' · '+iso(day)+blockTitle,ordered.length+(entries[0].raw?(ordered.length===1?' chegada.':' chegadas únicas por prefixo e horário.'):' chegadas. Uma linha por viagem, inclusive quando o prefixo se repete.'),
 legend([[arrivalColor,'Chegada'],...entriesLegend])+
 table(['Prefixo','Chegada',...(includeBlocks?['Tempo de campo']:[]),axis],lines,'agenda-table'+(includeBlocks?' agenda-field':'')));
}
function stageInsights(rows,yard=false){
 const target=yard?dropGoal:goal,stage=yard?'T4':'T2';
 const duration=yard?31:11,arrival=yard?29:18;
 const pct=(n,total)=>total?f(Math.round(100*n/total),0)+'%':'—';
 const excess=rs=>rs.reduce((n,r)=>n+Math.max(0,r[duration]-target),0)/60;
 const above=rows.filter(r=>r[duration]>90);
 const colors=['#1b7f5a','#c07a38','#b03a33'];
 const txt=(x,y,t,cls='',anchor='middle')=>`<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}">${text(t)}</text>`;
 const line=(x,y,x2,y2,cls='grid')=>`<line class="${cls}" x1="${x}" y1="${y}" x2="${x2}" y2="${y2}"/>`;
 const svg=(w,h,label,body)=>`<svg class="load-viz" role="img" aria-label="${label}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
 const bars=(data,convoy=false)=>{
  const w=convoy&&!yard?420:520,base=convoy?198:206,step=(w-42)/data.length;
  const max=Math.max(1,...data.map(d=>d.value));
  const unit=Math.max(1,Math.ceil(max/4/(max>15?5:1))*(max>15?5:1));
  const y=n=>base-(base-35)*n/(unit*4);
  let body='';
  for(let i=0;i<=4;i++)body+=line(34,y(unit*i),w-8,y(unit*i))+txt(28,y(unit*i)+4,unit*i,'','end');
  data.forEach((d,i)=>{
   const x=34+(i+.5)*step,top=y(d.value??0);
   const val=d.value==null?'—':f(d.value,convoy?1:0);
   body+=`<rect x="${x-step*.35}" y="${top}" width="${step*.7}" height="${base-top}" rx="2" fill="${colors[d.color]}"><title>${text(d.name+' · '+val+(convoy?' min':' viagens'))}</title></rect>`+
    txt(x,top-6,val,'strong')+txt(x,base+16,d.name)+txt(x,base+31,d.sub,'muted');
   if(convoy)body+=txt(x,base+46,d.over,'strong');
   else if(d.limit===target)body+=line(x+step/2,22,x+step/2,base,'target')+txt(x+step/2,14,'meta '+f(target,Number.isInteger(target)?0:1)+' min','hot');
  });
  return svg(w,250,convoy?stage+' médio por tamanho do comboio':'Viagens por faixa de '+stage,body);
 };
 const cuts=[...new Set([15,30,45,60,target,90,Infinity])].sort((a,b)=>a-b);
 const dist=cuts.map((limit,i)=>{
  const prev=cuts[i-1]??-Infinity,n=rows.filter(r=>r[duration]>prev&&r[duration]<=limit).length;
  const name=!i?'≤'+limit:limit===Infinity?'>'+prev:(Number.isInteger(prev)?prev+1:'>'+prev)+'–'+limit;
  return {name:name.replaceAll('.',','),limit,value:n,sub:pct(n,rows.length),color:limit<=target?0:limit<=90?1:2};
 });
 const craneHours=21;
 const groups=yard?[...group(rows.filter(r=>r[29]&&r[37]),r=>r[37])]:[...group(rows,r=>r[5])];
 const bands=[[],[],[],[]];
 const stats=groups.map(([name,list])=>{
  const sorted=list.slice().sort((a,b)=>a[arrival].localeCompare(b[arrival]));
  let start=0;
  for(let i=0;i<sorted.length;){
   let j=i+1;
   while(j<sorted.length&&sorted[i][arrival]===sorted[j][arrival])j++;
   while(Date.parse(sorted[i][arrival]+'Z')-Date.parse(sorted[start][arrival]+'Z')>2700000)start++;
   bands[Math.min(3,j-start-1)].push(...sorted.slice(i,j));i=j;
  }
  if(yard)return {name,n:list.length};
  return {name,n:list.length,rate:list.length/craneHours,load:mean(series(list,16)),queue:sum(list,14)/list.length,loss:excess(list)};
 }).sort((a,b)=>b.n-a.n||a.name.localeCompare(b.name));
 const convoy=bands.map((list,i)=>({name:['1 (só ele)','2','3','4 ou mais'][i],value:mean(series(list,duration)),sub:list.length+' viagens',over:pct(list.filter(r=>r[duration]>target).length,list.length)+' > meta',color:i<2?0:1}));
 const total=excess(rows),long=excess(above);
 const summary=rows.length?pct(rows.filter(r=>r[duration]<=60).length,rows.length)+' das viagens em até 60 min. Acima de 90 min, '+above.length+' viagens somam '+f(long)+' h das '+f(total)+' h de excesso'+(total?' ('+pct(long,total)+')':'')+'.':'Sem viagens válidas.';
 const comparison=!yard&&convoy[0].value!=null&&convoy[3].value!=null?'<p class="combo-note">Com quatro ou mais, o '+stage+' médio foi de <b>'+min(convoy[3].value)+'</b>. Com chegada isolada, foi de <b>'+min(convoy[0].value)+'</b>.</p>':'';
 const pair='<div class="field-pair load-pair">'+panel('Distribuição das viagens por faixa de '+stage,summary,
  baseFigure(['Faixa min','Viagens'],dist.map(d=>[d.name,d.value]))+bars(dist))+
  panel('Efeito comboio',stage+' médio conforme o número de caminhões '+(yard?'no mesmo destino':'na mesma grua')+' em 45 min, incluindo o próprio.',
  baseFigure(['Caminhões','Viagens',stage+' médio','Acima da meta'],convoy.map((d,i)=>[d.name,bands[i].length,d.value,bands[i].filter(r=>r[duration]>target).length]))+(yard&&!groups.length?note('Sem chegadas com destino e duração de T4.'):bars(convoy,true)+comparison))+'</div>';
 if(yard)return pair;
 const points=stats.filter(g=>g.n>=5&&g.load!=null&&g.name!=='Sem grua').sort((a,b)=>b.loss-a.loss);
 const xRef=mean(series(rows,16)),yRef=rows.length?sum(rows,14)/rows.length:0;
 function bubbles(){
  if(!points.length)return note('Sem gruas com cinco viagens válidas e tempo de carga registrado.');
  const xmax=Math.max(40,Math.ceil((Math.max(xRef,...points.map(g=>g.load))+3)/10)*10);
  const ymax=Math.max(20,Math.ceil((Math.max(yRef,...points.map(g=>g.queue))+5)/10)*10);
  const X=v=>48+565*v/xmax,Y=v=>340-300*v/ymax;
  let b='';
  for(let i=0;i<=4;i++){
   const x=X(i*xmax/4),y=Y(i*ymax/4);
   b+=line(x,22,x,355)+txt(x,371,f(i*xmax/4,0))+line(48,y,625,y)+txt(41,y+4,f(i*ymax/4,0),'','end');
  }
  b+=line(X(xRef),20,X(xRef),355,'ref')+line(48,Y(yRef),625,Y(yRef),'ref')+
    txt(50,15,'Fila alta, carga rápida','muted','start')+txt(625,15,'Fila alta e carga lenta','muted','end')+
    txt(56,354,'Dentro do esperado','muted','start')+txt(625,354,'Carga lenta, pouca fila','muted','end')+
    txt(337,395,'Tempo médio de carregamento (min)')+'<text transform="translate(12 187) rotate(-90)" text-anchor="middle">Fila média por viagem (min)</text>';
  const labels=[];
  for(const g of points){
   const x=X(g.load),y=Y(g.queue),r=4+11*Math.sqrt(g.loss/Math.max(1,points[0].loss));
   const tip=g.name+' · '+g.n+' viagens · carga '+min(g.load)+' · fila '+min(g.queue)+' · '+f(g.loss)+' h acima da meta';
   b+=`<circle cx="${x}" cy="${y}" r="${r}" fill="${g.loss>=1?'#b8641d':'#42788f'}" fill-opacity=".6" stroke="${g.loss>=1?'#b8641d':'#42788f'}"><title>${text(tip)}</title></circle>`;
   if(g.loss>=1){
    const tx=x+(x>536?-1:1)*(r+5);
    const ty=Array.from({length:23},(_,i)=>y+4+Math.ceil(i/2)*(i%2?-14:14)).find(v=>v>29&&v<338&&labels.every(l=>Math.abs(l.x-tx)>76||Math.abs(l.y-v)>13));
    if(ty!=null)labels.push({x:tx,y:ty,markup:(Math.abs(ty-y)>12?line(x,y,tx,ty,'ref'):'')+txt(tx,ty,g.name,'tag',x>536?'end':'start')});
   }
  }
  return svg(640,400,'Carga versus fila média',b+labels.map(l=>l.markup).join(''));
 }
 const prod=stats.filter(g=>g.name!=='Sem grua').slice(0,10);
 const ranking=prod.map(g=>`<div class="cm-row"><b>${text(g.name)}</b><span><i style="width:${100*g.n/prod[0].n}%"></i></span><b>${f(g.rate,2)} cm/h</b><small>${g.n} viagens</small></div>`).join('');
 return pair+  '<div class="field-pair load-pair">'+panel('Fila ou velocidade de carga?','Gruas com 5 viagens ou mais. Círculos maiores indicam mais horas acima da meta. Em laranja, a partir de 1 h.',
  baseFigure(['Grua Carregada','Viagens','Carga média','Fila média','Excesso h'],points.map(g=>[g.name,g.n,g.load,g.queue,g.loss]))+bubbles())+
  panel('Produtividade da grua em cm/h','Até 10 gruas com maior volume. Caminhões por hora = viagens válidas ÷ '+craneHours+' horas.',
  baseFigure(['Grua Carregada','Viagens','cm/h'],stats.map(g=>[g.name,g.n,g.rate]))+'<div class="cm-list">'+(ranking||'Sem gruas identificadas.')+'</div>')+'</div>';
}
function loadingNote(model2){
 const limit=v=>v==null?'Sem limite':f(v,Number.isInteger(v)?0:2)+' min';
 return panel('NOTA · Parâmetros e cálculos','Limites por apontamento · '+(tempoOptions.trim==='on'?'Aplicados':'Desativados')+' · Meta de campo '+min(goal)+' · '+dateModels.find(([key])=>key===dateModel)[1],
  table(['Etapa','Mínimo','Máximo'],rules.map(([lo,hi],i)=>[fieldNames[i],limit(lo),limit(hi)]))+
  '<div class="load-note"><p><b>Fila crítica (T2.1) · '+(tempoOptions.critical==='off'?'Desconsiderada':'Incluída')+'.</b> Espera registrada antes da fila de carga. O filtro Fila crítica permite retirar essa duração do T2. A chegada continua sendo o primeiro início registrado entre T2.1 e T2.4.</p>'+
  '<p><b>Preenchimento.</b> '+fillNote+'</p><p><b>T2 por viagem.</b> Soma das durações consideradas de fila crítica, fila de carga, carregamento e amarração. Com limites ativos, só o apontamento fora do intervalo é excluído. Valores iguais ao limite são aceitos. Uma chegada por grua, prefixo e horário completo.</p>'+
  '<p><b>Tempo de campo · '+(model2?'Modelo 2.</b> Soma dos tempos válidos de cada viagem dividida pelo número de viagens válidas do dia. No período, cada dia com dados recebe o mesmo peso.':'Modelo 1.</b> Soma dos T2 individuais dividida pelas viagens válidas.')+'</p>'+
  '<p><b>Chegaram sem fila.</b> Viagens sem registro de fila de carga (T2.2) ou com 0 a 5 min registrados, divididas pelo total válido. Fila crítica é uma etapa separada. A pior média anterior considera apenas a carga (T2.3) do dia anterior ao selecionado, com os mesmos filtros.</p>'+
  '<p><b>Comboio.</b> Para cada chegada válida do recorte, contam-se as chegadas na mesma grua nos 45 minutos anteriores, incluindo simultâneas. As faixas e o comboio usam o T2 individual.</p>'+
  '<p><b>Fila e carga.</b> As linhas pontilhadas indicam as médias do recorte. Fila de carga por viagem inclui zero na ausência de tempo válido. Carga considera apenas durações válidas. O excesso soma somente minutos acima da meta e divide por 60. Gruas e mesorregiões usam essa mesma soma, sem compensação por viagens abaixo da meta.</p></div>');
}
function trucksByHour(rows,day){
 const hourMs=3600000, origin=Date.parse(day+'T00:00:00Z');
 const byCrane=new Map();
 let skipped=0;
 for(const row of rows){
  const prefix=normalizeFleet(row[7]);
  const arrival=Date.parse(row[18]+'Z');
  let end=NaN;
  // A última fase com horário prevalece sobre finais sobrepostos das anteriores.
  for(const [start,finish,,minutes] of fieldIntervals(row)){
   if(!start&&!finish)continue;
   const from=start?Date.parse(start+'Z'):arrival;
   end=finish?Date.parse(finish+'Z'):NaN;
   if(!(end>from)&&start&&minutes>0)end=from+minutes*60000;
  }
  if(!prefix||row[7]==='Sem prefixo'||!(end>arrival)){skipped++;continue;}
  const first=Math.floor(arrival/hourMs)+(arrival%hourMs>45*60000?1:0);
  const remainder=end%hourMs;
  // Saída em hora cheia conta. Antes de completar 15 minutos, descontar a hora parcial.
  const last=Math.floor(end/hourMs)-(remainder>0&&remainder<15*60000?1:0);
  const offset=origin/hourMs;
  if(last<offset||first>=offset+24)continue;
  if(!byCrane.has(row[5]))byCrane.set(row[5],Array.from({length:24},()=>new Set()));
  const bins=byCrane.get(row[5]);
  for(let h=Math.max(0,first-offset);h<=Math.min(23,last-offset);h++)bins[h].add(prefix);
 }
 const counts=Array.from(byCrane,([name,sets])=>{
  const bins=sets.map(s=>s.size);
  return [name,bins,bins.reduce((a,b)=>a+b,0)];
 }).sort(([a,,na],[b,,nb])=>nb-na||a.localeCompare(b));
 return {counts,skipped};
}
function truckHeat(rows,day){
 const {counts,skipped}=trucksByHour(rows,day);
 const headers=['Grua Carregada',...Array.from({length:24},(_,h)=>hour(h)),'Total'];
 const max=Math.max(1,...counts.flatMap(r=>r[1]));
 const description='Cada prefixo conta uma vez por grua e hora do dia. Entrada após 45 min conta na próxima hora. Saída antes de 15 min exclui a hora, exceto em hora cheia. Total = soma das 24 colunas.';
 baseSheet('Caminhões por hora e grua',headers,counts.map(([name,bins,total])=>[name,...bins,total]));
 baseParams({'Caminhões por hora e grua':description});
 return panel('Caminhões por hora e grua',description+(skipped?' Sem prefixo ou intervalo válido: '+skipped+'.':''),
  table(headers,counts.map(([name,bins,total])=>[text(name),...bins.map(v=>{
   const [bg,fg]=heatColor(v,max);
   return `<span style="display:block;background:${bg};color:${fg};padding:4px">${f(v,0)}</span>`;
  }),'<strong>'+f(total,0)+'</strong>']),'field-arrivals'));
}

let statusPairs=typeof TempoCiclo==='undefined'?[]:TempoCiclo.statusPairs;
function statusEditor(){
 const pairs=new Map(statusPairs.map(p=>[TempoCiclo.statusKey(p[0]),p]));
 for(const s of Repositorio.sources)if(s.kind==='status-carga')for(const r of s.rows){
  if(r[5]&&!pairs.has(TempoCiclo.statusKey(r[5])))pairs.set(TempoCiclo.statusKey(r[5]),[r[5],r[5]]);
 }
 return panel('Status Carregamento · de/para','Edite o grupo de cada status e clique em Salvar parâmetros. Novos status aparecem com o nome de origem.',
 '<datalist id="status-groups">'+[...new Set(statusPairs.map(r=>r[1]))].map(v=>'<option value="'+text(v)+'"></option>').join('')+'</datalist>'+
 table(['Status da planilha','Grupo no relatório'],[...pairs.values()].map(([name,dest])=>[text(name),'<input style="width:100%;min-width:15em" data-status-from="'+text(name)+'" list="status-groups" aria-label="Grupo de '+text(name)+'" maxlength="100" value="'+text(dest)+'">'])));
}
function workPercent(item){
 if(!item)return null;
 let total=0,worked=0;
 for(const [key,n] of item.values){
  total+=n;
  if(TempoCiclo.statusKey(key)==='trabalhando')worked+=n;
 }
 return total>0?100*worked/total:null;
}
function statusReport(from,to,dimension){
 const key=TempoCiclo.machineKey(dimension);
 const {byMachine,legacy,missing}=TempoCiclo.statusTotals(Repositorio.sources,from,to,statusPairs,name=>TempoCiclo.machineKey(name)===key);
 const title='Horas por grua e status';
 const description='Duração em horas e minutos. Intervalos que atravessam o dia são rateados pelo tempo em cada data. O limite de 15 min vale somente para as bordas da agenda.';
 const items=[...byMachine.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR',{numeric:true}));
 if(!items.length)return panel(title,description,note(legacy?'A base antiga só contém Operando. Reimporte o Excel original em Status Carregamento para carregar Status e Duração.':'Sem durações válidas no recorte. Confira os filtros e a base Status Carregamento.')+'<a href="#tempo/importacao">Importação</a>');
 const cols=[...new Set([...statusPairs.map(pair=>pair[1]),...items.flatMap(x=>[...x.values.keys()])])].sort((a,b)=>Number(b==='Trabalhando')-Number(a==='Trabalhando')||a.localeCompare(b,'pt-BR'));
 const fmt=n=>Math.floor(Math.round(n)/60)+':'+String(Math.round(n)%60).padStart(2,'0');
 const data=items.map(it=>[it.name,...cols.map(k=>it.values.get(k)||0)]);
 const lines=data.map(r=>[...r,r.slice(1).reduce((a,b)=>a+b,0)]);
 const headers=['Grua',...cols,'Total'];
 baseSheet('Horas por status',headers.map((k,i)=>i?k+' (h)':k),lines.map(r=>r.map((v,i)=>i?v/60:v)));
 return panel(title,description,(missing?note(f(missing,0)+' registros sem duração válida.'):'')+
 table(headers.map(text),lines.map((r,j)=>r.map((v,i)=>{
  const value=i?(v?fmt(v):'—'):text(v);
  return i===headers.length-1?'<strong>'+value+'</strong>':value;
 })),'status-hours'));
}
function highlightsT2(cranes){
 // A referência usa exatamente os valores de uma casa decimal do quadro.
 const displayed=cranes.map(c=>({name:c.name,parts:c.parts.map(v=>v==null?null:Number(f(v).replaceAll('.','').replace(',','.')))}));
 const top=TempoCiclo.distortions(displayed).slice(0,3);
 if(top.length)baseSheet('Distorções T2',['Grua','Etapa','Média geral min','Média grua min','Acima da média (%)','Gruas na média'],top.map(x=>[x.crane,x.label,x.reference,x.actual,x.percent,x.n]));
 return panel('Destaques por grua · maiores distorções','Cada grua com tempo positivo no quadro tem o mesmo peso na média da etapa. O ranking compara fila de carga, carregamento e amarração.',
 top.length?'<ol class="op-deltas">'+top.map(x=>'<li><strong>'+text(x.crane)+' · '+x.label+' · +'+f(x.percent,1)+'%</strong> — '+f(x.actual,2)+' min na grua e '+f(x.reference,2)+' min na média geral · '+f(x.n,0)+' gruas na média'+'</li>').join('')+'</ol>':note('Sem diferenças positivas entre as gruas no recorte.'));
}

function fieldDay(rows,day=state.campoDia,context=[state.modal,state.meso,state.bloco,state.grua,'Outliers: '+state.outliers],audit=[],model2=false,loading=false,previous=null,carry=[]){
 const valid=rows.filter(r=>r[11]!=null),slots=Array.from({length:24},(_,i)=>i);
 const split=list=>loading?TempoCiclo.modelParts(list.map(r=>fieldOrder.map(k=>r[k]))):fieldOrder.map(k=>list.length?sum(list,k)/list.length:null);
 const fieldMean=list=>mean(series(list,11));
 const rankLoss=key=>rankMean(valid,key,11).map(r=>({...r,avg:fieldMean(r.list),loss:loading?r.list.reduce((acc,row)=>acc+Math.max(0,row[11]-goal),0)/60:(sum(r.list,11)-goal*r.list.length)/60}))
  .sort((a,b)=>b.loss-a.loss||a.name.localeCompare(b.name));
 const cranes=rankLoss(5);
 const mesos=loading?rankMean(valid.filter(r=>r.raw[8]?.trim()),3,11).map(r=>({
  ...r,avg:fieldMean(r.list),loss:r.list.reduce((total,row)=>total+Math.max(0,row[11]-goal),0)/60
 })).sort((a,b)=>b.loss-a.loss||b.avg-a.avg||a.name.localeCompare(b.name)):rankLoss(3);
 const hoursLost=v=>f(v)+' h';
 const peak=[...group(rows,r=>JSON.stringify([hh(r),r[5]]))].sort((a,b)=>b[1].length-a[1].length)[0];
 const p=peak&&JSON.parse(peak[0]);
 const worst=r=>{
  if(!r)return 'Sem registros.';
  const blocks=confirmedBlocks(r.list);
  return '<strong>'+text(r.name)+'</strong> · '+hoursLost(r.loss)+' em '+f(r.list.length,0)+' registros'+(blocks.length?' · Blocos: '+blocks.map(text).join(', '):'')+'.';
 };
 const prior=previous?.worst;
 const lastLine=previous?'<p>Maior média de carregamento em '+iso(previous.day)+' (T2.3): '+(prior?'<strong>'+text(prior.name)+'</strong> · '+min(prior.avg)+' · Bloco '+text(confirmedBlocks(prior.list).join(', ')||'a confirmar')+' · '+prior.list.length+(prior.list.length===1?' registro':' registros'):'Sem dados válidos')+'.</p>':'';
 const highlight=panel('Destaques do dia - '+iso(day),'',
  '<p>Maior total de horas perdidas por grua: '+worst(cranes[0])+'</p><p>'+(loading?'Maior excesso acumulado por mesorregião: ':'Maior saldo de horas perdidas por mesorregião: ')+worst(mesos[0])+'</p><p>Pico de chegadas: '+
  (peak?'<strong>'+f(peak[1].length,0)+' registros</strong> às '+hour(p[0])+' · '+text(p[1])+' · '+[...group(peak[1],r=>r[3])].map(([meso,list])=>text(meso)+' ('+list.length+')').join(', ')+'.':'Sem chegadas.')+'</p>'+lastLine).replace('class="panel"','class="panel field-highlights"');
 const byHour=group(valid,hh);
 const hourly=slots.map(h=>{
  const list=byHour.get(h);
  if(!list)return null;
  const total=fieldMean(list), parts=split(list).map(v=>v??0);
  const remaining=total-parts.reduce((a,b)=>a+b,0);
  if(Math.abs(remaining)>.000001)parts.push(remaining);
  return {total,parts};
 });

 const counts=[...group(rows,r=>r[5])].map(([name,list])=>{
  const bins=Array(24).fill(0);for(const r of list)bins[hh(r)]++;return [name,bins,list.length];
 }).sort(([a,,na],[b,,nb])=>nb-na||a.localeCompare(b));
 const peakCount=Math.max(1,...counts.flatMap(r=>r[1]));
 const agenda=loading?TempoCiclo.statusAgenda(Repositorio.sources,day):new Map();
 const scheduleRows=[];
 const hoursByCrane=loading?TempoCiclo.statusTotals(Repositorio.sources,day,day,statusPairs).byMachine:new Map();
 const work=name=>workPercent(hoursByCrane.get(TempoCiclo.machineKey(name)));
 const workLabel=name=>{const value=work(name);return value==null?'—':f(value,1)+'%'};
 if(loading&&baseAudit)baseSheet('Horas trabalhadas',['Grua','%H Trab.'],counts.map(([name])=>[name,work(name)]));
 const heat=table(['Grua',...(loading?['%H Trab.']:[]),...slots.map(hour),'Total'],counts.map(([name,bins,total])=>[
  `<button class="field-agenda-link" data-agenda="${text(name)}">${text(name)}</button>`,...(loading?[workLabel(name)]:[]),...bins.map((v,h)=>{
   const [bg,fg]=heatColor(v,peakCount);
   const cell=loading?agenda.get(TempoCiclo.machineKey(name))?.[h]:null;
   const state=cell?.state||'';
   const stroke=state==='Aberto'?'#45b800':'#ed302c';
   const border=state?'outline:2px solid '+stroke+';outline-offset:-2px;':'';
   const desc=loading?name+' · '+hour(h)+' · '+(state||'Sem classificação')+' · Aberto '+f(cell?.open||0,1)+' min · Fechado '+f(cell?.closed||0,1)+' min':'';
   if(loading&&baseAudit)scheduleRows.push([day,name,hour(h),v,state,cell?.open||0,cell?.closed||0]);
   return `<span title="${text(desc)}" style="display:block;background:${bg};color:${fg};padding:4px;${border}">${f(v,0)}</span>`;
  }),'<strong>'+f(total,0)+'</strong>']),'field-arrivals');
 if(loading&&baseAudit)baseSheet('Agenda de gruas',['Data','Grua','Hora','Chegadas','Status','Aberto min','Fechado min'],scheduleRows);
 const statusKey=loading?'<div class="crane-status-key" style="display:flex;flex-wrap:wrap;font-size:13px;gap:16px;margin-bottom:12px"><span><i style="display:inline-block;width:23px;height:13px;vertical-align:middle;border:2px solid #45b800"></i> Aberto</span><span><i style="display:inline-block;width:23px;height:13px;vertical-align:middle;border:2px solid #ed302c"></i> Fechado</span><span>Sem borda · empate ou sem registro válido</span></div>':'';
 const dots=valid;
 const family=r=>r[5].match(/^[A-Z]+(?=[\s-]*\d)/i)?.[0].toUpperCase()??'Sem código';
 const codes=[...new Set(dots.map(family))].sort();
 const colors=new Map(codes.map((code,i)=>[code,`hsl(${Math.round(i*137.508)%360} 65% 36%)` ]));
 for(const c of cranes)c.parts=split(c.list);
 const ranking='<div class="tablewrap"><table class="crane-times"><thead><tr>'+[loading?'Grua Carregada':'Grua','Registros','Horas perdidas','Tempo total','Fila crítica','Fila de carga','Carregamento','Amarração'].map(n=>'<th>'+n+'</th>').join('')+'</tr></thead><tbody>'+cranes.map(c=>`<tr style="background:${shade(c.avg)}"><td>${text(c.name)}</td><td>${f(c.list.length,0)}</td><td>${hoursLost(c.loss)}</td><td>${min(c.avg)}</td>${c.parts.map(v=>'<td>'+min(v)+'</td>').join('')}</tr>`).join('')+'</tbody></table></div>';
 return '<div class="field-report'+(loading?' daily-load':'')+'"><p class="field-print-context">'+text([day.split('-').reverse().join('/'),...context].filter(Boolean).join(' · '))+'</p>'+highlight+kpis([...audit,...(loading?[]:[['Nº de registros',f(rows.length,0)],['Nº registros &gt; meta',f(valid.filter(r=>r[11]>goal).length,0),'Meta de '+min(goal)],['Nº registros &gt; 90m',f(valid.filter(r=>r[11]>90).length,0)]]),['Tempo de campo (med)',loading&&valid.length?f(fieldMean(valid),2)+' min':min(fieldMean(valid)),loading?tieNote(valid):'']])+
 panel('Tempo de campo por hora de chegada','Minutos médios por viagem. O rótulo no topo mostra o tempo total de campo.','<div class="plot-scroll"><div style="min-width:920px">'+hourlyPlot(hourly)+'</div></div>')+
 panel('Chegadas por hora e grua',loading?'Clique na grua para ver as horas por status e a agenda. %H Trab. = horas em Trabalhando ÷ horas registradas. O fundo mostra as chegadas. A borda indica a situação predominante na hora, considerando apontamentos com pelo menos 15 min dentro dela.':'',statusKey+heat)+
 '<div class="field-pair">'+
 panel('Dispersão · hora × tempo de campo','',legend(codes.map(code=>[colors.get(code),text(code)]))+chart('Hora de chegada e minutos de campo',el=>plot(el,Math.max(1,...dots.map(r=>r[11]))*1.06,[0,6,12,18,24].map(h=>[h/24,h+'h']),(c,X,Y)=>{c.globalAlpha=.65;for(const r of dots){c.fillStyle=colors.get(family(r));c.beginPath();c.arc(X((hh(r)+Number(r[18].slice(14,16))/60)/24),Y(r[11]),2.5,0,7);c.fill();}})))+
 panel('Composição do tempo do dia',loading?'T2 antes do preenchimento · '+f(mean(series(valid,'observed')),2)+' min.':'',bars(['Fila crít.','Fila carga','Carga','Amarração'],split(valid),navy,null,true))+'</div>'+
 '<div class="field-pair">'+fieldOffenders('Top 5 ofensores por grua',cranes,true,loading)+fieldOffenders('Top 5 ofensores por mesorregião',mesos,false,loading)+'</div>'+
 (loading?stageInsights(valid)+highlightsT2(cranes):'')+panel('Gruas por tempo de campo','',ranking)+(loading?truckHeat([...valid,...carry],day)+loadingNote(model2):'')+'</div>';
}
// O Top 5 agrupa as viagens pela grua carregada. O bloco é o registrado na viagem.
function offenderBlock(list){
 const counts=new Map();
 for(const row of list){
  const block=String(row.raw?.[7]||row[4]||'').trim().toUpperCase();
  if(!block||['SEM BLOCO','SEM INFORMAÇÃO','N/A','NULL','-','—'].includes(block))continue;
  counts.set(block,(counts.get(block)||0)+1);
 }
 if(!counts.size)return 'Bloco não informado';
 const max=Math.max(...counts.values());
 const leaders=[...counts.keys()].filter(b=>counts.get(b)===max).sort((a,b)=>a.localeCompare(b,'pt-BR'));
 if(leaders.length>1)return 'Blocos '+leaders.join(', ')+' (empate)';
 return 'Bloco '+leaders[0]+(counts.size>1?' (predominante)':'');
}
function fieldOffenders(title,ranking,showBlocks=false,excess=false){
 const top=ranking.filter(r=>r.loss>0).slice(0,5);
 const max=Math.max(1,...top.map(r=>r.avg));
 return panel(title,(excess?'Ordem por horas acima da meta, sem descontar viagens mais rápidas. Barras em minutos médios.':'')+
  (showBlocks?' Bloco mais frequente nas viagens da grua carregada.':''),top.length?
  (baseAudit?baseFigure(['Grupo','Registros','Tempo médio min','Horas perdidas',...(showBlocks?['Bloco da viagem']:[])],top.map(r=>[r.name,r.list.length,r.avg,r.loss,...(showBlocks?[offenderBlock(r.list)]:[])])):'')+
  '<div class="field-offenders">'+top.map(r=>{
   const details=showBlocks?' · '+text(offenderBlock(r.list)):'';
   return `<div><strong>${text(r.name)}</strong><small>${details} · ${f(r.loss)} h perdidas${showBlocks||excess?' · '+f(r.list.length,0)+(r.list.length===1?' viagem':' viagens'):''}</small>
  <div class="field-offender-bar"><i style="width:${100*r.avg/max}%"></i><b>${min(r.avg)}</b></div></div>`;}).join('')+'</div>':
  note(excess?'Nenhuma viagem acima da meta no recorte.':'Nenhum saldo positivo de horas perdidas no recorte.'));
}
function hourlyPlot(values){
 const colors=[...stageColors,'#687c75'], labels=[...fieldNames];
 if(values.some(v=>v?.parts.length===5))labels.push('Outros apontamentos');
 const positive=v=>v?.parts.reduce((a,b)=>a+Math.max(0,b),0)??0;
 const negative=v=>v?.parts.reduce((a,b)=>a+Math.min(0,b),0)??0;
 const max=Math.max(goal,...values.map(positive))*1.16, lower=Math.min(0,...values.map(negative))*1.06;
 return (baseAudit?baseFigure(['Hora',...labels,'Campo médio min','Meta min'],values.map((v,i)=>[hour(i),...labels.map((_,j)=>v?.parts[j]),v?.total,goal])):'')+
  legend([...labels.map((name,i)=>[colors[i],name]),['#ba3a36','Meta '+min(goal)]])+
 chart('Tempo médio de campo por hora de chegada, empilhado por apontamento',el=>plot(el,max,[0,4,8,12,16,20,23].map(i=>[(i+.5)/24,hour(i)]),(c,X,Y,w)=>{
  values.forEach((v,i)=>{
   if(!v)return;
   const x=X((i+.5)/24);
   let up=0,down=0;
   v.parts.forEach((part,j)=>{
    const from=part>=0?up:down, to=from+part;
    c.fillStyle=colors[j];c.fillRect(x-w/80,Math.min(Y(from),Y(to)),w/40,Math.abs(Y(from)-Y(to)));
    if(part>=0)up=to;else down=to;
   });
   c.fillStyle='#364e44';c.fillText(f(v.total),x,Y(up)-8);
  });
  c.strokeStyle='#ba3a36';c.setLineDash([5,3]);c.beginPath();c.moveTo(X(0),Y(goal));c.lineTo(X(1),Y(goal));c.stroke();c.setLineDash([]);
 },lower));
}
function openDetail(title,html,wide=false){
 const dialog=document.createElement('dialog');
 dialog.style.cssText='width:min(1100px,94vw);max-height:90vh;border:1px solid #c9d6ce;border-radius:12px;padding:18px;color:#183528';
 if(wide)dialog.style.width='min(1480px,calc(100vw - 20px))';
 dialog.setAttribute('aria-label',title);
 dialog.innerHTML='<form method="dialog" style="text-align:right"><button autofocus>Fechar</button></form>'+html;
 main.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
}
function fractionSummary(list){
 const values=series(list,16);
 return [min(values.length?Math.min(...values):null),min(values.length?Math.max(...values):null),min(mean(values))];
}
function fieldSim(rows){
 const months=[...group(rows.filter(r=>r[11]!=null),r=>r[0].slice(0,7))].sort(([a],[b])=>a.localeCompare(b));
 const result=[];
 removedScenarios.clear();
 for(const [month,list] of months){
  const ordered=[...list].sort((a,b)=>(b[16]??0)-(a[16]??0)||String(a[1]).localeCompare(String(b[1])));
  const baseline=mean(series(list,11));
  for(const pct of [0,10,20,30,40,50]){
   const n=Math.floor(list.length*pct/100),avg=mean(series(ordered.slice(n),11));
   const removed=ordered.slice(0,n),key=month+'/'+pct;
   removedScenarios.set(key,removed);
   const [lo,hi]=fractionSummary(removed);
   result.push([month,n?`<button data-fraction="${key}">${pct}%</button>`:pct+'%',n?lo+' – '+hi:'—',f(n,0),f(list.length-n,0),min(avg),min(baseline-avg)]);
  }
 }
 return panel('Tempo de campo por mês','Tempo observado em minutos por viagem.',bars(months.map(m=>m[0]),months.map(m=>mean(series(m[1],11))),green,null,true))+
 panel('Impacto dos maiores tempos de carregamento','Em cada mês, ordenamos viagens pelo tempo de carregamento e retiramos a fração indicada. Ganho é a redução da média de campo na amostra restante.',
 table(['Mês','Fração retirada','Min e Max','Retiradas','Consideradas','Campo médio','Ganho médio'],result));
}
function baseCapacity(){
 if(baseAudit&&capacityData)baseSheet('Capacidade por posto e hora',['Posto','Hora','Dia da semana','Capacidade (veículos/hora)'],
  capacityData.grid.flatMap((hours,i)=>hours.flatMap((days,h)=>days.map((n,d)=>[station[i],hour(h),weekdays[d],n]))));
}
function baseFuelMovements(rows,title='Movimentos vinculados'){
 baseSheet(title,['Dia','Posto','Prefixo','Transportadora','Chegada min do dia','Fila min','Posto min','Qtd. etapas fila','Qtd. etapas posto',
  'Vínculo elegível para tempos','IDs de fila sem abastecimento','Chegada','IDs fila','IDs abastecimento','Tem abastecimento','Fila + posto min'],
  rows.map(r=>[r[0],station[r[1]],...r.slice(2),r[8]>0,r[9]?r[5]+r[6]:null]));
}
function fuelDay(){
 if(!state.postoDia){
  const local=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
  const yesterday=new Date(local+'T12:00:00Z');yesterday.setUTCDate(yesterday.getUTCDate()-1);
  state.postoDia=yesterday.toISOString().slice(0,10);
 }
 const date=state.postoDia,rows=(data.fuel.allMovements||data.fuel.movements).filter(r=>r[0]===date);
 if(baseAudit){baseParams({'Dia do posto':date});baseFuelMovements(rows);baseCapacity();}
 const controls='<div class="filters">'+dayInput('postoDia',date)+'</div>';
 const summary=panel('Abastecimento · '+date.split('-').reverse().join('/'),'Indicadores do dia por posto e consolidado.',
 table(['Posto','Com fila','Sem fila','Só fila','Prefixos','Fila média','Posto médio','Total médio'],[...station,'Total'].map((s,i)=>{
  const a=fuelStats(i===2?rows:rows.filter(r=>r[1]===i));return [s,a.withQueue,a.noQueue,a.onlyQueue,a.unique,min(a.q),min(a.p),min(a.total)];
 })));
 if(!rows.length)return controls+panel('Sem registros em '+date.split('-').reverse().join('/'),'Selecione um dia coberto pelas bases importadas.','');
 return controls+summary+station.map((s,i)=>{
  const rs=rows.filter(r=>r[1]===i),counts=Array(24).fill(0);
  for(const r of rs)if(r[8])counts[Math.min(23,Math.floor(r[4]/60))]++;
  const hdr=['Data','Ciclo médio',...counts.map((_,h)=>hour(h)),'Dia'];
  return panel(s+' · chegadas por hora','Quantidade de veículos com abastecimento.',bars(counts.map((_,h)=>hour(h)),counts,i?ochre:green))+
  capacityHeat(s,i,[[date,counts,fuelStats(rs).total]],hdr);
 }).join('');
}

function loading(rows){
 const valid=rows.filter(r=>r[11]!=null), x=stepSummary(valid,11);
 const s=parts.map((l,j)=>{
  const v=series(valid,j+14);
  return [l,f(v.length,0),valid.length?f(v.length/valid.length*100)+'%':'—',min(mean(v)),min(percentile(v,.90)),min(valid.length?sum(valid,j+14)/valid.length:null)];
 });
 return kpis([['Tempo de campo médio',min(x.m),'Etapa 2 · todas as subetapas'],['Viagens com etapa válida',f(x.n,0)],['Mediana',min(x.p50)],['P90',min(x.p90)],['Fila + fila crítica',min(valid.length?(sum(valid,14)+sum(valid,15))/valid.length:null),'Por viagem com etapa 2 válida'],['Carregamento',min(valid.length?sum(valid,16)/valid.length:null),'Por viagem com etapa 2 válida']])+fieldHistory(rows)+
 panel('O que compõe o tempo de campo','Fila de carga, fila crítica, carregamento e amarração vêm da coluna K.',
  table(['Subetapa','Viagens com status','% da etapa 2','Média quando registrada','P90 quando registrada','Contribuição à média da etapa'],s)+
  note('A contribuição divide o tempo do status por todas as viagens com etapa 2 válida. As quatro contribuições somam a média do tempo de campo.'))+
 stageRanking(valid,'loadRank',11,true);
}
function destinationChart(rows){
 const ranking=rankMean(rows,22,13);
 return panel('Tempo médio por destino','Minutos por viagem com etapa 4 válida.',rankBars(ranking.map(r=>({label:r.name,m:r.avg})),'m'));
}
function fencePanel(rows){
 const segments=[];
 const toTime=ms=>new Date(ms).toISOString().slice(0,19);
 const {matched,minutes,totals}=Fonte.fenceBreakdown(rows,data.fences||new Map(),baseAudit?(r,name,start,end,value)=>
  segments.push([r[1],r[7],name,toTime(start),toTime(end),value,r[13]]):null);
 if(baseAudit)baseSheet('Descarga em cercas simultâneas',['ID viagem','Prefixo','Cerca(s)','Início segmento','Fim segmento','Minutos no segmento','Descarga total da viagem min'],segments);
 if(baseAudit){
  const events=[];
  for(const r of rows)for(const [prefix,start,end] of r[24]||[]){
   const a=Date.parse(start+'Z'),b=Date.parse(end+'Z');
   for(const event of data.fences?.get(normalizeFleet(prefix))??[])if(event.start<b&&event.end>a)
    events.push([r[1],prefix,start,end,event.label,new Date(event.start).toISOString().slice(0,19),new Date(event.end).toISOString().slice(0,19),
     (Math.min(event.end,b)-Math.max(event.start,a))/60000]);
  }
  baseSheet('Cercas vinculadas',['ID viagem','Prefixo','Início descarga','Fim descarga','Cerca','Entrada cerca','Saída cerca','Interseção min'],events);
 }
 const sub='Aderência · '+f(matched,0)+' de '+f(rows.length,0)+' viagens com descarga válida ('+f(rows.length?100*matched/rows.length:0)+'%).';
 const values=[...totals].sort((a,b)=>b[1]-a[1]).map(([label,v])=>({label,m:v/matched}));
 if(matched)values.unshift({label:'Descarga total · ciclo',m:minutes/matched});
 return panel('Descarga por descrição de cerca',sub,matched?rankBars(values,'m')+note('Minutos médios por viagem vinculada. O total vem da etapa 4. A abertura usa os minutos de coincidência com o rastreador. Cercas simultâneas aparecem juntas.') :note('Nenhuma coincidência de prefixo e horário no recorte.'));
}
function dropDay(rows,includeFences=true){
 const ranking=rankMean(rows,22,13),valid=rows.filter(r=>r[13]!=null);
 const slots=Array.from({length:24},(_,i)=>i);
 return dropCards(valid)+(includeFences?fencePanel(valid):'')+destinationChart(valid)+panel('Descarga por destino e hora','Média em minutos pela hora de início da etapa 4.',table(['Destino',...slots.map(hour)],ranking.map(d=>[text(d.name),...slots.map(h=>f(mean(series(d.list.filter(r=>r[23]&&+r[23].slice(11,13)===h),13))))])))+
 panel('Ranking diário de descarga','Destinos ordenados pelo maior tempo médio.',table(['Destino','Viagens','Descarga média','Mediana','P90','Máximo'],ranking.map(d=>{const times=series(d.list,13);return [text(d.name),times.length,min(d.avg),min(percentile(times,.5)),min(percentile(times,.9)),min(Math.max(...times))];})));
}
const dropDate=r=>r[23]?.slice(0,10)||r[0];
const balance=rs=>rs.reduce((acc,r)=>acc+r[13]-dropGoal,0)/60;
function dropCards(rs){
 const over=rs.filter(r=>r[13]>dropGoal);
 return kpis([['Tempo med. descarga',min(mean(series(rs,13)))],['Nº de registros',f(rs.length,0)],['Nº de registros > meta',f(over.length,0)],['Horas perdidas',f(balance(over))+' h']]);
}
function discharge(rows){
 const valid=rows.filter(r=>Number.isFinite(r[13]));
 if(!state.fim)return note('Selecione a data final do período.');
 const month=state.fim.slice(0,7),rs=valid.filter(r=>dropDate(r).startsWith(month));
 const dest=r=>r[22]||'Sem destino informado';
 const byDest=[...group(rs,dest)].sort(([a],[b])=>a.localeCompare(b));
 const ranking=groups=>[...groups].sort((a,b)=>balance(b[1])-balance(a[1]));
 const bestDest=ranking(byDest)[0],bestDay=ranking(group(rs,dropDate))[0];
 const start=state.inicio.startsWith(month)?+state.inicio.slice(8):1,end=+state.fim.slice(8);
 const days=Array.from({length:Math.max(0,end-start+1)},(_,i)=>month+'-'+String(start+i).padStart(2,'0'));
 const arrivals=group(rs.filter(r=>r[23]),r=>JSON.stringify([dropDate(r),r[23].slice(11,13),dest(r)]));
 const peak=[...arrivals].sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0]))[0];
 const peakKey=peak&&JSON.parse(peak[0]);
 const summary=q=>q?f(balance(q[1]))+' h em '+f(q[1].length,0)+' registros':'—';
 const highlights=panel('Destaques do mês · '+monthLong(month),'',
 '<p><b>Maior saldo por destino</b> · '+(bestDest?text(bestDest[0])+' · ':'')+summary(bestDest)+'</p><p><b>Maior saldo por dia</b> · '+(bestDay?iso(bestDay[0])+' · ':'')+summary(bestDay)+'</p><p><b>Maior pico de chegadas</b> · '+(peak?iso(peakKey[0])+' · '+peak[1].length+' registros às '+peakKey[1]+'h · '+text(peakKey[2]):'—')+'</p>');
 const hours=Array.from({length:24},(_,i)=>i);
 if(baseAudit)baseSheet('Descargas no mês do painel',[...columnsOf.cycleTrip,'Saldo min'],rs.map(r=>[...r,r[13]-dropGoal]));
 const cells=byDest.map(([d,list])=>{const counts=Array(24).fill(0);for(const r of list)if(r[23])counts[+r[23].slice(11,13)]++;return [d,counts.map(n=>n/(days.length||1))];});
 const peakAvg=Math.max(1,...cells.map(([,v])=>Math.max(...v)));
 const heat=panel('Chegadas por hora e destino (média)','Registros por dia do período, incluindo dias sem chegada.',table(['Destino',...hours.map(hour)],cells.map(([d,v])=>[text(d),...v.map(n=>'<span style="display:block;background:hsl(155 42% '+(97-40*n/peakAvg)+'%)">'+f(n)+'</span>')])));
 const color=i=>'hsl('+Math.round(i*137.5%360)+' 55% 38%)';
 const key=legend(byDest.map(([d],i)=>[color(i),text(d)]));
 const upper=rs.reduce((m,r)=>Math.max(m,r[13]),1)*1.05;
 const xday=i=>days.length<=1?.5:i/(days.length-1);
 const trend=panel('Tempo médio por destino dia a dia','Minutos por viagem',key+chart('Média diária por destino',el=>plot(el,upper,days.flatMap((d,i)=>i%5===0?[[xday(i),d.slice(8)]]:[]),(c,X,Y)=>{
  byDest.forEach(([,list],j)=>{const daily=group(list,dropDate);c.strokeStyle=c.fillStyle=color(j);let prev=null;
   days.forEach((d,i)=>{const m=mean(series(daily.get(d)||[],13));if(m===null){prev=null;return;}const x=X(xday(i)),y=Y(m);if(prev){c.beginPath();c.moveTo(...prev);c.lineTo(x,y);c.stroke();}c.beginPath();c.arc(x,y,3,0,2*Math.PI);c.fill();prev=[x,y];});});
 })));
 const points=panel('Dispersão · hora × tempo de descarga','Hora da chegada e duração em minutos',key+chart('Dispersão por destino',el=>plot(el,upper,[0,6,12,18,24].map(h=>[h/24,h+'h']),(c,X,Y)=>{
  byDest.forEach(([,list],i)=>{c.fillStyle=color(i);c.globalAlpha=.55;for(const r of list){if(!r[23])continue;const t=r[23].slice(11,16).split(':').map(Number);c.beginPath();c.arc(X((t[0]+t[1]/60)/24),Y(r[13]),2,0,2*Math.PI);c.fill();}});
 })));
 const balances=ranking(byDest),limit=Math.max(1,...balances.map(q=>Math.abs(balance(q[1]))));
 const lost=panel('Saldo de horas perdidas por destino','Soma de descarga menos meta, em horas.',balances.map(([name,list])=>{const v=balance(list);return '<div>'+text(name)+' · '+f(v)+' h<div class="signed-bar"><i style="left:'+(v<0?50-50*Math.abs(v)/limit:50)+'%;width:'+50*Math.abs(v)/limit+'%;background:'+(v<0?green:ochre)+'"></i></div></div>';}).join('')||note('Sem registros no período.'));
 const pair=(a,b)=>'<div class="cycle-periods paired">'+a+b+'</div>';
 return highlights+dropCards(rs)+fencePanel(rs)+fieldHistory(valid,'drop')+pair(destinationChart(rs),trend)+heat+pair(points,lost);
}
function documentation(){
 const sections=[
 ['Ciclo total',[['Chave e data','Uma viagem por ID preenchido. A data da etapa 1 é preferencial para o ciclo.'],['Campos','Prefixo, modal, mesorregião, bloco, talhão, grua e destino identificam a operação. A distância soma os quilômetros dos trechos.'],['Etapas e total','1 trajeto vazio, 2 campo, 3 trajeto carregado, 4 descarga. O tempo total exige as quatro etapas válidas e soma seus minutos.']]],
 ['Carregamento',[['Campo total','Soma dos minutos decorridos de todos os apontamentos válidos da etapa 2 por ID. Inclui fila crítica, fila de carga, carregamento, amarração e outros status da etapa.'],['Carregamento efetivo','Apenas o status Carregamento da etapa 2.'],['Outliers opcionais','Negativos nas quatro subetapas, fila crítica ≥ 120, fila > 240, carregamento ou amarração > 60 minutos. A exclusão atua por apontamento.'],['Simulação','Retira as frações superiores dos maiores tempos e recalcula a média das viagens restantes.']]],
 ['Descarga',[['Tempo e destino','Minutos da etapa 4 por ID. Chegada é o primeiro início registrado dessa etapa. Sem horário, o registro fica fora dos indicadores horários.'],['Período','O histórico segue o intervalo. Os indicadores mensais usam o mês da data final dentro do intervalo. A visão analítica usa o dia selecionado.'],['Meta e perdas','Meta inicial de 60 min. Saldo = soma de (descarga − meta) ÷ 60. O card Horas perdidas soma apenas os excessos positivos.'],['Volume e pico','Média horária = chegadas do destino naquela hora ÷ dias do recorte, incluindo zeros. Pico é a maior contagem por data, hora e destino.']]],
 ['Postos e cadastro',[['Movimento','Fila e abastecimento do mesmo movimento compõem o tempo de cerca. A análise distingue abastecimentos com fila, sem fila e filas sem abastecimento. Harmonia corresponde a Monte Alegre.'],['Chegadas e capacidade','Usa a entrada na cerca. Delta = chegadas − capacidade do posto para a hora e o dia da semana.'],['Operador','O prefixo da viagem corresponde ao Id da Frota no cadastro de caminhões. Prefixos iniciados em TLD recebem operador TLD.']]]
 ];
 return heading('Documentação geral','Campos, fórmulas e critérios do portal','')+sections.map(([title,entries])=>panel(title,'',table(['Campo ou indicador','Definição'],entries))).join('');
}
const invalidStep=r=>r.slice(10,14).some((v,i)=>v==null&&(r[9]&(1<<i)));
const tripStatus=r=>r[9]!==15?(invalidStep(r)?'Incompleto · tempo inválido':'Incompleto'):validTrip(r)?'Completo':'Tempo inválido';
const maskText=r=>[1,2,3,4].filter(i=>!(r[9]&(1<<(i-1)))).join(', ')||'—';
function cycleCases(rows){
 const options=[['all','Todos'],['complete','Completos'],['partial','Incompletos'],['invalid','Tempos inválidos']];
 const valid={all:()=>true,complete:r=>r[9]===15,partial:r=>r[9]!==15,invalid:invalidStep};
 const filtered=rows.filter(r=>valid[state.quality](r)&&r.slice(1,8).join(' ').toLowerCase().includes(state.query.toLowerCase()));
 if(baseAudit)baseCycleRecords(filtered);
 const loadingMinutes=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
 lastCaseRows=filtered.map(r=>[r[0],r[1],r[7],r[2],r[3],r[4],r[5],r[6],tripStatus(r),maskText(r),f(r[10]),r[16]==null?'—':loadingMinutes.format(r[16]),r[11]==null?'—':loadingMinutes.format(r[11]),f(r[12]),f(r[13]),validTrip(r)?f(total(r)):'—',f(r[8])]);
 const [view,pages]=pageRows(lastCaseRows,20);
 return panel('Viagens por ID','O carregamento efetivo soma os apontamentos do status Carregamento na etapa 2. O campo total inclui fila e amarração e entra no total do ciclo.',
  `<div class="tools">${select('quality','Situação',state.quality,options)}${caseSearch('ID, prefixo, grua ou bloco')}<button data-export="cycle">Exportar CSV</button></div>`+
  kpis([['Viagens selecionadas',f(filtered.length,0)],['Completas',f(filtered.filter(r=>r[9]===15).length,0)],['Incompletas',f(filtered.filter(r=>r[9]!==15).length,0)],['Carregamento médio',min(mean(series(filtered,16))),'Status Carregamento da etapa 2'],['Descarga média',min(mean(series(filtered,13))),'Etapa 4'],['Tempo total médio',min(mean(completeMinutes(filtered))),'Completas com tempo válido']])+table(['Data','ID da viagem','Prefixo','Modal','Mesorregião','Bloco','Grua','Talhão','Situação','Faltam','Vazio min','Carregamento efetivo (min)','Campo total (min)','Carregado min','Descarga min','Total min','Km'],view.map(r=>r.map(text)))+pages);
}
function baseCycleRecords(rows){
 const ids=new Set(rows.map(r=>r[1]));
 const appointments=[];
 Fonte.consolidateCycle(Repositorio.sources.filter(r=>r.kind==='cycle'),(id,lines)=>{if(ids.has(id))appointments.push(...lines);});
 const operators=new Map((fleet?.grid||[]).map(([prefix,op])=>[normalizeFleet(prefix),op]));
 baseSheet('Viagens consolidadas',[...columnsOf.cycleTrip,'Operador','Completa e válida','Etapas faltantes','Ciclo min','Saldo campo min','Saldo descarga min'],
  rows.map(r=>[...r,operators.get(normalizeFleet(r[7]))??'Sem vínculo no cadastro',validTrip(r),maskText(r),validTrip(r)?total(r):null,
   r[11]==null?null:r[11]-goal,r[13]==null?null:r[13]-dropGoal]));
 baseSheet('Apontamentos consolidados',columnsOf.cycle,appointments);
}
function cycle(){
 if(['agendamento','agendamentoDia'].includes(state.cycleTab))return scheduleReport(state.cycleTab==='agendamentoDia');
 if(state.cycleTab==='cercas')return heading('Tempos de Cerca','Importação e dias cobertos pelo rastreador','')+Gerencia.html('fence');
 if(state.cycleTab==='docs')return documentation();
 if(state.cycleTab==='meta')return heading('Análises Ciclo','Parâmetros','')+goalEditor()+goalEditor(true);
 if(state.cycleTab==='importacao')return heading('Análises Ciclo','Gerencie as planilhas do painel','Importação')+Gerencia.html('cycle');
 if(!cycleMin)return heading('Análises Ciclo','Tempo logístico por viagem','Sem dados')+emptyDashboard('Nenhuma base de ciclo','Importe uma planilha para abrir os indicadores.');
 const dims={modal:r=>r[2],meso:r=>r[3],bloco:r=>r[4],grua:r=>r[5]};
 if(['descarga','descDia'].includes(state.cycleTab))dims.destino=r=>r[13]!=null?r[22]:null;
 const choices=related(tripRows.filter(tripInPeriod),state,dims);
 const rows=tripFilter(), audit=data.cycle.audit;
 if(baseAudit){
  baseParams({Início:state.inicio,Fim:state.fim,Dia:state.campoDia,Modal:state.modal,Mesorregião:state.meso,Bloco:state.bloco,Grua:state.grua,
   Destino:state.destino,Outliers:state.outliers,'Meta campo min':goal,'Meta descarga min':dropGoal,Busca:state.query,Situação:state.quality,
   'Agrupamento geral':state.rank,'Agrupamento carregamento':state.loadRank,'Agrupamento descarga':state.dropRank});
  if(state.cycleTab!=='viagens')baseCycleRecords(rows);
 }
 const displays={visao:cycleOverview,carga:loading,campoDia:fieldDay,campoSim:fieldSim,descarga:discharge,descDia:dropDay,viagens:cycleCases};
 const date=(k,l)=>`<label>${l}<input type="date" data-change="${k}" value="${state[k]}" min="${cycleMin}" max="${cycleMax}"></label>`;
 const cycleChoices=(k,all)=>[['',all],...choices[k].map(v=>[v,v])];
 const controls=`<div class="filters">${['campoDia','descDia'].includes(state.cycleTab)?dayInput('campoDia',state.campoDia):date('inicio','De')+date('fim','Até')}${select('outliers','Outliers da etapa 2',state.outliers,[['excluir','Excluir apontamentos'],['incluir','Incluir apontamentos']])}${select('modal','Modal',state.modal,cycleChoices('modal','Todos'))}${select('meso','Mesorregião',state.meso,cycleChoices('meso','Todas'))}${select('bloco','Bloco',state.bloco,cycleChoices('bloco','Todos'))}${select('grua','Grua',state.grua,cycleChoices('grua','Todas'))}${['descarga','descDia'].includes(state.cycleTab)?select('destino','Destino',state.destino,cycleChoices('destino','Todos')):''}<button data-reset>Limpar filtros</button></div>`;
 const dates=`${iso(cycleMin)} a ${iso(cycleMax)}/${cycleMax.slice(0,4)}`;
 return heading('Análises Ciclo','Tempo logístico por viagem, etapa e frente de operação',dates)+controls+displays[state.cycleTab](rows)+footer(
  'Fontes disponíveis na aba Importação de Ciclo.',
  `<p>Foram lidas ${f(audit.rows,0)} linhas. ${f(audit.noId,0)} sem ID de viagem válido em B foram excluídas. As viagens foram consolidadas por ID e atribuídas à data da etapa 1 quando disponível.</p><p>As etapas vêm da coluna J. O tempo soma os minutos de N por etapa. O total exige as etapas 1 a 4 com tempos válidos; ${f(audit.invalidMinutes,0)} linhas com tempos negativos ou inválidos foram desconsideradas nas métricas da etapa afetada. A distância soma os valores por linha de I.</p><p>Para a grua, prevalece o registro do status Carregamento quando disponível; na ausência dele, usa-se a informação da etapa 2. Divergências no status preferencial aparecem como Múltiplas gruas. A etapa 4 reúne a descarga e os demais registros de destino listados em K.</p>`);
}

state.loadCut='120';
state.loadCrane='';
const precise=v=>Number.isFinite(v)?v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
function loadStats(rows){
 const stages=[3,4,5].map(i=>mean(series(rows,i)));
 const full=rows.filter(r=>r.slice(3,6).every(Number.isFinite)).map(r=>r[3]+r[4]+r[5]);
 const avg=mean(full);
 return {stages,total:stages.every(Number.isFinite)?stages.reduce((a,b)=>a+b):null,full,
  sd:avg===null?null:Math.sqrt(full.reduce((s,v)=>s+(v-avg)**2,0)/full.length)};
}
function bestLap(daily,names){
 const days=daily.map(([date,rows])=>({date,n:rows.length,...loadStats(rows)}));
 const winners=names.map((_,stage)=>{
  const ranked=days.filter(d=>Number.isFinite(d.stages[stage])).sort((a,b)=>
   a.stages[stage]-b.stages[stage]||a.date.localeCompare(b.date));
  return ranked[Math.floor(ranked.length/5)];
 });
 const benchmark=winners.every(Boolean)?winners.reduce((sum,d,i)=>sum+d.stages[i],0):null;
 const body=days.map(d=>[d.date.split('-').reverse().join('/'),f(d.n,0),
  ...d.stages.map((v,i)=>winners[i]===d?'<strong style="background:#c5efd1;color:#10492a;padding:3px 7px;border-radius:4px" title="Referência de '+names[i]+'">'+precise(v)+'</strong>':precise(v)),
  precise(d.total),precise(d.sd)]);
 return panel('Melhor volta','Médias diárias em minutos. O verde identifica a referência de cada etapa.',
  '<p><b>Tempo de campo de referência: '+precise(benchmark)+' min</b> · soma das três referências, que podem ocorrer em dias diferentes.</p>'+
  table(['Dia','Registros',...names.map(n=>n+' (min)'),'Campo (min)','Desvio (min)'],body)+
  note('Por etapa, ordenamos os dias com média válida, descartamos os 20% mais rápidos (quantidade de dias arredondada para baixo) e selecionamos o menor tempo restante. Em caso de empate, vale a primeira data. O filtro de grua recalcula as referências.'));
}
function variability(rows){
 const measured=rows.filter(r=>Number.isFinite(r[6]));
 const ordered=measured.slice().sort((a,b)=>a[6]-b[6]);
 if(!ordered.length)return panel('Variação do tempo de campo','',note('Nenhum registro com tempo de campo no recorte.'));
 const scenarios=Array.from({length:19},(_,i)=>{
  const p=95-i*5,pos=(ordered.length-1)*p/100,lo=Math.floor(pos);
  const limit=ordered[lo][6]+(ordered[Math.ceil(pos)][6]-ordered[lo][6])*(pos-lo);
  const kept=ordered.filter(r=>r[6]<=limit),removed=ordered.length-kept.length;
  const stages=[3,4,5].map(k=>mean(series(kept,k)));
  const simulated=stages.every(Number.isFinite)?stages.reduce((a,b)=>a+b,0):null;
  return ['<span title="Limite: '+precise(limit)+' min">P'+p+'</span>',f(kept.length,0),f(removed,0),precise(100*removed/ordered.length)+'%',precise(simulated)];
 });
 const matrix=panel('Variação do tempo de campo','Cada percentil usa o tempo total da viagem. Mantêm-se os registros até o corte, inclusive os empates. Tempo de Campo soma as médias de fila, carga e amarração do grupo mantido.',
 table(['Percentil','Registros considerados','Registros desconsiderados','% desconsiderados','Tempo de Campo'],scenarios)+note('Tempos em minutos. Passe o cursor sobre o percentil para consultar seu limite.'));
 const dots=ordered.filter(r=>r[2]),low=Math.min(0,ordered[0][6]),high=Math.max(1,ordered.at(-1)[6])*1.03;
 const labels=Array.from({length:13},(_,i)=>[i/12,String(2*i).padStart(2,'0')+'h']);
 return matrix+panel('Dispersão · hora de chegada × tempo de campo','Cada ponto representa uma viagem. Eixo horizontal: início da fila. Eixo vertical: tempo total de campo, em minutos.',
 dots.length?chart('Hora de início da fila e tempo total de campo',el=>plot(el,high,labels,(c,X,Y)=>{
  c.globalAlpha=.32;c.fillStyle=green;
  for(const r of dots){const [h,m,s]=r[2].slice(11,19).split(':').map(Number);c.beginPath();c.arc(X((h+m/60+s/3600)/24),Y(r[6]),2.2,0,2*Math.PI);c.fill();}
 },low)):note('Nenhuma viagem com horário de chegada no recorte.'));
}
function loadingOpportunities(rows,stats,names){
 const opportunities=names.map((label,i)=>{
  const values=series(rows,i+3),cut=percentile(values,.9);
  const excess=values.reduce((s,x)=>s+Math.max(0,x-cut),0);
  return {label,cut,hours:excess/60,gain:values.length?excess/values.length:null,n:values.filter(x=>x>cut).length};
 }).sort((a,b)=>b.hours-a.hours);
 return panel('Onde a redução dos maiores tempos teria mais efeito?','Cenários independentes: em cada etapa, limitar os tempos acima do seu P90 ao valor do P90, mantendo todas as viagens.',
 table(['Etapa','Limite P90','Apontamentos acima','Horas recuperáveis','Queda na média','Campo simulado'],opportunities.map(o=>[o.label,min(o.cut),f(o.n,0),precise(o.hours)+' h',precise(o.gain)+' min',precise(stats.total===null||o.gain===null?null:stats.total-o.gain)+' min'])));
}

state.patioRule='min';
state.patioLocal='';
function patioAnalysis(){
 const byDay=new Map();
 for(const source of Repositorio.sources.filter(s=>s.kind==='patio')){
  for(const row of source.rows)byDay.set(JSON.stringify([row[1],row[0]]),row);
 }
 const sites=[...group([...byDay.values()],r=>r[1])].sort(([a],[b])=>a.localeCompare(b,'pt-BR'));
 const names=['Pátio','Pesagem','Fila de entrada','Fila crítica','Fila de saída'];
 const header=heading('Extrato Pátio','Tempos diários em minutos','');
 const manager='<details class="panel"'+(sites.length?'':' open')+'><summary>Gerenciar planilhas de pátio</summary>'+Gerencia.html('patio')+'</details>';
 if(!sites.length)return header+manager;
 const selectors='<div class="filters">'+select('patioLocal','Local',state.patioLocal,[['','Todos'],...sites.map(([name])=>[name,name])])+select('patioRule','Referência por etapa',state.patioRule,[['min','Menor tempo observado'],['trim','Excluir os 20% melhores dias']])+'</div>';
 const summary=[],reports=[];
 if(baseAudit)baseParams({'Local':state.patioLocal,'Referência':state.patioRule});
 const references=[];
 const total=r=>r.slice(2).reduce((s,v)=>s+(v??0),0);
 for(const [name,list] of sites){
  if(state.patioLocal&&state.patioLocal!==name)continue;
  const days=list.slice().sort((a,b)=>a[0].localeCompare(b[0]));
  const best=names.map((_,i)=>{
   const eligible=days.filter(r=>r[i+2]!=null).sort((a,b)=>a[i+2]-b[i+2]||a[0].localeCompare(b[0]));
   return eligible[state.patioRule==='trim'?Math.floor(eligible.length/5):0];
  });
  const targets=best.map((r,i)=>r?.[i+2]??null);
  if(baseAudit)references.push(...days.map(r=>[...r,total(r),...best.map(x=>x===r)]));
  const target=targets.reduce((s,v)=>s+(v??0),0);
  summary.push([text(name),days.length,...targets.map(precise),precise(target)]);
  const detail=days.map(r=>[r[0].split('-').reverse().join('/'),...names.map((_,i)=>best[i]===r?'<strong style="background:#c5efd1;color:#10492a;padding:3px 7px;border-radius:4px">'+precise(r[i+2])+'</strong>':precise(r[i+2])),precise(total(r))]);
  const totals=days.map(total);
  const scenarios=Array.from({length:19},(_,i)=>{
   const p=95-5*i,limit=percentile(totals,p/100),kept=totals.filter(v=>v<=limit),removed=days.length-kept.length;
   return ['P'+p,precise(limit),kept.length,removed,precise(100*removed/days.length)+'%',precise(mean(kept))];
  });
  reports.push(panel(text(name)+' · tempos por dia','Verde indica o dia de referência de cada etapa. Em caso de empate, aparece a primeira data.',table(['Data',...names,'Total diário'],detail))+
   panel(text(name)+' · simulação por percentil','Média dos totais diários até o corte, incluindo empates.',table(['Percentil','Corte (min)','Dias considerados','Dias excluídos','% excluído','Tempo médio (min)'],scenarios)));
 }
 if(baseAudit)baseSheet('Dias consolidados de pátio',[...columnsOf.patio,'Total min',...names.map(n=>'Referência '+n)],references);
 return header+selectors+panel('Melhor tempo por pátio','Referência composta pelas melhores etapas, que podem ocorrer em datas diferentes. O total diário soma C a G. Campos vazios aparecem como traço e ficam fora da escolha do melhor tempo.',table(['Local','Dias',...names,'Referência (min)'],summary))+reports.join('')+manager;
}

function loadingAnalysis(){
 const sources=Repositorio.sources.filter(s=>s.kind==='loading');
 const byTrip=new Map();
 for(const source of sources)for(const row of source.rows)byTrip.set(row[1],row);
 const all=[...byTrip.values()];
 const crane=r=>(r[7]||'Sem grua informada').replace(/^Programada · /,'');
 const cranes=[...new Set(all.map(crane))].sort();
 const rows=all.filter(r=>!state.loadCrane||crane(r)===state.loadCrane);
 const header=heading('Extrato Carregamento','Análises · Tempo de campo realizado','');
 const manager='<details class="panel"><summary>Gerenciar planilhas de carregamento</summary>'+Gerencia.html('loading')+'</details>';
 if(!all.length)return header+manager;
 const filters='<div class="filters">'+select('loadCrane','Grua',state.loadCrane,[['','Todas'],...cranes.map(c=>[c,c])])+'</div>';
 const stats=loadStats(rows),names=['Fila','Carga','Amarração'];
 const cards=kpis([['Tempo de campo',precise(stats.total)+' min'],...names.map((n,i)=>[n,precise(stats.stages[i])+' min',f(series(rows,i+3).length,0)+' apontamentos'])]);
 const dispersion=variability(rows);
 const arrived=rows.filter(r=>r[2]);
 const daily=[...group(arrived,r=>r[2].slice(0,10))].sort(([a],[b])=>a.localeCompare(b));
 const details=(label,list)=>{const s=loadStats(list);return [text(label),f(list.length,0),...s.stages.map(precise),precise(s.total),precise(s.sd)];};
 const cols=['Registros','Fila (min)','Carga (min)','Amarração (min)','Campo (min)','Desvio (min)'];
 const months=[...group(arrived,r=>r[2].slice(0,7))].sort(([a],[b])=>a.localeCompare(b));
 const monthlyChart=panel('Tempo de campo por mês','Médias calculadas sobre os apontamentos de cada mês de chegada.',combo(months.map(([m])=>m),months.map(([,rs])=>loadStats(rs).stages),months.map(([,rs])=>rs.length),names,null,true));
 const dailyChart=panel('Tempo de campo por dia','Data de início da fila. As barras mostram as três médias e a linha mostra o volume.',combo(daily.map(([d])=>iso(d)),daily.map(([,rs])=>loadStats(rs).stages),daily.map(([,rs])=>rs.length),names));
 const cut=Number(state.loadCut),hasCut=state.loadCut!==''&&Number.isFinite(cut)&&cut>0;
 if(baseAudit){
  baseParams({Grua:state.loadCrane,'Corte expurgo AE min':hasCut?cut:null});
  baseSheet('Apontamentos por viagem',[...columnsOf.loading,'Grua consolidada','Tem horário de chegada','Entra no expurgo','Mantida após expurgo'],
   rows.map(r=>[...r,crane(r),!!r[2],hasCut&&r[6]!=null,hasCut&&r[6]!=null&&r[6]<cut]));
 }
 const measured=rows.filter(r=>r[6]!=null),kept=measured.filter(r=>r[6]<cut),after=loadStats(kept),baseline=loadStats(measured);
 const sim=panel('Simulação de expurgo','O cenário retira viagens com Tempo Campo igual ou superior ao limite e recalcula separadamente as médias W, Z e AC. O ganho compara viagens com AE preenchido.',
 '<label>Expurgar a partir de (min) <input type="number" min="0.01" step="any" data-change="loadCut" value="'+text(state.loadCut)+'"></label>'+
 (hasCut?kpis([['Média antes',precise(baseline.total)+' min'],['Média após expurgo',precise(after.total)+' min'],['Redução simulada',precise(after.total===null||baseline.total===null?null:baseline.total-after.total)+' min'],['Viagens retiradas',f(measured.length-kept.length,0)+' / '+f(measured.length,0)]])+table(['Cenário','Fila','Carga','Amarração','Campo'],[['Após expurgo',...after.stages.map(precise),precise(after.total)]]):note('Informe um limite positivo.')));
 const weekday=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
 const days=[1,2,3,4,5,6,0].map(k=>{const list=arrived.filter(r=>new Date(r[2].slice(0,10)+'T12:00Z').getUTCDay()===k);return [weekday[k],list];});
 const grid=days.map(([label,list])=>{const slots=Array(24).fill(0);for(const r of list)slots[+r[2].slice(11,13)]++;return [label,slots];});
 const peak=Math.max(0,...grid.flatMap(([,v])=>v)),colors=['#f2f4f1','#daefba','#a7d879','#65bc78','#258078','#134d62'];
 const step=Math.max(1,Math.ceil(peak/5)),band=n=>n?Math.ceil(n/step):0;
 const heat=panel('Concentração de chegadas','A escala compara todos os dias e horários pelo número de chegadas.',
 legend(colors.map((c,i)=>[c,i===0?'0':((i-1)*step+1)+'–'+i*step]).filter((_,i)=>i===0||(i-1)*step<peak))+
 table(['Dia',...Array.from({length:24},(_,i)=>hour(i))],grid.map(([label,slots])=>[label,...slots.map(n=>'<span style="display:block;padding:3px;background:'+colors[band(n)]+';color:'+(band(n)>=4?'white':'#162c27')+'">'+f(n,0)+'</span>')])));
 const preset=panel('Cenários de expurgo a cada 30 minutos','Cada linha mantém apenas viagens com AE abaixo do corte indicado.',table(['Expurgar a partir de','Retiradas','% retirado',...names,'Campo (min)','Ganho (min)'],Array.from({length:10},(_,i)=>{
  const limit=(i+1)*30,retained=measured.filter(r=>r[6]<limit),summary=loadStats(retained),removed=measured.length-retained.length;
  return [limit+' min',f(removed,0),measured.length?f(100*removed/measured.length)+'%':'—',...summary.stages.map(precise),precise(summary.total),summary.total===null||baseline.total===null?'—':precise(baseline.total-summary.total)+'<i style="display:block;height:5px;background:#288066;width:'+Math.min(100,Math.max(0,100*(baseline.total-summary.total)/(baseline.total||1)))+'%"></i>'];
 })));
 const weekChart=legend(names.map((n,i)=>[stageColors[i],n]))+stacked(days.map(([label,list])=>[label,loadStats(list).stages]),stageColors);
 const ranks=[...group(rows,crane)].map(([name,list])=>({name,list,stats:loadStats(list)})).sort((a,b)=>(b.stats.total??-Infinity)-(a.stats.total??-Infinity));
 return header+filters+cards+note('Campo = média de W + média de Z + média de AC. Cada média usa os valores numéricos da sua coluna, incluindo zeros. As análises de chegada usam os '+f(arrived.length,0)+' registros com início de fila.')+monthlyChart+dailyChart+bestLap(daily,names)+heat+
 panel('Tempo por dia da semana','Tempo médio total e composição por etapa, em minutos.',weekChart+table(['Dia',...cols],days.map(([label,list])=>details(label,list))))+
 panel('Gruas por tempo médio de campo','Usa a grua realizada quando disponível e a programada nos demais registros.',table(['Grua',...cols],ranks.map(r=>details(r.name,r.list))))+dispersion+sim+preset+loadingOpportunities(rows,stats,names)+manager;
}

const tempoDefaults=()=>({required:[1,2,3,4],method:'trip'});
const hostedTempoRows=typeof TempoCiclo==='undefined'?[]:TempoCiclo.records(Repositorio.sources);
const rawTempo=()=>hostedTempoRows;
const wideTempo=()=>rawTempo()[0]?.length>=36;
let rules=typeof TempoCiclo==='undefined'?[]:TempoCiclo.limits, mapping=new Map(), configVersion=null, configMessage='Carregando parâmetros…';
const defaultDate=route=>({carga:'loading',descarga:'end',distancia:'end'})[route]||'allocation';
let dateModel=defaultDate(location.hash.split('/')[1]);
const dateModels=[['allocation','Data alocação'],['end','Data Fim da Viagem'],['loading','Data Carregamento']];
const operationalDate=()=>wideTempo()&&dateModel!=='allocation';
const dateEvent=()=>dateModel==='loading'?'Início do T2':'Fim do T4';
const dateDescription=()=>dateModel==='loading'?'início de T2':'fim de T4';
const datedTempo=()=>TempoCiclo.byDate(rawTempo(),dateModel);
const idTokens=value=>String(value||'').toLowerCase().split(/[\s,;]+/).filter(Boolean);
const idMatches=(r,q)=>[r[1],r[2]].some(v=>String(v??'').toLowerCase().includes(q));
const idInput=(key,value)=>'<label>ID da viagem<input type="search" data-change="'+key+'" placeholder="Klaze ou Maxtrack" title="Separe vários IDs por espaço ou vírgula e pressione Enter." value="'+text(value)+'"></label>';
function traceIds(ids,included,reason){
 if(!ids.length)return '';
 const found=rawTempo().filter(r=>ids.some(q=>idMatches(r,q)));
 const missing=ids.filter(q=>!found.some(r=>idMatches(r,q)));
 const rows=found.map(r=>{
  const start=TempoCiclo.loadingStart(r);
  const day=dateModel==='loading'?start?.slice(0,10):dateModel==='end'?r[30]?.slice(0,10):r[0];
  return [r[1],r[2],start?dateBr(start.slice(0,10))+' '+start.slice(11,19):null,TempoCiclo.craneFor(r),included.has(r[1])?'Incluída':!day?'Sem data para o modelo':reason(r,day)];
 });
 for(const q of missing)rows.push([q,null,null,null,'Nenhum ID correspondente na base ativa.']);
 const headers=['ID Klaze','ID Maxtrack','Início T2','Grua Carregada','Situação no recorte'];
 baseSheet('Conferência de IDs',headers,rows);
 return panel('Conferência de IDs',rows.length>30?'Primeiros 30 resultados. A base de dados inclui a lista completa.':'',table(headers,rows.slice(0,30).map(r=>r.map(v=>text(v??'—')))));
}
function scopeReason(r,options){
 const [type,modal]=TempoCiclo.classify(r,mapping);
 return options.type&&type!==options.type?'Tipo da viagem · '+type:options.modal&&modal!==options.modal?'Modal · '+modal:!r[2]?'Sem ID Maxtrack':'';
}
const currentTempoRows=(filters={})=>wideTempo()?TempoCiclo.expand(datedTempo(),rules,mapping,filters):rawTempo();
const otherOptions={type:'Campo',modal:'',trim:'on',critical:'off'};
let tempoOptions=otherOptions;
const loadOptions={type:'',modal:''};
const activeOptions=()=>tempoRoute()==='carga'?{...tempoOptions,...loadOptions}:tempoOptions;
function loadChoices({from,to,grua}={}){
 const options=activeOptions(),types=new Set(),modals=new Set();
 for(const r of datedTempo()){
  if(from&&r[0]<from||to&&r[0]>to||grua&&TempoCiclo.craneFor(r)!==grua)continue;
  const [type,modal]=TempoCiclo.classify(r,mapping);
  if(!options.modal||options.modal===modal)types.add(type);
  if(!options.type||options.type===type)modals.add(modal);
 }
 if(options.type)types.add(options.type);
 if(options.modal)modals.add(options.modal);
 return select('rule-type','Tipo',options.type,asOptions([...types].sort()))+select('rule-modal','Modal',options.modal,asOptions([...modals].sort()));
}
const tempoModels=(scope={})=>'<div class="filters">'+
 select('tempo-method','Carregamento',tempoFilters.method,[['trip','Modelo 1 · por viagem'],['model2','Modelo 2 · médias diárias']])+
 select('rule-trim','Outliers',tempoOptions.trim,[['on','Aplicar limites'],['off','Sem limites']])+
 select('rule-critical','Fila crítica',tempoOptions.critical,[['off','Excluir fila crítica'],['on','Incluir fila crítica']])+
 loadChoices(scope)+'</div>';
const defaultDestinations=[['MA20','Balança Aeroporto'],['MA23','Pátio de Castro'],['MA01','Monte Alegre'],['MA21','Balança Mandaçaia'],['MA55','Pátio de Pitanga'],['OR01','Puma'],['MA24','Balança Jaguariaíva'],['MA26','União da Vitória'],['MA34','Estrada E']];
let yardNames=new Map(defaultDestinations);
const yardName=code=>yardNames.get(String(code).trim().toUpperCase())||code;
let yardRanges=new Map();
const rangeFor=code=>yardRanges.get(String(code).trim().toUpperCase())??yardLimits;
const rangeLabel=code=>!code&&yardRanges.size?'limites por destino':rangeFor(code).join(' a ')+' min';
function applyDestinations(rows){
 yardNames=new Map(rows.map(([k,v])=>[k.trim().toUpperCase(),v]));
 yardRanges=new Map(rows.filter(r=>r.length===4).map(([k,,a,b])=>[k.trim().toUpperCase(),[a,b]]));
}
function exportRanges(records){
 if(!baseAudit)return;
 const codes=[...new Set(records.map(yardDestination))].sort();
 baseSheet('Limites T4 por destino',['Código','Destino','Mínimo (min)','Máximo (min)'],codes.map(k=>[k,yardName(k),...rangeFor(k)]));
}
function destinationInputs(code='',label=''){
 const limits=rangeFor(code).map((v,i)=>'<td><input data-yard-bound type="number" min="0" required step="any" style="width:7em" aria-label="'+(i?'Máximo':'Mínimo')+' em minutos" value="'+v+'"></td>').join('');
 return '<tr><td><input data-yard-code aria-label="Código do destino" maxlength="40" style="width:8em" value="'+text(code)+'"></td><td><input data-yard-name aria-label="Nome do destino" maxlength="160" style="width:100%;min-width:13em" value="'+text(label)+'"></td>'+limits+'</tr>';
}
let yardLimits=[15,240],yardConfigError=false,readingConfig=false;
const remoteConfig=typeof fetch==='function'&&location.protocol!=='file:'&&Portal.can('tempo');
async function readTempoConfig(){
 if(!remoteConfig||readingConfig)return;
 readingConfig=true;yardConfigError=false;configVersion=null;
 configMessage='Carregando parâmetros…';
 try{
  const r=await fetch('/api/data/tempo-config',{cache:'no-store',signal:controller.signal});
  if(!r.ok)throw Error();
  const {revision,grid}=await r.json();
  if(!Number.isSafeInteger(revision)||!Array.isArray(grid)||![0,2,3,4,5].includes(grid.length))throw Error();
  const limits=grid.length>=3?grid[2]:[15,240];
  if(!Array.isArray(limits)||limits.length!==2||!limits.every(v=>Number.isFinite(v)&&v>=0)||limits[0]>limits[1])throw Error();
  if(grid.length){rules=grid[0];mapping=new Map(grid[1].map(([c,...pair])=>[c,pair]));}
  statusPairs=grid[4]??TempoCiclo.statusPairs;
  applyDestinations(grid[3]??defaultDestinations);yardLimits=limits;configVersion=revision;configMessage='Revisão '+revision;
 }catch{
  yardConfigError=true;configMessage='Não foi possível confirmar os parâmetros de T4. Tente novamente.';
 }finally{
  readingConfig=false;
  if(!controller.signal.aborted&&nav()==='tempo')render();
 }
}
function settingsHeading(){
 const pages=[['parametros','Parâmetro Carregamento'],['parametros/descarga','Parâmetro de Descargas'],['parametros/gruas','Parâmetro Gruas'],['parametros/status','Parâmetro Status Carregamento'],['documentacao','Documentação'],['geocercas','Cercas da frota']];
 const tabs=pages.map(([route,label])=>'<a href="#tempo/'+route+'"'+(location.hash==='#tempo/'+route?' aria-current="page"':'')+'>'+label+'</a>').join('');
 return heading('Configuração','Tempo de Ciclo · Regras e métodos','').replace('</header>','<nav class="integration-tabs" aria-label="Configuração">'+tabs+'</nav></header>');
}
function tempoConfig(){
 const section=location.hash.split('/')[2]||'carga';
 const cranes=section!=='gruas'?[]:[...new Set([...mapping.keys(),...(wideTempo()?rawTempo().map(TempoCiclo.craneFor):[])])].sort();
 const limit=(v,n)=>'<input aria-label="'+n+'" style="width:7em" type="number" step="any" placeholder="Livre" data-limit value="'+(v??'')+'">';
 const save='<div class="filters"><button data-save-tempo '+(configVersion===null?'disabled':'')+'>Salvar parâmetros</button><span role="status" id="tempo-status">'+text(configMessage)+'</span></div>';
 const t4=yardLimits.map((v,i)=>'<label>Tempo padrão '+(i?'máximo':'mínimo')+' (min)<input data-yard-limit type="number" min="0" required step="any" value="'+v+'"></label>').join('');
 const pages={
 carga:()=> panel('Carregamento T2 · limites por apontamento','Minutos. Os limites são inclusivos. Deixe em branco para remover um limite.',
 table(['Etapa','Mínimo','Máximo'],rules.map((pair,i)=>[fieldNames[i],...pair.map((v,j)=>limit(v,fieldNames[i]+(j?' máximo':' mínimo')))]))),
 descarga:()=>panel('Descarga T4 · limites por destino','Valores em minutos, com mínimo e máximo inclusivos. Viagens sem destino são outliers. A meta permanece em '+min(dropGoal)+'.',
 '<div class="tablewrap"><table><thead><tr><th>Código</th><th>Nome por extenso</th><th>Tempo mínimo (min)</th><th>Tempo máximo (min)</th></tr></thead><tbody id="yard-names">'+[...yardNames].map(([code,label])=>destinationInputs(code,label)).join('')+'</tbody></table></div><div class="filters"><button type="button" data-add-yard>Adicionar destino</button></div><p class="note">Para remover um destino, limpe o código e o nome. Códigos sem cadastro usam os limites padrão abaixo.</p><div class="filters">'+t4+'</div>'),
 gruas:()=>panel('Gruas · Tipo e modal','A Grua Carregada define o tipo e o modal. MA inicia como Pátio. As demais iniciam como Campo.',
 table(['Grua Carregada','Tipo','Modal'],cranes.map(c=>{
 const [type,modal]=TempoCiclo.classify([,,,,c],mapping);
 return [text(c),'<select aria-label="Tipo" data-crane="'+text(c)+'">'+['Campo','Pátio'].map(v=>'<option '+(type===v?'selected':'')+'>'+v+'</option>').join('')+'</select>',
 '<input aria-label="Modal" data-modal maxlength="60" required value="'+text(modal)+'">'];
 }))),
 status:statusEditor
 };
 return '<div class="import-hub settings-hub">'+settingsHeading()+save+(Object.hasOwn(pages,section)?pages[section]:pages.carga)()+'</div>';
}
async function saveTempo(button){
 const status=main.querySelector('#tempo-status');
 const section=location.hash.split('/')[2]||'carga';
 button.disabled=true;
 try{
  const inputs=[...main.querySelectorAll('[data-limit]')];
  if(section==='carga'&&(inputs.length!==rules.length*2||inputs.some(i=>!i.checkValidity())))throw Error('Confira os limites numéricos.');
  const bounds=section!=='carga'?rules:rules.map((_,i)=>inputs.slice(i*2,i*2+2).map(el=>el.value===''?null:Number(el.value)));
  if(bounds.some(([a,b])=>a!=null&&b!=null&&a>b))throw Error('O mínimo deve ser menor ou igual ao máximo.');
  const fields=[...main.querySelectorAll('[data-yard-limit]')],yard=section!=='descarga'?yardLimits:fields.map(i=>i.valueAsNumber);
  if(section==='descarga'&&(fields.length!==2||fields.some(i=>!i.checkValidity())||yard[0]>yard[1]))throw Error('Confira os limites de T4. O mínimo deve ser menor ou igual ao máximo.');
  const modals=main.querySelectorAll('[data-modal]');
  const map=section!=='gruas'?[...mapping].map(([k,v])=>[k,...v]):[...main.querySelectorAll('[data-crane]')].map((el,i)=>[el.dataset.crane,el.value,modals[i].value.trim()]);
  if(map.some(r=>!r[2]))throw Error('Preencha o modal de cada grua.');
  const names=section!=='descarga'?[...yardNames].map(([k,v])=>[k,v,...(yardRanges.get(k)||[])]):[...main.querySelectorAll('#yard-names tr')].map(row=>[row.querySelector('[data-yard-code]').value.trim().toUpperCase(),row.querySelector('[data-yard-name]').value.trim(),...[...row.querySelectorAll('[data-yard-bound]')].map(el=>el.valueAsNumber)]).filter(([c,n])=>c||n);
  for(const [code,,a,b] of names)if(section==='descarga'&&(!Number.isFinite(a)||!Number.isFinite(b)||a<0||a>b))throw Error('Confira os limites de '+code+'. Use valores não negativos e mínimo menor ou igual ao máximo.');
  if(names.some(([c,n])=>!c||!n)||new Map(names).size!==names.length)throw Error('Confira códigos repetidos e campos incompletos nos destinos.');
  const groups=section!=='status'?statusPairs:[...main.querySelectorAll('[data-status-from]')].map(el=>[el.dataset.statusFrom,el.value.trim()]);
  if(section==='status'&&(!groups.length||groups.some(([,label])=>!label)))throw Error('Preencha os grupos de Status Carregamento.');
  const response=await fetch('/api/data/tempo-config',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:configVersion,grid:[bounds,map,yard,names,groups]})});
  const result=await response.json();
  if(!response.ok)throw Error(result.error);
  statusPairs=groups;applyDestinations(names);rules=bounds;yardLimits=yard;mapping=new Map(map.map(([c,...pair])=>[c,pair]));configVersion=result.revision;
  tempoOptions.modal=loadOptions.modal='';delete adherenceFilters.modal;
  status.textContent=configMessage='Parâmetros salvos.';
 }catch(e){status.textContent=e.message;}finally{button.disabled=false;}
}
function tempoDocs(){
 return settingsHeading()+
 panel('Visão diária · Ciclo Planejado','Tempo Estimado de Ciclo por ID, em minutos.',
 '<p>O realizado soma T1, T2, T3 e T4 de cada ID completo. A fila crítica começa incluída. Os limites de T2 eliminam apenas as parcelas fora do intervalo. O recorte é independente da deduplicação de chegadas e dos limites de descarga do painel diário.</p><p>A comparação usa ciclos completos com planejamento positivo. Δ = realizado − planejado. Horas perdidas = soma dos excessos positivos por ID dividida por 60. Os gráficos por bloco usam medianas e o Pareto mostra a participação acumulada no total perdido.</p>')+
 panel('Descarga diária · T4','Limites e agrupamentos', '<p>O intervalo de referência depende do código de destino. Sem cadastro, o padrão vai de '+yardLimits[0]+' a '+yardLimits[1]+' min. O filtro permite incluir ou excluir outliers. O Excel indica quais viagens entram na média. Um início sem duração conta apenas para chegadas. O excesso soma apenas minutos acima da meta de '+min(dropGoal)+'.</p><p>O destino usa destino_realizado e, na ausência dele, destino_klaze. Arquivos antigos usam Destino_SMART. O quadrante considera as viagens válidas do dia e identifica o transportador pela coluna própria ou pelas letras iniciais do prefixo. A curva agrupa as horas por volume de chegadas nos últimos 30 dias até o dia escolhido, com pelo menos três horas por volume para a linha de médias.</p>')+
 panel('Cálculo vigente do T2','Tempo de campo','<p>O T2 é a soma das etapas válidas da própria viagem. Os PDFs abaixo são históricos e descrevem fórmulas anteriores. Use esta página para conferir o cálculo atual.</p>')+
 panel('T2 · Comparação OLD e NEW','PDF  ·  1 página A4',
  '<p>Confira seis linhas do Excel e veja como a fila crítica e os divisores alteram a média das 31 viagens do exemplo.</p>',
  '<a class="cycle-guide" href="T2_OLD_NEW.pdf" download="T2_OLD_NEW.pdf"><svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v10m-4-4 4 4 4-4M3 13v4h14v-4"/></svg>Baixar OLD e NEW</a>')+
 panel('T2 · Quais tempos entram na média?','PDF  ·  1 página A4',
  '<p>Veja quando descartar apenas uma etapa ou a viagem inteira. Compare as médias por viagem e por dia e simule a exclusão da fila crítica.</p>',
  '<a class="cycle-guide" href="Guia_T2.pdf" download="Guia_T2.pdf"><svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v10m-4-4 4 4 4-4M3 13v4h14v-4"/></svg>Baixar PDF do T2</a>')+
 panel('Guia de cálculo do tempo de ciclo','PDF  ·  1 página A4',
  '<p>Compare a média por viagem e a média dos dias com quatro viagens de exemplo. Confira como os filtros e as etapas ausentes alteram o resultado.</p>',
  '<a class="cycle-guide" href="Guia_Tempo_de_Ciclo.pdf" download="Guia_Tempo_de_Ciclo.pdf"><svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v10m-4-4 4 4 4-4M3 13v4h14v-4"/></svg>Baixar PDF</a>')+
 panel('Origem e integração','Dados Brutos Novo · Klaze e Maxtrack',
 '<p>Uma viagem por id_klaze. Em arquivos sobrepostos prevalece a última importação do ID. O filtro Modelo de Data usa a data de inicio_viagem_klaze por padrão. Data Fim da Viagem usa o fim do T4 no Maxtrack, sem substituir datas ausentes. Data Carregamento usa a menor data e hora de início disponível entre fila crítica, fila, carregamento e amarração, mesmo se a duração for excluída. Viagens sem nenhum desses inícios ficam fora desse modelo. Nos dois modelos operacionais, os indicadores de integração sobre o total contratado ficam indisponíveis. As horas de chegada permanecem as reais, mesmo em viagens que atravessam a meia-noite. Com id_maxtrack preenchido, a viagem é integrada. O log MAX por ID Klaze detalha envios e falhas, sem substituir a integração. Sem log, a ausência de envio não é comprovada.</p><p>A Grua Carregada é a referência única para filtros, gráficos, tipo e modal. Consulte os campos de origem em Por viagem ou na base exportada. Para o prefixo, priorizamos o realizado e depois o programado. Bloco, meso e talhão vêm da contratação.</p>')+
 panel('Ciclo e distâncias','Durações em minutos',
 '<p>T1 é o trajeto vazio. T2 reúne fila crítica, fila, carga e amarração. T3 é o trajeto carregado e T4 é o tempo de pátio. Um início, fim ou tempo registrado indica presença da etapa. Completude exige as quatro, antes dos filtros de duração. Para somar o ciclo é preciso tempo válido nas quatro etapas.</p><p>O estimado vem de Tempo Estimado de Ciclo. Δ km = distância realizada Maxtrack − DMT TOTAL, uma vez por ID com ambas as distâncias. Por Caminhão soma intervalos reais sem sobreposição dentro do dia.</p>')+
 panel('Carregamento · Diário','Contagem por ID Klaze na data de referência.',
 '<p><b>Diário e Acumulado.</b> '+fillNote+' O T2 soma as parcelas preenchidas. Outlier avalia os tempos originais antes do preenchimento. Os demais relatórios de ciclo usam as durações registradas.</p><p>O total inclui todas as viagens do recorte. Integradas têm ID Maxtrack. Excluídas são integradas sem dados de campo, chegada ou duração válida. Chegadas com a mesma grua, prefixo e data e hora contam uma vez. Para desempatar, usamos a correspondência da máquina na origem e a data de contratação. As repetições entram nas exclusões. O Top 5 usa o bloco mais frequente das viagens da grua e indica empates. Na agenda, só atribuímos blocos compatíveis com a Grua Carregada. Havendo divergência, mostramos o bloco predominante apenas com maioria absoluta. Sem maioria, o bloco fica a confirmar. A agenda usa horários reais. Quando falta um extremo ou o intervalo é inválido, a duração positiva permite estimar o extremo ausente, identificado na faixa. A mesorregião vem de meso e seu ranking soma apenas os minutos excedentes de cada viagem, divididos por 60. As duas aderências dividem integradas e válidas pelo total, respectivamente. O painel exibe a parte inteira dos percentuais. Os cortes de meta e 90 minutos usam os totais individuais válidos.</p>')+
 panel('Descarga · Diário','T4 · Tempo de Pátio Maxtrack',
 '<p>A duração vem de Tempo Decorrido. Início de T4 define a hora dos gráficos e fim de T4 define a Data Fim da Viagem. Cada ID com duração conta uma vez na média. A ausência de destino é um outlier, assim como tempos fora da faixa do código. O destino usa destino_realizado ou, se vazio, destino_klaze. O mapa conta inícios de T4 por destino. O comboio considera viagens com destino, início e duração no recorte, incluindo a própria viagem e chegadas simultâneas no intervalo de 45 minutos. Viagens sem destino ficam fora do comboio.</p>')+
 panel('Como conferir o T2','Ajuste os limites em Parâmetros.',
 '<p><b>Modelo 1</b> soma as parcelas válidas por viagem e tira a média dos totais.</p><p><b>Modelo 2</b> calcula a média dos totais individuais em cada dia e depois a média dos dias com dados. Com um único dia, os dois modelos coincidem. Se houver 23 min de carga e 10 min de amarração, o T2 dessa viagem será 33 min, mesmo que nenhuma outra viagem tenha amarração. A média do ciclo usa viagens completas com T2 válido.</p><p>Valores fora dos limites são descartados isoladamente. Os extremos são aceitos. Um traço indica dado ausente.</p>');
}

let tempoFilters=hostedTempoRows[0]?.length>=36?{required:[],method:'model2'}:tempoDefaults(),truckDate='',truckOperator='';
const tempoDayFilters={carga:{},descarga:{}};
const otherFilters=tempoFilters;
function enterCyclePage(route){
 const overview=route==='diario'&&wideTempo();
 tempoOptions=overview?{...otherOptions,type:'Campo',modal:'',critical:'on',trim:'on'}:otherOptions;
 tempoFilters=overview?{required:[],method:'trip'}:otherFilters;
}
let tempoAgenda=null;
const tempoRoute=()=>location.hash.split('/')[1]||'diario';
enterCyclePage(tempoRoute());
const tempoSteps=['T1 Vazio','T2 Campo total','T3 Movimento carregado','T4 Pátio'];
const dateBr=d=>d.split('-').reverse().join('/');

const privateSuffix=typeof Portal==='undefined'||['owner','local'].includes(Portal.key())?'':'.'+Portal.key();
const scheduleStorage='torre.agendamento.v1'+privateSuffix;
let scheduleRows=[];
try{
 const saved=JSON.parse(localStorage.getItem(scheduleStorage)||'[]');
 if(Array.isArray(saved))scheduleRows=saved;
}catch{}
const scheduleViews={agendamento:{filters:{},table:{}},agendamentoDia:{filters:{},table:{}}};
const adherenceFilters={};
let scheduleFeedback='',scheduleBusy=false;
async function loadSchedule(input){
 const file=input.files?.[0];
 if(!file||scheduleBusy)return;
 scheduleBusy=true;input.disabled=true;
 const status=main.querySelector('#schedule-status');
 if(status)status.textContent='Lendo a aba Detalhe…';
 try{
  const result=await Fonte.spreadsheet('agendamento',file);
  const key=r=>JSON.stringify([r[0],r[1],r[2],String(r[3]??'').toUpperCase().replace(/[\s-]/g,'')]);
  const merged=new Map(scheduleRows.map(r=>[key(r),r]));
  for(const row of result.rows){
   const id=key(row);
   row[22]??=merged.get(id)?.[22]??null;
   merged.set(id,row);
  }
  scheduleRows=[...merged.values()];
  scheduleFeedback=f(result.count,0)+' linhas lidas de '+result.name+'.'+(result.skipped?' '+f(result.skipped,0)+' linhas sem dia válido.':'');
  try{localStorage.setItem(scheduleStorage,JSON.stringify(scheduleRows));}
  catch{scheduleFeedback+=' O histórico está disponível nesta sessão.';}
  state.page=1;
 }catch(e){scheduleFeedback=e.message;}
 finally{scheduleBusy=false;if(nav()==='ciclo'&&['agendamento','agendamentoDia'].includes(state.cycleTab))render();}
}
function schedulingProblems(items,order,colors){
 const points=items.filter(x=>x.r[22]&&x.status!=='Sem dados');
 if(!points.length)return panel('Análise de problemas','',note(items.some(x=>x.r[22])?'Nenhuma chegada comparável no recorte.':
  'Sem horário de contratação no recorte. Reimporte o XLSX com a aba Indicações e a coluna Indicado às.'));
 const minuteOf=value=>60*Number(value.slice(11,13))+Number(value.slice(14,16))+Number(value.slice(17,19))/60;
 const deviation=x=>x.delta<0?x.delta:Math.max(0,x.late);
 const values=points.map(deviation);
 const lo=Math.min(-15,...values), hi=Math.max(15,...values);
 const x=m=>54+m/1440*530, y=v=>175-(v-lo)/(hi-lo)*145;
 const hourTicks=[0,3,6,9,12,15,18,21,24];
 const ticks=hourTicks.map(h=>`<line x1="${x(h*60)}" x2="${x(h*60)}" y1="24" y2="175" stroke="#dbe7df"/><text x="${x(h*60)}" y="195" text-anchor="middle">${h}h</text>`).join('');
 const bands=[lo,0,hi].map(v=>`<text x="48" y="${y(v)+4}" text-anchor="end">${f(v,0)}</text>`).join('');
 const marks=points.map(item=>{
  const delta=deviation(item), pos=order.indexOf(item.status), stamp=item.r[22];
  const fmt=v=>iso(v.slice(0,10))+' '+v.slice(11,16)+'h';
  const truck=(item.r[3]||'Sem prefixo').replace(/^([a-z]+)([0-9]+)$/i,'$1-$2');
  const tip=[truck+' · Contratação: '+fmt(stamp),'Previsão de chegada: '+fmt(item.r[10]||item.r[2]),'Chegada real: '+fmt(item.r[16]),item.status+' - '+f(Math.abs(delta),Number.isInteger(delta)?0:1)+' min'].join('\n');
  return `<circle cx="${x(minuteOf(stamp))}" cy="${y(delta)}" r="4" fill="${colors[pos]}" stroke="#fff" stroke-width="1" opacity=".94"><title>${text(tip)}</title></circle>`;
 }).join('');
 const drawing=`<svg role="img" aria-label="Dispersão por hora da contratação e desvio de chegada em minutos" viewBox="0 0 610 212" class="schedule-scatter">
  ${ticks}${bands}<line x1="54" x2="584" y1="${y(0)}" y2="${y(0)}" stroke="#314c43"/>
  ${marks}<text x="319" y="208" text-anchor="middle">Horário da contratação</text></svg>`;
 return panel('Análise de problemas','Desvio de chegada em minutos por horário da contratação.',
  (baseAudit?baseFigure(['Prefixo','Contratação','Minuto do dia','Desvio min','Status'],points.map(p=>[p.r[3],p.r[22],minuteOf(p.r[22]),deviation(p),p.status])):'')+drawing+
  legend(order.flatMap((label,i)=>label==='Sem dados'?[]:[[colors[i],label]])));

}
// Novas análises dos despachos
function scheduleInsights(scoped,dailyOnly,order,colors){
 const ratio=(n,d)=>d?100*n/d:null;
 const take=msg=>'<div class="dispatch-take"><b>Leitura</b> · '+msg+'</div>';
 const line=(x,y,x2,y2)=>`<line x1="${x}" y1="${y}" x2="${x2}" y2="${y2}" stroke="#e1ebe4"/>`;
 const label=(x,y,value,align='middle',bold=false)=>`<text x="${x}" y="${y}" text-anchor="${align}" font-weight="${bold?700:400}">${text(value)}</text>`;
 const svg=(w,h,alt,body)=>`<div class="plot-scroll"><svg class="dispatch-svg" viewBox="0 0 ${w} ${h}" style="--plot-min:${w*.78}px" role="img" aria-label="${alt}">${body}</svg></div>`;
 const buckets=['<−120',...Array.from({length:15},(_,i)=>String(i*20-120)),'≥180'];
 const hist=buckets.map(()=>Array(5).fill(0)), deviations=[];
 const week=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
 const ranges=['00–03h','04–07h','08–11h','12–15h','16–19h','20–23h'];
 const matrix=ranges.map(()=>week.map(()=>[0,0]));
 const days=new Map();
 for(const {r,delta,late,status} of scoped){
  const a=days.get(r[0])||{n:0,arr:0,on:0,score:0,ind:0,timely:0,forecast:0,viable:0};
  days.set(r[0],a);a.n++;
  if(r[5]?.trim()){
   a.ind++;
   if(!/atras|tardi|fora do prazo/i.test(r[5]))a.timely++;
  }
  if(Number.isFinite(r[11])){a.forecast++;if(r[11]>=-10)a.viable++;}
  if(!Number.isFinite(delta)||!Number.isFinite(late))continue;
  const d=delta<0?delta:Math.max(0,late);
  deviations.push(d);a.arr++;
  if(status==='No prazo')a.on++;
  a.score+=Math.min(100,Math.max(0,100*(60-Math.abs(d))/45));
  hist[Math.max(0,Math.min(16,7+Math.floor(d/20)))][order.indexOf(status)]++;
  const day=(new Date(r[0]+'T00:00:00Z').getUTCDay()+6)%7;
  const cell=matrix[Math.floor(Number(r[2].slice(11,13))/4)]?.[day];
  if(cell){cell[1]++;if(late>15)cell[0]++;}
 }
 const totals=hist.map(a=>a.reduce((s,v)=>s+v,0)),n=deviations.length;
 const high=Math.max(1,...totals)*1.1, unit=10**Math.floor(Math.log10(high/4));
 const tick=Math.max(1,unit*[1,2,5,10].find(k=>k*unit>=high/4));
 const hy=v=>220-v*206/high;
 let bars='';
 for(let v=0;v<=high;v+=tick)bars+=line(38,hy(v),632,hy(v))+label(33,hy(v)+4,v,'end');
 hist.forEach((counts,i)=>{
  const cx=38+(i+.5)*594/17;
  let total=0;
  counts.forEach((v,j)=>{
   if(!v)return;
   const bottom=hy(total);total+=v;
   bars+=`<rect x="${cx-12.6}" y="${hy(total)}" width="25.2" height="${bottom-hy(total)}" fill="${colors[j]}"><title>${text(buckets[i])} · ${order[j]} · ${v}</title></rect>`;
  });
  if(total)bars+=label(cx,hy(total)-3,total,'middle',true);
  if(i%2===0)bars+=label(cx,234,buckets[i]);
 });
 deviations.sort((a,b)=>a-b);
 const mid=(deviations[Math.floor((n-1)/2)]+deviations[Math.floor(n/2)])/2;
 const signed=v=>(v>0?'+':'')+min(v);
 const ontime=hist.reduce((acc,b)=>acc+b[0],0);
 const avg=mean(deviations);
 const sd=n?Math.sqrt(deviations.reduce((acc,v)=>acc+(v-avg)**2,0)/n):0;
 const histogram=panel('Histograma do desvio','Colunas de 20 min. Negativo indica chegada antes da janela.',
  n?svg(640,250,'Desvio de chegada em minutos',bars)+legend(order.slice(0,5).map((v,i)=>[colors[i],v]))+
  take('Mediana de '+signed(mid)+' e desvio padrão de '+min(sd)+'. Os desvios vão de '+signed(deviations[0])+' a '+signed(deviations[n-1])+'. '+f(100*ontime/n)+'% das '+n+' chegadas ficaram no prazo.'):note('Sem chegadas comparáveis.'));
 baseSheet('Histograma do desvio',['Faixa em minutos',...order.slice(0,5),'Chegadas'],hist.map((a,i)=>[i&&i<16?buckets[i]+' a < '+(i*20-100):buckets[i],...a,totals[i]]));
 if(dailyOnly)return histogram;
 const names=['A · Aderência atual','B · Viagem no prazo','C · Índice de pontualidade','E · Indicação no momento','F · Indicação viável'];
 const palette=['#7a899b','#087956','#234e66','#b26729','#6d5cae'];
 const series=[...days].sort(([a],[b])=>a.localeCompare(b)).map(([day,a])=>[day,a.n,ratio(a.on,a.arr),ratio(a.on,a.n),a.score/a.n,ratio(a.timely,a.ind),ratio(a.viable,a.forecast)]);
 baseSheet('Evolução dos candidatos',['Dia','Agendamentos',...names],series);
 const width=Math.max(1100,60+series.length*54),x=i=>46+(i+.5)*(width-60)/series.length,y=v=>264-2.5*v;
 let curves=label(46,290,'% ou pontos','start');
 for(let v=0;v<=100;v+=20)curves+=line(46,y(v),width-14,y(v))+label(40,y(v)+4,v,'end');
 series.forEach(([day],i)=>{curves+=label(x(i),282,iso(day));});
 names.forEach((name,k)=>{
  let path='',points='',connected=false;
  series.forEach((row,i)=>{
   const v=row[k+2];
   if(v==null){connected=false;return;}
   path+=(connected?' L':' M')+x(i)+','+y(v);connected=true;
   points+=`<circle cx="${x(i)}" cy="${y(v)}" r="3.6" fill="${row[1]<10?'white':palette[k]}" stroke="${palette[k]}" stroke-width="1.6"><title>${name} · ${iso(row[0])} · ${f(v)} · n=${row[1]}</title></circle>`;
  });
  if(path)curves+=`<path d="${path}" fill="none" stroke="${palette[k]}" stroke-width="2" ${k?'':'stroke-dasharray="5 4"'}/>`+points;
 });
 const low=series.filter(r=>r[1]<10).map(r=>iso(r[0]));
 const evolution=panel('Evolução diária dos candidatos','Cada linha representa um indicador de 0 a 100. Pontos vazios indicam menos de 10 agendamentos.',
  series.length?svg(width,300,'Evolução diária dos cinco indicadores',curves)+legend(names.map((v,i)=>[palette[i],v]))+
  take('A considera apenas chegadas comparáveis. B inclui todos os agendamentos. '+(low.length?'Interprete com cautela os dias com pouca amostra ('+low.join(', ')+').':'Todos os dias exibidos têm pelo menos 10 agendamentos.'))+
  '<details><summary>Como calcular os indicadores</summary><p>A e B dividem as viagens no prazo pelas chegadas comparáveis e pelo total agendado, respectivamente. C dá 100 pontos até 15 min de desvio, cai linearmente até zero aos 60 min e atribui zero às viagens sem chegada. E mede a parcela das indicações sem atraso entre as classificadas. F mede a parcela com sobra prevista de pelo menos −10 min entre as que têm previsão.</p></details>':note('Nenhum agendamento no recorte.'));
 let peak=null;
 const cells=matrix.map((row,i)=>'<tr><td>'+ranges[i]+'</td>'+row.map(([a,b],j)=>{
  if(!b)return '<td>–</td>';
  const rate=a/b,p=Math.min(rate/.8,1),stops=[[242,247,242],[239,179,112],[169,58,58]],k=p<.5?0:1;
  const rgb=stops[k].map((v,t)=>Math.round(v+(stops[k+1][t]-v)*(2*p-k)));
  if(b>=5&&(!peak||peak.rate<rate))peak={rate,a,b,i,j};
  return `<td class="hc" style="background:rgb(${rgb});color:${rate>.55?'#fff':'#1c2b25'};opacity:${b<5?.45:1}" title="${week[j]} ${ranges[i]} · ${a} atrasos em ${b}">${f(rate*100,0)}%<small>n=${b}</small></td>`;
 }).join('')+'</tr>').join('');
 baseSheet('Atrasos por dia e faixa',['Dia da semana','Hora da janela','Atrasos','Comparáveis','% atrasos'],matrix.flatMap((row,i)=>row.map(([a,b],j)=>[week[j],ranges[i],a,b,ratio(a,b)])));
 const heat=panel('Atrasos por dia da semana e faixa de horário','% de chegadas atrasadas (&gt;15 min) na janela agendada.',
  '<div class="tablewrap"><table class="heat dispatch-grid"><thead><tr><th>Faixa</th>'+week.map(w=>'<th>'+w+'</th>').join('')+'</tr></thead><tbody>'+cells+'</tbody></table></div>'+
  '<div class="dispatch-scale">0% <i></i> 80%+ · Células mais claras têm menos de 5 viagens.</div>'+
  take(peak?'Maior taxa entre faixas com pelo menos 5 viagens · '+week[peak.j]+' '+ranges[peak.i]+' com '+f(peak.rate*100)+'% ('+peak.a+' de '+peak.b+').':'Nenhuma faixa com pelo menos 5 viagens no recorte.'));
 return evolution+'<div class="cycle-periods paired dispatch-pair">'+histogram+heat+'</div>';
}
function scheduleReport(dailyOnly=false){
 const {filters:scheduleFilters,table:scheduleTableFilters}=scheduleViews[dailyOnly?'agendamentoDia':'agendamento'];
 const upload=panel('Importar agendamento','Selecione um XLSX com a aba Detalhe. O histórico fica neste navegador e reimportações atualizam a mesma janela, grua e frota.',
  '<input type="file" accept=".xlsx,.xlsm" data-schedule-file aria-label="Planilha de agendamento"><p id="schedule-status" class="note" role="status">'+text(scheduleFeedback)+'</p>').replace('class="panel"','class="panel report-private"');
 const header=heading(dailyOnly?'Agendamento Diário':'Agendamento','Aderência à janela de chegada no campo','');
 if(!scheduleRows.length)return header+upload;
 const diff=(actual,planned)=>actual&&planned?(Date.parse(actual+'Z')-Date.parse(planned+'Z'))/60000:null;
 const tolerance=15, critical=60;
 const order=['No prazo','Antecipada','Antecipação crítica','Atrasada','Atraso crítico','Sem dados'];
 const colors=['#158259','#cf9d28','#a76a17','#c36a55','#a93a3a','#7a899b'];
 const isLate=status=>status==='Atrasada'||status==='Atraso crítico';
 const isEarly=status=>status==='Antecipada'||status==='Antecipação crítica';
 const classify=(fromStart,fromEnd=fromStart,limit=tolerance)=>fromStart===null||fromEnd===null?'Sem dados':
  fromEnd>critical?'Atraso crítico':fromStart<-critical?'Antecipação crítica':
  fromEnd>limit?'Atrasada':fromStart<-limit?'Antecipada':'No prazo';
 const data=scheduleRows.map(r=>{
  const delta=diff(r[16],r[2]), late=diff(r[16],r[21]??r[2]), departure=diff(r[15],r[9]);
  const status=classify(delta,late);
  return {r,delta,late,departure,status,departureStatus:classify(departure,departure,10)};
 });
 const opts=values=>[['','Todos'],...[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR',{numeric:true})).map(v=>[v,v])];
 const dateInput=(key,label)=>`<label>${label}<input type="date" data-change="agenda-${key}" value="${text(scheduleFilters[key])}"></label>`;
 const availableDays=[...new Set(scheduleRows.map(r=>r[0]))].sort();
 const selectedDay=availableDays.includes(scheduleFilters.day)?scheduleFilters.day:availableDays.at(-1);
 const dateControls=dailyOnly?select('agenda-day','Dia',selectedDay,availableDays.map(day=>[day,dateBr(day)])):dateInput('from','De')+dateInput('to','Até');
 const agendaOptions=related(data.filter(({r})=>dailyOnly?r[0]===selectedDay:(!scheduleFilters.from||r[0]>=scheduleFilters.from)&&(!scheduleFilters.to||r[0]<=scheduleFilters.to)),scheduleFilters,{
  crane:x=>x.r[1],truck:x=>x.r[3],person:x=>x.r[4],timing:x=>x.r[5],vehicle:x=>x.r[7],load:x=>x.r[20],status:x=>x.status
 });
 const controls='<div class="filters">'+dateControls+
  [[1,'Grua','crane'],[3,'Prefixo','truck'],[4,'Indicado por','person'],[5,'Momento da indicação','timing'],[7,'Situação do veículo','vehicle'],[20,'Resultado da carga','load']].map(([i,label,key])=>
   select('agenda-'+key,label,scheduleFilters[key]??'',opts(agendaOptions[key]))).join('')+
  select('agenda-status','Chegada',scheduleFilters.status??'',opts(agendaOptions.status))+'</div>';
 const scoped=data.filter(({r,status})=>(dailyOnly?r[0]===selectedDay:(!scheduleFilters.from||r[0]>=scheduleFilters.from)&&(!scheduleFilters.to||r[0]<=scheduleFilters.to))&&
  (!scheduleFilters.status||status===scheduleFilters.status)&&[[1,'crane'],[3,'truck'],[4,'person'],[5,'timing'],[7,'vehicle'],[20,'load']]
   .every(([i,k])=>!scheduleFilters[k]||r[i]===scheduleFilters[k]));
 const arrivals=scoped.filter(x=>x.late!==null), ontime=arrivals.filter(x=>x.status==='No prazo'), early=arrivals.filter(x=>isEarly(x.status));
 const late=arrivals.filter(x=>isLate(x.status)), departures=scoped.filter(x=>x.departure!==null), leftLate=departures.filter(x=>isLate(x.departureStatus));
 const tally=(items,key='status')=>order.map(status=>items.filter(item=>item[key]===status).length);
 const [,,earlyCritical,,lateCritical]=tally(scoped), out=tally(scoped,'departureStatus');
 const loadKey=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const notLoaded=scoped.filter(({r})=>/nao carregou/.test(loadKey(r[20])));
 const missingRecord=scoped.filter(({r})=>!r[20]||/nao registrad|sem veiculo/.test(loadKey(r[20])));
 const loaded=scoped.filter(({r})=>loadKey(r[20])==='na grua indicada');
 const by=(rows,k)=>[...group(rows,k)].filter(([name])=>name).map(([name,list])=>[name,list.length,mean(list.map(x=>x.late)),list.filter(x=>x.status==='Atraso crítico').length])
  .sort(([a,an,am],[b,bn,bm])=>bn-an||bm-am||a.localeCompare(b,'pt-BR'));
 const prefixes=by(late,x=>x.r[3]), hours=by(late,x=>x.r[2].slice(11,13)+'h');
 const pct=(n,d)=>d?f(n/d*100)+'%':'—';
 const shortCount=(n,label)=>f(n,0)+' '+label;
 const summary='<div class="schedule-summary">'+kpis([
  ['Nº de agendamentos',f(scoped.length,0),shortCount(scoped.length-arrivals.length,'sem chegada')],
  ['Aderência à chegada',pct(ontime.length,arrivals.length),shortCount(ontime.length,'no prazo')],
  ['Aderência + desvio moderado',pct(arrivals.length-lateCritical-earlyCritical,arrivals.length),shortCount(early.length-earlyCritical,'antecipadas • ')+shortCount(late.length-lateCritical,'atrasadas')],
  ['Desvios críticos',pct(lateCritical+earlyCritical,arrivals.length),shortCount(earlyCritical,'antecipações • ')+shortCount(lateCritical,'atrasos')],
  ['Chegadas atrasadas',f(late.length,0),shortCount(late.length-lateCritical,'atrasos • ')+shortCount(lateCritical,'atrasos críticos')+' • Média '+min(mean(late.map(x=>x.late)))],
  ['Saídas atrasadas',f(leftLate.length,0),shortCount(out[3],'atrasos • ')+shortCount(out[4],'críticos • ')+shortCount(out[0],'no prazo • ')+
    shortCount(out[1],'antecipadas • ')+shortCount(out[2],'antecipações críticas • ')+shortCount(out[5],'sem dados')+' • Média '+min(mean(leftLate.map(x=>x.departure)))],
  ['Cargas sem registro',f(missingRecord.length,0),shortCount(loaded.length,'na grua • ')+shortCount(notLoaded.length,'não carregaram')]
 ])+'</div>';
 const periods=key=>[...group(scoped,key)].sort(([a],[b])=>a.localeCompare(b)).map(([date,list])=>[date,tally(list)]);
 const days=periods(x=>x.r[0]), months=periods(x=>x.r[0].slice(0,7));
 const daily=days.map(([day,counts])=>{
  const all=counts.reduce((a,b)=>a+b,0);
  return [dateBr(day),f(all,0),...counts.map(v=>f(v,0)),pct(counts[0],all-counts[5])];
 });
 const ranked=(title,buckets,month)=>panel(title,'',labeledBars(buckets.map(([day,count])=>
  [month?monthShort(day)+'/'+day.slice(2,4):iso(day),count]),colors,order,null,{cell:dailyOnly?220:84}));
 const arrivalPlots=dailyOnly?'<div class="cycle-periods schedule-day-pair">'+ranked('Chegadas por dia',days,false)+schedulingProblems(scoped,order,colors)+'</div>':'<div class="cycle-periods">'+ranked('Chegadas por mês',months,true)+ranked('Chegadas por dia',days,false)+'</div>';
 const rank=(title,key,list)=>panel(title,'',table([key,'Atrasos','Críticos','Atraso médio'],list.slice(0,5).map(([label,count,avg,criticalCount])=>[text(label),f(count,0),f(criticalCount,0),min(avg)])));
 const indications=[...group(scoped,x=>x.r[5]??'Sem informação')].sort((a,b)=>b[1].length-a[1].length);
 const indicationColors=['#268160','#d29a31','#bb5a42','#526d8c','#8668a1','#778281'];
 let arc=0;
 const indicationLabels=[];
 const slices=indications.map(([,list],i)=>{
  const start=arc;
  arc+=100*list.length/scoped.length;
  const angle=(start+arc)*Math.PI/100;
  const radius=arc-start<5?45:33;
  indicationLabels.push(`<span class="pie-data-label" style="left:${50+radius*Math.sin(angle)}%;top:${50-radius*Math.cos(angle)}%" title="${text(pct(list.length,scoped.length))}">${f(list.length,0)}</span>`);
  return indicationColors[i%indicationColors.length]+' '+start+'% '+arc+'%';
 });
 const indicationPie=panel('Momento da indicação','',indications.length?
  '<div class="integration-pie"><div role="img" aria-label="Distribuição por momento da indicação" style="position:relative;background:conic-gradient('+slices.join(',')+')">'+indicationLabels.join('')+'</div>'+
  table(['Momento','Qtd.','%'],indications.map(([label,list],i)=>['<span style="color:'+indicationColors[i%indicationColors.length]+'">●</span> '+text(label),f(list.length,0),pct(list.length,scoped.length)]))+'</div>':
  note('Nenhuma indicação no recorte.'));
 const timing=kpis([['Antecedência média',min(mean(series(scoped.map(x=>x.r),6)))],['Espera média para carregar',min(mean(series(scoped.map(x=>x.r),18)))],
  ['Sobra prevista média',min(mean(series(scoped.map(x=>x.r),11)))],['Escolhas em 1º no ranking',f(scoped.filter(x=>/^1\s*(º|°|o|de|\/|$)/i.test(x.r[8]??'')).length,0)]]);
 const time=v=>v?iso(v.slice(0,10))+' '+v.slice(11,16):'—';
 const earlyTrips=early.slice();
 const topLate=late.slice().sort((a,b)=>b.late-a.late).slice(0,5);
 const topEarly=earlyTrips.sort((a,b)=>a.delta-b.delta).slice(0,5);
 const topDepartures=leftLate.slice().sort((a,b)=>b.departure-a.departure).slice(0,5);
 const scale=Math.max(1,...topLate.map(x=>x.late),...topEarly.map(x=>-x.delta));
 const deviation=(v)=>v>0?'+'+hstr(v):v<0?'−'+hstr(-v):hstr(0);
 const topPanel=(title,items,kind)=>panel(title,'',table(['Prefixo','Agendado','Realizado','Delta','Minutos','Faixa'],items.map(x=>{
  const departure=kind==='departure', isLate=kind!=='early';
  const planned=departure?x.r[9]:isLate?(x.r[21]??x.r[2]):x.r[2], delta=departure?x.departure:isLate?x.late:x.delta;
  const max=departure?Math.max(1,...items.map(r=>r.departure)):scale;
  const bar=`<div class="schedule-minute"><i style="width:${100*Math.abs(delta)/max}%;background:${isLate?'#b9513b':'#218465'}"></i><b>${f(Math.abs(delta))}</b></div>`;
  return [text(x.r[3]??'Sem prefixo'),time(planned),time(x.r[departure?15:16]),deviation(delta),bar,departure?x.departureStatus:x.status];
 }),'schedule-top'));
 const topCharts='<div class="cycle-periods paired">'+topPanel('Top 5 atrasos',topLate,'late')+topPanel('Top 5 chegadas antecipadas',topEarly,'early')+'</div>';
 const tableStatus=x=>({'Sem dados':'missing','Atrasada':'late','Atraso crítico':'late-critical','Antecipada':'early','Antecipação crítica':'early-critical','No prazo':'ontime'})[x.status];
 const tableDims=[[1,'Grua','crane'],[3,'Prefixo','prefix'],[20,'Resultado da carga','load']];
 const optionsArrival=[['late','Atrasadas'],['late-critical','Atraso crítico'],['early','Antecipadas'],['early-critical','Antecipação crítica'],['ontime','No prazo'],['missing','Sem registro de chegada']];
 const selectedStatuses=scheduleTableFilters.status??[];
 const multiArrival=`<details class="schedule-multi" ${scheduleTableFilters.open?'open':''}><summary>Chegada · ${selectedStatuses.length?f(selectedStatuses.length,0)+' selecionadas':'Todas'}</summary>
  <div>${optionsArrival.map(([value,label])=>`<label><input type="checkbox" data-change="agenda-table-status" value="${value}" ${selectedStatuses.includes(value)?'checked':''}> ${label}</label>`).join('')}
  <button type="button" data-schedule-clear-status>Limpar seleção</button></div></details>`;
 const tableOptions=related(scoped.filter(x=>(!selectedStatuses.length||selectedStatuses.includes(tableStatus(x)))&&(!scheduleTableFilters.source||(scheduleTableFilters.source==='present')===Number.isFinite(x.r[19]))),scheduleTableFilters,Object.fromEntries(tableDims.map(([i,,key])=>[key,x=>x.r[i]])));
 const tableControls='<div class="filters">'+multiArrival+
  tableDims.map(([i,label,key])=>select('agenda-table-'+key,label,scheduleTableFilters[key]??'',
   opts(tableOptions[key]))).join('')+
  select('agenda-table-source','Desvio na fonte',scheduleTableFilters.source??'',[['','Todos'],['present','Com desvio'],['missing','Sem desvio informado']])+'</div>';
 const sourceDeviation=x=>x.r[19]??-Infinity;
 const sourceOrder=(a,b)=>sourceDeviation(b)-sourceDeviation(a)||b.r[0].localeCompare(a.r[0])||
  (a.r[2]??'').localeCompare(b.r[2]??'');
 const tableScope=scoped.filter(x=>(!selectedStatuses.length||selectedStatuses.includes(tableStatus(x)))&&
  (!scheduleTableFilters.source||(scheduleTableFilters.source==='present')===Number.isFinite(x.r[19]))&&
  tableDims.every(([i,,key])=>!scheduleTableFilters[key]||x.r[i]===scheduleTableFilters[key]));
 if(baseAudit){
  baseParams({...scheduleFilters,'Dia selecionado':dailyOnly?selectedDay:null,'Tolerância chegada min':tolerance,'Tolerância saída min':10,'Crítico acima de min':critical,
   ...Object.fromEntries(Object.entries(scheduleTableFilters).filter(([key])=>key!=='open').map(([key,value])=>['Tabela · '+key,value]))});
  const inTable=new Set(tableScope), missing=new Set(missingRecord), loadedAt=new Set(loaded), noLoad=new Set(notLoaded);
  baseSheet('Agendamentos consolidados',[...columnsOf.schedule,'Desvio início janela min','Desvio fim janela min','Desvio saída min','Status chegada','Status saída','Na tabela filtrada','Sem registro carga','Carregou na grua','Não carregou'],
   scoped.map(x=>[...x.r,...Array(Math.max(0,23-x.r.length)).fill(null),x.delta,x.late,x.departure,x.status,x.departureStatus,inTable.has(x),missing.has(x),loadedAt.has(x),noLoad.has(x)]));
 }
 const [rows,pager]=pageRows(tableScope.sort(sourceOrder),25);
 const compactTime=(value,day)=>value?(value.slice(0,10)===day?'':iso(value.slice(0,10))+' ')+value.slice(11,16):'—';
 const compactMin=v=>f(v);
 const labels=['Dia','Grua','Jan.','Pref.','Mom.','Ante.','Sit.','S. Prev.','C. Prev.','Sobra','S. Real','Δ S.','C. Real','Δ Jan.','Cheg.','Fim','Esp.','Δ Fonte','Carga'];
 const fullLabels=['Dia','Grua','Janela','Prefixo','Momento da indicação','Antecedência (min)','Situação do veículo','Saída prevista','Chegada prevista','Sobra prevista (min)','Saída real','Desvio da saída (min)','Chegada real','Desvio da janela (min)','Classificação da chegada','Fim da carga','Espera (min)','Desvio na fonte (min)','Resultado da carga'];
 const headings=labels.map((label,i)=>'<abbr title="'+text(fullLabels[i])+'">'+text(label)+'</abbr>');
 const fields=({r,delta,departure,status})=>{
  const at=i=>compactTime(r[i],r[0]);
  return [iso(r[0]),r[1],at(2)+(r[21]?'–'+at(21):''),r[3],r[5],compactMin(r[6]),r[7],at(9),at(10),compactMin(r[11]),
    at(15),compactMin(departure),at(16),compactMin(delta),status,at(17),compactMin(r[18]),compactMin(r[19]),r[20]??'Sem registro'];
 };
 const prepared=list=>list.map(x=>fields(x).map((value,i)=>`<span class="schedule-cell" data-label="${text(fullLabels[i])}" title="${text(value)}">${text(value)}</span>`));
 const tables=table(headings,prepared(rows),'schedule-results',i=>'arrival-'+tableStatus(rows[i]));
 const missingRows=missingRecord.slice().sort(sourceOrder);
 const missingTable=table(headings,prepared(missingRows),'schedule-results',i=>'arrival-'+tableStatus(missingRows[i]));
 const colorLegend=dailyOnly?'<div class="schedule-table-legend" aria-label="Legenda das cores da tabela">'+
  [['ontime','No prazo'],['early','Antecipada'],['early-critical','Antecipação crítica'],['late','Atrasada'],['late-critical','Atraso crítico'],['missing','Sem dados']]
   .map(([kind,label])=>'<span class="arrival-'+kind+'">'+label+'</span>').join('')+'</div>':'';
 const abbreviationLegend=dailyOnly?'<p class="note schedule-abbrev"><strong>Abreviações de Agendamentos e realização</strong> '+labels.map((label,i)=>
  label===fullLabels[i]?'':text(label)+' = '+text(fullLabels[i])).filter(Boolean).join(' · ')+'</p>':'';
 return header+controls+summary+note('No prazo inclui chegadas de 15 min antes do início até 15 min após o fim da janela. Na saída, a tolerância é de 10 min. Acima de 60 min, o desvio é crítico. A aderência considera as chegadas com horário real e janela comparável.')+
  arrivalPlots+(dailyOnly?'':schedulingProblems(scoped,order,colors))+scheduleInsights(scoped,dailyOnly,order,colors)+topCharts+'<div class="cycle-periods paired">'+rank('Atrasos por prefixo','Prefixo',prefixes)+rank('Atrasos por horário agendado','Horário da janela',hours)+
  indicationPie+topPanel('Top 5 saídas atrasadas',topDepartures,'departure')+'</div>'+
  panel('Aderência por dia','',table(['Dia','Agendamentos',...order,'Aderência'],daily))+timing+
  panel('Agendamentos e realização','Desvio negativo indica chegada ou saída antecipada. Sobra prevista negativa indica margem de tempo informada na fonte.',tableControls+tables+pager+colorLegend)+panel('Cargas sem registro (Não foi possível registrar o carregamento)','',missingTable)+abbreviationLegend+upload;
}

const syncKinds=['klaze-integracao','max-integracao'];
const adherenceRoutes=['aderencia','aderenciaDia','qualidade'];
let adherenceCode='',adherenceRevision=0,adherenceFeedback='',adherenceBusy=false,adherenceCatalog=[],adherenceAutoload=false;
try{adherenceCode=localStorage.getItem('torre.aderencia.codigo.v1'+privateSuffix)??'';}catch{}
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
async function adherenceKeys(code){
 if(!/^[a-f0-9]{64}$/i.test(code))throw Error('Cole o código de 64 caracteres da sincronização.');
 const bytes=Uint8Array.from(code.match(/../g),byte=>parseInt(byte,16)), enc=new TextEncoder();
 const seed=await crypto.subtle.importKey('raw',bytes,'HKDF',false,['deriveBits','deriveKey']);
 const params=info=>({name:'HKDF',hash:'SHA-256',salt:enc.encode('torre-aderencia-v1'),info:enc.encode(info)});
 const credential=hex(new Uint8Array(await crypto.subtle.deriveBits(params('acesso'),seed,256)));
 const path='/api/data/aderencia/'+hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(credential))));
 const key=await crypto.subtle.deriveKey(params('conteudo'),seed,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 return {path,key,headers:{Authorization:'Bearer '+credential}};
}
function validAdherenceEntry(source){
 return source&&syncKinds.includes(source.kind)&&typeof source.id==='string'&&Array.isArray(source.rows);
}
async function readSyncedAdherence(code){
 const {path,key,headers}=await adherenceKeys(code);
 const response=await fetch(path,{headers,cache:'no-store'});
 if(!response.ok)throw Error((await response.json()).error);
 const bytes=new Uint8Array(await response.arrayBuffer()), revision=Number(response.headers.get('X-Revision'));
 const decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12));
 const contents=await new Response(new Blob([decoded]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
 const sources=Array.isArray(contents.files)?contents.files:syncKinds.map(kind=>contents[kind]).filter(Boolean);
 if(!sources.every(validAdherenceEntry))throw Error('O catálogo de Aderência tem bases ilegíveis.');
 return {sources,revision};
}
async function saveSyncedAdherence(code,sources){
 const {path,key,headers}=await adherenceKeys(code);
 const zip=await new Response(new Blob([JSON.stringify({files:sources})]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
 const nonce=crypto.getRandomValues(new Uint8Array(12));
 const payload=await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce},key,zip);
 const response=await fetch(path,{method:'PUT',headers:{...headers,'Content-Type':'application/octet-stream','If-Match':String(adherenceRevision)},body:new Blob([nonce,payload])});
 const result=await response.json();
 if(!response.ok)throw Error(result.error);
 adherenceRevision=result.revision;
 adherenceCatalog=sources;
}
function rememberAdherenceCode(code){
 adherenceCode=code;
 adherenceAutoload=true;
 try{localStorage.setItem('torre.aderencia.codigo.v1'+privateSuffix,code);}catch{}
}
async function openAdherenceCatalog(code){
 const {sources,revision}=await readSyncedAdherence(code);
 adherenceCatalog=sources;
 adherenceRevision=revision;
 rememberAdherenceCode(code);
}
async function manageAdherence(action,value){
 if(adherenceBusy)return;
 adherenceBusy=true;
 const status=main.querySelector('#adherence-status');
 if(status)status.textContent='Atualizando catálogo de Aderência…';
 for(const control of main.querySelectorAll('[data-adherence-file], [data-adherence-action]'))control.disabled=true;
 try{
  if(action==='open'){
   const code=(value??main.querySelector('#adherence-code')?.value??adherenceCode).trim();
   await openAdherenceCatalog(code);
   adherenceFeedback='Catálogo aberto.';
  }else{
   if(adherenceCode)await openAdherenceCatalog(adherenceCode);
   const code=adherenceCode||hex(crypto.getRandomValues(new Uint8Array(32)));
   if(action==='import'){
    const added=[], failed=[], working=adherenceCatalog.slice();
    let duplicates=0;
    for(const [kind,file] of value){
     try{
      const source=await Fonte.spreadsheet(kind,file);
      const index=working.findIndex(s=>s.id===source.id&&s.kind===kind);
      const previous=index>=0?working[index]:null;
      const enriched=previous&&source.rows[0]?.length>previous.rows[0]?.length;
      if(previous&&!previous.archived&&!enriched){duplicates++;continue;}
      if(previous)working[index]={...(enriched?source:previous),archived:false};
      else working.push(source);
      added.push(source.name);
     }catch(e){failed.push(file.name+': '+e.message);}
    }
    if(added.length){
     await saveSyncedAdherence(code,working);
     rememberAdherenceCode(code);
    }
    adherenceFeedback=[added.length?f(added.length,0)+' arquivo(s) importado(s).':'',
     duplicates?f(duplicates,0)+' duplicado(s) agrupado(s).':'',...failed].filter(Boolean).join(' ');
   }else{
    const source=adherenceCatalog.find(s=>s.kind+':'+s.id===value);
    if(!source)throw Error('Base indisponível.');
    await saveSyncedAdherence(code,adherenceCatalog.map(s=>s===source?{...s,archived:action==='archive'}:s));
    adherenceFeedback=action==='archive'?'Base excluída da análise.':'Base restaurada.';
   }
  }
 }catch(error){adherenceFeedback=error.message;}
 finally{adherenceBusy=false;if(nav()==='tempo'&&[...adherenceRoutes,'importacao'].includes(tempoRoute()))render();}
}
function importHub(){
 const bases=Repositorio.sources.filter(s=>s.kind==='tempo');
 const count=xs=>xs.reduce((n,s)=>n+(s.count??s.rows.length),0);
 const summary=xs=>{
  const start=xs.map(x=>x.start).filter(Boolean).sort()[0],end=xs.map(x=>x.end).filter(Boolean).sort().at(-1);
  const latest=xs.map(x=>new Date(x.imported).getTime()).filter(Number.isFinite).sort((a,b)=>b-a)[0];
  return '<div class="source-info">'+[['Arquivos ativos',xs.length],['Linhas lidas',f(count(xs),0)],['Período',start&&end?dateBr(start)+' – '+dateBr(end):'—'],['Última importação',latest?new Date(latest).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}):'—']].map(([label,v])=>'<div>'+label+'<strong>'+v+'</strong></div>').join('')+'</div>';
 };
 const box=(key,tag,desc,items,body)=>`<article class="source-box ${key}"><div class="source-label"><strong>${tag}</strong><span>${items.length?'Com dados':'Sem dados'}</span></div><p>${desc}</p>${summary(items)}${body}</article>`;
 const logBox=(kind,tag,title,desc)=>{
  const all=adherenceCatalog.filter(s=>s.kind===kind),active=all.filter(s=>!s.archived);
  const fold=(items,label)=>'<details class="file-fold"><summary>'+label+' <b>'+items.length+'</b></summary>'+table(['Arquivo','Período','Linhas','Ação'],items.map(s=>[
   text(s.name),s.start&&s.end?dateBr(s.start)+' a '+dateBr(s.end):'—',f(s.count??s.rows.length,0),
   `<button type="button" data-adherence-action="${s.archived?'restore':'archive'}" data-adherence-id="${text(s.kind+':'+s.id)}" ${adherenceBusy?'disabled':''}>${s.archived?'Restaurar':'Excluir'}</button>`
  ]))+'</details>';
  const max=kind==='max-integracao';
  return box(max?'source-max':'source-legacy',tag,desc,active,
   panel(title,max?'CSV, XLSX ou XLSM · Integração e Integração Diário':'XLSX ou XLSM · Integração no formato anterior',
    `<div class="upload"><label>Selecionar ${max?'logs MAXTRACK':'arquivos Klaze'}<input type="file" multiple data-adherence-file="${kind}" accept="${max?'.csv,':''}.xlsx,.xlsm" ${adherenceBusy?'disabled':''}></label></div>`)+
   fold(active,max?'Logs importados':'Bases importadas')+fold(all.filter(s=>s.archived),'Bases excluídas')+
   (max?`<p class="note" role="status" id="adherence-status">${text(adherenceFeedback)}</p><details class="file-fold"><summary>Conectar coleção de logs</summary><div class="filters"><label>Código da coleção<input type="password" id="adherence-code" value="${text(adherenceCode)}" autocomplete="off"></label><button type="button" data-adherence-action="open" ${adherenceBusy?'disabled':''}>Conectar coleção</button></div></details>`:''));
 };
 return '<div class="report-private import-hub">'+heading('Importação de dados brutos','Tempo de Ciclo · Arquivos e cobertura por fonte','')+
 '<div class="source-grid">'+box('source-main','01 · Tempo de Ciclo PBI Klaze + Maxtrack','Viagens, tempos de T1 a T4 e destinos. Alimenta os painéis de ciclo, carregamento, descarga e integração.',bases,Gerencia.html('tempo'))+
 logBox('max-integracao','02 · Maxtrack','Log de integração MAXTRACK','Registros de envio e falhas de integração vinculados pelo ID Klaze.')+
 box('source-legacy','05 · Status Carregamento','Máquina, Início, Fim e Operando definem as bordas da agenda. Status e Duração alimentam as horas por grupo.',Repositorio.sources.filter(s=>s.kind==='status-carga'),Gerencia.html('status-carga'))+
 (!wideTempo()||adherenceCatalog.some(s=>s.kind==='klaze-integracao')?'<details class="legacy-fold"><summary>Klaze · Formato anterior</summary>'+logBox('klaze-integracao','03 · Klaze','Viagens Klaze',wideTempo()?'A base de ciclo atual já fornece estas viagens. Arquivos antigos ficam disponíveis para consulta.':'Use apenas quando o arquivo de ciclo não incluir os IDs Klaze.')+'</details>':'')+'</div></div>';
}
function adherenceUnsent(rows){
 const title=wideTempo()?'Não integradas sem log':'Não enviado para MAX';
 if(!rows.length)return panel(title,'',note('Nenhuma viagem pendente sem log.'));
 const byTalhao=[...group(rows,r=>r[2]||'Talhão não informado')].map(([talhao,list])=>[
  talhao,list.length,list.filter(TempoCiclo.unsentYard).length
 ]).sort(([a,n],[b,m])=>m-n||a.localeCompare(b,'pt-BR'));
 return panel(title,f(rows.length,0)+' viagens sem registro no log, agrupadas por talhão.',
  table(['Talhão','Não enviadas','Não enviadas - Pátio','Total','% dos não enviados'],
   byTalhao.map(([talhao,all,yard])=>[text(talhao),f(all-yard,0),f(yard,0),f(all,0),f(100*all/rows.length)+'%'])));
}
const integrationSlotLabel=hour=>hour==='sem hora'?'Sem horário':hour+'h–'+String(Number(hour)+6).padStart(2,'0')+'h';
function stageCoverageChart(items,periodLabel){
 const left=40, cell=136, width=left+cell*items.length, top=22, base=166;
 const y=ratio=>base-(base-top)*ratio;
 const labels=TempoCiclo.steps.map(step=>'T'+step);
 const percent=ratio=>f(100*ratio)+'%';
 const grid=[0,.25,.5,.75,1].map(ratio=>
  `<line x1="${left}" x2="${width}" y1="${y(ratio)}" y2="${y(ratio)}" stroke="#dce6e1"/><text x="${left-17}" y="${y(ratio)+3}">${f(100*ratio,0)}%</text>`).join('');
 const groups=items.map(({period,total,coverage},i)=>{
  const x=left+cell*(i+.5), label=periodLabel(period);
  const bars=coverage.map((n,j)=>{
   const xpos=x+(j-1.5)*32, ypos=y(n/total), rate=percent(n/total);
   const title=label+' · '+labels[j]+' · '+f(n,0)+' de '+f(total,0)+' viagens integradas · '+rate;
   return `<g tabindex="0" aria-label="${text(title)}"><title>${text(title)}</title><rect x="${xpos-10}" y="${ypos}" width="20" height="${base-ypos}" fill="${stageColors[j]}"/>
    <text x="${xpos}" y="${ypos-5}">${rate}</text></g>`;
  }).join('');
  return bars+`<text x="${x}" y="${base+17}">${text(label)}</text>`;
 }).join('');
 return '<div class="plot-scroll"><svg role="img" aria-label="Percentual de viagens integradas com cada etapa registrada" width="'+width+'" height="192" viewBox="0 0 '+width+
  ' 192" style="display:block;font:9px system-ui;text-anchor:middle;fill:#294f3e">'+grid+groups+'</svg></div>'+
  legend(labels.map((label,i)=>[stageColors[i],label]));
}
function cycleAdherence(report){
 const title='Completude das viagens integradas';
 const description='Presença das etapas por ID Klaze antes dos filtros de tempo. Uma viagem completa tem T1, T2, T3 e T4.';
 const rows=currentTempoRows();
 if(!rows.length)return panel(title,description,note('Importe a base de Tempo de Ciclo da MAX para calcular a completude.'));
 if(!report.integrated.length)return panel(title,description,note('Nenhuma viagem integrada no recorte.'));
 const coverage=TempoCiclo.cycleCoverage(report.integrated,rows);
 if(baseAudit){
  baseSheet('Completude por ID',['Dia de referência','ID normalizado','T1','T2','T3','T4','Completo'],report.integrated.map(([day,id])=>{
   const steps=coverage.byId.get(id);
   return [day,id,...TempoCiclo.steps.map(step=>steps.has(step)),steps.size===4];
  }));
  baseSheet('MAX etapas para completude',columnsOf.tempo,rows.filter(r=>coverage.byId.has(TempoCiclo.integrationId(r[1]))));
  for(const [title,sets] of [['Completude exata por mês',coverage.monthly],['Completude exata por dia',coverage.daily]])
   baseSheet(title,['Período','Integradas','Completas','T1','T2','T3','T4','Proporção completa'],sets.map(r=>[r.period,r.total,r.complete,...r.coverage,r.complete/r.total]));
 }
 const monthLabel=month=>monthShort(month)+'/'+month.slice(2,4);
 const full=coverage.monthly.reduce((total,r)=>total+r.complete,0), integrated=report.integrated.length;
 const completeness=(title,items,label)=>panel(title,'Percentual de viagens completas sobre as integradas.',
  labeledBars(items.map(r=>[label(r.period),[r.complete,r.total-r.complete]]),
   ['#18805d','#75869b'],['Viagens completas','Viagens sem todas as etapas'],items.map(r=>r.complete/r.total)));
 const stages=(title,items,label)=>panel(title,'Percentual de viagens integradas com cada etapa registrada.',stageCoverageChart(items,label));
 const pair=(left,right)=>'<div class="cycle-periods paired">'+left+right+'</div>';
 return panel(title,description,kpis([['Viagens integradas',f(integrated,0)],['Viagens completas',f(full,0)],['Completude no recorte',f(100*full/integrated)+'%']]))+
  pair(completeness('Completude acumulada no mês',coverage.monthly,monthLabel),completeness('Completude por dia',coverage.daily,iso))+
  pair(stages('Cobertura de T1–T4 por mês',coverage.monthly,monthLabel),stages('Cobertura de T1–T4 por dia',coverage.daily,iso));
}
function adherenceReport(dailyOnly=false){
 const quality=tempoRoute()==='qualidade';
 const tabs='<nav class="integration-tabs" aria-label="Visões de integração">'+adherenceRoutes.map((route,i)=>
  '<a href="#tempo/'+route+'"'+(tempoRoute()===route?' aria-current="page"':'')+'>'+['Mensal','Diário','Qualidade'][i]+'</a>').join('')+'</nav>';
 const header=heading('Integração',quality?'Qualidade · Presença de T1 a T4 nas viagens integradas':'Klaze × Maxtrack · '+(dailyOnly?'Diário':'Mensal'),'').replace('</header>',tabs+'</header>');
 const active=adherenceCatalog.filter(s=>!s.archived);
 const sources=kind=>active.filter(s=>s.kind===kind);
 const wide=wideTempo();
 const klaze=wide?[{rows:datedTempo().map(r=>[r[0],r[1],r[9],r[6]||r[5],TempoCiclo.craneFor(r),null,null,r[7],dateModel==='loading'?TempoCiclo.loadingStart(r):dateModel==='end'?r[30]:r[3],...TempoCiclo.classify(r,mapping),r[2],r[36],r[4]])}]:sources('klaze-integracao'), max=sources('max-integracao');
 const ready=wide||max.length;
 const maxRows=max.flatMap(s=>s.rows);
 const ids=new Map();
 const idKey=TempoCiclo.integrationId;
 for(const [,id,,,talhao,prefixo] of maxRows){
  const key=idKey(id), prior=ids.get(key)??[];
  ids.set(key,[talhao??prior[0],prefixo??prior[1]]);
 }
 const rows=klaze.flatMap(s=>s.rows).map(([date,id,talhao,prefixo,grua,...details])=>{
  const [maxTalhao,maxPrefixo]=ids.get(idKey(id))??[];
  return [date,id,talhao??maxTalhao,prefixo??maxPrefixo,grua,...details];
 });
 const defs=[[2,'Talhão','talhao'],[3,'Prefixo','prefixo'],[4,'Grua Carregada','grua']];
 if(wide)defs.push([10,'Modal','modal'],[9,'Tipo','tipo']);
 const choices=related(rows.filter(r=>(!adherenceFilters.inicio||r[0]>=adherenceFilters.inicio)&&(!adherenceFilters.fim||r[0]<=adherenceFilters.fim)&&(!adherenceFilters.id||idKey(r[1]).includes(idKey(adherenceFilters.id)))),adherenceFilters,Object.fromEntries(defs.map(([i,,k])=>[k,r=>r[i]])));
 const input=(key,label,type)=>`<label>${label}<input type="${type}" data-change="aderencia-${key}" value="${text(adherenceFilters[key])}"></label>`;
 const controls=(wide&&!quality&&!max.length?note(adherenceCode&&!adherenceFeedback?'Carregando log Maxtrack…':'Sem log MAX carregado. Verifique a coleção em Importação → 02 · Maxtrack. A integração é determinada pelo ID Maxtrack.'):'')+'<div class="filters">'+input('inicio','Início','date')+input('fim','Fim','date')+input('id','ID viagem','search')+
  defs.map(([i,label,key])=>{
   const options=choices[key];
   return select('aderencia-'+key,label,adherenceFilters[key]??'',[['','Todos'],...options.map(v=>[v,v])]);
  }).join('')+'<button type="button" data-adherence-clear>Limpar filtros</button></div>';
 const scoped=rows.filter(r=>(!adherenceFilters.inicio||r[0]>=adherenceFilters.inicio)&&(!adherenceFilters.fim||r[0]<=adherenceFilters.fim)&&
  (!adherenceFilters.id||idKey(r[1]).includes(idKey(adherenceFilters.id)))&&defs.every(([i,,key])=>!adherenceFilters[key]||r[i]===adherenceFilters[key]));
 const labels=wide?['Viagens integradas','Sem ID Maxtrack com log','Sem ID Maxtrack e sem log',...(dailyOnly?['Sem ID e sem log · Pátio']:[])]:['Viagens integradas','Viagens com erro','Viagens não enviadas',...(dailyOnly?['Viagens não enviadas - Pátio']:[])];
 const joined=[];
 const failures=[];
 const report=TempoCiclo.integration(scoped,maxRows,(trip,status,reason,attempt,invalid,slot)=>{
  if(status===1)failures.push([trip[1],trip[2]||attempt?.talhao,attempt?.message,reason]);
  if(!baseAudit)return;
  const [day,hour]=slot.split('T');
  joined.push([...columnsOf.klaze.map((_,i)=>trip[i]),labels[status],reason,attempt?.success,attempt?.message,attempt?.talhao,invalid,slot,
   attempt?.logMessage,Boolean(attempt?.routeError),dailyOnly?integrationSlotLabel(hour):null,...(wide?[trip[12],trip[13]]:[])]);
 },dailyOnly);
 if(baseAudit){
  baseParams({...adherenceFilters,...(dailyOnly?{'Intervalo em horas':6,'Mensagem que força erro':'rota.areaDestino','Prefixo da grua para Pátio':'MA'}:{})});
  baseSheet('Klaze cruzada com MAX',[...columnsOf.klaze.slice(0,8),operationalDate()?dateEvent():'Início da viagem','Situação integração','Motivo','responseData.success','responseData.message','Talhão log','Tipo de dado inválido','Dia e hora relatório','message','Erro de rota forçado','Faixa de hora',...(wide?['Grua Klabin','grua_programada_klaze']:[])],joined);
  const ids=new Set(joined.map(r=>idKey(r[1])));
  baseSheet('Tentativas MAX por ID',columnsOf.maxLog,maxRows.filter(r=>ids.has(idKey(r[1]))));
 }
 if(quality)return header+controls+cycleAdherence(report);
 if(operationalDate()){
  const periods=dailyOnly?report.hourly:report.daily;
  const series=periods.map(([key,counts])=>[dateBr(key.slice(0,10))+(dailyOnly?' · '+integrationSlotLabel(key.slice(11,13)):''),f(counts.reduce((a,b)=>a+b,0),0)]);
  return header+controls+kpis([['Viagens com '+dateDescription(),f(scoped.length,0)],['Integração acumulada','—'],['Não integradas','—']])+
   panel((dailyOnly?'Viagens por faixa horária · ':'Viagens por dia · ')+dateEvent(),'',table([dateEvent(),'Viagens'],series));
 }
 const zero=labels.map(()=>0);
 const total=report.daily.reduce((a,[,rows])=>a.map((v,i)=>v+rows[i]),zero);
 const all=total.reduce((a,b)=>a+b,0);
 const share=n=>all&&ready?f(100*n/all)+'%':'—';
 const cards=kpis([['Total de Viagens Klaze',f(all,0)],['Integração acumulada',share(total[0])],...(wide?[['Não integradas',f(all-total[0],0),share(all-total[0])]]:[]),
  ...labels.map((label,i)=>[label,ready?f(total[i],0):'—',share(total[i])])]);
 if(!klaze.length||!ready)return header+controls+cards+'<p class="report-private">Selecione a KLAZE e o log de integração em <a href="#tempo/importacao">Importação</a>.</p>';
 const colors=['#18805d','#c97035','#75869b',...(dailyOnly?['#775fa0']:[])];
 const add=(a,b)=>a.map((v,i)=>v+b[i]);
 const count=a=>a.reduce((x,y)=>x+y,0);
 const rate=a=>count(a)?a[0]/count(a):0;
 const months=new Map();
 const timeline=report.daily.map(([day,r])=>{
  const month=day.slice(0,7), accumulated=add(months.get(month)??zero,r);
  months.set(month,accumulated);
  return [day,r,accumulated];
 });
 const combo=(items,title,monthly)=>panel(title,'Totais por categoria e percentual de integração.',
  labeledBars(items.map(([day,counts])=>[monthly?monthShort(day)+'/'+day.slice(2,4):iso(day),counts]),colors,labels,items.map(([,counts])=>rate(counts))));
 const pieces=report.reasons, failed=pieces.reduce((a,[,n])=>a+n,0);
 let offset=0;
 const pieLabels=[];
 const pieColors=['#75869b','#c97035','#8871ac','#b55354','#4a889a','#aa842f','#637653'];
 const stops=pieces.map(([,n],i)=>{const start=offset;offset+=n/failed*100;
  const angle=(start+offset)*Math.PI/100;
  if(n/failed>=.045)pieLabels.push('<span class="pie-data-label" style="left:'+(50+33*Math.sin(angle))+'%;top:'+(50-33*Math.cos(angle))+'%">'+f(n,0)+'</span>');
  return pieColors[i%pieColors.length]+' '+start+'% '+offset+'%';});
 const pie=failed?'<div class="integration-pie"><div role="img" aria-label="Distribuição das causas de não integração" style="position:relative;background:conic-gradient('+stops.join(',')+')">'+pieLabels.join('')+'</div>'+
  table(['Motivo','Viagens','Participação'],pieces.map(([reason,n],i)=>['<b style="color:'+pieColors[i%pieColors.length]+'">●</b> '+text(reason),f(n,0),f(n/failed*100)+'%']))+'</div>':note('Nenhuma viagem sem integração neste recorte.');
 const invalid=report.byTalhao.slice(0,5);
 const rest=report.byTalhao.slice(5).reduce((a,[,n])=>a+n,0);
 if(rest)invalid.push(['Outros talhões',rest]);
 const invalidTalhao=panel('Dados inválidos ou obrigatórios por talhão',
  f(invalid.reduce((a,[,n])=>a+n,0),0)+' viagens no recorte.',
  invalid.length?rankBars(invalid.map(([label,m])=>({label,m})),'m',v=>f(v,0)):note('Nenhum erro dessa categoria no recorte.'));
 const reasons=panel('Motivos da não integração','O ID Maxtrack define a integração. O log detalha as falhas.',pie);
 const dayChart=combo(report.daily,'Integração por dia',false);
 const pair=(left,right)=>'<div class="cycle-periods paired">'+left+right+'</div>';
 const plots=dailyOnly
  ?pair(dayChart,reasons)+pair(adherenceUnsent(report.unsent),invalidTalhao)
  :pair(combo([...months],'Integração acumulada no mês',true),dayChart)+pair(reasons,invalidTalhao);
 const stats=r=>[f(count(r),0),...r.map(v=>f(v,0)),count(r)?f(rate(r)*100)+'%':'—'];
 const columns=['Viagens KLAZE',...labels,'Integração'];
 const breakdown=dailyOnly
  ?panel('Integração por hora','Faixas de 6 horas pelo início da viagem na KLAZE. Viagens sem horário aparecem separadamente.',
   table(['Dia','Faixa horária',...columns],report.hourly.map(([slot,r])=>{
    const [day,hour]=slot.split('T');
    return [dateBr(day),integrationSlotLabel(hour),...stats(r)];
   })))
  :panel('Integração por dia','Uma viagem por ID da KLAZE. Percentual integrado sobre o total de IDs. O acumulado reinicia a cada mês.',
   table(['Dia',...columns,'Acumulado no mês'],timeline.map(([day,r,acc])=>[dateBr(day),...stats(r),f(rate(acc)*100)+'%'])));
 const legacy=dailyOnly&&max.some(s=>s.rows[0]?.length<7)?
  note('Reimporte os logs MAX em Importação para aplicar a regra de rota.areaDestino aos arquivos salvos antes da inclusão da coluna message.'):'';
 const details=dailyOnly?'':panel('Detalhamento de dados inválidos ou obrigatórios','Mensagens da MAX agrupadas por tipo de problema.',
  table(['Motivo','Viagens'],report.invalidDetails.map(([label,count])=>[text(label),f(count,0)])));
 const linked=new Set(scoped.map(r=>idKey(r[1])).filter(id=>ids.has(id)));
 const audit=wide&&max.length?panel('Conferência do log Maxtrack',
  'dispatchId × id_klaze · '+f(linked.size,0)+' de '+f(all,0)+' IDs com log no recorte. '+f(total[1],0)+' sem ID Maxtrack e com log.',
  (linked.size?'':note('Nenhum ID em comum. Confira a cobertura dos arquivos 01 e 02 em Importação.'))+
  '<details><summary>Ver mensagens de falha por ID</summary>'+table(['ID Klaze','Talhão','responseData.message','Motivo'],failures.map(row=>row.map(v=>text(v||'—'))))+'</details>'):'';
 return header+controls+cards+legacy+plots+details+audit+breakdown;
}
function tempoImportPrompt(){
 return '<p class="report-private">Carregue o extrato de tempos em <a href="#tempo/importacao">Importação</a>.</p>';
}
function truckReport(rows,operatorFor){
 const header=heading('Por Caminhão','Horas a serviço e sem serviço registrado','');
 if(!rows.length)return header+tempoImportPrompt();
 let first='',last='';
 for(const r of rows)for(const value of wideTempo()?[r[0]]:[r[0],r[6]?.slice(0,10),r[7]?.slice(0,10)]){
  if(!value)continue;
  if(!first||value<first)first=value;
  if(value>last)last=value;
 }
 const day=truckDate&&truckDate>=first&&truckDate<=last?truckDate:last;
 const appointments=[];
 const clip=ms=>ms===null?null:new Date(ms).toISOString().slice(0,19);
 const available=TempoCiclo.truckDay(wideTempo()?rows.filter(r=>r[0]===day):rows,day,normalizeFleet,baseAudit?(r,key,start,end)=>appointments.push([
  ...columnsOf.tempo.map((_,i)=>r[i]),key,operatorFor(r[3]),clip(start),clip(end),start!==null
 ]):null).map(t=>({...t,operator:operatorFor(t.prefix)}));
 const operators=[...new Set(available.map(t=>t.operator))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 if(!operators.includes(truckOperator))truckOperator='';
 const trucks=truckOperator?available.filter(t=>t.operator===truckOperator):available;
 if(baseAudit){
  baseParams({Dia:day,Operador:truckOperator,'Minutos por dia':1440});
  baseSheet('Intervalos no recorte',[...columnsOf.tempo,'Prefixo normalizado','Operador','Início recortado','Fim recortado','Intervalo válido'],
   appointments.filter(r=>!truckOperator||r[21]===truckOperator));
  baseSheet('Resumo por caminhão',['Dia','Prefixo','Operador','Serviço min','Sem serviço min','Apontamentos inválidos'],
   trucks.map(t=>[day,t.prefix,t.operator,t.service,t.without,t.invalid]));
 }
 const withTime=trucks.filter(t=>t.service!==null);
 const worked=withTime.length?withTime.reduce((acc,t)=>acc+t.service,0):null;
 const unworked=withTime.length?withTime.reduce((acc,t)=>acc+t.without,0):null;
 const totals=kpis([
  ['Prefixos distintos',f(trucks.length,0)],
  ['Total de horas trabalhadas',hstr(worked)],
  ['Total sem serviço registrado',hstr(unworked)],
  ['Média trabalhada por caminhão',hstr(worked===null?null:worked/withTime.length),f(withTime.length,0)+' com intervalo válido']
 ]);
 const input=`<div class="filters"><label>Dia <input type="date" required data-change="truck-date" min="${first}" max="${last}" value="${day}"></label>${select('truck-operator','Operador',truckOperator,[['','Todos'],...operators.map(op=>[op,op])])}</div>`;
 const body=trucks.map(t=>[text(t.prefix),text(t.operator),hstr(t.service),hstr(t.without),f(t.invalid,0)]);
 return header+input+totals+'<section class="panel">'+table(['Prefixo','Operador','A serviço','Sem serviço registrado','Apontamentos sem intervalo válido'],body)+
  note((wideTempo()?'Apenas viagens da data de referência selecionada. ':'')+'Cada linha mostra um caminhão com registro no dia. A serviço soma os intervalos de início e fim da MAX dentro das 24h, incluindo as filas registradas. Intervalos sobrepostos contam uma vez. Sem serviço registrado é o restante do dia. O traço indica ausência de intervalo válido.')+'</section>';
}
function yardOrigin(r){
 const site=r[37]?.trim();
 return (/^[A-Z]{2,4}\d{2,4}$/i.test(site||'')?site:r[38]?.trim()||site)||'Origem não informada';
}
const carrierCode=r=>r[40]?.trim()||normalizeFleet(r[6]||r[5]).match(/^[A-Z]+/)?.[0]||'Sem identificação';
const yardDestination=r=>{
 const value=String(r[37]??'').trim();
 return /^(?:|[-—–]+|null|n[\/]?a|undefined|sem destino(?: informado)?|não informado|\(em branco\))$/i.test(value)?'Sem destino':value;
};
const missingYard=r=>yardDestination(r)==='Sem destino';
const hasT4=r=>r[29]||r[30]||Number.isFinite(r[31]);
function yardValid(r){
 const [lo,hi]=rangeFor(r[37]);
 return !missingYard(r)&&Number.isFinite(r[31])&&r[31]>=lo&&r[31]<=hi;
}
function yardNote(day,site,include,count,used,missing){
 const label=dateModels.find(([key])=>key===dateModel)[1];
 return panel('NOTA · Parâmetros e cálculos',dateBr(day)+' · '+label+' · '+text(site||'Todos os destinos')+' · '+(include?'Outliers incluídos':'Outliers excluídos'),
  `<div class="load-note">
   <p><b>Tempo de descarga.</b> Usamos o tempo decorrido do T4 no Maxtrack. Faixa de referência · ${rangeLabel(site)}. Os limites são inclusivos. O card conta uma vez cada viagem fora da faixa ou sem destino. Ao excluir outliers, as viagens sem destino também saem das chegadas.</p>
   <p><b>Base do dia.</b> ${used} viagens na média · ${count} outliers ${include?'incluídos':'excluídos'} · ${missing} sem duração. O T4 médio é a soma dos tempos considerados dividida pelo número de viagens consideradas. Registros sem duração e com início entram apenas nas contagens de chegada.</p>
   <p><b>Meta de ${min(dropGoal)}.</b> O percentual dentro da meta divide as viagens com T4 menor ou igual à meta pelas viagens consideradas. Os cartões acima da meta e acima de 90 min usam limites estritos. Horas perdidas = soma dos excessos positivos em minutos ÷ 60. O Top 5 ordena as viagens pelo excesso e mostra o início e o fim registrados no T4.</p>
   <p><b>Chegadas.</b> A hora é a do início do T4. O mapa conta chegadas por destino. O pico conta veículos distintos por origem e hora, usando o ID se faltar identificação. O destino prioriza destino_realizado, seguido de destino_klaze. Bases anteriores usam Destino_SMART. O efeito comboio agrupa chegadas no mesmo destino nos 45 minutos anteriores, incluindo as simultâneas.</p>
   <p><b>Saturação.</b> A curva usa até 30 dias encerrados no dia selecionado e respeita o filtro de outliers. Cada ponto mostra o T4 médio de uma hora na origem escolhida. A linha reúne volumes observados em pelo menos três horas.</p>
   <p><b>Transportadores.</b> Cada bolha representa um transportador no dia. As linhas separam o volume médio por transportador e o T4 médio das viagens. Quanto maior a bolha, maior a soma de horas perdidas. Sem transportador informado, usamos as letras iniciais do prefixo.</p>
  </div>`);
}
let yardAudit=new Map();
function showYardHour(stamp){
 const c=yardAudit.get(stamp);
 if(!c)return;
 const title='T4 · '+dateBr(stamp.slice(0,10))+' · '+stamp.slice(11)+'h · '+text(yardOrigin(c.rs[0]));
 openDetail('Viagens da hora',panel(title,c.n+' viagens · Soma '+min(sum(c.rs,31))+' · Média '+min(c.v)+' · Faixa '+rangeLabel(c.rs[0][37]),
  table(['Prefixo','ID Klaze','Início T4','Fim T4','T4 (min)','Situação'],c.rs.map(r=>[text(r[6]||r[5]||'—'),text(r[1]),r[29].slice(11),r[30]?iso(r[30].slice(0,10))+' '+r[30].slice(11):'—',f(r[31],2),yardValid(r)?'Dentro da faixa':'Outlier incluído']))));
}
function yardInsights(valid,rows,day,site,accept,include){
 const start=new Date(Date.parse(day+'T00:00:00Z')-29*86400000).toISOString().slice(0,10);
 const history=rows.filter(r=>r[0]>=start&&r[0]<=day&&r[29]&&Number.isFinite(r[31])&&(include||!missingYard(r))&&(!site||yardDestination(r)===site));
 const origins=[...new Set(history.map(yardOrigin))].sort();
 const selected=tempoDayFilters.descarga.sat;
 const origin=origins.includes(selected)?selected:origins[0];
 const scope=history.filter(r=>yardOrigin(r)===origin);
 const filtered=scope.filter(accept);
 const cells=[...group(filtered,r=>r[29].slice(0,13))].map(([stamp,rs])=>{
  const values=series(rs,31);
  return {stamp,rs,n:rs.length,v:mean(values),lo:Math.min(...values),hi:Math.max(...values)};
 });
 if(!exportingReport)yardAudit=new Map(cells.map(c=>[c.stamp,c]));
 const line=[...group(cells,d=>d.n)].filter(([,g])=>g.length>=3).map(([n,g])=>({n,v:mean(g.map(d=>d.v))})).sort((a,b)=>a.n-b.n);
 const cross=line.find(p=>p.v>dropGoal);
 const carriers=[...group(valid,carrierCode)].map(([id,g])=>({id,n:g.length,v:mean(series(g,31)),lost:g.reduce((a,r)=>a+Math.max(0,r[31]-dropGoal),0)/60,p:100*g.filter(r=>r[31]>dropGoal).length/g.length})).sort((a,b)=>b.lost-a.lost||b.n-a.n);
 const top=valid.filter(r=>r[31]>dropGoal).sort((a,b)=>b[31]-a[31]).slice(0,5);
 const offenders=top.map(r=>[r[6]||r[5]||'—',yardOrigin(r),r[29],r[30],r[31],r[31]-dropGoal,r[1]]);
 if(baseAudit){
  baseSheet('Saturação do pátio',['Origem','Início da hora','Chegadas','T4 médio min','Menor T4','Maior T4'],cells.map(c=>[origin,c.stamp+':00:00',c.n,c.v,c.lo,c.hi]));
  baseSheet('Auditoria da saturação',['Origem','Início da hora','ID Klaze','Prefixo','T4 min','Outlier','Entra na curva'],scope.map(r=>[origin,r[29].slice(0,13)+':00:00',r[1],r[6]||r[5],r[31],!yardValid(r),accept(r)]));
  baseSheet('Quadrante por transportador',['Transportador','Viagens','T4 médio min','Horas perdidas','% acima da meta'],carriers.map(c=>[c.id,c.n,c.v,c.lost,c.p]));
  baseSheet('Top 05 descargas ofensores',['Prefixo','Origem','Início','Fim','T4 min','Excesso min','ID'],offenders);
 }
 const txt=(x,y,v,anchor='middle')=>`<text x="${x}" y="${y}" text-anchor="${anchor}">${text(v)}</text>`;
 const rule=(x,y,x2,y2,color='#deebe5')=>`<line x1="${x}" y1="${y}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-dasharray="5 4"/>`;
 function draw(data,sat){
  if(!data.length)return note('Sem dados válidos para esta análise.');
  const maxN=Math.max(...data.map(c=>c.n)),step=Math.max(1,Math.ceil(maxN/8));
  const maxX=Math.ceil(maxN/step)*step;
  const lowest=Math.min(...data.map(c=>c.v));
  const low=sat?Math.min(0,Math.floor(lowest)):Math.floor((lowest-5)/5)*5;
  const dy=Math.max(1,Math.ceil((Math.max(...data.map(c=>c.v),sat?dropGoal:0)-low+(sat?0:5))/5));
  const X=n=>50+662*n/maxX,Y=v=>sat?268-210*(v-low)/(5*dy):238-168*(v-low)/(5*dy);
  let svg=txt(5,16,'T4 médio (min)','start')+txt(380,328,sat?'Chegadas por hora':'Viagens no dia');
  for(let i=0;i<=5;i++){
   const v=low+dy*i;
   svg+=rule(50,Y(v),746,Y(v))+txt(40,Y(v)+4,v,'end');
  }
  for(let i=0;i<=maxX;i+=step)svg+=txt(X(i),303,i);
  if(sat){
   svg+=rule(50,Y(dropGoal),746,Y(dropGoal),'#b83e32');
   const occupied=new Map();
   for(const c of data){
    const positions=occupied.get(c.n)||[];
    const spacing=Math.min(21,280/maxX);
    const offset=[0,-10,10,-20,20].find(dx=>Math.abs(dx)<=spacing&&positions.every(([u,v])=>Math.hypot(u-dx,v-Y(c.v))>8))??0;
    positions.push([offset,Y(c.v)]);occupied.set(c.n,positions);
    svg+=`<circle cx="${X(c.n)+offset}" cy="${Y(c.v)}"  r="4" data-yard-hour="${text(c.stamp)}" fill="#347da0" fill-opacity=".44"><title>${iso(c.stamp.slice(0,10))} · ${c.stamp.slice(11)}h · ${c.n} chegadas · Média ${min(c.v)} · Mín. ${min(c.lo)} · Máx. ${min(c.hi)}</title></circle>`;
   }
   svg+='<polyline pointer-events="none" fill="none" stroke="#174b65" stroke-width="2.6" points="'+line.map(c=>X(c.n)+','+Y(c.v)).join(' ')+'"/>';
   for(const c of line)svg+='<circle cx="'+X(c.n)+'" cy="'+Y(c.v)+'" pointer-events="none" r="4" fill="#174b65"><title>'+c.n+'/h · '+min(c.v)+'</title></circle>';
   if(cross)svg+='<g pointer-events="none">'+rule(X(cross.n),Y(cross.v),X(cross.n),268,'#b83e32')+txt(X(cross.n),39,cross.n+'/h')+'</g>';
  }else{
   const avgN=mean(data.map(r=>r.n)),avgM=mean(series(valid,31));
   svg+='<g font-weight="700" fill="#94440f">'+txt(745,28,'Muito volume e lento: prioridade','end')+'</g>'+
    '<g font-weight="700" fill="#195f72">'+txt(50,281,'Pouco volume e rápido','start')+'</g>';
   svg+=rule(X(avgN),36,X(avgN),261,'#688376')+rule(50,Y(avgM),746,Y(avgM),'#688376');
   const positions=[];
   for(const c of data){
    const x=X(c.n),y=Y(c.v),size=7+21*Math.sqrt(c.lost/(data[0].lost||1));
    const tip=text(c.id)+' · '+c.n+' viagens · '+min(c.v)+' · '+f(c.p)+'% acima da meta · '+f(c.lost,2)+' h perdidas';
    svg+=`<circle cx="${x}" cy="${y}" r="${size}" fill="${c.v>avgM?'#d78b41':'#4389ac'}" fill-opacity=".72" stroke="white"><title>${tip}</title></circle>`;
    const label=c.id.length>10?c.id.slice(0,9)+'…':c.id;
    const lx=Math.min(706,Math.max(82,x));
    const ly=Array.from({length:30},(_,i)=>y+4+(i%2?1:-1)*Math.ceil(i/2)*16).find(v=>v>43&&v<260&&positions.every(([a,b])=>Math.abs(lx-a)>77||Math.abs(v-b)>15));
    if(ly){positions.push([lx,ly]);if(Math.abs(ly-y)>12)svg+=rule(x,y,lx,ly-4,'#536960');}
    c.label=ly?txt(lx,ly,label):'';
   }
   svg+='<g class="bubble-names">'+data.map(c=>c.label).join('')+'</g>';
  }
  return '<div class="plot-scroll"><svg class="yard-analytics" role="img" aria-label="'+(sat?'Saturação do pátio':'Quadrante por transportador')+'" viewBox="0 0 760 338">'+svg+'</svg></div>';
 }
 const sat=panel('Curva de saturação do pátio',iso(start)+' a '+iso(day)+' · Cada ponto é uma média horária.'+(exportingReport?'':' Clique para conferir as viagens.'),
  (origins.length?'<div class="filters">'+select('tempo-operation-sat','Origem',origin,origins.map(o=>[o,o]))+'</div>':'')+
  note((include?'Outliers incluídos':'Outliers excluídos')+' · '+rangeLabel(site)+' · '+filtered.length+' de '+scope.length+' viagens'+(cells.length?' · Maior T4 individual '+min(Math.max(...cells.map(c=>c.hi))):''))+
  draw(cells,true)+legend([['#4389ac','Hora observada'],['#174b65','Média com 3 ou mais horas por volume'],['#b83e32','Meta '+min(dropGoal)]])+
  (cells.length?note(cross?'Primeiro volume observado acima da meta na curva de médias de '+text(origin)+' — '+cross.n+' chegadas/h · '+min(cross.v)+'.':line.length?'Nenhuma média da curva superou a meta.':'Amostra insuficiente para traçar a média por volume.'):''));
 const quad=panel('Quadrante por transportador',iso(day)+' · O tamanho da bolha representa as horas acima da meta.',
  draw(carriers,false)+legend([['#d78b41','Acima do T4 médio'],['#4389ac','Até o T4 médio'],['#688376','Médias de volume e T4']])+
  (carriers.length?note((carriers[0].lost?'Maior excesso · '+text(carriers[0].id)+' · '+f(carriers[0].lost,2)+' h. ':'Sem excesso no dia. ')+(valid.some(r=>!r[40])?'Na ausência de transportador, usamos as letras iniciais do prefixo.':'')):''));
 return '<div class="yard-pair t4-pair">'+sat+quad+'</div>'+panel('Top 05 descargas ofensores','Maiores excessos acima de '+min(dropGoal)+' no dia.',
  offenders.length?table(['Prefixo','Origem','Início','Fim','T4','Excesso','Excesso relativo'],offenders.map(([pf,o,start,end,v,loss,id])=>[
   '<strong title="'+text(id)+'">'+text(pf)+'</strong>',text(o),start?iso(start.slice(0,10))+' '+start.slice(11,16):'—',end?iso(end.slice(0,10))+' '+end.slice(11,16):'—',min(v),'+'+min(loss),'<div class="yard-track"><i style="background:#b83e32;width:'+100*loss/offenders[0][4]+'%"></i></div>'
  ])):note('Nenhuma viagem válida acima da meta.'));
}
function yardChoices(rows,q,key='dimension'){
 return related(rows,q,{modal:r=>TempoCiclo.classify(r,mapping)[1],[key]:yardDestination});
}
function yardModal(key,value,values){
 return select(key,'Modal',value||'',asOptions(values));
}
function yardScatter(timed,filters){
 const destination=yardDestination;
 const stamp=v=>v?dateBr(v.slice(0,10))+' '+v.slice(11,19):'—';
 const scatterSites=[...new Set(timed.map(destination))].sort((a,b)=>yardName(a).localeCompare(yardName(b),'pt-BR'));
 const focused=scatterSites.includes(filters.scatter)?filters.scatter:'';
 const scatterRows=timed.filter(r=>!focused||destination(r)===focused);
 const scatterTools=exportingReport?'':'<div class="yard-picks" role="group" aria-label="Destino da dispersão">'+['',...scatterSites].map(site=>
  '<button data-scatter="'+text(site)+'" aria-pressed="'+(focused===site)+'" title="'+text(site?yardName(site):'Todos os destinos')+'">'+text(site||'TODOS')+'</button>').join('')+'</div>';
 if(baseAudit)baseParams({'Destino da dispersão':focused||'Todos'});
 const points=scatterRows.map(r=>[Number(r[29].slice(11,13))+Number(r[29].slice(14,16))/60+Number(r[29].slice(17,19))/3600,r[31]]);

 const labels=scatterRows.map(r=>yardName(destination(r))+' · '+(r[39]?'Placa '+r[39]:r[6]||r[5]?'Prefixo '+(r[6]||r[5]):'ID '+r[1])+' · Início '+stamp(r[29])+' · Fim '+stamp(r[30])+' · T4 '+min(r[31])+(yardValid(r)?'':' · Outlier incluído'));
 const dots=points.length?panel('Dispersão · hora de início × tempo de descarga',text(focused?yardName(focused):'Todos os destinos')+' · '+f(scatterRows.length,0)+' registros. Passe o cursor sobre um ponto para ver os horários.',
  '<div class="yard-scatter">'+chart('Descarga em minutos por hora de início',el=>plot(el,points.reduce((m,p)=>Math.max(m,p[1]),Math.max(1,dropGoal))*1.08,[0,4,8,12,16,20,24].map(h=>[h/24,h+'h']),(c,X,Y)=>{
   c.strokeStyle='#b84936';c.setLineDash([5,4]);c.beginPath();c.moveTo(X(0),Y(dropGoal));c.lineTo(X(1),Y(dropGoal));c.stroke();c.setLineDash([]);
   c.globalAlpha=.75;
   const hits=points.map(([h,v],i)=>{
    const x=X(h/24),y=Y(v);
    c.fillStyle=v>dropGoal?'#bc512e':'#167b55';c.beginPath();c.arc(x,y,3.5,0,2*Math.PI);c.fill();
    return {x,y,label:labels[i]};
   });
   const tip=el.nextElementSibling;
   el.onpointerleave=()=>{tip.hidden=true;};
   el.onpointermove=el.onclick=e=>{
    const rect=el.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
    const dist=p=>(x-p.x)**2+(y-p.y)**2;
    const near=hits.filter(p=>dist(p)<=81).sort((a,b)=>dist(a)-dist(b));
    const p=near[0];tip.hidden=!p;if(!p)return;
    tip.textContent=near.filter(q=>q.x===p.x&&q.y===p.y).map(q=>q.label).join('\n');
    tip.style.left=Math.max(0,Math.min(p.x+10,rect.width-tip.offsetWidth))+'px';
    tip.style.top=(p.y>tip.offsetHeight+12?p.y-tip.offsetHeight-9:p.y+10)+'px';
   };
  }))+'<div role="tooltip" hidden></div><span class="sr-only">'+labels.map(text).join('<br>')+'</span></div>'+legend([['#167b55','Dentro da meta'],['#bc512e','Acima da meta'],['#b84936','Meta '+min(dropGoal)]]),scatterTools).replace('class="panel"','class="panel yard-dispersion"') :'';
 return dots||panel('Dispersão · hora de início × tempo de descarga','','Sem registros com início e duração.');
}
function dailyYard(header){
 if(remoteConfig&&configVersion===null)return '<section class="panel" role="status"><h2>Descarga · Diário</h2>'+note(configMessage)+(yardConfigError?'<button data-retry-yard>Recarregar parâmetros</button>':'')+'</section>';
 const rows=datedTempo().filter(hasT4);
 const days=[...new Set(rows.map(r=>r[0]))].sort();
 if(!days.length)return header+note('Sem registros de T4 na base selecionada.');
 const selected=tempoDayFilters.descarga.day;
 const day=days.includes(selected)?selected:days.at(-1);
 const destination=yardDestination;
 const filters=tempoDayFilters.descarga,include=filters.outliers==='incluir';
 const choices=yardChoices(rows.filter(r=>r[0]===day&&(include||!missingYard(r))),filters);
 const modal=filters.modal,site=filters.dimension||'',sites=choices.dimension;
 const scoped=rows.filter(r=>TempoCiclo.matches(r,mapping,{modal}));
 const daily=scoped.filter(r=>r[0]===day);
 const accept=r=>include?Number.isFinite(r[31]):yardValid(r);
 const controls='<div class="filters">'+select('tempo-operation-day','Dia',day,days.map(d=>[d,dateBr(d)]))+
  yardModal('tempo-operation-modal',modal,choices.modal)+select('tempo-operation-outliers','Outliers T4',include?'incluir':'excluir',[['excluir','Excluir outliers'],['incluir','Incluir outliers']])+
  (sites.length?select('tempo-operation-dimension','Destino',site,[['','Todos'],...sites.map(n=>[n,n])]):'')+'</div>';
 const list=daily.filter(r=>!site||destination(r)===site).sort((a,b)=>(a[29]||'Z').localeCompare(b[29]||'Z'));
 const origin=yardOrigin;
 const numeric=list.filter(r=>Number.isFinite(r[31]));
 const valid=numeric.filter(accept);
 const outlierCount=list.filter(r=>missingYard(r)||Number.isFinite(r[31])&&!yardValid(r)).length;
 const within=valid.filter(r=>r[31]<=dropGoal).length;
 const over=valid.filter(r=>r[31]>dropGoal);
 const cards=kpis([['Tempo med. descarga',min(mean(series(valid,31)))],['Nº de registros',f(valid.length,0),'Considerados'],['Nº registros outliers',f(outlierCount,0),(include?'Incluídos':'Excluídos')+' · Fora da faixa ou sem destino'],
  ['Viagens dentro da meta',valid.length?f(100*within/valid.length)+'%':'—',within+' de '+valid.length],['Nº de registros > meta',f(over.length,0)],['Viagens acima de 90 min',f(valid.filter(r=>r[31]>90).length,0)],['Horas perdidas',f(over.reduce((s,r)=>s+r[31]-dropGoal,0)/60)+' h']]);
 const timed=valid.filter(r=>r[29]);
 const withHour=group(timed,r=>Number(r[29].slice(11,13)));
 const hours=Array.from({length:24},(_,i)=>i);
 const bins=hours.map(h=>withHour.get(h)||[]);
 const detail=list.map(r=>[r[1],r[6]||r[5],r[29],r[30],r[31],destination(r),origin(r),r[7],r[39],carrierCode(r),missingYard(r)?'Outlier · sem destino':!Number.isFinite(r[31])?'Sem duração':yardValid(r)?'Válido':'Outlier',accept(r)]);
 const arrivals=list.filter(r=>r[29]&&(include||!missingYard(r))&&(!Number.isFinite(r[31])||accept(r)));
 const counts=[...group(arrivals,destination)].map(([name,rs])=>{
  const bins=Array(24).fill(0);
  for(const r of rs)bins[Number(r[29].slice(11,13))]++;
  return [name,bins,rs.length];
 }).sort((a,b)=>b[2]-a[2]||a[0].localeCompare(b[0]));
 const peak=Math.max(1,...counts.flatMap(r=>r[1]));
 const heat=panel('Chegadas por hora e destino','Início do T4 · '+arrivals.length+' chegadas. A cor indica o volume por hora.',
  table(['Destino',...hours.map(hour),'Total'],counts.map(([name,values,total])=>[text(name),...values.map(v=>{
   const [bg,fg]=heatColor(v,peak);
   return '<span style="display:block;background:'+bg+';color:'+fg+'">'+v+'</span>';
  }),'<strong>'+total+'</strong>']),'field-arrivals yard-arrivals'));
 const ranks=[...group(valid,destination)].map(([name,rs])=>[name,rs.length,mean(series(rs,31)),rs.filter(r=>r[31]>dropGoal).length,
  rs.reduce((n,r)=>n+Math.max(0,r[31]-dropGoal),0)/60]).sort((a,b)=>b[4]-a[4]);
 const ranking=panel('Tempo de descarga por destino','Ordem decrescente de horas acima da meta.',
  table(['Destino','Viagens','T4 médio','Acima da meta','Horas perdidas'],ranks.map(([name,n,avg,above,loss])=>[text(name),n,min(avg),above,f(loss,2)+' h'])));
 if(baseAudit){
  exportRanges(list);
  baseParams({Dia:day,Modal:modal||'Todos',Destino:site||'Todos','Meta descarga min':dropGoal,'Limites T4':rangeLabel(site),'Outliers T4':outlierCount,'Incluir outliers T4':include});
  baseSheet('Descarga T4',['ID Klaze','Prefixo','Início T4','Fim T4','Minutos T4','Destino','Origem','Bloco','Placa','Transportador','Situação T4','Entra na média'],detail);
 }
 const bars=timed.length?combo(hours.map(hour),bins.map(rs=>[mean(series(rs,31))]),bins.map(rs=>rs.length),['Tempo de pátio'],dropGoal,false,false,true):note('Sem início e duração de T4 para distribuir por hora.');
 const losses=[...group(valid,origin)].map(([name,rs])=>({name,loss:rs.reduce((n,r)=>n+Math.max(0,r[31]-dropGoal),0)/60})).sort((a,b)=>b.loss-a.loss||a.name.localeCompare(b.name));
 const worst=losses[0];
 const peaks=[...group(arrivals,r=>JSON.stringify([origin(r),r[29].slice(0,13)]))].map(([k,rs])=>{
  const [name,time]=JSON.parse(k);
  return {name,time,n:new Set(rs.map(r=>normalizeFleet(r[6]||r[5]||r[39])||'id:'+r[1])).size};
 }).sort((a,b)=>b.n-a.n||a.time.localeCompare(b.time)||a.name.localeCompare(b.name));
 const top=peaks[0];
 const highlight=panel('Destaques do dia - '+iso(day),'',
  '<p>Maior saldo de horas perdidas por origem · <strong>'+(worst?.loss>0?text(worst.name)+' · '+f(worst.loss,2)+' h':valid.length?'Nenhum excesso':'Sem duração válida')+'</strong> · Meta de T4 '+min(dropGoal)+'</p>'+
  '<p>Pico de chegada · <strong>'+(top?text(top.name)+' · '+(top.time.slice(0,10)!==day?dateBr(top.time.slice(0,10))+' · ':'')+top.time.slice(11)+'h · '+top.n+(top.n===1?' veículo':' veículos'):'Sem horário de início')+'</strong></p>').replace('class="panel"','class="panel yard-highlight"');
 const ordered=ranks.slice().sort((a,b)=>b[2]-a[2]);
 const maxTime=Math.max(1,...ordered.map(r=>r[2]));
 const destinations=panel('Tempo médio de descarga por destino','T4 médio em minutos · meta de '+min(dropGoal),ordered.length?'<div class="yard-bars yard-compact">'+ordered.map(([name,n,avg])=>
  '<div class="'+(avg>dropGoal?'over-goal':'')+'"><div><div><strong title="'+text(name)+'">'+text(yardName(name))+'</strong> <small>('+f(n,0)+(n===1?' registro':' registros')+')</small></div><span>'+min(avg)+'</span></div><div class="yard-track"><i style="width:'+Math.max(0,avg/maxTime*100)+'%"></i></div></div>').join('')+'</div>':note('Sem duração válida.'));
 const dots=yardScatter(timed,tempoDayFilters.descarga);
 return header+controls+note((include?'Incluindo outliers':'Excluindo outliers')+' · T4 · '+rangeLabel(site)+' · Meta '+min(dropGoal)+(configVersion==null?'':' · Revisão '+configVersion))+highlight+cards+
  '<div class="yard-pair">'+destinations+panel('Tempo médio de descarga por hora','T4 · '+dateBr(day)+' · '+timed.length+' viagens com início e duração'+(valid.length>timed.length?' · '+(valid.length-timed.length)+' sem hora de início':'')+(list.length>numeric.length?' · '+(list.length-numeric.length)+' sem duração':''),
    bars)+'</div>'+(sites.length?heat:note('Importe uma base com destino para separar as chegadas por destino.'))+
    stageInsights(valid,true)+dots+yardInsights(valid,scoped,day,site,accept,include)+(sites.length?ranking:'')+
    yardNote(day,site,include,outlierCount,valid.length,list.length-numeric.length);
}

const accFilters={carga:{},descarga:{}};
function operationHead(route){
 const mode=location.hash.split('/')[2],tabs=[['','Diário'],['acumulado','Acumulado']];
 tabs.push(['outlier','Outlier']);
 const active=tabs.find(([k])=>k===mode)?.[0]||'';
 const nav='<nav class="integration-tabs" aria-label="Período do relatório">'+tabs.map(([key,name])=>'<a href="#tempo/'+route+(key?'/'+key:'')+'"'+(key===active?' aria-current="page"':'')+'>'+name+'</a>').join('')+'</nav>';
 return heading(route==='carga'?'Carregamento':'Descarga',active==='outlier'?'Outlier · auditoria acumulada de '+(route==='carga'?'T2':'T4'):active?'Acumulado · visão executiva':'Diário · tempos e chegadas por hora','').replace('</header>',nav+'</header>');
}
// Apenas Carregamento. A seleção de viagens e os horários originais permanecem intactos.
// A referência pertence ao dia do painel, não à seleção de ID, grua, tipo ou modal.
// Reutiliza os critérios de integração e de chegada única do T2, sem alterar a base.
function dailyTieMeans(entries){
 const days=new Set(entries.filter(x=>x.raw[25]==null).map(x=>x.raw[0]));
 const means=new Map();
 if(!days.size)return means;
 const eligible=datedTempo().filter(r=>days.has(r[0]));
 for(const [day,rows] of group(eligible,r=>r[0])){
  const events=TempoCiclo.expand(rows,rules,mapping,{trim:'on',critical:'off'});
  const review=fieldReview(events);
  const ties=events.filter(r=>r[4]===2&&r[5]==='Amarração de carga'&&Number.isFinite(r[8])&&!review.get(r[1]).reason);
  if(ties.length)means.set(day,mean(series(ties,8)));
 }
 return means;
}
function loadingAdjustments(entries){
 const means=dailyTieMeans(entries);
 const result=new Map();
 for(const x of entries){
  const reference=means.get(x.raw[0]);
  const filled=x.raw[25]==null&&reference!=null;
  const tie=filled?reference:x.tie;
  result.set(x.raw[1],{tie,filled,reference,time:x.time+(filled?reference:0)});
 }
 return result;
}
function tieNote(rows){
 const estimated=rows.filter(r=>r.filled);
 const missing=rows.filter(r=>r.raw[25]==null&&!r.filled).length;
 const parts=[];
 if(estimated.length===1)parts.push('Amarração estimada em '+f(estimated[0].tie,2)+' min pela média do dia (1 viagem).');
 else if(estimated.length)parts.push(f(estimated.length,0)+' viagens com amarração estimada pela média do dia.');
 if(missing)parts.push('Sem média válida do dia para estimar a amarração em '+f(missing,0)+(missing===1?' viagem.':' viagens.'));
 return parts.join(' ');
}
function loadingMetrics(rows,opt){
 return loadingAdjustments(rows.map(x=>{
  const value=x.raw[25],[lo,hi]=rules[3];
  const excluded=opt.trim==='on'&&(lo!=null&&value<lo||hi!=null&&value>hi);
  return {raw:x.raw,time:x.time,tie:Number.isFinite(value)&&!excluded?value:null};
 }));
}
const fillNote='Filas sem registro valem zero. Quando falta a amarração, o T2 usa uma estimativa pela média dos tempos válidos do dia inteiro, antes dos filtros de ID, grua, tipo e modal. A estimativa não é um tempo realizado e fica separada do registro original. Sem referência no dia, ela permanece vazia. Valores excluídos pelos limites não são preenchidos.';
const outFilter={view:'only'};
const outCaps=new Map();
const axisLimit=stage=>outCaps.get(stage)??[120,120,60,60,180,180][stage];
main.addEventListener('input',e=>{
 const input=e.target;
 if(input.dataset.otAxis==null)return;
 const key=Number(input.dataset.otAxis),value=input.valueAsNumber;
 if(input.validity.badInput)return;
 if(input.value==='')outCaps.delete(key);
 else if(Number.isSafeInteger(value)&&value>0)outCaps.set(key,value);
 else return;
 const canvas=input.closest('.panel').querySelector('canvas');
 if(canvas)charts[Number(canvas.dataset.chart)](canvas);
},opt);
main.addEventListener('focusout',e=>{
 const input=e.target;
 if(input.dataset.otAxis!=null)input.value=axisLimit(Number(input.dataset.otAxis));
},opt);
function outlierBands(rows){
 const cuts=[15,30,45,60,90,120,180,240,300,360,480,600,720,Infinity];
 const counts=cuts.map(()=>0);
 let n=0;
 for(const {total} of rows)if(Number.isFinite(total)){
  counts[cuts.findIndex(v=>total<=v)]++;
  n++;
 }
 let running=0;
 return cuts.map((v,i)=>{
  running+=counts[i];
  return [i===0?'≤15':v===Infinity?'>720':cuts[i-1]+'–'+v,counts[i],n?100*counts[i]/n:0,n?100*running/n:null];
 });
}
function auditPlots(rows,name,axisKey,single){
 const count=n=>f(n,0);
 const palette=['#16755d','#c34237','#7952a7'],kind=x=>Math.min(2,x.flags.length);
 const dots=rows.filter(x=>x.arrival&&Number.isFinite(Date.parse(x.arrival))&&Number.isFinite(x.total)).sort((a,b)=>kind(a)-kind(b));
 const axisControl='<label class="ot-axis">Limite do eixo (min)<input type="number" inputmode="numeric" min="1" step="1" data-ot-axis="'+axisKey+'" value="'+axisLimit(axisKey)+'" title="Digite minutos inteiros. Apague para restaurar o padrão."></label>';
 const overflowLabel=cap=>{
  const n=dots.filter(x=>x.total>cap).length;
  return 'Linha >'+cap+' min · '+count(n)+(n===1?' viagem':' viagens');
 };
 const scatterPlot=legend((single?(name==='T4'?['Sem outlier','Outlier']:['Dentro dos limites','Fora do limite']):['Dentro dos limites','Uma etapa fora','Duas ou mais fora']).map((n,i)=>[palette[i],n]))+
 (dots.length?chart(name+' em minutos por hora',el=>{
  const cap=axisLimit(axisKey),upper=cap+cap/Math.min(6,cap);
  const summary=el.closest?.('.panel')?.querySelector('.ot-overflow');
  if(summary)summary.textContent=overflowLabel(cap);
  plot(el,upper,[0,6,12,18,24].map(h=>[h/24,h+'h']),(c,X,Y)=>{
  for(const x of dots){
   const h=Number(x.arrival.slice(11,13))+Number(x.arrival.slice(14,16))/60;
   c.globalAlpha=x.flags.length ? .8 : .32;c.fillStyle=palette[kind(x)];c.beginPath();c.arc(X(h/24),Y(x.total>cap?upper:Math.max(0,x.total)),x.flags.length?3:2,0,7);c.fill();
  }
 },0,false,cap);
 }):note('Sem horários para o gráfico.'));
 const bands=outlierBands(rows),peak=Math.max(1,...bands.map(b=>b[1]));
 const distribution=baseFigure(['Faixa (min)','Viagens','Percentual (%)','Acumulado (%)'],bands)+
 '<div class="ot-bands"><div class="ot-head"><span>Minutos</span><span></span><b>Viagens (%)</b><b>Acumulado</b></div>'+bands.map(([label,n,share,cumulative])=>'<div><span>'+text(label)+'</span><span><i style="width:'+100*n/peak+'%"></i></span><b>'+count(n)+' ('+count(Math.round(share))+'%)</b><b>'+(cumulative==null?'—':count(Math.round(cumulative))+'%')+'</b></div>').join('')+'</div>';
 return '<div class="op-pair ot-plots">'+panel('Dispersão · hora × '+(single?name:'tempo de campo'),
 count(dots.length)+' viagens com horário. <span class="ot-overflow">'+overflowLabel(axisLimit(axisKey))+'</span>. O limite altera apenas a escala.'+(dots.some(x=>x.total<0)?' Valores negativos aparecem em zero.':''),scatterPlot,axisControl)+
 panel('Distribuição das viagens por faixa de '+name,'Percentual sobre '+count(bands.reduce((sum,b)=>sum+b[1],0))+' viagens exibidas com duração. Cada faixa inclui o limite superior em minutos.',distribution)+'</div>';
}
const yardAuditFilter={view:'only'};
function yardOutliers(header){
 if(!wideTempo())return header+note('Importe o extrato Klaze + Maxtrack com os horários de descarga.');
 if(remoteConfig&&configVersion===null)return header+note(configMessage);
 const q=yardAuditFilter,source=datedTempo().filter(hasT4);
 const days=[...new Set(source.map(r=>r[0]))].sort(),from=q.from||days[0]||'',to=q.to||days.at(-1)||'';
 const choices=yardChoices(source.filter(r=>r[0]>=from&&r[0]<=to),q,'site'),sites=choices.site;
 const views=[['only','Apenas outliers'],['none','Sem outlier'],['all','Todos os dados']];
 const causes=[['','Todos'],['missing','Sem destino'],['low','Abaixo do mínimo'],['high','Acima do máximo'],['noTime','Sem duração']];
 const controls='<div class="filters">'+select('yo-view','Exibir',q.view,views)+
 '<label>De<input type="date" data-change="yo-from" value="'+text(from)+'"></label><label>Até<input type="date" data-change="yo-to" value="'+text(to)+'"></label>'+
 select('yo-site','Destino',q.site,[['','Todos'],...sites.map(n=>[n,yardName(n)])])+yardModal('yo-modal',q.modal,choices.modal)+
 select('yo-cause','Motivo',q.cause||'',causes)+'<button data-yo-clear>Todo o período</button></div>';
 const all=source.filter(r=>r[0]>=from&&r[0]<=to&&(!q.site||yardDestination(r)===q.site)&&TempoCiclo.matches(r,mapping,{modal:q.modal})).map(r=>{
  const [lo,hi]=rangeFor(r[37]);
  const total=r[31],noTime=!Number.isFinite(total),missing=missingYard(r),low=!noTime&&total<lo,high=!noTime&&total>hi;
  const reasons={missing,low,high,noTime};
  return {r,total,arrival:r[29],reasons,flags:missing||low||high?[1]:[],site:yardDestination(r)};
 });
 const rows=all.filter(x=>(!q.cause||x.reasons[q.cause])&&(q.view==='all'||(q.view==='none'?yardValid(x.r):x.flags.length)))
  .sort((a,b)=>b.flags.length-a.flags.length||(b.total??-Infinity)-(a.total??-Infinity));
 const flagged=all.filter(x=>x.flags.length),count=n=>f(n,0);
 const prefix=header+controls+note('T4 · '+rangeLabel(q.site)+'. Limites inclusivos. Falta de destino ou tempo fora da faixa caracteriza outlier. Cada viagem conta uma vez, mesmo com dois motivos. Sem duração, a viagem fica fora das médias.')+
 kpis([['Viagens no período',count(all.length)],['Com outlier',count(flagged.length),all.length?f(100*flagged.length/all.length)+'% do período':'—'],['Sem destino',count(all.filter(x=>x.reasons.missing).length)],['Sem duração',count(all.filter(x=>x.reasons.noTime).length)],['T4 válido',count(all.filter(x=>yardValid(x.r)).length)],['Viagens exibidas',count(rows.length)]]);
 if(!rows.length)return prefix+note(from>to?'A data inicial deve vir antes da final.':'Sem registros para esta seleção.');
 const headers=['Dia','Destino','Código','Prefixo','Placa','Transportador','Início T4','Fim T4','T4 (min)','Situação','Motivo','ID Klaze','ID Maxtrack'];
 const line=x=>[x.r[0],yardName(x.site),x.site,x.r[6]||x.r[5],x.r[39],carrierCode(x.r),x.r[29],x.r[30],x.total,x.flags.length?'Outlier':x.reasons.noTime?'Sem duração':'Válido',causes.filter(([k])=>x.reasons[k]).map(a=>a[1]).join(' · '),x.r[1],x.r[2]];
 baseParams({De:from,Até:to,Exibir:views.find(a=>a[0]===q.view)[1],Destino:q.site||'Todos',Modal:q.modal||'Todos',Motivo:causes.find(a=>a[0]===(q.cause||''))[1],'Limites T4':rangeLabel(q.site),'Limite visual (min)':axisLimit(5)});
 if(baseAudit)baseSheet('Auditoria T4',headers,rows.map(line));
 const summary=[...group(rows,x=>x.site)].map(([site,rs])=>{
  const bad=rs.filter(x=>x.flags.length),times=bad.map(x=>x.total).filter(Number.isFinite);
  return [yardName(site),...rangeFor(site),rs.length,rs.filter(x=>x.reasons.low).length,rs.filter(x=>x.reasons.high).length,rs.filter(x=>x.reasons.missing).length,bad.length,100*bad.length/rs.length,mean(times),times.reduce((m,n)=>m==null?n:Math.max(m,n),null)];
 }).sort((a,b)=>b[7]-a[7]);
 const cols=['Destino','Mín.','Máx.','Viagens','Abaixo','Acima','Sem destino','Outliers','Fora (%)','Média fora','Máximo fora'];
 baseSheet('Impacto por destino',cols,summary);
 const [visible,pager]=pageRows(rows,100);
 return prefix+auditPlots(rows,'T4',5,true)+
 panel('Limites, ocorrências e impacto dos outliers por destino','Tempos em minutos. O percentual usa as viagens exibidas em cada destino. Média e máximo consideram outliers com duração.',table(cols,summary.map(a=>a.map((v,i)=>!i?text(v):i===8?f(v)+'%':i>8?f(v,2):v)),'ot-summary'))+
 panel('Conferência por viagem','O destaque em vermelho identifica a causa. A exportação inclui toda a seleção.',
 '<div class="ot-grid">'+table(headers,visible.map(x=>line(x).map((v,i)=>{
  if(i===0)return dateBr(v);
  if(i===6||i===7)return v?dateBr(v.slice(0,10))+' '+text(v.slice(11,19)):'—';
  const value=i===8?f(v,2):text(v??'')||'—';
  return (i===1&&x.reasons.missing||i===8&&(x.reasons.low||x.reasons.high))?'<strong style="color:#ad2822">'+value+'</strong>':value;
 })))+'</div>'+pager);
}
function loadOutliers(header){
 if(!wideTempo())return header+note('Importe a base Klaze + Maxtrack para consultar as etapas.');
 if(remoteConfig&&configVersion===null)return header+note(configMessage);
 const q=outFilter,opt={...activeOptions(),trim:'on'};
 const stage=q.stage==null||q.stage===''?null:Number(q.stage),single=stage!==null;
 const name=single?fieldNames[stage]:'T2',views=[['only','Apenas outliers'],['none','Sem outlier'],['all','Todos os dados']];
 if(stage===0)opt.critical='on';
 const records=datedTempo().filter(r=>TempoCiclo.matches(r,mapping,opt));
 const dates=[...new Set(records.map(r=>r[0]).filter(Boolean))].sort();
 const from=q.from||dates[0]||'',to=q.to||dates.at(-1)||'';
 const units=related(records.filter(r=>r[0]>=from&&r[0]<=to),q,{unit:TempoCiclo.craneFor}).unit;
 const controls='<div class="filters">'+select('ot-view','Exibir',q.view,views)+
 '<label>De<input type="date" data-change="ot-from" value="'+text(from)+'"></label><label>Até<input type="date" data-change="ot-to" value="'+text(to)+'"></label>'+
 select('ot-unit','Grua',q.unit,[['','Todas'],...units.map(u=>[u,u])])+
 select('ot-stage','Etapa',q.stage??'',[['','Tudo'],...fieldNames.map((n,i)=>[String(i),n])])+
 (single?'':select('rule-critical','Fila crítica',opt.critical,[['off','Excluir fila crítica'],['on','Incluir fila crítica']]))+
 loadChoices({from,to,grua:q.unit})+
 '<button data-ot-clear>Todo o período</button></div>';
 const filtered=records.filter(r=>r[0]>=from&&r[0]<=to&&(!q.unit||TempoCiclo.craneFor(r)===q.unit));
 const review=fieldReview(TempoCiclo.expand(filtered,rules,mapping,opt));
 const all=[];
 for(const r of filtered){
  const unit=TempoCiclo.craneFor(r);
  const item=r[2]?review.get(r[1]):null;
  const raw=[16,19,22,25].map(k=>r[k]),flags=[],reasons=[];
  let total=null;
  raw.forEach((v,i)=>{
   if((single&&stage!==i)||!Number.isFinite(v)||(!i&&opt.critical==='off'))return;
   total=(total??0)+v;
   const [lo,hi]=rules[i];
   if(lo!=null&&v<lo||hi!=null&&v>hi){
    flags.push(i);reasons.push(fieldNames[i]+(lo!=null&&v<lo?' < '+f(lo,2):' > '+f(hi,2)));
   }
  });
  if(single&&total==null)continue;
  const reason=!r[2]?'Sem ID Maxtrack':!item?'Sem T2':item.reason;
  all.push({r,unit,raw,flags,reasons,total,arrival:single?r[14+stage*3]:item?.arrival||TempoCiclo.loadingStart(r),reason,time:single||reason?null:item.duration});
 }
 if(!single){
  const metrics=loadingMetrics(all.filter(x=>!x.reason).map(x=>({raw:x.r,time:x.time})),opt);
  for(const x of all){
   const m=metrics.get(x.r[1]);
   if(m){x.time=m.time;x.filled=m.filled?m.tie:null}
  }
 }
 const flagged=all.filter(x=>x.flags.length);
 const selected=q.view==='all'?all:q.view==='none'?all.filter(x=>!x.flags.length&&Number.isFinite(x.total)):flagged;
 const count=n=>f(n,0),pct=(n,d)=>d?f(n*100/d,1)+'%':'—';
 const rows=selected.sort((a,b)=>b.flags.length-a.flags.length||(b.total??-Infinity)-(a.total??-Infinity)||b.r[0].localeCompare(a.r[0]));
 const limits=rules.map(([lo,hi],i)=>{
  const off=i===0&&opt.critical==='off';
  const values=rows.map(x=>x.raw[i]).filter(Number.isFinite);
  const low=values.filter(v=>lo!=null&&v<lo).length,high=values.filter(v=>hi!=null&&v>hi).length;
  const affected=rows.filter(x=>x.flags.includes(i)),mins=affected.map(x=>x.raw[i]);
  const kept=affected.filter(x=>!x.reason).length;
  const impact=off?Array(5).fill('—'):[count(affected.length),count(kept),count(affected.length-kept),f(mean(mins),2),f(mins.reduce((a,b)=>Math.max(a,b),-Infinity),2)];
  return [fieldNames[i],off?'Desativada':f(lo,2),off?'Desativada':f(hi,2),count(values.length),off?'—':count(low),off?'—':count(high),off?'—':pct(low+high,values.length),...impact];
 });
 const prefix=header+controls+(single?
 note('Somente '+name+' é avaliada. O filtro Exibir usa os limites desta etapa em Parâmetros. Valores iguais aos limites são aceitos. A dispersão usa a hora de início da etapa.')+
 kpis([['Com duração',count(all.length)],['Sem duração',count(filtered.length-all.length),'Fora da análise'],['Com outlier',count(flagged.length),pct(flagged.length,all.length)+' das durações'],['Sem outlier',count(all.length-flagged.length)],['Viagens exibidas',count(rows.length)],['Média exibida (min)',rows.length?f(mean(rows.map(x=>x.total)),2):'—']]):
 note('O teste usa os tempos originais de cada etapa e os limites de Parâmetros, inclusive quando o Diário está sem limites. Valores iguais ao limite são aceitos. Ausências e exclusões administrativas não geram alertas. Uma viagem pode ter várias etapas fora do limite.')+
 kpis([['Viagens no período',count(all.length)],['Com outlier',count(flagged.length),pct(flagged.length,all.length)+' do período'],['Viagens exibidas',count(rows.length)],['Etapas fora do limite',count(rows.reduce((n,x)=>n+x.flags.length,0))],['Com T2 válido',count(rows.filter(x=>!x.reason).length),'Entre as exibidas'],['Excluídas do cálculo',count(rows.filter(x=>x.reason).length),'Entre as exibidas']]));
 if(!rows.length)return prefix+note(from>to?'A data inicial deve vir antes da final.':'Sem registros para esta seleção.');
 const comparable=rows.filter(x=>Number.isFinite(x.time)&&Number.isFinite(x.total));
 const axisKey=stage??4;
 const cols=single?['Dia','Início','Grua','Prefixo','Bloco',name+' (min)','Situação','ID Klaze','ID Maxtrack']:['Dia','Chegada','Grua','Prefixo','Bloco',...fieldNames,'T2 bruto','T2 considerado','Amarração estimada (min)','Etapas fora do limite','Situação','ID Klaze','ID Maxtrack'];
 const line=x=>single?[x.r[0],x.arrival?.slice(11,19),x.unit,x.r[6]||x.r[5],x.r[7],x.total,x.reasons.join(' · ')||'Dentro dos limites',x.r[1],x.r[2]]:[x.r[0],x.arrival?.slice(11,19),x.unit,x.r[6]||x.r[5],x.r[7],...x.raw,x.total,x.time,x.filled,x.reasons.join(' · '),x.reason||'Válida',x.r[1],x.r[2]];
 baseParams({De:from,Até:to,Exibir:views.find(v=>v[0]===q.view)[1],Grua:q.unit||'Todas',...(single?{}:{'Fila crítica':opt.critical}),Tipo:opt.type,Modal:opt.modal,Etapa:single?name:'Tudo','Limite visual (min)':axisLimit(axisKey)});
 if(baseAudit)baseSheet('Auditoria '+name,cols,rows.map(line));
 const [visible,pager]=pageRows(rows,100);
 return prefix+auditPlots(rows,name,axisKey,single)+
 panel('Limites, ocorrências e impacto dos outliers por etapa','Tempos em minutos. A taxa usa viagens com valor registrado. Média e máximo consideram apenas os outliers. Mantidas e excluídas indicam se a viagem entrou no T2 após os filtros.'+
 (comparable.length?' Nas '+count(comparable.length)+' viagens exibidas com T2 válido, a média bruta é '+f(mean(comparable.map(x=>x.total)),2)+' min e a média após limites e preenchimento é '+f(mean(comparable.map(x=>x.time)),2)+' min.':''),
 table(['Etapa','Limite mín.','Limite máx.','Com valor','Abaixo','Acima','Fora (%)','Viagens afetadas','Mantidas','Excluídas','Média fora','Máximo fora'],single?[limits[stage]]:limits,'ot-summary'))+
 panel('Conferência por viagem',single?'Duração registrada em minutos. Valores fora do limite aparecem em vermelho.':'Tempos em minutos. Vermelho indica valor fora do limite. O T2 bruto respeita a seleção de fila crítica. O T2 considerado aplica limites, remove duplicidades e inclui a média diária em amarelo quando aplicável. A exportação inclui toda a seleção.',
 '<div class="ot-grid">'+table(cols,visible.map(x=>line(x).map((v,i)=>{
  if(!i)return dateBr(v);
  if(single&&i>5)return text(v||'—');
  if(i===11)return v==null?'—':'<mark>'+f(v,2)+'</mark>';
  if(i>=5&&i<=10)return x.flags.includes(single?stage:i-5)?'<strong style="color:#ad2822;background:#ffe9e6;padding:3px">'+f(v,2)+'</strong>':f(v,2);
  return text(v||'—');
 })))+'</div>'+pager);
}
function yardPeriod(rows,from,to,q,include,source){
 const raw=rows.map(x=>x.raw),timed=raw.filter(r=>r[29]);
 const dayCount=1+(Date.parse(to)-Date.parse(from))/86400000;
 const hours=Array.from({length:24},(_,i)=>i);
 const arrivals=source.filter(r=>r[29]&&r[0]>=from&&r[0]<=to&&TempoCiclo.matches(r,mapping,{modal:q.modal})&&
  (!q.dimension||yardDestination(r)===q.dimension)&&(include||(!missingYard(r)&&(!Number.isFinite(r[31])||yardValid(r)))));
 const averages=[...group(arrivals,yardDestination)].map(([site,rs])=>{
  const bins=hours.map(()=>0);
  for(const r of rs)bins[Number(r[29].slice(11,13))]++;
  return [yardName(site),...bins.map(n=>n/dayCount),rs.length/dayCount];
 }).sort((a,b)=>b[25]-a[25]);
 const cols=['Destino',...hours.map(hour),'Total/dia'];
 baseSheet('Chegadas médias por hora',cols,averages);
 const peak=Math.max(.01,...averages.flatMap(a=>a.slice(1,25)));
 const heat=panel('Chegadas por hora e destino · média diária','Chegadas no início do T4 divididas por '+dayCount+' dias corridos, incluindo dias sem chegada. A contagem inclui inícios sem duração, como no Diário.',
 table(cols,averages.map(a=>a.map((v,i)=>{
  if(!i)return text(v);
  if(i===25)return '<strong>'+f(v,2)+'</strong>';
  const [bg,fg]=heatColor(v,peak);
  return '<span style="display:block;background:'+bg+';color:'+fg+'">'+(v?f(v,2):'—')+'</span>';
 })),'field-arrivals yard-arrivals yard-mean'));
 const bySite=[...group(raw,yardDestination)].sort(([a],[b])=>yardName(a).localeCompare(yardName(b),'pt-BR'));
 const days=dayCount<=3660?Array.from({length:dayCount},(_,i)=>new Date(Date.parse(from)+i*86400000).toISOString().slice(0,10)):[...new Set(raw.map(r=>r[0]))].sort();
 const factory=key=>/^(MA01|OR01|MA20|MA34|PUMA|MONTE ALEGRE|BALANÇA AEROPORTO|ESTRADA E)$/i.test(key);
 function trend(plant){
  const sites=bySite.filter(([k])=>k!=='Sem destino'&&factory(k)===plant);
  if(!sites.length)return '';
  const palette=['#176d56','#305cad','#bf5b13','#8444a1','#008794','#b43155','#766b17','#475258'];
  const traces=sites.map(([site,rs],i)=>{
   const groups=group(rs,r=>r[0]);
   return {name:yardName(site),color:palette[i%palette.length],values:days.map(d=>{
    const list=groups.get(d);
    return list?{n:list.length,v:mean(series(list,31))}:null;
   })};
  });
  const title=plant?'Fábricas / pátios de curta distância':'Pátios externos';
  const w=Math.max(480,days.length*40+65),step=(w-58)/days.length;
  const max=Math.max(20,...traces.map(t=>t.values.reduce((m,p)=>p?Math.max(m,Math.ceil(p.v/20)*20):m,0)));
  const X=i=>44+(i+.5)*step,Y=v=>198-174*v/max;
  let svg='';
  for(let i=0;i<=4;i++){
   const v=max*i/4;
   svg+='<path d="M40 '+Y(v)+'H'+(w-10)+'" stroke="#dfe8e3"/><text x="19" y="'+(Y(v)+4)+'">'+v+'</text>';
  }
  days.forEach((d,i)=>{svg+='<text x="'+X(i)+'" y="219">'+dateBr(d).slice(0,5)+'</text>'});
  let dots='';
  for(const t of traces){
   let path='';
   t.values.forEach((p,i)=>{
    if(!p)return;
    const x=X(i),y=Y(Math.max(0,p.v));
    const connected=t.values[i-1]&&Date.parse(days[i])-Date.parse(days[i-1])===86400000;
    path+=(connected?'L':'M')+x+' '+y;
    dots+='<circle cx="'+x+'" cy="'+y+'" r="3.8" fill="'+t.color+'" stroke="white" stroke-width="1.2"><title>'+text(t.name)+' · '+dateBr(days[i])+' · '+f(p.v,2)+' min · '+p.n+' viagens</title></circle>';
   });
   svg+='<path class="yard-series" d="'+path+'" fill="none" stroke="'+t.color+'" stroke-width="2.2" stroke-linejoin="round"/>';
  }
  svg+=dots;
  baseSheet('T4 diário · '+(plant?'Fábricas e curta':title),['Dia',...traces.map(t=>t.name)],days.map((d,i)=>[d,...traces.map(t=>t.values[i]?.v??null)]));
  return panel('Tempo diário por origem · '+title,'T4 médio em minutos por local de descarga. Passe o cursor nos pontos para ver o tempo e o volume.',
   legend(traces.map(t=>[t.color,text(t.name)]))+
   '<div class="plot-scroll"><svg role="img" aria-label="T4 diário · '+title+'" viewBox="0 0 '+w+' 230" style="min-width:'+w+'px;width:100%;height:230px;font:11px system-ui;text-anchor:middle;fill:#364e44">'+svg+'</svg></div>');
 }
 const both=[trend(true),trend(false)].filter(Boolean);
 return (both.length===2?'<div class="yard-pair">'+both.join('')+'</div>':both.join(''))+heat+stageInsights(raw,true)+yardScatter(timed,q);
}
function yardMaps(rows,from,to,q,include){
 const periodDays=(Date.parse(to)-Date.parse(from))/86400000+1;
 const days=periodDays<=3660?Array.from({length:periodDays},(_,i)=>new Date(Date.parse(from)+i*86400000).toISOString().slice(0,10)):[...new Set(rows.map(r=>r.day))].sort();
 const hours=Array.from({length:24},(_,i)=>hour(i)),totals=hours.map(()=>0);
 const daily=[...group(rows,x=>x.unit)].map(([site,list])=>{
  const groups=group(list,x=>x.day);
  const cells=days.map(day=>{
   const trips=groups.get(day);
   return trips?{avg:mean(trips.map(x=>x.time)),n:trips.length}:null;
  });
  const loss=list.reduce((sum,x)=>sum+Math.max(0,x.time-dropGoal),0);
  return {site,cells,loss,above:cells.filter(c=>c&&c.avg>60).length,active:groups.size};
 }).sort((a,b)=>b.loss-a.loss||a.site.localeCompare(b.site));
 const colors=['#c2e3d3','#e5f3eb','#fce6cb','#f7c1ac'];
 const dayLabel=d=>dateBr(d).slice(0,from.slice(0,4)===to.slice(0,4)?5:10);
 const dailyTable=table(['Destino',...days.map(dayLabel),'Dias > 60 min'],daily.map(({site,cells,above,active})=>[
  text(yardName(site)),...cells.map(c=>c?
   '<span style="background:'+colors[c.avg<=45?0:c.avg<=60?1:c.avg<=90?2:3]+'">'+f(c.avg,1)+'<small>'+f(c.n,0)+' viag.</small></span>':'<span>—</span>'),
  '<strong>'+above+' de '+active+'</strong>'
 ]),'yard-map');
 const byDay=panel('Tempo diário por destino','T4 médio em minutos e viagens por dia. A última coluna compara os dias acima de 60 minutos com os dias com movimento.',
  dailyTable+legend(['Até 45 min','Acima de 45 até 60','Acima de 60 até 90','Acima de 90 min'].map((v,i)=>[colors[i],v])));
 // A matriz de entradas segue o início real do T4, inclusive nas viradas do período.
 const sites=new Map();
 let before=0,after=0;
 for(const r of rawTempo()){
  if(!r[29]||!r[30]||!Number.isFinite(r[31])||(!include&&!yardValid(r))||!TempoCiclo.matches(r,mapping,{modal:q.modal}))continue;
  const site=yardDestination(r);
  if(q.dimension&&q.dimension!==site)continue;
  const start=r[29].slice(0,10),end=r[30].slice(0,10),h=Number(r[29].slice(11,13));
  if(start<from&&end>=from&&end<=to)before++;
  if(start<from||start>to||!Number.isInteger(h)||h<0||h>23)continue;
  if(end>to)after++;
  if(!sites.has(site))sites.set(site,{site,bins:hours.map(()=>0),n:0});
  const item=sites.get(site);
  item.bins[h]++;item.n++;totals[h]++;
 }
 const arrivals=[...sites.values()].sort((a,b)=>b.n-a.n||a.site.localeCompare(b.site));
 const peak=arrivals.reduce((v,item)=>Math.max(v,...item.bins),1);
 const n=totals.reduce((a,b)=>a+b,0);
 const cols=['Destino',...hours,'Total'];
 const arrivalTable=table(cols,[...arrivals.map(({site,bins,n})=>[text(yardName(site)),...bins.map(v=>{
  const t=v/peak;
  return '<span style="background:rgba(23,108,78,'+(.05+.89*t)+');color:'+(t>.64?'white':'#142e25')+'">'+(v?f(v,0):'·')+'</span>';
 }),'<strong>'+f(n,0)+'</strong>']),['Entradas',...totals.map(v=>'<strong>'+f(v,0)+'</strong>'),'<strong>'+f(n,0)+'</strong>']],'yard-map yard-volume');
 if(baseAudit){
  baseSheet('T4 por destino e dia',['Código','Destino','Dia','T4 médio (min)','Viagens','Acima de 60 min'],daily.flatMap(({site,cells})=>cells.flatMap((c,i)=>c?[[site,yardName(site),days[i],c.avg,c.n,c.avg>60]]:[])));
  baseSheet('Entradas T4 por hora',cols,[...arrivals.map(x=>[yardName(x.site),...x.bins,x.n]),['Entradas',...totals,n]]);
 }
 return '<div class="yard-maps">'+byDay+panel('Chegadas por hora e destino · volume acumulado',f(n,0)+' entradas pelo início do T4 no período. A cor indica o volume. Só entram viagens encerradas com duração conhecida.',
  arrivalTable+'<p class="yard-crossing">Entraram antes do período e terminaram nele · <b>'+f(before,0)+'</b>. Entraram no período e terminaram depois · <b>'+f(after,0)+'</b>.</p>')+'</div>';
}
function accumulated(route,events,header){
 const loading=route==='carga',q=accFilters[route],target=loading?goal:dropGoal;
 const label=loading?'carregamento':'descarga',unit=loading?'Grua':'Destino';
 if(!wideTempo())return header+note('Importe o extrato Klaze + Maxtrack com os horários das etapas.');
 if(remoteConfig&&configVersion===null)return header+note(configMessage)+(yardConfigError?'<button data-retry-yard>Recarregar parâmetros</button>':'');
 const include=q.outliers==='incluir';
 const yardSource=loading?[]:datedTempo().filter(hasT4);
 let rows=[];
 if(loading){
  const reviewed=fieldReview(events);
  for(const [id,x] of reviewed){
   if(x.reason)continue;
   const r=x.raw;
   rows.push({id,day:r[0],unit:TempoCiclo.craneFor(r),origin:r[8]||'Sem mesorregião',time:x.duration,hour:x.arrival.slice(11,13),raw:r});
  }
 }else{
  for(const r of yardSource){
   if(!(include?Number.isFinite(r[31]):yardValid(r)))continue;
   rows.push({id:r[1],day:r[0],unit:yardDestination(r),origin:r[38]||r[8]||'Sem origem',time:r[31],hour:r[29]?.slice(11,13),raw:r});
  }
 }
 const display=v=>loading?v:yardName(v);
 const dates=[...new Set(loading?rows.map(r=>r.day):yardSource.map(r=>r[0]))].sort();
 const from=q.from||dates[0]||'',to=q.to||dates.at(-1)||'';
 const inRange=rows.filter(x=>x.day>=from&&x.day<=to);
 const choices=loading?related(inRange,q,{dimension:x=>x.unit}):yardChoices(inRange.map(x=>x.raw),q);
 const names=choices.dimension;
 const controls=(loading?tempoModels({from,to,grua:q.dimension}):'')+'<div class="filters">'+
 (loading?'':yardModal('acc-modal',q.modal,choices.modal)+select('acc-outliers','Outliers T4',include?'incluir':'excluir',[['excluir','Excluir outliers'],['incluir','Incluir outliers']]))+
 '<label>De<input type="date" data-change="acc-from" value="'+text(from)+'"></label><label>Até<input type="date" data-change="acc-to" value="'+text(to)+'"></label>'+
 select('acc-dimension',unit,q.dimension,[['','Todos'],...names.map(n=>[n,display(n)])])+
 (loading&&q.dimension&&!exportingReport?`<button data-hours="${text(q.dimension)}" data-from="${text(from)}" data-to="${text(to)}">Horas por status</button>`:'')+'<button data-acc-clear>Todo o período</button></div>';
 rows=rows.filter(r=>(loading||TempoCiclo.matches(r.raw,mapping,{modal:q.modal}))&&r.day>=from&&r.day<=to&&(!q.dimension||r.unit===q.dimension));
 if(!rows.length)return header+controls+note(from>to?'A data inicial deve vir antes da final.':'Sem viagens válidas para os filtros selecionados.')+(!loading&&from&&to&&from<=to?yardMaps([],from,to,q,include):'');
 if(loading){
  const metrics=loadingMetrics(rows,activeOptions());
  for(const row of rows){
   const m=metrics.get(row.id);
   row.observed=row.time;row.time=m.time;row.tie=m.tie;row.filled=m.filled;
   row.values=[16,19,22].map((key,i)=>{
    const v=row.raw[key],[lo,hi]=rules[i];
    if(!i&&tempoOptions.critical==='off')return 0;
    if(!Number.isFinite(v))return i<2?0:null;
    return tempoOptions.trim==='on'&&(lo!=null&&v<lo||hi!=null&&v>hi)?null:v;
   }).concat(m.tie);
  }
 }
 const model2=loading&&tempoFilters.method==='model2';
 const method=model2?'Cada dia com viagens válidas tem o mesmo peso na média mensal e no período.':'Cada viagem válida tem o mesmo peso na média.';
 function stats(rs){
  const times=rs.map(r=>r.time);
  const avg=model2?mean([...group(rs,r=>r.day).values()].map(a=>mean(a.map(r=>r.time)))):mean(times);
  const excess=times.reduce((s,v)=>s+Math.max(0,v-target),0)/60;
  return {avg,n:rs.length,p90:percentile(times,.9),loss:excess,ok:100*times.filter(v=>v<=target).length/times.length};
 }
 const sets=key=>[...group(rows,key)].map(([k,rs])=>[k,stats(rs)]).sort(([a],[b])=>a.localeCompare(b));
 const months=sets(r=>r.day.slice(0,7)),days=sets(r=>r.day),places=sets(r=>r.unit),origins=loading?sets(r=>r.origin):[];
 const total=stats(rows),worst=days.reduce((a,b)=>a[1].avg>=b[1].avg?a:b);
 const dateLabel=k=>k.length===7?(loading?k.slice(5)+'/'+k.slice(2,4):['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'][Number(k.slice(5))-1]+'-'+k.slice(2,4)):dateBr(k).slice(0,5)+(from.slice(0,4)===to.slice(0,4)?'':'/'+k.slice(2,4));
 const minutes=v=>f(v,2)+' min',pct=v=>f(v,1)+'%',hours=v=>f(v,2)+' h';
 const plotTime=(items,period)=>panel('Tempo de '+label+' '+period,'Média em minutos · linha tracejada na meta de '+(loading?min(target):Math.round(target)+' min'),
  combo(items.map(([k])=>dateLabel(k)),items.map(([,s])=>[s.avg]),items.map(([,s])=>s.n),['Tempo médio'],target,!loading&&period==='mensal',false,!loading,loading,!loading));
 const pair=(a,b)=>'<div class="op-pair">'+a+b+'</div>';
 function ranking(items,title,format){
  const top=items.slice().sort((a,b)=>b[1].loss-a[1].loss).filter(([,s])=>s.loss>0).slice(0,8);
  return panel(title,'Até oito maiores somas dos minutos acima da meta, convertidos em horas.',top.length?'<div class="yard-bars">'+top.map(([k,s])=>
   '<div><div><strong>'+text(format(k))+'</strong><span>'+hours(s.loss)+' · '+s.n+' viagens</span></div><div class="yard-track"><i style="width:'+100*s.loss/top[0][1].loss+'%"></i></div></div>').join('')+'</div>':note('Nenhuma viagem acima da meta.'));
 }
 function matrix(items,title,first,format,exportOnly=false){
  const cols=[first,'Viagens','Média (min)','P90 (min)','Na meta (%)','Horas perdidas'];
  baseSheet(title,cols,items.map(([k,s])=>[format(k),s.n,s.avg,s.p90,s.ok,s.loss]));
  if(exportOnly)return;
  return panel(title,'P90 indica o tempo abaixo do qual ficam 90% das viagens.',table(cols,items.map(([k,s])=>[text(format(k)),f(s.n,0),f(s.avg,2),f(s.p90,2),pct(s.ok),f(s.loss,2)])));
 }
 baseParams({Modal:(loading?activeOptions().modal:q.modal)||'Todos','Período':from+' a '+to,'Média':method,'Meta (min)':target,[unit]:q.dimension||'Todos'});
 if(!loading&&baseAudit){exportRanges(rows.map(x=>x.raw));baseParams({'Incluir outliers T4':include,'Limites T4':rangeLabel(q.dimension)});}
 if(baseAudit)baseSheet('Viagens do acumulado',['Dia','ID Klaze',unit,'Origem','Hora de início','Minutos','Excesso min',...(loading?[...fieldNames,'T2 antes do preenchimento','Amarração original','Amarração estimada pela média do dia']:[])],rows.map(r=>[r.day,r.id,r.unit,r.origin,r.hour,r.time,Math.max(0,r.time-target),...(loading?[...r.values,r.observed,r.raw[25],r.filled]:[])]));
 if(loading&&baseAudit){
  matrix(months,'Resultados mensais','Mês',dateLabel,true);
  matrix(places.slice().sort((a,b)=>b[1].loss-a[1].loss),'Desempenho por grua',unit,display,true);
 }
 const byHour=sets(r=>r.hour||'Sem hora');
 const composition=loading?fieldNames.map((_,i)=>{
  const avg=rs=>rs.reduce((s,r)=>s+(r.values[i]??0),0)/rs.length;
  return model2?mean([...group(rows,r=>r.day).values()].map(avg)):avg(rows);
 }):[];
 const delay=days.map(([,s])=>s.loss);
 const mainCards=[['Tempo médio',minutes(total.avg)],['Viagens',f(total.n,0)],['Dentro da meta',pct(total.ok)]];
 const lossCard=['Horas perdidas',hours(total.loss)];
 const cards=loading?'<div class="load-summary">'+kpis([...mainCards,lossCard,
  ...fieldNames.flatMap((name,i)=>i===0&&tempoOptions.critical==='off'?[]:[[name,minutes(composition[i])]])])+'</div>':
  kpis([...mainCards,['P90',minutes(total.p90)],lossCard,['Maior média diária',minutes(worst[1].avg),dateBr(worst[0])]]);
 const trends=pair(plotTime(months,'mensal'),plotTime(days,'diário'));
 const overview=loading?cards+trends:cards+trends.replace('class="op-pair"','class="op-pair yard-periods"')+yardPeriod(rows,from,to,q,include,yardSource);
 return header+controls+overview+
 note(method+(loading?' A composição segue a mesma média do T2. '+tieNote(rows):' A meta, o P90 e as horas perdidas são avaliados por viagem.'))+
 (loading?
 pair(ranking(places,'Horas perdidas por '+unit.toLowerCase(),display),ranking(origins,'Horas perdidas por mesorregião',k=>k)):ranking(places,'Horas perdidas por destino',display))+
 pair(panel('Horas perdidas por dia','Excesso individual sobre a meta, em horas.',combo(days.map(([d])=>dateLabel(d)),delay.map(v=>[v]),days.map(([,s])=>s.n),['Horas perdidas'],null,false,false,false,true)),
 panel('Tempo médio por hora de chegada','Barras em minutos e linha de volume de viagens.',combo(byHour.map(([k])=>k==='Sem hora'?k:k+'h'),byHour.map(([,s])=>[s.avg]),byHour.map(([,s])=>s.n),['Média'],target,false,false,false,true)))+
 (loading?'':matrix(places.sort((a,b)=>b[1].loss-a[1].loss),'Desempenho por destino',unit,display))+
 '<details><summary>Conferir resultados de cada dia</summary>'+matrix(days,'Resultados diários','Dia',dateBr)+'</details>'+(loading?'':yardMaps(rows,from,to,q,include));
}

function tempoOperationalDay(rows,route){
 const isLoad=route==='carga', step=isLoad?2:4;
 const header=operationHead(route);
 if(location.hash.split('/')[2]==='acumulado')return accumulated(route,rows,header);
 if(!isLoad&&wideTempo())return dailyYard(header);
 const loading=isLoad&&wideTempo();
 const contracts=loading?datedTempo().filter(r=>TempoCiclo.matches(r,mapping,activeOptions())):[];
 if(!rows.length&&!contracts.length)return header+(loading?tempoModels()+note('Sem registros.'):tempoImportPrompt());
 const filters=tempoDayFilters[route];
 const matching=rows.filter(r=>r[4]===step);
 const earliest=list=>list.reduce((a,r)=>r[6]&&(!a||r[6]<a)?r[6]:a,'');
 const groups=TempoCiclo.group(matching,(r)=>r[1]??r);
 const operationDay=list=>wideTempo()?list[0][0]:earliest(list).slice(0,10)||(isLoad?list.map(r=>r[0]).filter(Boolean).sort()[0]:'');
 const datedIds=loading?contracts:isLoad?rows.filter(r=>r[1]):[];
 const dates=[...new Set([...groups.values()].map(operationDay).concat(datedIds.map(r=>r[0])).filter(Boolean))].sort();
 if(!dates.length)return header+note('A MAX não tem horários válidos para esta etapa.');
 const day=dates.includes(filters.day)?filters.day:dates.at(-1), normalized=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
 const excludeOutliers=!wideTempo()&&filters.outliers!=='incluir';
 const sumValid=list=>list.some(r=>Number.isFinite(r[8]))?sum(list,8):null;
 const priorDate=new Date(Date.parse(day+'T00:00:00Z')-86400000).toISOString().slice(0,10);
 const priorRows=[],priorCandidates=new Map();
 const adapted=[], candidates=new Map(), eventAudit=[];
 for(const list of groups.values()){
  const refDay=operationDay(list),prior=loading&&refDay===priorDate;
  if(!prior&&refDay!==day)continue;
  const arrival=earliest(list), first=list[0], load=list.filter(r=>normalized(r[5])==='carregamento');
  const crane=loading?TempoCiclo.craneFor(first.raw):load.find(r=>r[2])?.[2]??list.find(r=>r[2])?.[2]??'Sem grua';
  const used=isLoad&&excludeOutliers?list.filter(r=>!TempoCiclo.fieldOutlier(normalized(r[5]),r[8])):list;
  const duration=sumValid(used);
  const reason=loading?fieldExclusion(arrival,duration):!isLoad?'':!first[1]?'sem ID':!arrival?'sem horário de chegada':duration===null||(excludeOutliers&&duration<0)?
   (!used.length?'só com apontamentos excluídos por outlier':'sem duração válida'):'';
  if(baseAudit&&!prior){
   const destination=list.find(r=>r[19])?.[19]??'Sem destino informado';
   const kept=new Set(used);
   if(!filters.dimension||filters.dimension===(isLoad?crane:destination))for(const r of list){
    const outlier=r.raw?r[8]==null&&r.sourceMinutes!=null&&!(normalized(r[5])==='fila critica de carga'&&tempoOptions.critical==='off'):TempoCiclo.fieldOutlier(normalized(r[5]),r[8]);
    eventAudit.push([...columnsOf.tempo.map((_,i)=>r[i]),day,arrival,crane,destination,outlier,kept.has(r)&&!reason&&r[8]!=null,reason||(outlier?'outlier de etapa 2':r.raw&&normalized(r[5])==='fila critica de carga'&&tempoOptions.critical==='off'?'fila crítica desativada':null)]);
   }
  }
  if(isLoad){
   if(first[1])(prior?priorCandidates:candidates).set(first[1],{crane,reason});
   if(reason)continue;
  }
  const dimensions=i=>list.find(r=>r[i])?.[i];
  const row=[];
  row[0]=refDay;row[1]=first[1]??'Sem ID';row[2]=dimensions(16)??'Sem modal';row[3]=dimensions(17)??'Sem mesorregião';
  row[4]=dimensions(18)??'Sem bloco';row[5]=crane;row[7]=dimensions(3)??'Sem prefixo';
  row[11]=isLoad?duration:null;row[13]=isLoad?null:duration;
  fieldPartKeys.forEach((part,i)=>{row[fieldOrder[i]]=sumValid(used.filter(r=>normalized(r[5])===part));});
  row[18]=arrival;row[21]=used.map(r=>[r[6],r[7],fieldPartKeys.indexOf(normalized(r[5])),r[8]]);row[22]=dimensions(19)??'Sem destino informado';row[23]=arrival;
  if(loading){row.raw=first.raw;row[3]=first.raw[8]?.trim()||'Sem mesorregião';}
  (prior?priorRows:adapted).push(row);
 }
 if(isLoad){
  for(const r of datedIds){
   if(r[0]!==day||candidates.has(r[1]))continue;
   if(loading){
    candidates.set(r[1],{crane:TempoCiclo.craneFor(r),unlinked:!r[2],reason:r[2]?'sem dados de campo no dia':'sem ID Maxtrack'});
    continue;
   }
   const field=groups.get(r[1]);
   const crane=field?.find(line=>line[2]&&normalized(line[5])==='carregamento')?.[2]??field?.find(line=>line[2])?.[2]??r[2];
   candidates.set(r[1],{crane:crane??'Sem grua',reason:field?'sem chegada de campo no dia':'sem dados de campo no dia'});
  }
 }
 const dimension=isLoad?5:22;
 const values=[...new Set(isLoad?[...candidates.values()].map(r=>r.crane):adapted.map(r=>r[dimension]))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 if(!values.includes(filters.dimension))filters.dimension='';
 const options=asOptions(values);
 const arrivals=loading?uniqueFieldArrivals(adapted,candidates):adapted;
 const tokens=loading?idTokens(filters.search):[];
 const dayRecords=new Map(contracts.filter(r=>r[0]===day).map(r=>[r[1],r]));
 const accepts=id=>{
  if(!loading)return true;
  const r=dayRecords.get(id);
  return !!r&&(!tokens.length||tokens.some(q=>idMatches(r,q)));
 };
 const chosen=arrivals.filter(r=>accepts(r[1])&&(!filters.dimension||r[dimension]===filters.dimension));
 if(loading){
  const metrics=loadingAdjustments(chosen.map(r=>({raw:r.raw,time:r[11],tie:r[17]})));
  for(const r of chosen){
   const m=metrics.get(r[1]);
   r.observed=r[11];r.filled=m.filled;r.tie=m.tie;r[11]=m.time;r[17]=m.tie;
   if(r.raw[19]==null)r[14]=0;
   if(r.raw[16]==null||tempoOptions.critical==='off')r[15]=0;
  }
 }
 const trace=traceIds(tokens,new Set(chosen.map(r=>r[1])),(r,d)=>{
  if(d!==day)return 'Data do modelo · '+dateBr(d);
  return scopeReason(r,activeOptions())||(filters.dimension&&filters.dimension!==TempoCiclo.craneFor(r)?'Filtro de grua':candidates.get(r[1])?.reason||'Sem etapa válida');
 });
 tempoAgenda=isLoad?{rows:chosen,day,loading}:null;
 const controls='<div class="filters">'+select('tempo-operation-day','Dia',day,dates.map(d=>[d,dateBr(d)]))+
  select('tempo-operation-dimension',isLoad?'Grua Carregada':'Destino',filters.dimension??'',options)+
  (loading?idInput('tempo-operation-search',filters.search):'')+
  (isLoad&&!wideTempo()?select('tempo-operation-outliers','Outliers da etapa 2',excludeOutliers?'excluir':'incluir',[['excluir','Excluir apontamentos'],['incluir','Incluir apontamentos']]):'')+'</div>';
 if(baseAudit){
  baseParams({Dia:day,...(loading?{...activeOptions(),Modelo:tempoFilters.method}:{}),[isLoad?'Grua Carregada':'Destino']:filters.dimension,Etapa:step,'Excluir outliers':loading?tempoOptions.trim==='on':isLoad&&excludeOutliers,'Meta campo min':goal,'Meta descarga min':dropGoal});
  if(loading)baseParams({'Busca de IDs':filters.search});
  if(loading)for(const event of eventAudit){
   if(candidates.get(event[1])?.reason==='chegada duplicada'){
    event[event.length-2]=false;event[event.length-1]='chegada duplicada';
   }
  }
  baseSheet('Apontamentos e exclusões',[...columnsOf.tempo,'Dia do painel','Chegada','Grua da viagem','Destino consolidado','Outlier etapa 2','Usado no cálculo','Motivo exclusão'],eventAudit.filter(r=>accepts(r[1])));
  if(loading){
   baseParams({'Média do painel (min)':mean(series(chosen,11)),'Conferência do T2':'Em Viagens consolidadas, selecione a coluna A e consulte Média no Excel.',
    'T2 individual':'Soma das parcelas válidas antes do preenchimento. '+fillNote,
    'Viagens válidas (N)':chosen.length,'Soma do T2 (min)':sum(chosen,11)});
   baseSheet('Viagens consolidadas',['T2 para média do painel (min)','T2 individual (min)','ID viagem','ID Maxtrack','Dia','Chegada etapa 2','Grua Carregada','grua_programada_klaze','Grua Klabin','Prefixo','Fila crítica min','Fila min','Carregamento min','Fila + carga válida min','Amarração min','Modal','Mesorregião','Bloco','Talhão','Destino','Intervalos de carga','Amarração original min','Amarração estimada pela média do dia','Fila crítica original','Fila original'],
    chosen.map(r=>[r[11],r.observed,r[1],r.raw[2],day,r[18],r[5],r.raw[4],r.raw[36],r[7],r[15],r[14],r[16],r[14]!=null||r[16]!=null?(r[14]??0)+(r[16]??0):null,r[17],r[2],r[3],r[4],r.raw[9],r[22],r[21],r.raw[25],r.filled,r.raw[16],r.raw[19]]));
  }else baseSheet('Viagens consolidadas',columnsOf.cycleTrip,chosen);
  if(isLoad)baseSheet('Auditoria de IDs',['ID viagem','Grua Carregada','Integrado','Entrou no painel','Motivo exclusão'],
   [...candidates].filter(([id,c])=>accepts(id)&&(!filters.dimension||c.crane===filters.dimension)).map(([id,c])=>[id,c.crane,!c.unlinked,!c.reason,c.reason]));
 }
 if(!isLoad)return header+controls+dropDay(chosen,false);
 const scoped=[...candidates].filter(([id,c])=>accepts(id)&&(!filters.dimension||c.crane===filters.dimension)).map(([,c])=>c);
 const integrated=scoped.filter(r=>!r.unlinked);
 const exclusions=TempoCiclo.group(integrated.filter(r=>r.reason),r=>r.reason);
 const reasons=[...exclusions].map(([reason,rs])=>f(rs.length,0)+' '+(reason==='chegada duplicada'&&rs.length>1?'chegadas duplicadas':reason));
 const ratio=n=>scoped.length?Math.floor(100*n/scoped.length)+'%':'—';
 const priorValid=loading?uniqueFieldArrivals(priorRows,priorCandidates):[];
 const carry=loading&&dateModel==='loading'?priorValid.filter(r=>
  (!filters.dimension||r[5]===filters.dimension)&&(!tokens.length||tokens.some(q=>idMatches(r.raw,q)))&&
  fieldIntervals(r).some(([start,end,,minutes])=>end?.slice(0,10)>=day||start&&minutes>0&&Date.parse(start+'Z')+minutes*60000>=Date.parse(day+'T00:00:00Z'))):[];
 const previous=loading?{day:priorDate,worst:rankMean(priorValid.filter(r=>r[5]!=='Sem grua'&&(!filters.dimension||r[5]===filters.dimension)),5,16)[0]}:null;
 if(baseAudit&&previous?.worst)baseSheet('Maior média anterior',['Dia','Grua Carregada','ID','Bloco programado','Carga T2.3 min'],previous.worst.list.map(r=>[priorDate,r[5],r[1],r[4],r[16]]));
 const free=loading?chosen.filter(r=>r.raw[19]==null||r.raw[19]>=0&&r.raw[19]<=5).length:0;
 const audit=loading?[
  [operationalDate()?'Registros com '+dateDescription():'Nº de registros',f(scoped.length,0)],
  ['Nº registros integrados',operationalDate()?'—':f(integrated.length,0),operationalDate()?'':'Aderência da integração · '+ratio(integrated.length)],
  ['Nº registros excluídos',f(integrated.length-chosen.length,0),reasons.join(' · ')],
  ['Nº registros válidos',f(chosen.length,0),operationalDate()?'':'Aderência total · '+ratio(chosen.length)],
  ['Chegaram sem fila',chosen.length?f(100*free/chosen.length)+'%':'—',free+' de '+chosen.length+' válidos'],
  ['Nº registros &gt; meta',f(chosen.filter(r=>r[11]>goal).length,0),f(chosen.filter(r=>r[11]>90).length,0)+' registros &gt; 90 min · Meta '+min(goal)]
 ]:[['Total de registros',f(scoped.length,0)],['Total de registros excluídos',f(scoped.length-chosen.length,0),reasons.join(' · ')]];
 return header+(wideTempo()?tempoModels({from:day,to:day,grua:filters.dimension}):'')+controls+trace+fieldDay(chosen,day,[filters.dimension,(wideTempo()?tempoOptions.trim==='on':excludeOutliers)?'Outliers excluídos':'Outliers incluídos'],audit,wideTempo()&&tempoFilters.method==='model2',loading,previous,carry);
}
function baseTempoTrips(all,trips,summary,filters){
 baseParams(filters);
 const selected=new Set(summary.selected);
 if(wideTempo())baseParams({'Conferência do T2':'Em Viagens Tempo de Ciclo, a coluna J mostra o T2 real de cada viagem válida. Células vazias não entram na média.',
 'T2 válidos':summary.fieldTrips.length,'T2 médio (min)':summary.steps[1],
 'Cálculo do período':filters.method==='model2'?'Para vários dias, tire a média da coluna T2 (min) na aba Conferência Modelo 2. Cada dia válido tem o mesmo peso.':'Média da coluna J em Viagens Tempo de Ciclo.'});
 const passes=(t,key)=>!filters[key]||t[key]===filters[key];
 const sameScope=t=>(!filters.from||t.day>=filters.from)&&(!filters.to||t.day<=filters.to)&&['grua','prefix','operator'].every(k=>passes(t,k));
 const matching=all.filter(sameScope);
 const perLine=new Map(), current=new Map();
 trips.forEach((t,i)=>{
  const key=i+1;
  for(const r of t.rows)perLine.set(r,{key,selected:selected.has(t)});
  current.set(t,key);
 });
 baseSheet('Viagens Tempo de Ciclo',['Chave da viagem na exportação','Dia da viagem','ID viagem','Grua Carregada','Prefixo','Operador','Etapas faltantes',
  'T1 min','T2 min',...(wideTempo()?['T2 para média do painel (min)','Situação T2']:[]),'T3 min','T4 min','Meta T1 min','Meta T2 min','Meta T3 min','Meta T4 min','Ciclo min','Estimado min','Distância km',
  'KM esperado','Delta KM','Entra após filtro etapas','Carregamento efetivo min','Delta ciclo min',...(wideTempo()?['Grua Klabin','grua_programada_klaze']:[])],
  trips.map(t=>[current.get(t),t.day,t.id,t.grua,t.prefix,t.operator,t.missing.join(', '),...t.time.slice(0,2),...(wideTempo()?[summary.contributions.get(t)??null,selected.has(t)?t.fieldReason||(summary.used&&!summary.contributions.has(t)?'Sem ciclo completo ou plano válido':'Válido'):'Filtro de etapas']:[]),...t.time.slice(2),...t.targets,t.cycle,t.estimate,t.km,t.expected,t.kmDelta,
   selected.has(t),TempoCiclo.loadingMinutes(t.rows),t.cycle!=null&&t.estimate!=null?t.cycle-t.estimate:null,...(wideTempo()?[t.rows[0].raw[36],t.rows[0].raw[4]]:[])]));
 baseSheet('Apontamentos MAX no recorte',[...columnsOf.tempo,'Dia viagem','Operador','Grua viagem','Prefixo viagem','Chave da viagem na exportação',
  'Passou os filtros MAX','Entra após filtro de etapas','Motivo exclusão'],matching.flatMap(t=>t.rows.map(r=>{
   const keep=perLine.get(r);
   const failures=Object.entries(TempoCiclo.columns).filter(([k,i])=>filters[k]&&TempoCiclo.flag(r,i)!==filters[k]).map(([k])=>k);
   return [...columnsOf.tempo.map((_,i)=>r[i]),t.day,t.operator,t.grua,t.prefix,keep?.key,!!keep,!!keep?.selected,keep?(keep.selected?'':'Etapas obrigatórias ausentes'):failures.join(', ')];
  })));
}
let distanceFilters={};
const kmLegs=[['Total do ciclo',33,35],['T1 · Trajeto vazio',44,45],['T3 · Trajeto carregado',46,47]];
function kmStats(rows,[,p,r]){
 let count=0,plan=0,real=0,absolute=0,avg=0,m2=0;
 for(const row of rows){
  if(!(row[p]>0&&row[r]>0))continue;
  count++;plan+=row[p];real+=row[r];
  const delta=row[r]-row[p],diff=delta-avg;
  absolute+=Math.abs(delta);
  avg+=diff/count;
  m2+=diff*(delta-avg);
 }
 return count?[count,plan/count,real/count,Math.max(0,100*(1-absolute/plan)),avg,Math.sqrt(Math.max(0,m2/count))]:[0,null,null,null,null,null];
}
function distanceLevels(scope){
 const names=['IDs','Programado','Realizado','Acurácia','Desvio médio','Desvio padrão'];
 const all=kmLegs.map(leg=>kmStats(scope,leg));
 const available=all[1][0]+all[2][0]>0;
 const legs=distanceFilters.view?distanceFilters.view==='legs':available;
 const status=kmLegs.map(([label],i)=>'<div><span>'+label+'</span><b>'+f(all[i][0],0)+' / '+f(scope.length,0)+'</b><small>viagens comparáveis</small></div>').join('');
 const coverage=panel('Cobertura das distâncias','Cada trecho exige quilômetros programados e realizados positivos no mesmo ID.',
  '<div class="km-coverage">'+status+'</div>'+
  (!available?note('Sem pares de distância por trecho neste recorte. A visão Total usa os quilômetros do ciclo. T1 e T3 ficam sem valor até a importação das distâncias por trecho.'):'')+
  '<details class="km-info"><summary>Campos de importação e fórmulas</summary><p>Na base 01 de Tempo de Ciclo, use as colunas <b>T1 programado (km)</b>, <b>T1 realizado (km)</b>, <b>T3 programado (km)</b> e <b>T3 realizado (km)</b>. Os tempos de viagem e a distância total não são rateados.</p><p>As matrizes mostram médias em km por viagem. Desvio = realizado − programado. Desvio padrão populacional dos desvios, em km. Acurácia = 100 × (1 − soma dos desvios absolutos ÷ soma dos km programados), com piso de 0%. Os totais são recalculados por ID. O gráfico diário usa somas.</p><p>O prefixo realizado tem prioridade sobre o programado. Para destino, usamos destino_realizado, depois destino_klaze. Arquivos anteriores usam Destino_SMART.</p></details>');
 const metrics=a=>a.map((v,i)=>'<span'+(i===4&&v?' class="'+(v>0?'km-over':'km-under')+'"':'')+'>'+(v==null?'—':(i===4&&v>0?'+':'')+f(v,i?1:0)+(i===3?'%':''))+'</span>').join('');
 const head=kmLegs.map(([n],i)=>'<div class="km-set km-set-'+i+'"><strong>'+n+'</strong>'+names.map(v=>'<span>'+v+'</span>').join('')+'</div>').join('');
 const body=stats=>stats.map((a,i)=>'<div class="km-set km-set-'+i+'">'+metrics(a)+'</div>').join('');
 const prefix=r=>r[6]||r[5]||'Sem prefixo';
 const matrix=dest=>{
  const sets=dest?[r=>r[37]||'Sem destino']:[r=>r[8]||'Sem mesorregião',r=>r[7]||'Sem bloco',prefix];
  const sheet=[];
  function branch(rows,level,path){
   const expandable=level<sets.length-1;
   return [...group(rows,sets[level])].sort(([a],[b])=>a.localeCompare(b,'pt-BR',{numeric:true})).map(([label,list])=>{
    const results=kmLegs.map(leg=>kmStats(list,leg));
    const route=[...path,label];
    if(baseAudit)sheet.push([...route,...Array(sets.length-route.length).fill(null),...results.flat()]);
    const row='<span class="km-label">'+text(label)+'</span>'+body(results);
    const cls='km-row depth-'+level;
    return expandable?'<details><summary class="'+cls+'">'+row+'</summary>'+branch(list,level+1,route)+'</details>':'<div class="'+cls+'">'+row+'</div>';
   }).join('');
  }
  const tree=branch(scope,0,[]);
  if(baseAudit)baseSheet(dest?'Matriz por destino':'Matriz por mesorregião',[...(dest?['Destino']:['Mesorregião','Bloco','Prefixo']),...kmLegs.flatMap(([name])=>names.map(n=>name+' · '+n))],sheet);
  return panel(dest?'Distância por destino':'Distância por mesorregião',dest?'Médias por local de destino · km por viagem':'Expanda a mesorregião e o bloco para ver os prefixos · km por viagem',
   '<div class="km-matrix"><div class="km-row km-header"><span class="km-label">'+(dest?'Destino':'Mesorregião / Bloco / Prefixo')+'</span>'+head+'</div>'+tree+
   '<div class="km-row km-sum"><span class="km-label">Total do recorte</span>'+body(all)+'</div></div>');
 };
 if(baseAudit)baseSheet('Trechos por ID',['Data','ID Klaze','Mesorregião','Bloco','Prefixo','Destino','T1 programado (km)','T1 realizado (km)','T3 programado (km)','T3 realizado (km)'],scope.map(r=>[r[0],r[1],r[8],r[7],prefix(r),r[37],r[44],r[45],r[46],r[47]]));
 return coverage+'<div class="km-levels"><div class="km-choice"><strong>Matrizes de desempenho</strong><label><input type="radio" name="km-view" data-change="km-view" value="total" '+(!legs?'checked':'')+'>Total</label><label><input type="radio" name="km-view" data-change="km-view" value="legs" '+(legs?'checked':'')+'>T1 e T3</label></div>'+matrix(false)+matrix(true)+'</div>';
}
function distanceDaily(days){
 const cap=days.reduce((m,d)=>Math.max(m,d[2],d[3]),1);
 const cell=68,w=days.length*cell,y=v=>226-184*v/cap;
 const points=days.map(([day,n,p,r],i)=>{
  const x=cell*(i+.5);
  return '<g><title>'+dateBr(day)+' · '+n+' viagens · Planejado '+f(p)+' km · Realizado '+f(r)+' km · Δ '+f(r-p)+' km</title>'+
   '<rect x="'+(x-20)+'" width="40" y="'+y(r)+'" height="'+(226-y(r))+'" rx="3" fill="#147757"/>'+
   svgText(x,21,f(Math.round(r),0))+svgText(x,245,iso(day))+'</g>';
 });
 const line=days.map((d,i)=>cell*(i+.5)+','+y(d[2])).join(' ');
 const dots=days.map(([day,n,p],i)=>'<circle cx="'+cell*(i+.5)+'" cy="'+y(p)+'" r="4" fill="#b95623" stroke="white"><title>'+dateBr(day)+' · Meta '+f(p)+' km</title></circle>');
 return panel('Planejado e realizado por dia','Quilômetros totais das viagens comparáveis · rótulos do realizado',
  legend([['#147757','Realizado · colunas'],['#b95623','Planejado · linha de meta']])+'<div class="plot-scroll"><svg class="plan-plot" width="'+w+'" height="256" viewBox="0 0 '+w+' 256" role="img" aria-label="Distância diária em km">'+points.join('')+'<polyline points="'+line+'" fill="none" stroke="#b95623" stroke-width="2.5"/>'+dots.join('')+'</svg></div>');
}
function distanceReport(){
 const header=heading('Análise de Distância','DMT TOTAL × Distância Total (Km)_maxtrack','');
 if(!wideTempo())return header+tempoImportPrompt();
 const rows=datedTempo(), filters=distanceFilters;
 const dimensions=[['meso','Mesorregião',r=>r[8]],['bloco','Bloco',r=>r[7]],['grua','Grua Carregada',TempoCiclo.craneFor],['destino','Destino',r=>r[37]],['prefixo','Prefixo',r=>r[6]||r[5]]];
 const choices=related(rows.filter(r=>(!filters.inicio||r[0]>=filters.inicio)&&(!filters.fim||r[0]<=filters.fim)),filters,Object.fromEntries(dimensions.map(([k,,get])=>[k,get])));
 const controls='<div class="filters">'+['inicio','fim'].map((key,i)=>'<label>'+['De','Até'][i]+'<input type="date" data-change="km-'+key+'" value="'+text(filters[key]||'')+'"></label>').join('')+
  dimensions.map(([key,label,get])=>select('km-'+key,label,filters[key]||'',asOptions(choices[key]))).join('')+
  '<button data-km-clear>Limpar filtros</button></div>';
 const scope=rows.filter(r=>(!filters.inicio||r[0]>=filters.inicio)&&(!filters.fim||r[0]<=filters.fim)&&dimensions.every(([key,,get])=>!filters[key]||get(r)===filters[key]));
 const valid=scope.filter(r=>[33,35].every(i=>Number.isFinite(r[i])&&r[i]>0));
 const delta=r=>r[35]-r[33];
 const stats=list=>{
  const plan=sum(list,33),real=sum(list,35);
  return [list.length,plan,real,real-plan,100*(real-plan)/plan,list.reduce((s,r)=>s+Math.max(0,delta(r)),0)];
 };
 const km=n=>f(n)+' km',signed=n=>(n>0?'+':'')+f(n);
 const totals=valid.length?stats(valid):null;
 const cards=kpis([['Viagens comparáveis',f(valid.length,0),f(scope.length-valid.length,0)+' sem par de km positivo'],['KM planejado',valid.length?km(sum(valid,33)):'—'],['KM realizado',valid.length?km(sum(valid,35)):'—'],
  ['Desvio líquido',valid.length?signed(totals[3])+' km':'—',valid.length?signed(totals[4])+'% do plano':''],['Acima do previsto',f(valid.filter(r=>delta(r)>0).length,0),valid.length?km(totals[5])+' excedentes':'']]);
 baseParams(filters);
 const columns=['Data','ID Klaze','Prefixo','Bloco','Mesorregião','KM planejado','KM realizado','Desvio (km)','Desvio (%)'];
 const detail=r=>[r[0],r[1],r[6]||r[5],r[7],r[8],r[33],r[35],delta(r),100*delta(r)/r[33]];
 baseSheet('Distância por viagem',columns,valid.map(detail));
 baseSheet('Sem par comparável',columns.slice(0,7),scope.filter(r=>!(r[33]>0&&r[35]>0)).map(r=>detail(r).slice(0,7)));
 const matrices=distanceLevels(scope);
 if(!valid.length)return header+controls+cards+matrices+note('Nenhuma viagem com as duas distâncias positivas neste recorte.');
 const groups=i=>[...group(valid,r=>r[i]||'Sem informação')].map(([name,list])=>[name,...stats(list)]);
 const days=groups(0).sort((a,b)=>a[0].localeCompare(b[0]));
 const blocks=groups(7).sort((a,b)=>b[6]-a[6]);
 const regions=groups(8).sort((a,b)=>b[6]-a[6]);
 const metrics=['Viagens','Planejado (km)','Realizado (km)','Δ km','Δ %','Excesso (km)'];
 for(const [name,data] of [['Dia',days],['Bloco',blocks],['Mesorregião',regions]])baseSheet('Distância por '+name,[name,...metrics],data);
 const change=n=>'<b style="color:'+(n>0?'#ab4624':'#137354')+'">'+signed(n)+'</b>';
 const trend=distanceDaily(days);
 const excess=regions.filter(r=>r[6]>0).slice(0,10);
 const top=panel('Excesso por mesorregião','Até 10 regiões com mais quilômetros acima do plano, sem compensar trajetos menores.',
  excess.length?rankBars(excess.map(r=>({label:r[0],value:r[6],color:'#b85d32'})),'value',km):note('Nenhuma viagem excedeu o plano.'));
 const breakdown=panel('Distância por bloco','Ordenação pelo excesso acumulado. O desvio líquido inclui trajetos menores que o planejado.',
  table(['Bloco',...metrics],blocks.map(([b,n,p,r,d,pct,x])=>[text(b),f(n,0),f(p),f(r),change(d),change(pct)+'%',f(x)])));
 const trips=valid.filter(r=>delta(r)>0).sort((a,b)=>delta(b)-delta(a)).slice(0,10);
 return header+controls+cards+trend+matrices+top+breakdown+
  panel('10 maiores excessos por viagem','Desvio percentual = (realizado − planejado) ÷ planejado × 100. A base de dados inclui as viagens desconsideradas em aba separada.',
   table(columns,trips.map(detail).map(([day,id,prefix,b,m,p,r,d,pct])=>[dateBr(day),...[id,prefix,b,m].map(x=>text(x||'—')),f(p),f(r),change(d),change(pct)+'%'])));
}
// A visão diária compara IDs completos. As médias dos dois lados usam os mesmos pesos.
function overviewStats(s,method){
 const complete=s.selected.filter(t=>Number.isFinite(t.cycle));
 const pairs=complete.filter(t=>t.estimate>0);
 const used=pairs.length?pairs:complete;
 const sets=method==='model2'?[...group(used,t=>t.day).values()]:[used];
 const avg=get=>used.length?mean(sets.map(a=>mean(a.map(get)))):null;
 const steps=tempoSteps.map((_,i)=>avg(t=>t.time[i]));
 const cycle=avg(t=>t.cycle),estimate=pairs.length?avg(t=>t.estimate):null;
 const lost=pairs.reduce((n,t)=>n+Math.max(0,t.cycle-t.estimate),0)/60;
 return {...s,used,pairs,lost,steps,cycle,estimate,cycleDelta:estimate==null?null:cycle-estimate,
  fieldTrips:used,contributions:new Map(used.map(t=>[t,t.time[1]])),unplanned:complete.length-pairs.length,avg};
}
const cycleSign=v=>v==null?'—':(v>0?'+':'')+f(v);
const cycleSvg=(w,h,body,label)=>'<svg class="overview-svg" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+text(label)+'">'+body+'</svg>';
const svgText=(x,y,value,color='#28453e',anchor='middle')=>'<text x="'+x+'" y="'+y+'" fill="'+color+'" text-anchor="'+anchor+'">'+text(value)+'</text>';
function planChart(title,rows,cap){
 const cell=rows.length===1?184:61,w=Math.max(1,rows.length)*cell;
 let bars='',line='',points='',prev=null;
 const y=n=>225-176*n/cap;
 rows.forEach(([day,s],i)=>{
  const x=cell*(i+.5),bw=Math.min(86,cell*.69),d=s.cycleDelta;
  bars+=svgText(x,16,'Δ '+cycleSign(d),d>0?'#b04f21':'#167556')+svgText(x,245,day.length===7?monthShort(day)+'/'+day.slice(2,4):iso(day));
  let start=0;
  s.steps.forEach((v,j)=>{
   if(!v)return;
   const a=y(start),b=y(start+=v);
   bars+='<rect x="'+(x-bw/2)+'" y="'+b+'" width="'+bw+'" height="'+Math.max(0,a-b)+'" fill="'+stageColors[j]+'"><title>'+tempoSteps[j]+' · '+min(v)+'</title></rect>';
   if(a-b>16&&(s.estimate==null||Math.abs((a+b)/2-y(s.estimate))>10))bars+=svgText(x,(a+b)/2+4,f(Math.round(v),0),'white');
  });
  if(s.cycle!=null)bars+=svgText(x,y(start)-7,f(Math.round(start),0));
  if(s.estimate==null){prev=null;return;}
  bars+=svgText(x,33,'P '+f(Math.round(s.estimate),0),'#382850');
  const h=y(s.estimate);
  if(prev)line+='<path d="M'+prev+' L'+x+' '+h+'" stroke="#382850" stroke-width="2" fill="none"/>';
  prev=x+' '+h;
  points+='<circle cx="'+x+'" cy="'+h+'" r="4" fill="#382850" stroke="white"><title>Ciclo Planejado · '+min(s.estimate)+' · '+s.pairs.length+' IDs</title></circle>';
 });
 return panel(title,'Δ real − plano · P planejado (min)',rows.length?
  '<div class="plot-scroll"><div style="min-width:'+w+'px;width:100%"><svg class="plan-plot" viewBox="0 0 '+w+' 255" width="'+w+'" height="255" role="img" aria-label="'+title+'">'+bars+line+points+'</svg></div></div>':note('Sem viagens.'));
}
function cycleViews(s){
 const blue='#337697',orange='#c16632',empty=note('Sem viagens comparáveis no recorte.');
 if(!s.used.length)return empty;
 const names=['Vazio','Crítica','Fila','Carga','Amarr.','Carreg.','Pátio','Ciclo'];
 const colors=[stageColors[0],'#91c6ad','#459773','#146746','#264f42',stageColors[2],stageColors[3],'#233d46'];
 const parts=[s.steps[0],...[0,1,2,3].map(i=>s.avg(t=>TempoCiclo.parts(t.rows)[i]??0)),...s.steps.slice(2),s.cycle];
 const y=v=>195-160*v/Math.max(1,s.cycle);
 let acc=0;
 const cascade=parts.map((v,i)=>{
  const x=10+i*66,base=i===7?0:acc;
  acc=base+v;
  return (i?'<path stroke="#849c92" stroke-dasharray="3 2" d="M'+(x-17)+' '+y(i===7?v:base)+'h17"/>':'')+
   '<rect x="'+x+'" y="'+y(acc)+'" width="49" height="'+Math.max(0,y(base)-y(acc))+'" rx="2" fill="'+colors[i]+'"/>'+
   svgText(x+24,y(acc)-5,f(v))+svgText(x+24,215,names[i]);
 }).join('');
 const pair=(a,b)=>'<div class="field-pair">'+a+b+'</div>';
 const columns=(counts,labels,col,ticks,desc)=>{
  const w=530,step=504/counts.length,max=Math.max(1,...counts);
  return cycleSvg(w,220,counts.map((n,i)=>{
   const h=n/max*164,x=13+step*(i+.5);
   return '<rect x="'+(x-step*.43)+'" width="'+(step*.86)+'" y="'+(188-h)+'" height="'+h+'" rx="2" fill="'+col(i)+'"><title>'+text(labels[i])+' · '+f(n,0)+' viagens</title></rect>'+
    (ticks(i)?svgText(x,207,labels[i]):'')+(n&&(counts.length<10||n===max)?svgText(x,182-h,f(n,0)):'');
  }).join(''),desc);
 };
 const cap=percentile(s.used.map(t=>t.cycle),.97)||1;
 const hist=Array(25).fill(0);
 s.used.forEach(t=>hist[Math.max(0,Math.min(24,Math.floor(t.cycle*24/cap)))]++);
 const bins=hist.map((_,i)=>(i===24?'≥':'')+f(Math.round(i*cap/24),0));
 baseSheet('Cascata',['Etapa','Minutos'],names.map((n,i)=>[n,parts[i]]));
 baseSheet('Distribuição do ciclo',['A partir de (min)','IDs'],hist.map((n,i)=>[i*cap/24,n]));
 let html=pair(panel('Cascata do ciclo médio','T1, quatro parcelas de T2, T3 e T4 · minutos',cycleSvg(540,226,cascade,'Cascata do ciclo médio')),
  panel('Distribuição do ciclo','Viagens por duração em minutos · última coluna a partir do P97',columns(hist,bins,i=>i===24?orange:blue,i=>i%4===0,'Distribuição do ciclo')));
 if(!s.pairs.length)return html+empty;
 const diff=t=>t.cycle-t.estimate;
 const block=t=>t.rows[0].raw[7]||'Sem bloco';
 const hours=a=>a.reduce((n,t)=>n+Math.max(0,diff(t)),0)/60;
 const blocks=[...group(s.pairs,block)].map(([label,a])=>({label,n:a.length,x:percentile(a.map(t=>t.estimate),.5),y:percentile(a.map(t=>t.cycle),.5),delta:percentile(a.map(diff),.5),lost:hours(a)}));
 const max=Math.ceil(Math.max(1,...blocks.map(b=>Math.max(b.x,b.y)))/100)*100;
 const X=v=>50+452*v/max,Y=v=>242-211*v/max;
 let scatter='<path d="M50 242L502 31" stroke="#b64836" stroke-dasharray="5 3" stroke-width="2"/>';
 for(let i=0;i<=4;i++){
  const n=i*max/4;
  scatter+='<path d="M50 '+Y(n)+'H502M'+X(n)+' 242V31" stroke="#dfeae4"/>'+svgText(X(n),260,n)+svgText(41,Y(n)+4,n,undefined,'end');
 }
 scatter+=svgText(50,17,'Real (min)',undefined,'start')+svgText(284,280,'Planejado (min)');
 for(const b of blocks)scatter+='<circle cx="'+X(b.x)+'" cy="'+Y(b.y)+'" r="'+Math.min(9,3+Math.sqrt(b.n)/4)+'" fill="'+(b.y>b.x?orange:blue)+'" opacity=".78"><title>'+text(b.label)+' · '+b.n+' viagens · Real '+min(b.y)+' · Planejado '+min(b.x)+'</title></circle>';
 const bands=['≤ −2h','−2 a −1h','−1 a 0h','0 a +1h','+1 a +2h','+2 a +4h','> +4h'],counts=Array(7).fill(0);
 for(const t of s.pairs)counts[[-120,-60,0,60,120,240,Infinity].findIndex(v=>diff(t)<=v)]++;
 baseSheet('Faixas de desvio',['Faixa','IDs'],bands.map((b,i)=>[b,counts[i]]));
 baseSheet('Comparação por bloco',['Bloco','IDs','Planejado mediano','Real mediano','Desvio mediano','Horas perdidas'],blocks.map(b=>[b.label,b.n,b.x,b.y,b.delta,b.lost]));
 baseSheet('Ciclo por ID',['Dia','ID','Bloco','Grua','Real min','Ciclo Planejado min','Desvio min','Horas perdidas'],s.pairs.map(t=>[t.day,t.id,block(t),t.grua,t.cycle,t.estimate,diff(t),Math.max(0,diff(t))/60]));
 html+=pair(panel('Real x estimado por bloco','Medianas por bloco · acima da diagonal, o realizado supera o plano.',cycleSvg(530,290,scatter,'Real x estimado por bloco')),
  panel('Faixas de desvio','Quantidade de viagens · laranja indica atraso. O limite superior entra na faixa.',columns(counts,bands,i=>i<3?blue:orange,()=>true,'Viagens por faixa de desvio')));
 const deviations=sign=>{
  const top=blocks.filter(b=>sign*b.delta>0).sort((a,b)=>sign*(b.delta-a.delta)).slice(0,5).map(b=>({...b,value:Math.abs(b.delta),color:sign>0?orange:blue}));
  return panel('Desvio por bloco · Top 5 '+(sign>0?'acima':'abaixo')+' do plano','Mediana de realizado − planejado por ID.',top.length?rankBars(top,'value',v=>cycleSign(v*sign)+' min'):note('Sem blocos nesta faixa.'));
 };
 const top=list=>list.filter(b=>b.lost>0).sort((a,b)=>b.lost-a.lost).slice(0,5);
 let cumulative=0;
 const pareto=top(blocks).map(b=>({...b,label:b.label+' · '+f(100*(cumulative+=b.lost)/s.lost)+'%',color:orange}));
 const cranes=top([...group(s.pairs,t=>t.grua)].map(([label,a])=>({label,lost:hours(a)})));
 const how=v=>f(v)+' h';
 return html+pair(deviations(1),deviations(-1))+pair(
  panel('Pareto de blocos (horas perdidas)','Top 5 · percentual acumulado sobre todas as horas perdidas.',pareto.length?rankBars(pareto,'lost',how):note('Sem excessos.')),
  panel('Horas perdidas por grua','Top 5 · excesso de ciclo por Grua Carregada.',cranes.length?rankBars(cranes,'lost',how):note('Sem excessos.')));
}
// Produtividade • estado por sessão, mantido ao alternar as abas.
const pf={view:0,filter:{},cfg:{rules:[],limit:30},files:new Map(),status:'',ready:false,busy:false};
const pfUrl='/api/data/telemetria';
async function pfRequest(path='',data){
 const r=await fetch(pfUrl+path,{cache:'no-store',signal:controller.signal,...(data?{method:'PUT',body:data}:{})});
 if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'Falha ao acessar a telemetria.');
 return r;
}
function pfRefresh(){
 const events=new Map(),areas=new Set(),days=new Set();
 for(const file of pf.files.values())for(const e of file.events){
  events.set(JSON.stringify([e.k,e.p,e.a,e.b]),e);
  for(const [n] of e.areas)areas.add(n);
  days.add(Produtividade.date(e.a));days.add(Produtividade.date(e.b-1));
 }
 pf.events=[...events.values()];pf.names=[...areas].sort();pf.days=[...days].sort();pf.cache=null;
 pf.filter={from:pf.days[0]||'',to:pf.days.at(-1)||''};
}
async function pfRun(task){
 if(pf.busy)return;
 pf.busy=true;pf.status='Processando telemetria…';
 try{await task()}catch(e){pf.status=e.message}
 finally{pf.busy=false;if(!controller.signal.aborted&&nav()==='tempo')render()}
}
function pfLoad(){
 if(pf.ready||pf.busy||pf.status)return;
 pfRun(async()=>{
  if(Repositorio.hosted){
   pf.cfg=await (await pfRequest('/config')).json();
   for(const {id} of await (await pfRequest()).json()){
    const csv=await (await pfRequest('/'+id)).text();
    try{pf.files.set(id,Produtividade.parse(csv))}catch{pf.invalid=(pf.invalid||0)+1}
   }
  }
  pfRefresh();pf.ready=true;pf.status=pf.invalid?'Arquivos Maxtrack inválidos ignorados — '+pf.invalid:'';
 });
}
function pfUpload(files){
 pfRun(async()=>{
  for(const file of files){
   const bytes=await file.arrayBuffer();
   let csv=new TextDecoder().decode(bytes);
   if(csv.includes('�'))csv=new TextDecoder('windows-1252').decode(bytes);
   const fileData=Produtividade.parse(csv);
   const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(csv))),b=>b.toString(16).padStart(2,'0')).join('');
   if(!pf.files.has(id)){
    if(Repositorio.hosted)await pfRequest('/'+id,csv);
    pf.files.set(id,fileData);pfRefresh();
    pf.status='Importado · '+fileData.events.length+' eventos válidos · '+fileData.duplicates+' repetidos · '+fileData.bad+' rejeitados.';
   }else pf.status='Arquivo já importado.';
  }
 });
 render();
}
function pfImport(){
 pfLoad();
 return panel('04 · Telemetria Maxtrack','Relatório de Viagem CSV separado por ponto e vírgula. Até 11 MB por arquivo. '+(Repositorio.hosted?'Arquivos compartilhados no portal.':'Modo local válido nesta sessão.'),
 '<div class="filters"><input aria-label="Telemetria Maxtrack" type="file" multiple accept=".csv" data-pf-file '+(!pf.ready||pf.busy?'disabled':'')+'><a href="#tempo/geocercas">Configurar cercas</a><a href="#tempo/produtividade">Ver disponibilidade</a></div>'+pfStatus()+
 (pf.ready?kpis([['Arquivos',pf.files.size],['Eventos únicos',pf.events.length],['Placas',new Set(pf.events.map(e=>e.p)).size],['Cercas',pf.names.length]])+(pf.days.length?'<p>'+dateBr(pf.days[0])+' a '+dateBr(pf.days.at(-1))+'</p>':''):''));
}
function pfStatus(){return pf.status?note(text(pf.status))+(!pf.busy&&!pf.ready?'<button data-pf-retry>Tentar novamente</button>':''):''}
function pfConfig(){
 pfLoad();
 const head=settingsHeading()+pfStatus();
 if(!pf.ready)return head;
 const rules=new Map(pf.cfg.rules);
 return head+panel('Cercas da frota','Em T1 e T3, só Cliente, Posto e Pátio operacional autorizam parada produtiva. Em sobreposições vence a maior prioridade. Revise as sugestões antes de homologar.',
 '<div class="filters"><label>Amarração produtiva (min)<input id="pf-limit" type="number" min="0" max="1440" value="'+pf.cfg.limit+'"></label><label>Buscar cerca<input id="pf-search" type="search"></label>'+
 (Portal.can('tempo','edit')?'<button data-pf-save>Salvar configuração</button>':'')+'<a href="#tempo/produtividade">Voltar ao indicador</a></div>'+
 (pf.names.length?table(['Geocerca','Categoria','Parada T1/T3','Prioridade','Origem'],pf.names.map((n,i)=>{
  const [cat,pr]=rules.get(n)||Produtividade.rule(n);
  return [text(n),'<select data-pf-cat="'+i+'">'+Produtividade.cats.slice(0,9).map((c,j)=>'<option value="'+j+'" '+(j===cat?'selected':'')+'>'+c+'</option>').join('')+'</select>',cat<3?'Produtiva':'Improdutiva','<input type="number" min="0" max="999" style="width:75px" data-pf-pr value="'+pr+'">',rules.has(n)?'Salva':'Sugestão'];
 })):'<a href="#tempo/importacao">Importe a telemetria para listar as cercas.</a>'));
}
function pfSave(){
 pfRun(async()=>{
  const cfg={...pf.cfg,limit:main.querySelector('#pf-limit').valueAsNumber},rules=new Map(cfg.rules);
  for(const el of main.querySelectorAll('[data-pf-cat]'))rules.set(pf.names[el.dataset.pfCat],[+el.value,el.closest('tr').querySelector('[data-pf-pr]').valueAsNumber]);
  cfg.rules=[...rules];
  if(Repositorio.hosted)cfg.revision=(await (await pfRequest('/config',JSON.stringify(cfg))).json()).revision;
  pf.cfg=cfg;pf.cache=null;pf.status='Configuração salva.';
 });
}

function pfSelect(k,label,options,v,all=true){
 return '<label>'+label+'<select data-pf="'+k+'">'+(all?'<option value="">Todos</option>':'')+options.map(o=>'<option '+(v===o?'selected':'')+' value="'+text(o)+'">'+text(o)+'</option>').join('')+'</select></label>';
}
const pfInt=n=>Number.isFinite(n)?n0.format(Math.round(n)):'—';
const pfH=n=>pfInt(n/3600)+' h';
const pfPct=n=>f(n,1)+'%';
const pfExact=n=>f(n/3600,2)+' h';
function pfTotals(s){
 return [['Horas produtivas',pfExact(s.prod)],['Horas improdutivas',pfExact(s.lost)],
  ['Percentual produtivo',pfPct(s.availability)],['Percentual improdutivo',pfPct(s.inactive)],
  ['Horas consideradas',pfH(s.len)],['Placas consideradas',pfInt(s.plateDays),s.distinct===s.plateDays?'Uma por dia':pfInt(s.distinct)+' veículos distintos · uma contagem por dia']];
}
const pfCols=['Frota','Dia da análise','T1 produtivo (h)','T1 improdutivo (h)','T2 produtivo (h)','T3 produtivo (h)','T3 improdutivo (h)','T4 produtivo (h)','T0 produtivo (h)','T0 improdutivo (h)'];
function pfValues(d){
 const [a,b,c,e,z]=d.steps;
 return [a.prod,a.lost,b.prod,c.prod,c.lost,e.prod,z.prod,z.lost].map(n=>n/3600);
}
function pfExport(days,q,stats){
 if(!baseAudit)return;
 baseParams({De:q.from,Até:q.to,Transportadora:q.op||'Todos',Modal:q.modal||'Todos',Frota:q.k||'Todas','Meta (%)':80,'Limite T2.4 (min)':pf.cfg.limit,'Dia completo':'24 h por placa e data. T0 completa os intervalos sem etapa.','Eficiência (%)':stats.efficiency,'Disponibilidade produtiva (%)':stats.availability,'Improdutivo (%)':stats.inactive,'Placas por dia somadas':stats.plateDays,'Horas consideradas':stats.len/3600});
 baseSheet('Frota por dia',[...pfCols,'Produtivo (h)','Produtivo (%)','Improdutivo (h)','T2 improdutivo (h)','Placa','Transportadora','Modal','Total (h)','Viagens distintas','Improdutivo (%)'],
  days.map(d=>[d.k,d.day,...pfValues(d),d.prod/3600,100*d.prod/d.len,d.lost/3600,d.steps[1].lost/3600,d.p,d.op,d.modal,d.len/3600,d.ids.size,100*d.lost/d.len]));
 baseSheet('Composição do ciclo',['Etapa','Planejado (h)','Produtivo (h)','Improdutivo (h)','Executado (h)','Produtivo (%)','Improdutivo (%)'],stats.steps.map(s=>[s.stage,s.plan/3600,s.prod/3600,s.lost/3600,(s.prod+s.lost)/3600,100*s.prod/stats.len,100*s.lost/stats.len]));
 baseSheet('Por transportadora',['Transportadora','Veículo-dias','Produtivas (h)','Improdutivas (h)','Produtivo (%)','Meta (%)'],stats.carriers.map(c=>[c.name,c.n,c.prod/3600,24*c.n-c.prod/3600,c.percent,80]));
 const rows=[];
 for(const d of days)for(const x of Produtividade.intervals(d)){
  rows.push([d.k,d.day,d.p,d.op,d.modal,x.k,x.id,x.stage,Produtividade.iso(x.a),Produtividade.iso(x.b),x.len/3600,x.prod/3600,x.lost/3600,x.stage==='T0'?null:x.plan/3600,[...x.areas].join(' / '),[...x.categories].join(' / '),x.move/3600,x.stop/3600,x.gap/3600,x.reason,x.estimate?'Sim':'Não']);
 }
 baseSheet('Intervalos por frota e dia',['Frota do dia','Dia da análise','Placa','Transportadora','Modal','Prefixo no intervalo','ID Klaze','Etapa','Início','Fim','Horas','Produtivo (h)','Improdutivo (h)','Planejado da viagem (h)','Cerca','Categoria','Condução (h)','Parada (h)','Sem sinal (h)','Regra','Rateio estimado'],rows);
}
function pfCycle(stats){
 const {steps}=stats;
 const shades=['#165969','#368c85','#4365a1','#927241','#78867e'];
 const total=k=>steps.reduce((s,x)=>s+x[k],0);
 const planned=total('plan'),actual=total('prod')+total('lost'),max=Math.max(1,planned,actual);
 const bar=plan=>'<div class="av-line"><b>'+(plan?'Planejado':'Executado')+'</b><div class="av-track">'+steps.map((s,i)=>{
  const n=plan?s.plan:s.prod+s.lost;
  if(!n)return '';
  const tip=s.stage+' · '+f(n/3600,2)+' h'+(plan?'':' · '+f(s.prod/3600,2)+' h produtivas · '+f(s.lost/3600,2)+' h improdutivas');
  return '<div title="'+text(tip)+'" style="width:'+100*n/max+'%;background:'+shades[i]+'">'+(plan?'':'<i style="width:'+100*s.lost/n+'%"></i>')+(n/max>.015?'<b>'+s.stage+'</b>':'')+'</div>';
 }).join('')+'</div><strong>'+pfH(plan?planned:actual)+'</strong></div>';
 const labels=['Trajeto vazio','Carregamento','Trajeto carregado','Descarga','Sem etapa'];
 return panel('Composição do ciclo','Horas no período. O plano é estimado por rateio. A faixa hachurada indica a parte improdutiva de cada etapa.',
 bar(true)+bar(false)+table(['Etapa','Planejado','Executado','Produtivo','Improdutivo','% produtivo do dia','% improdutivo do dia'],[...steps.map((s,i)=>[
  '<span class="av-key" style="background:'+shades[i]+'"></span>'+s.stage+' · '+labels[i],s.plan?f(s.plan/3600,2)+' h':'—',f((s.prod+s.lost)/3600,2)+' h',f(s.prod/3600,2)+' h',pfExact(s.lost),pfPct(100*s.prod/stats.len),pfPct(100*s.lost/stats.len)]),
  ['Total',pfExact(planned),pfExact(stats.len),pfExact(stats.prod),pfExact(stats.lost),pfPct(stats.availability),pfPct(stats.inactive)]],'av-summary'));
}
function pfCarriers(carriers){
 const bars=carriers.map(c=>{
  const p=Math.max(0,Math.min(100,c.percent)),pct=pfPct(p);
  const tip=c.name+' · '+pfH(c.prod)+' produtivas de '+pfH(c.n*86400)+' · '+pfInt(c.n)+' veículo-dias';
  return '<div class="av-column" title="'+text(tip)+'"><div class="av-stack"><div style="height:'+(100-p)+'%">'+(p<=90?pfPct(100-p):'')+'</div><div style="height:'+p+'%">'+(p>=10?pct:'')+'</div></div><b>'+text(c.name)+'</b><small>'+pct+' produtivo</small></div>';
 }).join('');
 return panel('Disponibilidade da frota','Tempo por transportadora, em ordem decrescente de disponibilidade. Cada veículo-dia representa 24 horas.',
 '<div class="av-legend"><span>Produtivo</span><span>Improdutivo</span><span>Meta de 80%</span></div><div class="av-scroll"><div class="av-grid" style="min-width:'+carriers.length*116+'px">'+bars+'</div></div>');
}
function pfNotes(days){
 const without=days.filter(d=>!d.ids.size).length,unknown=days.filter(d=>d.p==='—').length;
 const missing=days.filter(d=>!d.complete).length;
 return '<details class="km-info av-doc"><summary>Regras de cálculo e cobertura das bases</summary>'+
 '<p><b>Período.</b> A data inicial segue a telemetria quando disponível. Cada placa com evento ou etapa válida no dia entra uma vez, de 00h à meia-noite seguinte, mesmo em dias parciais. Não são criados dias sem nenhum registro. As datas seguem os horários locais das bases.</p>'+
 '<p><b>Identificação.</b> Usamos o prefixo realizado e a placa do PBI Klaze + Maxtrack e do CSV Maxtrack. Na ausência de placa usamos o vínculo único do prefixo ou, sem vínculo, o próprio prefixo. Nos filtros vale o prefixo, a transportadora e o modal com maior duração nas etapas do dia. O modal vem do cadastro da grua. Sem viagem, usamos a telemetria e o cadastro disponível do prefixo.</p>'+
 '<p><b>Viagens e produtividade.</b> Contamos IDs Klaze distintos com etapa realizada no período, mesmo se a viagem atravessar a meia-noite. Produtividade = viagens divididas pelas placas distintas com viagem. Prefixo sem placa confirmada não entra na contagem de placas.</p>'+
 '<p><b>Horas realizadas.</b> Cada veículo-dia soma 24 h entre T1, T2, T3, T4 e T0. Horas produtivas e improdutivas fecham esse total. Eficiência = soma das horas produtivas ÷ (24 × quantidade de veículo-dias) × 100. As colunas por transportadora usam a mesma conta, com meta de 80%.</p>'+
 '<p><b>Percentuais.</b> Cada placa conta uma vez por dia com registro, inclusive nos dias só com T0. Dividimos as horas produtivas ou improdutivas pela soma dessas contagens diárias × 24 h. O mesmo cálculo vale para a disponibilidade, a eficiência e cada transportadora no próprio recorte. Na composição, cada etapa mostra quanto contribui para o percentual total. As horas improdutivas médias são calculadas por placa-dia. Os valores são arredondados na exibição.</p>'+
 '<p><b>T1 e T3.</b> Movimento é produtivo. Parada só é produtiva em cliente, posto ou pátio operacional. Tempo sem sinal entra como improdutivo. <b>T2.</b> Filas, carregamento e os primeiros '+text(pf.cfg.limit)+' minutos de amarração são produtivos. O excedente é improdutivo. <b>T4.</b> Todo o tempo é produtivo.</p>'+
 '<p><b>T0.</b> Somamos os trechos sem etapa de viagem. Em cliente, posto ou pátio operacional o tempo é produtivo, inclusive parado. Fora dessas cercas ou sem localização válida, é improdutivo. A maior prioridade define a cerca. Durações de cerca são contadas para trás a partir do fim do evento. Movimento e parada são rateados pela duração. Em sobreposições, usamos a primeira etapa ativa e preferimos telemetria válida.</p>'+
 '<p><b>Planejamento estimado.</b> O PBI fornece a estimativa total da viagem em minutos. Rateamos esse total pela duração realizada de cada etapa e pelo dia. T0 planejado representa o saldo positivo de 24 h após o rateio, sem limitar planos acima de 24 h. Dias com estimativa faltante não recebem saldo planejado de T0. Gerar base de dados agrupa trechos consecutivos da mesma etapa, viagem, prefixo e regra, com início, fim, cercas e horas sem arredondamento.</p>'+
 '<p><b>Cobertura.</b> '+pfInt(days.length)+' veículo-dias, '+pfInt(without)+' sem viagem, '+pfInt(unknown)+' sem placa confirmada e '+pfInt(missing)+' com estimativa incompleta.</p><a href="#tempo/geocercas">Conferir cercas e limite de amarração</a></details>';
}
function pfTimeline(d){
 const colors=['#1765ad','#83bef3','#00765e','#78d6ad','#67419b','#c6a0ef','#b65b08','#ffd58a','#40596b','#c2cbd4'];
 const start=Produtividade.stamp(d.day+'T00:00:00');
 const clock=t=>t===start+86400?'24:00:00':Produtividade.iso(t).slice(11);
 const spans=[];
 for(const x of d.parts){
  const prev=spans.at(-1),kind=x.prod<1e-6?'lost':x.lost<1e-6?'prod':'mixed';
  if(kind==='mixed'){
   // Apenas para exibição. A telemetria fornece as durações, sem a ordem dentro do registro.
   const cut=x.a+x.prod;
   spans.push({...x,b:cut,kind:'prod',estimated:'Fim estimado'},
              {...x,a:cut,kind:'lost',estimated:'Início estimado'});
  }else if(prev&&!prev.estimated&&prev.kind===kind&&prev.stage===x.stage&&prev.id===x.id&&prev.b===x.a&&prev.k===x.k){
   prev.b=x.b;
  }else spans.push({a:x.a,b:x.b,stage:x.stage,k:x.k,id:x.id,kind});
 }
 const legend=d.steps.map((step,i)=>['prod','lost'].map((key,j)=>{
  if(j&&((i===1&&!step.lost)||i===3))return '';
  return '<span><i class="'+(j?'av-hatch':'')+'" style="background-color:'+colors[2*i+j]+'"></i>'+step.stage+(j?' improdutivo':' produtivo')+' <b>'+pfExact(step[key])+'</b></span>';
 }).join('')).join('');
 const bars=spans.map(s=>{
  const lost=s.kind==='lost',idx=d.steps.findIndex(v=>v.stage===s.stage.slice(0,2))*2+Number(lost);
  const a=Math.round(s.a),b=Math.round(s.b);
  const detail=s.stage+' · '+clock(a)+' – '+clock(b)+(s.estimated?' · '+s.estimated:'')+
   ' · '+(b===a?'< 1 s':clock(start+b-a))+' de duração'+(lost?' · Improdutivo ':' · Produtivo ')+pfExact(s.b-s.a)+(s.id?' · Viagem '+s.id:'');
  return '<button type="button" class="av-span" aria-label="'+text(detail)+'" style="left:'+100*(s.a-start)/86400+'%;width:'+100*(s.b-s.a)/86400+'%">'+
   '<i class="'+(lost?'av-hatch':'')+'" style="height:100%;background-color:'+colors[idx]+'"></i></button>';
 }).join('');
 const ticks=Array.from({length:24},(_,i)=>'<span>'+String(i).padStart(2,'0')+'h</span>').join('');
 return '<section class="av-time"><h2>Linha do tempo · '+text(d.k)+'</h2><p>'+text(d.p)+' · '+dateBr(d.day)+' · '+text(d.op)+'</p>'+
  '<div class="av-time-total">'+pfExact(d.prod)+' produtivas &nbsp; · &nbsp; '+pfExact(d.lost)+' improdutivas &nbsp; · &nbsp; '+pfPct(100*d.prod/d.len)+' produtivo</div>'+
  '<div class="av-time-scroll"><div class="av-time-day"><div class="av-ticks">'+ticks+'</div><div class="av-time-track">'+bars+'</div></div></div>'+
  '<div class="av-readout"><button type="button" aria-label="Intervalo anterior" data-step="-1">‹</button><output aria-live="polite"></output><button type="button" aria-label="Próximo intervalo" data-step="1">›</button></div><div class="av-time-legend">'+legend+'</div>'+
  '<p>Passe o mouse ou toque na barra para ver os horários. Use as setas do teclado para percorrer os intervalos. As listras indicam tempo improdutivo.</p>'+
  (spans.some(s=>s.estimated)?'<p>Nos registros sem horário de mudança, a barra mostra primeiro o tempo produtivo e depois o improdutivo. A divisão é estimada pelas durações do registro.</p>':'')+'</section>';
}
function pfOpenTimeline(day){
 openDetail('Linha do tempo · '+day.k,pfTimeline(day));
 const box=main.querySelector('dialog .av-time'),bars=[...box.querySelectorAll('.av-span')];
 const arrows=box.querySelectorAll('[data-step]');
 const show=el=>{
  box.querySelector('[aria-current]')?.removeAttribute('aria-current');
  el.setAttribute('aria-current','true');
  arrows[0].disabled=el===bars[0];
  arrows[1].disabled=el===bars.at(-1);
  box.querySelector('output').textContent=el.getAttribute('aria-label');
 };
 for(const event of ['pointerover','focusin','click'])box.addEventListener(event,e=>{
  const bar=e.target.closest('.av-span');
  if(bar)show(bar);
 });
 const advance=delta=>{
  const i=bars.indexOf(box.querySelector('[aria-current]'));
  const bar=bars[i+delta];
  if(bar){bar.focus({preventScroll:true});bar.scrollIntoView({block:'nearest',inline:'nearest'});show(bar)}
 };
 for(const arrow of arrows)arrow.onclick=()=>advance(+arrow.dataset.step);
 box.addEventListener('keydown',e=>{
  if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();
  advance(e.key==='ArrowRight'?1:-1);
 });
 if(bars.length)show(bars[0]);
}
function pfReport(){
 pfLoad();
 const head=heading('Disponibilidade da Frota','Tempo de Ciclo · Análise de 24 horas por veículo','')+pfStatus();
 const tabs='<nav class="integration-tabs" aria-label="Disponibilidade da Frota">'+['Visão Gerencial','Dados Bruto'].map((n,i)=>'<a href="#tempo/produtividade" data-pf-view="'+i+'" '+(pf.view===i?'aria-current="page"':'')+'>'+n+'</a>').join('')+'</nav>';
 if(!pf.ready)return head+tabs;
 const q=pf.filter,range=[q.from,q.to].join('|');
 if(!pf.cache||pf.mapping!==mapping||pf.range!==range){
  const result=Produtividade.compute(pf.events,wideTempo()?rawTempo():[],pf.cfg,r=>TempoCiclo.classify(r,mapping)[1],q);
  pf.cache=Produtividade.daily(result.parts);pf.mapping=mapping;pf.range=range;
 }
 const dims={op:'Transportadora',modal:'Modal',k:'Frota'};
 const choices=related(pf.cache,q,{op:d=>d.op,modal:d=>d.modal,k:d=>d.k});
 const controls='<div class="filters">'+['from','to'].map((k,i)=>'<label>'+(i?'Até':'Data da análise · De')+'<input type="date" data-pf="'+k+'" value="'+text(q[k]||'')+'"></label>').join('')+
 Object.entries(dims).map(([k,l])=>pfSelect(k,l,choices[k],q[k])).join('')+'<button data-pf-reset>Limpar</button></div>';
 const days=pf.cache.filter(d=>Object.keys(dims).every(k=>!q[k]||q[k]===d[k]));
 const top=head+tabs+controls;
 if(!days.length)return top+note(q.from&&q.to&&q.from>q.to?'A data inicial deve vir antes da final.':'Sem viagens ou eventos para os filtros selecionados.')+'<a href="#tempo/importacao">Abrir importação</a>';
 const stats=Produtividade.summary(days);
 pfExport(days,q,stats);
 const noTrip=days.filter(d=>!d.ids.size).length;
 const intro=top+(!wideTempo()?note('Sem a base de Tempo de Ciclo PBI Klaze + Maxtrack. Os eventos sem viagem estão em T0.'):'')+(!days.some(d=>d.parts.some(x=>x.gap<x.len))?note('Sem sinal de telemetria no recorte. T0 e trechos sem sinal de T1 e T3 entram como improdutivos.'):'');
 if(pf.view===1){
  const [visible,pager]=pageRows(days,100);
  if(!exportingReport)pf.visible=visible;
  const body=visible.map((d,i)=>[
   '<button type="button" class="av-fleet" data-pf-time="'+i+'" aria-haspopup="dialog"><strong>'+text(d.k)+'</strong><small class="av-extra">'+text(d.p)+'</small></button>',dateBr(d.day),
   ...pfValues(d).map(v=>f(v,2)),f(d.prod/3600,2),pfPct(100*d.prod/d.len),f(d.lost/3600,2),f(d.steps[1].lost/3600,2)
  ]);
  return intro+'<div class="av-totals">'+kpis(pfTotals(stats))+'</div>'+panel('Dados Bruto','Clique na frota para ver as 24 horas do dia selecionado. A coluna de horas improdutivas inclui o excedente de amarração, detalhado em T2 improdutivo.',
   table([...pfCols,'Produtivo (h)','% produtivo','Improdutivo (h)','T2 improdutivo (h)'],body,'av-raw')+pager)+pfNotes(days);
 }
 const cards=[['Viagens realizadas',pfInt(stats.trips)],['Placas distintas operando',pfInt(stats.plates)],['Horas realizadas',pfH(stats.len)],['Horas produtivas',pfExact(stats.prod)],
  ['Disponibilidade produtiva',pfPct(stats.availability),'Horas produtivas ÷ horas consideradas'],['Horas improdutivas',pfExact(stats.lost),f(stats.idle,2)+' h por placa-dia · '+pfPct(stats.inactive)],['Produtividade da Frota',stats.plates?pfInt(stats.trips/stats.plates):'—','Viagens por placa operando'],['Eficiência da Frota',pfPct(stats.efficiency),'Meta de 80%']];
 return intro+'<div class="av-cards">'+kpis(cards)+'</div>'+note(pfInt(days.length)+' veículo-dias de 24 h · '+pfInt(noTrip)+' sem viagem vinculada, contabilizados integralmente em T0. O tempo sem sinal em T1, T3 e T0 entra como improdutivo.')+pfCycle(stats)+pfCarriers(stats.carriers)+pfNotes(days);
}
main.addEventListener('change',e=>{
 const d=e.target.dataset;
 if(d.pfFile!=null&&e.target.files.length)pfUpload(Array.from(e.target.files));
 if(d.pf){state.page=1;pf.filter[d.pf]=e.target.value;render()}
 if(d.pfCat!=null)e.target.closest('tr').cells[2].textContent=+e.target.value<3?'Produtiva':'Improdutiva';
},opt);
main.addEventListener('input',e=>{
 if(e.target.id==='pf-search')for(const el of main.querySelectorAll('[data-pf-cat]'))el.closest('tr').hidden=!pf.names[el.dataset.pfCat].toLowerCase().includes(e.target.value.toLowerCase());
},opt);
main.addEventListener('click',e=>{
 const d=e.target.dataset;
 const link=e.target.closest('[data-pf-time]');
 if(link){pfOpenTimeline(pf.visible[+link.dataset.pfTime]);return}
 if(d.pfView!=null){e.preventDefault();state.page=1;pf.view=+d.pfView;render()}
 if(d.pfSave!=null)pfSave();
 if(d.pfRetry!=null){pf.status='';render()}
 if(d.pfReset!=null){state.page=1;pf.filter={from:pf.days[0],to:pf.days.at(-1)};render()}
},opt);

function tempoReport(){
 if(tempoRoute()==='produtividade')return pfReport();
 if(tempoRoute()==='geocercas')return pfConfig();
 if(!wideTempo()||['parametros','documentacao','importacao'].includes(tempoRoute()))return tempoBody();
 const model=dateModels.find(([k])=>k===dateModel)[1];
 baseParams({'Modelo de Data':model});
 const picker=select('date-model','Modelo de Data:',dateModel,dateModels);
 const filters='<div class="filters">'+picker+'</div>';
 const info=tempoRoute()==='carga'&&dateModel==='loading'?
  'Data Carregamento · Primeiro registro de carregamento (data/hora). Não temos a aderência (Klaze) consideramos apenas registro com data de carregamento = integradas.':
  operationalDate()?(dateModel==='loading'?'Data Carregamento · Primeiro início registrado entre T2.1 e T2.4.':'Fim do T4 · Somente viagens com término registrado.')+' A aderência da integração exige a data de alocação.':'Data alocação · Início da viagem no Klaze';
 if(operationalDate()&&!adherenceRoutes.includes(tempoRoute())&&tempoRoute()!=='distancia'&&!datedTempo().length)return heading('Tempo de Ciclo',info,'')+filters+note('Nenhuma viagem com '+dateDescription()+' registrado.');
 const body=tempoBody();
 const group='<div class="filters">';
 if(!body.includes(group))return body.replace('</header>',()=>'</header>'+filters+note(info));
 return body.replace(group,()=>group+picker).replace('</header>',()=>'</header>'+note(info));
}
function tempoBody(){
 const route=tempoRoute();
 if(adherenceRoutes.includes(route))return adherenceReport(route==='aderenciaDia');
 if(route==='distancia')return distanceReport();
 if(route==='parametros')return tempoConfig();
 if(route==='documentacao')return tempoDocs();
 const wide=wideTempo();
 if(route==='descarga'&&location.hash.split('/')[2]==='outlier')return yardOutliers(operationHead(route));
 if(route==='carga'&&location.hash.split('/')[2]==='outlier')return loadOutliers(operationHead(route));
 const tempoRows=wide&&route==='descarga'?[]:currentTempoRows(['caminhao','descarga','importacao'].includes(route)?{}:activeOptions());
 const registry=new Map((fleet?.grid||[]).map(([prefix,operator])=>[normalizeFleet(prefix),operator]));
 const operatorFor=prefix=>registry.get(normalizeFleet(prefix))??'Sem vínculo no cadastro';
 if(route==='caminhao')return truckReport(tempoRows,operatorFor);
 if(route==='carga'||route==='descarga')return tempoOperationalDay(tempoRows,route);
 const header=heading(route==='importacao'?'Importação':route==='diario'?'Visão diária':'Tempo de Ciclo',route==='viagem'?'Tempos, operações e distância por viagem':route==='importacao'?'Dados Brutos Novo · Klaze e Maxtrack':'Indicadores de tempo logístico por dia','');
 if(route==='importacao')return importHub()+(typeof Produtividade==='undefined'?'':pfImport());
 if(!tempoRows.length&&!(wide&&route==='viagem'))return header+(wide?tempoModels()+note('Sem etapas para os filtros selecionados.'):tempoImportPrompt());
 const search=route==='viagem'?(tempoFilters.tripSearch||'').trim().toLowerCase():'';
 const ids=idTokens(search);
 const scopedRows=ids.length?tempoRows.filter(r=>ids.some(q=>idMatches(r.raw||[null,r[1]],q))):tempoRows;
 const all=TempoCiclo.trips(scopedRows,{},operatorFor);
 if(search)baseParams({'Busca por ID':search});
 const opts=values=>[['','Todos'],...[...new Set(values)].sort((a,b)=>a.localeCompare(b,'pt-BR')).map(v=>[v,v])];
 const tripChoices=related(all.filter(t=>(!tempoFilters.from||t.day>=tempoFilters.from)&&(!tempoFilters.to||t.day<=tempoFilters.to)),tempoFilters,{grua:t=>t.grua,prefix:t=>t.prefix,operator:t=>t.operator});
 const knownFlags={outlier:['Sim','Não'],id:['Com ID','Sem ID'],queue:['Com Fila Crítica','Sem Fila Crítica']};
 const perColumn=(key,label)=>select('tempo-'+key,label,tempoFilters[key]??'',opts([...knownFlags[key],...tempoRows.map(r=>TempoCiclo.flag(r,TempoCiclo.columns[key]))]));
 const period=(key,label)=>`<label>${label}<input type="date" data-change="tempo-${key}" value="${text(tempoFilters[key])}"></label>`;
 const required=`<fieldset class="tempo-steps"><legend>Etapas faltantes (exigir presença)</legend>${TempoCiclo.steps.map(i=>`<label><input type="checkbox" data-change="tempo-step-${i}" ${tempoFilters.required.includes(i)?'checked':''}> T${i}</label>`).join('')}</fieldset>`;
 const controls=(wide?tempoModels(tempoFilters):'')+`<div class="filters">${period('from','De')}${period('to','Até')}
  ${route==='viagem'?idInput('tempo-tripSearch',tempoFilters.tripSearch):''}
  ${select('tempo-grua','Grua Carregada',tempoFilters.grua??'',opts(tripChoices.grua))}
  ${select('tempo-prefix','Prefixo',tempoFilters.prefix??'',opts(tripChoices.prefix))}
  ${select('tempo-operator','Operador',tempoFilters.operator??'',opts(tripChoices.operator))}
  ${wide?'':`  ${perColumn('outlier','Filtro Outlier')}${perColumn('id','Filtro ID')}${perColumn('queue','Filtro Fila Crítica')}
  ${select('tempo-method','Método de média',tempoFilters.method,[['trip','Média por viagem'],['process','Soma das médias por processo']])}
`}  ${required}<button type="button" data-tempo-reset>Limpar filtros</button></div>`;
 const trips=TempoCiclo.trips(scopedRows,tempoFilters,operatorFor);
 if(wide&&route==='viagem'){
  const review=fieldReview(tempoRows);
  for(const t of trips)t.fieldReason=review.get(t.id)?.reason??'sem dados de campo';
 }
 const overview=wide&&route==='diario';
 const summarize=rows=>{
  const stats=TempoCiclo.summarize(rows,tempoFilters.required,tempoFilters.method);
  return overview?overviewStats(stats,tempoFilters.method):stats;
 };
 const summary=summarize(trips);
 if(baseAudit)baseTempoTrips(all,trips,summary,wide?{...tempoFilters,...tempoOptions}:tempoFilters);
 const byDay=[...TempoCiclo.group(trips,t=>t.day)].sort(([a],[b])=>a.localeCompare(b))
  .map(([day,rows])=>[day,summarize(rows)]);
 const methodNote=tempoFilters.method==='model2'?'Modelo 2 · média dos totais individuais por dia. Cada dia com viagens válidas tem o mesmo peso no período.':tempoFilters.method==='process'
  ?'Calcula a média dos registros de cada operação dentro do dia e soma as médias para compor as etapas e o ciclo.'
  :'Soma os registros de cada etapa por ID e calcula a média das viagens. O ciclo médio usa viagens com as quatro etapas.';
 const caption=wide?note(methodNote+' Marque apenas as etapas obrigatórias.'):note('As etapas marcadas são obrigatórias. Desmarque todas para incluir qualquer combinação. Os três filtros da MAX selecionam registros antes da soma dos tempos. Os IDs com etapas faltantes são avaliados após esse recorte.');
 const totals=overview?kpis([
  ['IDs no recorte',f(summary.ids,0)],['Ciclos comparáveis',f(summary.pairs.length,0),f(summary.unplanned,0)+' completos sem plano'],
  ['Ciclo médio no período',min(summary.cycle)],['Ciclo Planejado',min(summary.estimate)],
  ['T2 médio',min(summary.steps[1])],['T4 médio',min(summary.steps[3])],
  ['Horas perdidas',summary.pairs.length?f(summary.lost,2)+' h':'—','Soma dos excessos por ID']
 ])+note('Ciclos completos por ID com plano positivo. Sem plano no período, exibimos apenas o realizado. O T2 usa os limites selecionados, sem excluir IDs por coincidência de chegada.'):kpis([['IDs no recorte',f(summary.ids,0)],['IDs completos',f(summary.complete,0)],['IDs após filtro de etapas',f(summary.selectedIds,0)],['Ciclo médio no período',hstr(summary.cycle)],wide?['T2 médio',summary.steps[1]==null?'—':f(summary.steps[1],2)+' min',summary.fieldTrips.length+' válidos · '+(summary.selected.length-summary.fieldTrips.length)+' excluídos do T2']:['Registros sem ID incluídos',f(summary.noId,0)]]);
 if(baseAudit){
  baseSheet('Processos por dia',['Dia','Etapa','Tipo operação','Soma min','Registros','Média min'],
   byDay.flatMap(([day,s])=>s.processes.map(op=>[day,op.step,op.name,op.sum,op.count,op.mean])));
  baseSheet('Indicadores exatos por dia',['Dia','IDs','IDs completos','IDs escolhidos','Sem ID','T1 min','T2 min','T3 min','T4 min',
   'Ciclo min','Estimado min','Delta ciclo min','Distância km','KM esperado','Delta km','IDs comparáveis km'],
   [['TOTAL',summary],...byDay].map(([day,s])=>[day,s.ids,s.complete,s.selectedIds,s.noId,...s.steps,s.cycle,s.estimate,s.cycleDelta,s.km,s.expected,s.kmDelta,s.kmCount]));
 }
 const calibration=tempoFilters.method==='model2'?byDay.map(([day,s])=>{
  const values=s.fieldTrips.map(t=>TempoCiclo.parts(t.rows));
  const amounts=[0,1,2,3].map(i=>sum(values,i));
  return [day,values.length,...amounts,sum(s.fieldTrips.map(t=>t.time),1),s.steps[1]];
 }):[];
 const headings=['Dia','IDs válidos','Fila crítica (min)','Fila (min)','Carga (min)','Amarração (min)','Soma T2 (min)','T2 (min)'];
 if(baseAudit&&calibration.length)baseSheet('Conferência Modelo 2',headings,calibration);
 const check=calibration.length?panel('Conferência do Modelo 2','Minutos acumulados por etapa. O T2 médio do dia é a soma dividida pelos IDs válidos.',table(headings,calibration.map(([day,...nums])=>[dateBr(day),...nums.map((v,i)=>f(v,i?2:0))]))):'';
 const dailyByDate=new Map(byDay);
 if(route==='viagem'){
  const rows=summary.selected.slice().sort((a,b)=>b.day.localeCompare(a.day)||(a.id??'').localeCompare(b.id??''));
  const [page,pager]=pageRows(rows,30);
  const processMode=tempoFilters.method!=='trip';
  const tableRows=page.map(t=>[dateBr(t.day),text(t.id??'Sem ID'),...(wide?[2,10,36,4,34,5,6,7,8,9].map(i=>text(t.rows[0].raw[i]??'—')):[]),text(t.prefix),text(t.operator),text(t.grua),
   t.missing.length?t.missing.map(i=>'T'+i).join(', '):'Completo',...t.time.slice(0,2).map(v=>f(v)),...(wide?[f(summary.contributions.get(t),2),text(t.fieldReason||'Válido')]:[]),...t.time.slice(2).map(v=>f(v)),f(TempoCiclo.loadingMinutes(t.rows)),...(wide?[]:t.targets.map(v=>f(v))),
   f(t.cycle),f(t.estimate),f(t.cycle!=null&&t.estimate!=null?t.cycle-t.estimate:null),
   ...(processMode?[f(dailyByDate.get(t.day)?.cycle)]:[]),f(t.km),f(t.expected),f(t.kmDelta),
   text([...TempoCiclo.group(t.rows,r=>r[5])].map(([op,rows])=>op.replace(/\n/g,' / ')+' '+min(rows.every(r=>r[8]==null)?null:sum(rows,8))).join(' · '))]);
  const stageCards=kpis(summary.steps.map((value,i)=>['Tempo médio T'+(i+1),wide&&i===1&&value!=null?f(value,2)+' min':min(value)]));
  const diagnostic=wide?traceIds(ids,new Set(rows.map(t=>t.id)),(r,d)=>{
   const t=tempoFilters;
   if(t.from&&d<t.from||t.to&&d>t.to)return 'Data do modelo · '+dateBr(d);
   return scopeReason(r,tempoOptions)||(t.grua&&TempoCiclo.craneFor(r)!==t.grua?'Filtro de grua':t.prefix&&(r[6]||r[5])!==t.prefix?'Filtro de prefixo':t.operator&&operatorFor(r[6]||r[5])!==t.operator?'Filtro de operador':'Confira as etapas exigidas');
  }):'';
  return header+controls+diagnostic+caption+totals+stageCards+(wide?note('T2 para média do painel contém a soma real das etapas válidas por viagem. '+(tempoFilters.method==='model2'?'Para vários dias, confira a média da última coluna de Conferência Modelo 2. ':'')+'A coluna Situação T2 identifica exclusões.'): '')+'<section class="panel">'+
   table(['Data','ID',...(wide?['ID Maxtrack','Progresso','Grua Klabin','grua_programada_klaze','Grua_maxtrack','Prefixo programado','Prefixo realizado','Bloco','Meso','Talhão']:[]),'Prefixo','Operador','Grua Carregada','Etapas faltantes',...tempoSteps.slice(0,2),...(wide?['T2 para média do painel (min)','Situação T2']:[]),...tempoSteps.slice(2),'Carregamento efetivo (min)',...(wide?[]:TempoCiclo.steps.map(i=>'Meta T'+i)),'Ciclo (min)','Estimado (min)','Δ ciclo (min)',
    ...(processMode?['Referência diária (min)']:[]),'KM observado','KM esperado','Δ KM','Operações (min)'],tableRows)+pager+'</section>';
 }
 const summaryRow=(label,s)=>[label,f(s.ids,0),f(s.complete,0),f(s.selectedIds,0),...s.steps.map(v=>f(v,2)),f(s.cycle,2),f(s.estimate),
  f(s.cycleDelta),f(s.km),f(s.expected),f(s.kmCount,0),f(s.kmDelta)];
 const cols=['Dia','IDs','Completos','IDs após filtro',...tempoSteps,'Ciclo','Ciclo Planejado','Δ ciclo','KM observado','KM esperado','IDs comparáveis KM','Δ KM'];
 const finished=overview?summary.used:summary.selected.filter(t=>Number.isFinite(t.cycle));
 const averageStages=list=>summarize(list).steps;
 const cycleMean=list=>summarize(list).cycle;
 const operatorRank=[...group(finished,t=>t.operator)].map(([label,list])=>({label,m:cycleMean(list),stages:averageStages(list)}))
  .sort((a,b)=>b.m-a.m);
 const stageLayout=logisticStages(averageStages(finished),cycleMean(finished),i=>finished.map(t=>t.time[i]));
 const monthly=[...TempoCiclo.group(trips,t=>t.day.slice(0,7))].sort(([a],[b])=>a.localeCompare(b)).map(([d,rs])=>[d,summarize(rs)]);
 const capScale=Math.max(1,...[...monthly,...byDay].map(([,x])=>Math.max(x.estimate||0,x.steps.reduce((a,v)=>a+(v??0),0))));
 const chartFor=(title,rows)=>overview?planChart(title,rows,capScale):panel(title,'Minutos médios por etapa no período filtrado.',labeledBars(rows.map(([d,x])=>[
  d.length===7?monthShort(d)+'/'+d.slice(2,4):iso(d),x.steps]),stageColors,tempoSteps,null,{maximum:capScale,decimals:1}));
 const periodCharts='<div class="cycle-periods">'+chartFor('Tempo de ciclo por mês',monthly)+chartFor('Tempo de ciclo por dia',byDay)+'</div>';
 if(overview)baseSheet('Ciclo por mês',['Mês','Real min','Planejado min','Desvio min','Horas perdidas'],monthly.map(([day,s])=>[day,s.cycle,s.estimate,s.cycleDelta,s.lost]));
 return header+controls+caption+totals+periodCharts+(overview?legend([...tempoSteps.map((l,i)=>[stageColors[i],l]),['#382850','Ciclo Planejado']])+cycleViews(summary):'')+panel('Tempo e distância por dia',wide?'Minutos por etapa e distância em km. Δ KM = realizado − planejado.':methodNote+' Tempos em minutos. Δ KM exige distância registrada em T1 e T3 e KM esperado.',
  table(cols,[summaryRow('TOTAL',summary),...byDay.map(([d,s])=>summaryRow(dateBr(d),s))],'tempo-total'))+check+
  panel('Tempo de ciclo por operador','Médias de ciclos completos. Operadores vinculados ao cadastro pelo prefixo.',
   operatorRank.length?cycleBars(operatorRank):note('Nenhum ciclo completo no recorte.'))+
  panel('Tempo logístico por etapa','Média, P90 e participação no ciclo. Inclui ciclos completos da MAX.',stageLayout);

}

const weightLimit=3800, weightFloor=3600;
const weightBands=['Abaixo de 36 t','No limite · 36 a 38 t','Acima de 38 t'];
const weightColors=['#ad4652','#167b55','#b97335'];
const weightStats=weights=>weights.reduce(([low,high],v)=>[Math.min(low,v),Math.max(high,v)],[Infinity,-Infinity]);
const weightBand=weight=>weight<weightFloor?0:weight<=weightLimit?1:2;
const weightImpact=weight=>Math.max(0,weightLimit-weight);
const weightNumber=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const tonnes=v=>v==null?'—':weightNumber.format(v)+' t';
const shiftDay=(day,shift)=>new Date(Date.parse(day+'T00:00:00Z')+shift*86_400_000).toISOString().slice(0,10);
const weightFilters={dia:'',inicio:'',fim:''};
const weightSort={grua:{key:'impact',up:false},produto:{key:'n',up:false}};
let weightOrigin='', weightImpactOnly=true;
const weightRows=(()=>{
 const unique=new Map();
 for(const source of Repositorio.sources.filter(s=>s.kind==='realizado')){
  source.rows.forEach((r,i)=>{
   const key=r[1]?JSON.stringify([r[1],r[5]]):JSON.stringify([source.id,i]);
   const talhao=r[2], bloco=r[3], name=talhao?'Talhão '+talhao:'Bloco '+bloco;
   const previous=unique.get(key);
   unique.set(key,{receipt:r[1],destination:r[5],day:r[0],talhao,bloco,name,grua:r[6]??previous?.grua,meso:r[7]??previous?.meso,
    prefix:r[8]??previous?.prefix,exit:r[9]??previous?.exit,produto:r[10]??previous?.produto,weight:Math.round(r[4]*100)});
  });
 }
 return [...unique.values()];
})();

function weightSummary(rows){
 const byLocation=group(rows,r=>r.name);
 const locations=[];
 for(const [name,items] of byLocation){
  const byDay=group(items,r=>r.day);
  const days=[];
  let low=Infinity, high=0;
  for(const [day,list] of byDay){
   const [worst,best]=weightStats(list.map(r=>r.weight));
   low=Math.min(low,worst);high=Math.max(high,best);
   days.push({day,best,worst,gap:best-worst,count:list.length});
  }
  const avg=sum(items,'weight')/items.length;
  const deviation=Math.sqrt(items.reduce((a,r)=>a+(r.weight-avg)**2,0)/items.length);
  const widest=days.filter(r=>r.count>1).sort((a,b)=>b.gap-a.gap||b.day.localeCompare(a.day))[0];
  locations.push({name,low,high,widest,deviation,count:items.length});
 }
 return locations;
}

function weightHighlights(rows,daily){
 const total=rows.reduce((acc,r)=>acc+weightImpact(r.weight),0);
 const highlights=[['talhao','Talhão'],['bloco','Bloco'],['grua','Grua']].map(([field,label])=>{
  const ranked=[...group(rows.filter(r=>r[field]),r=>r[field])].map(([name,list])=>{
   const below=list.filter(r=>r.weight<weightLimit);
   return {name,impact:below.reduce((acc,r)=>acc+weightImpact(r.weight),0),affected:below.length,total:list.length};
  }).filter(r=>r.impact>0).sort((a,b)=>b.impact-a.impact||b.affected-a.affected||a.name.localeCompare(b.name,'pt-BR'));
  const best=ranked[0];
  return '<li>'+label+': '+(best?'<strong>'+text(best.name)+' · '+tonnes(best.impact/100)+'</strong> · '+
   f(best.affected,0)+' de '+f(best.total,0)+' cargas abaixo de 38 t':'Sem impacto atribuído')+'</li>';
 }).join('');
 return panel(daily?'Destaques do dia':'Destaques do período','',
  '<p><strong>Impacto total · '+tonnes(total/100)+'</strong></p><ul class="weight-highlights">'+highlights+'</ul>')
  .replace('class="panel"','class="panel field-highlights"');
}
function weightSection(rows,weekly=false){
 if(!rows.length)return panel('Cargas no período','',note('Nenhuma carga com peso e talhão ou bloco para este período.'));
 const locations=weightSummary(rows);
 const bands=weightBands.map((label,i)=>({label,m:0,color:weightColors[i]}));
 for(const r of rows)bands[weightBand(r.weight)].m++;
 const eligible=locations.filter(r=>r.count>=2);
 const deviations=eligible.slice().sort((a,b)=>b.deviation-a.deviation||b.count-a.count).slice(0,10);
 const largest=eligible.filter(r=>r.widest?.gap>0).sort((a,b)=>b.widest.gap-a.widest.gap||b.count-a.count).slice(0,5);
 const cards=kpis([
  ['Cargas analisadas',f(rows.length,0)],['Talhões',f(locations.filter(r=>r.name.startsWith('Talhão ')).length,0)],
  ['Blocos sem talhão',f(locations.filter(r=>r.name.startsWith('Bloco ')).length,0)],
  ['Peso médio',tonnes(sum(rows,'weight')/rows.length/100)],['Maior peso',tonnes(Math.max(...locations.map(r=>r.high))/100)]
 ]);
 const bandChart=panel('Faixas de peso das cargas','Quantidade de cargas e participação em cada faixa de peso registrado.',
  rankBars(bands,'m',n=>f(n,0)+' · '+f(100*n/rows.length)+'%'));
 const deviation=panel('Maiores desvios padrão por local','Desvio padrão populacional do peso no período, com pelo menos duas cargas.',
  deviations.length?rankBars(deviations.map(r=>({label:r.name+' · '+f(r.count,0)+' cargas',m:r.deviation/100})),'m',tonnes):note('Nenhum local com pelo menos duas cargas.'));
 const top=panel('Top 5 diferenças de peso',weekly?'Maior diferença entre cargas do mesmo local e dia. O desvio padrão e a faixa consideram todo o período.':
  'Diferença entre a maior e a menor carga de cada local no dia.',
  largest.length?table(['Local',...(weekly?['Dia da maior diferença']:[]),'Cargas no período','Melhor no dia','Menor no dia','Diferença','Desvio padrão',...(weekly?['Faixa no período']:[])],
   largest.map(r=>[text(r.name),...(weekly?[iso(r.widest.day)]:[]),f(r.count,0),tonnes(r.widest.best/100),tonnes(r.widest.worst/100),
    tonnes(r.widest.gap/100),tonnes(r.deviation/100),...(weekly?[tonnes(r.low/100)+' a '+tonnes(r.high/100)]:[])])):note('Nenhuma diferença de peso entre cargas do mesmo local e dia.'));
 return weightHighlights(rows,!weekly)+cards+bandChart+deviation+top;
}

const dailyWeightLow=3700, dailyWeightHigh=3900;
const dailyWeightBands=['Abaixo','Ok','Acima'];
const dailyTonnes=value=>value==null?'—':f(value)+' t';
const weightCompany=r=>r.grua?(r.grua.replace(/[\d\s-]/g,'')||r.grua):r.bloco||'Sem empresa';
const dailyWeightBand=weight=>weight<dailyWeightLow?0:weight<=dailyWeightHigh?1:2;
const loadPlace=(rows,key)=>[...new Set(rows.map(r=>r[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')).join(', ');
const loadContext=(rows,key)=>{const value=loadPlace(rows,key);return value?' ('+value+')':'';};
const loadValue=value=>text(value)||'—';
const dailyWeightCounts=rows=>{
 const counts=[0,0,0];
 for(const r of rows)counts[dailyWeightBand(r.weight)]++;
 return counts;
};
function dailyWeightStats(rows){
 const weights=rows.map(r=>r.weight).sort((a,b)=>a-b);
 const average=sum(rows,'weight')/rows.length;
 const quantile=q=>{
  const at=q*(weights.length-1), i=Math.floor(at);
  return weights[i]+(weights[Math.ceil(at)]-weights[i])*(at-i);
 };
 return {n:rows.length,volume:sum(rows,'weight'),average,min:weights[0],max:weights.at(-1),
  p10:quantile(.1),p90:quantile(.9),sd:Math.sqrt(rows.reduce((acc,r)=>acc+(r.weight-average)**2,0)/rows.length)};
}
function dailyImpacts(rows,dayRows){
 const qualified=new Set(dayRows.filter(r=>r.talhao&&r.weight>dailyWeightLow).map(r=>r.talhao));
 const impact=r=>qualified.has(r.talhao)?Math.max(0,dailyWeightLow-r.weight):0;
 const ranking=key=>[...group(rows.filter(r=>r[key]),r=>r[key])].map(([name,list])=>{
  const affected=list.filter(r=>impact(r)>0);
  return {name,list,affected,total:affected.reduce((acc,r)=>acc+impact(r),0)};
 }).sort((a,b)=>b.total-a.total||b.affected.length-a.affected.length||a.name.localeCompare(b.name,'pt-BR'));
 return {impact,ranking};
}
function dailyWeightHighlights(rows,impact,ranking){
 const total=rows.reduce((v,r)=>v+impact(r),0);
 const items=[['talhao','Talhão','bloco'],['bloco','Bloco','meso'],['grua','Grua','bloco']].map(([field,label,related])=>{
  const top=ranking(field)[0];
  const value=top?.total?'<strong>'+text(top.name+loadContext(top.affected,related))+' · '+dailyTonnes(top.total/100)+'</strong> · '+f(top.affected.length,0)+' cargas':'Sem impacto atribuído';
  return '<li>'+label+' · '+value+'</li>';
 });
 return panel('Destaques do dia','','<p><strong>Impacto total · '+dailyTonnes(total/100)+
  '</strong> <small>(soma de 37 t − peso para as cargas abaixo de 37 t, em talhões com pelo menos uma carga acima de 37 t no dia)</small></p>'+
  '<ul class="weight-highlights">'+items.join('')+'</ul>').replace('class="panel"','class="panel field-highlights"');
}
function dailyWeightBandsChart(rows,impact){
 const labels=['Abaixo','Abaixo potencial','Ok','Acima'];
 const colors=[weightColors[0],'#875db3',...weightColors.slice(1)];
 const countBands=list=>{
  const counts=[0,0,0,0];
  for(const r of list){
   const band=dailyWeightBand(r.weight);
   counts[band===0?Number(impact(r)>0):band+1]++;
  }
  return counts;
 };
 const totals=countBands(rows);
 const share=v=>f(v)+'%';
 let offset=0;
 const pieLabels=[];
 const slices=totals.flatMap((n,i)=>{
  if(!n)return [];
  const portion=100*n/rows.length, start=offset;
  offset+=portion;
  if(portion>=8){
   const angle=(start+offset)*Math.PI/100;
   pieLabels.push(`<span class="pie-data-label" style="left:${50+31*Math.sin(angle)}%;top:${50-31*Math.cos(angle)}%">${share(portion)}</span>`);
  }
  return [colors[i]+' '+start+'% '+offset+'%'];
 });
 const pie='<div class="integration-pie"><div role="img" aria-label="Distribuição percentual das cargas por faixa de peso" style="position:relative;background:conic-gradient('+slices.join(',')+')">'+pieLabels.join('')+'</div>'+
  table(['Faixa','Cargas','Participação'],totals.map((n,i)=>['<b style="color:'+colors[i]+'">●</b> '+labels[i],f(n,0),share(100*n/rows.length)]))+'</div>';
 const overview=panel('Faixas de peso das cargas','Abaixo potencial reúne as cargas abaixo de 37 t em talhões com pelo menos uma carga acima de 37 t no dia.',pie);
 const grouped=[...group(rows,weightCompany)].sort(([a],[b])=>a==='Sem empresa'?1:b==='Sem empresa'?-1:a.localeCompare(b,'pt-BR'));
 const byCompany=panel('Faixas de peso por empresa','Percentuais por empresa. As gruas são agrupadas pelo código sem números. Para pátio, vale o código completo do bloco.',
  labeledBars(grouped.map(([key,list])=>[key,countBands(list).map(n=>100*n/list.length)]),colors,labels,null,{cell:90,maximum:100,format:share}));
 const cutoff=weightImpactOnly?100:0;
 const impactTotals=grouped.map(([key,list])=>[key,[list.reduce((total,r)=>{
  const value=impact(r);
  return total+(value>cutoff?value:0);
 },0)/100]]).filter(([,values])=>values[0]>0);
 const filter='<label class="filters weight-impact-toggle"><input type="checkbox" data-change="peso-impacto" '+(weightImpactOnly?'checked':'')+'> Apenas cargas com impacto acima de 1 t</label>';
 const impactByCompany=panel('Impacto abaixo do peso por empresa',
  weightImpactOnly?'Soma somente as cargas com impacto individual superior a 1 t.':'Soma todas as cargas com impacto positivo.',
  filter+(impactTotals.length?labeledBars(impactTotals,[colors[1]],['Impacto abaixo do peso'],null,{cell:90,format:dailyTonnes}):
   note('Nenhuma carga atende ao filtro de impacto.')));
 return '<div class="cycle-periods paired">'+overview+byCompany+'</div>'+impactByCompany;
}
function dailyWeightSmallTables(rows,talhoes,day){
 const rankings=talhoes.filter(t=>t.list.length>1).map(t=>({...t,stats:dailyWeightStats(t.list)}));
 rankings.sort((a,b)=>(b.stats.max-b.stats.min)-(a.stats.max-a.stats.min)||b.stats.n-a.stats.n||a.name.localeCompare(b.name,'pt-BR'));
 const top=panel('Top 5 diferenças de peso','Amplitude observada entre o menor e o maior peso por talhão.',
  table(['Bloco','Meso','Talhão','Cargas','Mín. (t)','Máx. (t)','Δ (t)','DP (t)'],rankings.slice(0,5).map(({name,list,stats:s})=>[
   loadValue(loadPlace(list,'bloco')),loadValue(loadPlace(list,'meso')),text(name),f(s.n,0),...[s.min,s.max,s.max-s.min,s.sd].map(v=>f(v/100))
  ]),'weight-compact'));
 const worst=table(['Data/hora','Grua','Bloco','Prefixo','Talhão','Peso (t)'],
  rows.slice().sort((a,b)=>a.weight-b.weight||(a.exit??'').localeCompare(b.exit??'')).slice(0,5).map(r=>[
   r.exit?iso(r.exit.slice(0,10))+' '+r.exit.slice(11,16):'—',...['grua','bloco','prefix','talhao'].map(k=>loadValue(r[k])),f(r.weight/100)
  ]),'weight-compact');
 return '<div class="cycle-periods paired">'+top+panel('5 cargas mais leves','Dia selecionado · '+iso(day)+' · Horário da pesagem de saída.',worst)+'</div>';
}
function dailyWeightGroupTable(rows,impact,field){
 const isCrane=field==='grua', minimum=isCrane?8:15, title=isCrane?'Peso por grua':'Por produto';
 const entries=[...group(rows.filter(r=>r[field]),r=>r[field])].filter(([,list])=>list.length>=minimum);
 const headers=[['name',isCrane?'Grua':'Produto'],['n','Cargas'],['average','Média (t)'],['sd','DP (t)'],['range','Dispersão'],['max','Máx. (t)'],
  ['ok','% Ok'],['below','% abaixo'],['above','% acima'],['impact','Impacto (t)'],...(isCrane?[['talhoes','Talhões']]:[])];
 const data=entries.map(([name,list])=>{
  const stats=dailyWeightStats(list), [below,ok,above]=dailyWeightCounts(list).map(n=>n/list.length);
  return {name,...stats,range:stats.max-stats.min,ok,below,above,impact:list.reduce((a,r)=>a+impact(r),0),talhoes:new Set(list.map(r=>r.talhao).filter(Boolean)).size};
 });
 const subtitle=(isCrane?'Gruas':'Produtos')+' com pelo menos '+minimum+' cargas.';
 if(!data.length)return panel(title,subtitle,note('Nenhum grupo atingiu o mínimo de cargas.'));
 const {key,up}=weightSort[field];
 data.sort((a,b)=>{
  const order=key==='name'?a.name.localeCompare(b.name,'pt-BR'):a[key]-b[key];
  return (up?order:-order)||a.name.localeCompare(b.name,'pt-BR');
 });
 const [low,high]=weightStats(rows.map(r=>r.weight).concat([dailyWeightLow,dailyWeightHigh]));
 const x=weight=>100*(weight-low)/(high-low);
 const range=(style,start,end=start)=>'<i class="'+style+'" style="left:'+x(start)+'%;width:'+(x(end)-x(start))+'%"></i>';
 const dispersion=r=>{
  const title='Mín. '+dailyTonnes(r.min/100)+' · P10 '+dailyTonnes(r.p10/100)+' · Média '+dailyTonnes(r.average/100)+' · P90 '+dailyTonnes(r.p90/100)+' · Máx. '+dailyTonnes(r.max/100);
  return '<span class="weight-range" role="img" title="'+text(title)+'" aria-label="'+text(title)+'">'+
   range('target',dailyWeightLow,dailyWeightHigh)+range('extremes',r.min,r.max)+range('percentiles',r.p10,r.p90)+range('average',r.average)+'</span>';
 };
 const columns=headers.map(([column,label])=>'<button type="button" class="sort" data-peso-sort="'+column+'" data-peso-group="'+field+'">'+label+(key===column?(up?' ↑':' ↓'):'')+'</button>');
 const perc=v=>f(100*v)+'%';
 const format=v=>f(v/100);
 return panel(title,subtitle+' Clique em um cabeçalho para ordenar.',
  table(columns,data.map(r=>[text(r.name),f(r.n,0),format(r.average),format(r.sd),dispersion(r),format(r.max),perc(r.ok),perc(r.below),perc(r.above),format(r.impact),...(isCrane?[f(r.talhoes,0)]:[])]),'weight-grua')+
  legend([['#cce9d8','Faixa de 37 a 39 t'],['#6b9c89','P10 a P90'],['#507261','Mínimo a máximo'],['#1e4537','Média']]));
}
function dailyWeightScatter(rows,{title,ticks,position,color,width,vertical=false,bounds}){
 if(!rows.length)return note('Nenhuma carga com os dados necessários para este gráfico.');
 const [low,high]=bounds??weightStats(rows.map(r=>r.weight/100).concat([37,39]));
 const floor=Math.floor(low/5)*5, max=Math.ceil(high/5)*5;
 const left=50, right=width-22, top=22, bottom=209, height=vertical?298:250;
 const x=v=>left+v*(right-left), y=v=>bottom-(v-floor)/(max-floor)*(bottom-top);
 const grid=Array.from({length:5},(_,i)=>floor+(max-floor)*i/4).map(v=>
  `<path d="M${left} ${y(v)}H${right}" stroke="#dce6e1"/><text x="${left-19}" y="${y(v)+4}">${f(v)}</text>`).join('');
 const axis=ticks.map(([v,label])=>vertical
  ?`<text transform="translate(${x(v)} ${bottom+9}) rotate(-90)" style="text-anchor:end">${text(label)}</text>`
  :`<text x="${x(v)}" y="${bottom+15}">${text(label)}</text>`).join('');
 const points=rows.map(r=>`<circle cx="${x(position(r))}" cy="${y(r.weight/100)}" r="3.3" fill="${color(r)}" fill-opacity=".74"><title>${text([
  r.talhao,r.grua,r.prefix,r.exit?.replace('T',' '),dailyTonnes(r.weight/100)].filter(Boolean).join(' · '))}</title></circle>`).join('');
 return (baseAudit?baseFigure(['Recebimento','Dia','Talhão','Grua','Prefixo','Pesagem saída','Peso t','Posição X (0 a 1)','Faixa','Cor'],
  rows.map(r=>[r.receipt,r.day,r.talhao,r.grua,r.prefix,r.exit,r.weight/100,position(r),dailyWeightBands[dailyWeightBand(r.weight)],color(r)])):'')+
  `<svg class="weight-plot" role="img" aria-label="${text(title)}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <text x="22" y="12">Peso (t)</text><rect x="${left}" y="${y(39)}" width="${right-left}" height="${y(37)-y(39)}" fill="#e5f3eb"/>${grid}${axis}${points}</svg>`;
}
function dailyWeightByPlot(talhoes){
 const top=talhoes.filter(r=>r.total>0).slice(0,10);
 const palette=['#126852','#315bbb','#ad4251','#a65a12','#8056af','#007e93','#85452f','#526d14','#b03283','#476a7d'];
 const colors=new Map(top.map(({name},i)=>[name,palette[i]]));
 const rows=top.flatMap(r=>r.list.filter(load=>load.exit));
 const scatter=dailyWeightScatter(rows,{
  title:'Peso por hora de pesagem dos 10 talhões de maior impacto',width:800,ticks:Array.from({length:13},(_,i)=>[i/12,(i*2)+'h']),
  position:r=>(Number(r.exit.slice(11,13))+Number(r.exit.slice(14,16))/60+Number(r.exit.slice(17,19))/3600)/24,
  color:r=>colors.get(r.talhao)
 });
 return panel('Análise por talhão','Até 10 talhões de maior impacto. Horário da pesagem de saída.',
  legend(top.map(({name})=>[colors.get(name),text(name)]))+scatter);
}
function dailyWeightByCrane(talhoes){
 const top=talhoes.filter(r=>r.total>0).slice(0,40);
 const bounds=weightStats(top.flatMap(r=>r.list.map(load=>load.weight/100)).concat([37,39]));
 const chart=(items,title,width)=>{
  const position=new Map(items.map(({name},i)=>[name,(i+.5)/items.length]));
  return dailyWeightScatter(items.flatMap(r=>r.list),{
   title,width,vertical:true,bounds,ticks:[...position].map(([name,x])=>[x,name]),
   position:r=>position.get(r.talhao),color:r=>weightColors[dailyWeightBand(r.weight)]
  });
 };
 const full=chart(top,'Peso nos 40 talhões de maior impacto',900);
 const scatter=top.length<=20||baseAudit?full:'<div class="weight-plot-wide">'+full+'</div>'+
  '<div class="weight-plot-narrow">'+chart(top.slice(0,20),'Peso nos talhões de 1 a 20 por impacto',510)+
  chart(top.slice(20),'Peso nos talhões de 21 a '+top.length+' por impacto',510)+'</div>';
 return panel('Dispersão do peso por talhão e grua','Até 40 talhões, em ordem de maior impacto de peso no recorte.',
  legend(dailyWeightBands.map((label,i)=>[weightColors[i],label]))+scatter);
}
function dailyWeightCards(rows,history){
 const all=dailyWeightStats(rows);
 const older=[...group(history,r=>r.day).values()].map(dailyWeightStats);
 const weight=value=>dailyTonnes(value/100);
 const pair=(min,max)=>f(min/100)+' - '+f(max/100);
 const metrics=[
  ['Cargas analisadas',['n'],value=>f(value)],['Volume total',['volume'],weight],['Peso médio',['average'],weight],
  ['Menor e maior carga (t)',['min','max'],pair],['Desvio padrão',['sd'],weight]
 ];
 return kpis(metrics.map(([name,keys,format])=>[
  name,keys[0]==='n'?f(all.n,0):format(...keys.map(key=>all[key])),
  older.length?'Média 7 dias · '+format(...keys.map(key=>mean(older.map(stats=>stats[key])))):'Média 7 dias · sem dados'
 ]))+note('Referência dos 7 dias anteriores ao dia selecionado. '+f(older.length,0)+' dias com cargas na mesma origem.');
}

function dailyWeightBlockHours(rows){
 const field=[...group(rows.filter(r=>r.grua&&r.bloco),r=>r.bloco)];
 field.sort(([a,x],[b,y])=>y.length-x.length||a.localeCompare(b,'pt-BR'));
 const slots=['00h–04h','04h–08h','08h–12h','12h–16h','16h–20h','20h–24h'];
 const cells=field.slice(0,10).map(([block,list])=>{
  const buckets=group(list.filter(r=>r.exit),r=>Math.floor(Number(r.exit.slice(11,13))/4));
  const meanCell=items=>{
   if(!items?.length)return '—';
   const weight=sum(items,'weight')/items.length;
   return '<span class="weight-hour-cell weight-hour-'+dailyWeightBand(weight)+'" title="'+f(items.length,0)+' cargas">'+dailyTonnes(weight/100)+'</span>';
  };
  return [text(block),f(list.length,0),...slots.map((_,i)=>meanCell(buckets.get(i))),meanCell(list)];
 });
 return panel('Peso médio por bloco e faixa de horário','Os 10 blocos de campo com mais cargas, pelo horário da pesagem de saída.',
  cells.length?table(['Bloco','Cargas',...slots,'Média dia'],cells,'weight-hours')+
   legend([['#f8dedf','Abaixo de 37 t'],['#d9eee4','De 37 a 39 t'],['#f6e5d5','Acima de 39 t']]):note('Nenhuma carga de campo com bloco neste recorte.'));
}

function dailyWeightCraneDifferences(talhoes){
 const pairs=talhoes.flatMap(({name,list})=>{
  const gruas=[...group(list.filter(r=>r.grua),r=>r.grua)].filter(([,items])=>items.length>=3)
   .map(([crane,items])=>({crane,count:items.length,weight:sum(items,'weight')/items.length}))
   .sort((a,b)=>a.weight-b.weight||a.crane.localeCompare(b.crane,'pt-BR'));
  if(gruas.length<2)return [];
  return [{name,list,gruas,delta:gruas.at(-1).weight-gruas[0].weight}];
 }).sort((a,b)=>b.delta-a.delta||a.name.localeCompare(b.name,'pt-BR')).slice(0,5);
 return panel('Mesmo talhão, gruas diferentes','Cinco maiores diferenças entre médias das gruas no mesmo talhão. Mínimo de três cargas por grua.',
  pairs.length?table(['Talhão','Bloco','Média por grua (cargas)','Diferença'],pairs.map(({name,list,gruas,delta})=>[
   text(name),loadValue(loadPlace(list,'bloco')),gruas.map(g=>text(g.crane)+' · '+dailyTonnes(g.weight/100)+' ('+f(g.count,0)+')').join('<br>'),dailyTonnes(delta/100)
  ])):note('Nenhum talhão com duas gruas e pelo menos três cargas de cada uma.'));
}

function dailyWeightSection(rows,day,dayRows,history){
 if(!rows.length)return panel('Cargas no dia','',note('Nenhuma carga no dia e na origem selecionados.'))+dailyWeightSmallTables(rows,[],day);
 const {impact,ranking}=dailyImpacts(rows,dayRows);
 const talhoes=ranking('talhao'), cards=dailyWeightCards(rows,history);
 const deviations=[...group(rows,r=>r.name)].filter(([,list])=>list.length>=2).map(([label,list])=>({
  label:label+(list[0].talhao?loadContext(list,'bloco'):'')+' · '+f(list.length,0)+' cargas',m:dailyWeightStats(list).sd/100
 })).sort((a,b)=>b.m-a.m).slice(0,10);
 return dailyWeightHighlights(rows,impact,ranking)+cards+dailyWeightBandsChart(rows,impact)+
  '<div class="cycle-periods paired">'+dailyWeightCraneDifferences(talhoes)+
  panel('Maiores desvios padrão por local','',deviations.length?rankBars(deviations,'m',dailyTonnes):note('Nenhum local com pelo menos duas cargas.'))+'</div>'+
  dailyWeightSmallTables(rows,talhoes,day)+dailyWeightGroupTable(rows,impact,'grua')+
  dailyWeightBlockHours(rows)+dailyWeightGroupTable(rows,impact,'produto')+dailyWeightByPlot(talhoes)+dailyWeightByCrane(talhoes);
}

function weightRules(daily){
 if(daily)return panel('Regras de cálculo','',`<ul class="weight-rules">
  <li>O impacto diário soma 37 t menos o peso de cada carga abaixo de 37 t, apenas em talhões com pelo menos uma carga acima de 37 t no mesmo dia. Cargas em 37 t ou sem talhão têm impacto zero. Talhão, bloco e grua agrupam o mesmo impacto e o total conta cada carga uma vez.</li>
  <li>Volume total é a soma dos pesos registrados. As faixas da pizza e do gráfico por empresa são Abaixo, Abaixo potencial, Ok e Acima. O Abaixo potencial separa as cargas abaixo de 37 t que entram no cálculo de impacto. Ok inclui de 37 a 39 t. O desvio padrão é populacional. O ranking de desvio usa o bloco quando falta talhão e exige duas cargas por local.</li>
  <li>A tabela por grua exige oito cargas e a dispersão mostra a média, os percentis 10 e 90, o mínimo e o máximo. O Top 5 de talhões usa a diferença entre o maior e o menor peso. As piores cargas são ordenadas pelo peso em cada dia.</li>
  <li>Campo tem grua preenchida e Pátio tem grua vazia. Nas visões por empresa, retiramos os números do código da grua e mantemos o código completo do bloco para Pátio. A qualificação do talhão considera todas as cargas do dia, e os totais usam a origem selecionada.</li>
  <li>Os cards comparam com a média dos indicadores diários disponíveis nos sete dias anteriores, na mesma origem. O filtro de impacto acima de 1 t vale apenas para o gráfico por empresa.</li>
  <li>O dia segue a coluna Dia e o horário usa a pesagem de saída. Consideramos peso positivo e talhão ou bloco informado. Recebimentos repetidos no mesmo destino contam uma vez.</li>
 </ul>`);
 return panel('Regras de cálculo','',`<ul class="weight-rules">
  <li>Usamos Dia e Volume (peso em toneladas, com duas casas decimais). Entram cargas com peso positivo e talhão ou bloco informado. Ocorrências repetidas com o mesmo recebimento e destino contam uma vez.</li>
  <li>O impacto de cada carga é 38 t menos o peso registrado. Cargas com 38 t ou mais têm impacto zero. O impacto total soma as diferenças positivas de todas as cargas do recorte.</li>
  <li>Em cada dimensão mostramos o talhão, o bloco e a grua com maior soma de impacto. Uma mesma carga pode contribuir para os três destaques, mas entra só uma vez no total. Cargas sem identificação naquela dimensão entram no total geral.</li>
  <li>Faixas pelo peso registrado: abaixo de 36 t, de 36 t a 38 t (inclusive) e acima de 38 t. A participação é a quantidade da faixa dividida pelo total de cargas analisadas.</li>
  <li>O desvio padrão populacional usa os pesos de todo o recorte, com no mínimo duas cargas por local. O Top 5 usa a maior diferença entre o maior e o menor peso no mesmo local e dia. Nessas análises, usamos o talhão e, quando vazio, o bloco.</li>
 </ul>`);
}
function weightReport(daily=false){
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
 const yesterday=shiftDay(today,-1);
 const day=weightFilters.dia||yesterday, from=daily?day:weightFilters.inicio||shiftDay(yesterday,-6), to=daily?day:weightFilters.fim||yesterday;
 const input=(label,key,value)=>`<label>${label} <input type="date" required data-change="peso-${key}" value="${value}"></label>`;
 const dayRows=weightRows.filter(r=>r.day>=from&&r.day<=to);
 const origins=[['','Todas'],['campo','Campo'],['patio','Pátio']].filter(([k])=>!k||dayRows.some(r=>(r.grua?'campo':'patio')===k));
 if(daily&&!origins.some(([k])=>k===weightOrigin))weightOrigin='';
 const controls=daily?dayInput('peso-dia',day)+select('peso-origem','Origem da carga',weightOrigin,origins):input('De','inicio',from)+input('Até','fim',to);
 const originMatches=r=>!weightOrigin||(r.grua?'campo':'patio')===weightOrigin;
 const rows=daily?dayRows.filter(originMatches):dayRows;
 const historyFrom=shiftDay(day,-7);
 const history=daily?weightRows.filter(r=>r.day>=historyFrom&&r.day<day&&originMatches(r)):[];
 if(baseAudit){
  baseParams({Início:from,Fim:to,Origem:daily?weightOrigin:null,'Somente impacto >1 t por empresa':daily?weightImpactOnly:null,
   'Impacto alvo t':daily?37:38,'Histórico desde':daily?historyFrom:null,'Faixa inferior t':daily?37:36,'Faixa superior t':daily?39:38});
  const impact=daily?dailyImpacts(rows,dayRows).impact:r=>weightImpact(r.weight);
  const historySpan=new Set(history.map(r=>r.day));
  const encode=r=>[r.day,r.receipt,r.talhao,r.bloco,r.weight/100,r.destination,r.grua,r.meso,r.prefix,r.exit,r.produto,
   r.grua?'Campo':'Pátio',weightCompany(r)];
  baseSheet('Cargas e cálculo de impacto',[...columnsOf.realizado,'Origem calculada','Empresa calculada','Origem incluída',
   'Abaixo potencial','Impacto t','Incluída no gráfico de impacto','Faixa peso','Melhor peso local no dia t'],
   (()=>{const best=new Map();for(const r of rows){const k=r.day+'|'+r.name;best.set(k,Math.max(best.get(k)??0,r.weight));}
    return dayRows.map(r=>{
     const included=!daily||originMatches(r), potential=impact(r), band=daily?dailyWeightBand(r.weight):weightBand(r.weight);
     const maximum=best.get(r.day+'|'+r.name);
     return [...encode(r),included,daily?potential>0:null,potential/100,included&&potential>(daily&&weightImpactOnly?100:0),
      daily?(potential>0?'Abaixo potencial':dailyWeightBands[band]):weightBands[band],maximum==null?null:maximum/100];
    });})());
  if(daily)baseSheet('Histórico da média 7 dias',[...columnsOf.realizado,'Origem','Empresa'],history.map(encode));
  if(daily)baseParams({'Dias com dados no histórico':historySpan.size});
 }
 const calendar=!daily&&rows.length?panel('Pesos por dia','',
  table(['Dia','Cargas','Peso médio','Menor peso','Maior peso'],[...group(rows,r=>r.day)].sort(([a],[b])=>a.localeCompare(b)).map(([date,list])=>{
   const weights=list.map(r=>r.weight/100);
   const [low,high]=weightStats(weights);
   return [dateBr(date),f(weights.length,0),tonnes(mean(weights)),tonnes(low),tonnes(high)];
  }))):'';
 const title=daily?'Peso Desvio Diário':'Peso Desvio';
 const period=daily?dateBr(day)+(weightOrigin?' · '+origins.find(([key])=>key===weightOrigin)[1]:''):dateBr(from)+' a '+dateBr(to);
 return heading(title,daily?'Análise de um dia':'Análise do intervalo selecionado','')+
  '<div class="filters">'+controls+'</div>'+
  '<header class="weight-period"><h2>'+(daily?'Dia selecionado':'Período selecionado')+'</h2><p>'+period+'</p></header>'+
  (from>to?note('A data inicial deve ser anterior ou igual à data final.'):(daily?dailyWeightSection(rows,day,dayRows,history):weightSection(rows,true)+calendar))+
  weightRules(daily)+'<footer class="report-private">'+Gerencia.html('realizado')+'</footer>';
}

const reportFor=mode=>mode==='realizadoDia'?weightReport(true):mode==='realizado'?weightReport():mode==='tempo'?tempoReport():mode==='patio'?patioAnalysis():mode==='analises'?loadingAnalysis():mode==='cadastro'?trucks():mode==='ciclo'?cycle():fuel();
function baseSourceContext(mode){
 const route=mode==='tempo'?tempoRoute():mode==='ciclo'?state.cycleTab:mode==='postos'?state.fuelTab:mode;
 const kind=mode==='tempo'?'tempo':mode==='ciclo'?route==='cercas'?'fence':'cycle':mode==='postos'?'fuel':
  mode==='analises'?'loading':mode==='patio'?'patio':['realizado','realizadoDia'].includes(mode)?'realizado':null;
 const repo=Repositorio.sources.filter(s=>s.kind===kind||(mode==='tempo'&&['importacao','carga'].includes(route)&&s.kind==='status-carga')||(
  mode==='ciclo'&&['descDia','descarga'].includes(route)&&s.kind==='fence'));
 const files=mode==='ciclo'&&scheduleViews[route]?[]:
  mode==='tempo'&&adherenceRoutes.includes(route)?[...adherenceCatalog.filter(s=>!s.archived),...repo]:
  mode==='tempo'&&route==='importacao'?[...repo,...adherenceCatalog.filter(s=>!s.archived)]:repo;
 const activeFiles=files;
 if(activeFiles.length)baseSheet('Arquivos ativos no painel',['Tipo','Arquivo','Desde','Até','Registros armazenados','Linhas ignoradas na importação'],
  activeFiles.map(s=>[s.kind,s.name,s.start,s.end,s.count??s.rows.length,s.skipped]));
 if(route==='importacao'||route==='cercas'){
  for(const source of activeFiles){
   const headers=source.kind==='tempo'&&source.rows[0]?.length>=36?['Dia','ID Klaze','ID Maxtrack','Contratação','grua_programada_klaze','Prefixo programado','Prefixo realizado','Bloco','Meso','Talhão','Progresso',...['T1','T2.1','T2.2','T2.3','T2.4','T3','T4'].flatMap(k=>[k+' início',k+' fim',k+' min']),'Estimado','DMT','Grua realizada','KM realizado',...(source.rows[0].length>=37?['Grua Klabin']:[]),...(['Destino','Origem','Placa','Transportador','destino_klaze','destino_realizado','Destino_SMART','T1 programado (km)','T1 realizado (km)','T3 programado (km)','T3 realizado (km)'].slice(0,Math.max(0,source.rows[0].length-37)))]:columnsOf[source.kind]??columnsOf[source.kind==='klaze-integracao'?'klaze':'maxLog'];
   const withCrane=source.kind==='tempo'&&source.rows[0]?.length>=36;
   baseSheet(source.name?.replace(/\.(xlsm|xlsx|csv)$/i,'')??source.kind,withCrane?[...headers,'Grua Carregada']:headers,
    withCrane?source.rows.map(r=>[...r,TempoCiclo.craneFor(r)]):source.rows);
  }
  const archived=(Repositorio.archived??[]).filter(s=>s.kind===kind);
  if(archived.length)baseSheet('Arquivos arquivados',['Tipo','Arquivo','Desde','Até','Registros'],
   archived.map(s=>[s.kind,s.name,s.start,s.end,s.count]));
 }
 if(mode==='ciclo'&&route==='meta')baseParams({'Meta de campo min':goal,'Meta de descarga min':dropGoal});
 if(mode==='cadastro')baseSheet('Cadastro por prefixo',['Prefixo','Operador','Prefixo normalizado'],(fleet?.grid??[]).map(([prefix,operator])=>[prefix,operator,normalizeFleet(prefix)]));
 if(mode==='postos'&&kind==='fuel'&&state.fuelTab!=='importacao'&&state.fuelTab!=='parametros'){
  const previous=new Map();
  for(const source of activeFiles)for(const r of source.rows)previous.set(r[2]+'|'+r[1],r);
  const used=state.fuelTab==='visao'?[...previous.values()].filter(r=>r[0].startsWith(activeFuel)||(state.station==='all'||r[2]===Number(state.station))):null;
  const movementsUsed=baseAudit.sheets.filter(s=>s.title==='Movimentos vinculados'||s.title==='Comparativo de postos');
  const ids=new Set(movementsUsed.flatMap(s=>s.rows.flatMap(r=>[...(r[12]??[]),...(r[13]??[])].map(id=>station.indexOf(r[1])+'|'+id))));
  if(used||ids.size){
   const linked=[...ids].map(id=>previous.get(id)).filter(Boolean);
   const rows=used?[...new Set([...used,...linked])]:linked;
   baseSheet('Apontamentos de postos',[...columnsOf.fuel,'Posto','Vinculado a movimento no recorte'],rows.map(r=>[...r,station[r[2]],ids.has(r[2]+'|'+r[1])]));
  }
 }
}

function baseVisibleTables(markup,audit){
 const root=document.createElement('template');
 root.innerHTML=markup;
 const report=root.content;
 for(const privatePart of report.querySelectorAll('.report-private'))privatePart.remove();
 const clean=el=>{
  if(!el)return '';
  return (el.querySelector('abbr')?.title??el.textContent).replace(/\s+/g,' ').trim();
 };
 const titleFor=(node,fallback)=>clean(node.closest('.panel')?.querySelector('h2'))||fallback;
 const cards=[...report.querySelectorAll('.kpi')].map(el=>[
  titleFor(el,'Resumo'),clean(el.querySelector('span')),clean(el.querySelector('strong')),clean(el.querySelector('small'))
 ]);
 if(cards.length)baseSheet('Cards apresentados',['Seção','Indicador','Valor exibido','Detalhe'],cards);
 const criteria=[...report.querySelectorAll('.phead p,.note,.sources p,.weight-rules li')].map(el=>[titleFor(el,'Página'),clean(el)]).filter(([,v])=>v);
 if(criteria.length)baseSheet('Critérios apresentados',['Seção','Critério'],criteria);
 for(const node of report.querySelectorAll('table')){
  const headers=[...node.querySelectorAll('thead tr:first-child th')].map(clean);
  if(!headers.length)continue;
  const rows=[...node.querySelectorAll('tbody tr')].filter(r=>r.cells.length===headers.length&&!r.querySelector('td[colspan]')).map(r=>
   [...r.cells].map(cell=>cell.querySelector('input')?.value??clean(cell)));
  baseSheet(titleFor(node,'Tabela apresentada'),headers,rows);
 }
 const data=[];
 for(const el of report.querySelectorAll('[data-base-figure]')){
  const figure=audit.figures[Number(el.dataset.baseFigure)];
  if(!figure)continue;
  const name=titleFor(el,'Gráfico'), caption=clean(el.previousElementSibling?.matches('h3')?el.previousElementSibling:null);
  figure.rows.forEach((row,i)=>row.forEach((value,j)=>{
   if(value!=null&&value!=='')data.push([name,caption,i+1,figure.headers[j]??('Série '+j),value]);
  }));
 }
 if(data.length)baseSheet('Séries dos gráficos',['Gráfico','Série ou quadro','Linha','Campo','Valor'],data);
 const filters=[];
 for(const field of report.querySelectorAll('.filters input,.filters select,[data-search],select[data-change]')){
  const label=clean(field.closest('label'))||field.getAttribute('aria-label')||field.dataset.change||field.placeholder;
  const name=field.dataset.change||field.dataset.search||label;
  if(field.type==='file'||!name)continue;
  const value=field.type==='checkbox'?field.checked:field.value;
  filters.push(['Controle · '+name,value]);
 }
 audit.params.push(...filters);
 return clean(report.querySelector('h1'))||'Torre Indicadores';
}
async function exportReportBase(button){
 const previousCharts=charts,previousCases=lastCaseRows;
 const audit={sheets:[],figures:[],params:[]};
 let title;
 button.disabled=true;
 button.textContent='Gerando base…';
 try{
  try{
   baseAudit=audit;exportingReport=true;charts=[];
   const mode=nav();
   const markup=reportFor(mode);
   baseSourceContext(mode);
   title=baseVisibleTables(markup,audit);
   const tab=mode==='ciclo'?tabsCycle.find(([id])=>id===state.cycleTab)?.[1]:mode==='postos'?fuelSub.find(([id])=>id===state.fuelTab)?.[1]:
    mode==='tempo'?({'diario':'Visão diária','viagem':'Por viagem'})[tempoRoute()]:null;
   if(tab&&tab!==title)title+=' - '+tab;
   audit.params.unshift(['Página e aba',title],['Rota',location.hash||'#postos'],['Gerado em (UTC)',new Date().toISOString()],
    ['Como ler','As folhas de registros trazem valores numéricos na precisão do painel. As tabelas e os cards reproduzem a apresentação. Campos de configuração e vínculos entram quando usados no recorte.'],
    ['Dados de origem','A exportação usa os campos importados e os resultados do painel no recorte ativo. O Excel original pode conter colunas adicionais que o portal não utiliza.']);
  }finally{baseAudit=null;exportingReport=false;charts=previousCharts;lastCaseRows=previousCases;}
  const sheets=[{title:'Leia-me e parâmetros',headers:['Campo','Valor'],rows:audit.params},...audit.sheets];
  const blob=await Exportacao.workbook(sheets,JSZip,'blob');
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;
  link.download='Base - '+title.replace(/[\\/:*?"<>|]/g,'-')+'.xlsx';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }catch(error){
  const status=main.querySelector('[data-base-status]');
  if(status)status.textContent='Erro ao gerar a base. '+error.message;
 }finally{
  button.disabled=false;
  button.textContent='Gerar base de dados';
 }
}

// Controles nativos também funcionam no HTML estático sem carregar scripts.
const yardPilot=()=>location.hash==='#tempo/descarga/acumulado';
let yardFiltersOpen=false,expandedScatter=false;
function yardMobile(root,offline=false){
 root.classList?.toggle('yard-pilot',yardPilot());
 const layout=offline?null:root.closest?.('.layout');
 layout?.classList.toggle('yp-layout',yardPilot());
 if(layout){
  layout.classList.remove('yp-menu-open');
  const nav=layout.querySelector('.yp-nav');
  if(nav)nav.checked=false;
 }
 if(!yardPilot()||!root.querySelectorAll)return;
 const toggle=(key,closed,open,checked=false)=>'<label class="yp-toggle"><input type="checkbox" class="yp-'+key+'" '+(checked?'checked':'')+'><span>'+closed+'</span><span>'+open+'</span></label>';
 if(!offline){
  for(const filters of root.querySelectorAll(':scope > .filters')){
   filters.insertAdjacentHTML('beforebegin','<div class="yp-controls'+(yardFiltersOpen?' yp-open':'')+'">'+toggle('filters','Filtros ▾','Recolher filtros ▴',yardFiltersOpen)+'</div>');
  }
  const rail=layout?.querySelector('.rail');
  if(rail&&!rail.querySelector('.yp-menu')){
   rail.insertAdjacentHTML('afterbegin','<div class="yp-menu">'+toggle('nav','☰ Menu','✕ Fechar')+'</div>');
   rail.querySelector('.yp-nav').addEventListener('change',e=>layout.classList.toggle('yp-menu-open',e.target.checked),opt);
  }
 }
 for(const box of root.querySelectorAll('.panel')){
  if(!box.querySelector('svg,canvas,img.chart,.tablewrap,.yard-bars'))continue;
  const scatter=box.querySelector('.yard-scatter');
  if(scatter){
   const viewport=document.createElement('div');
   viewport.className='yp-scatter-scroll';
   scatter.before(viewport);viewport.append(scatter);
  }
  if(scatter&&!offline&&expandedScatter)box.classList.add('yp-full');
  const expand=toggle('expand','⛶ Ampliar','✕ Fechar',!!scatter&&!offline&&expandedScatter);
  box.insertAdjacentHTML('afterbegin','<div class="yp-controls">'+(scatter?toggle('zoom','2× Zoom','1× Voltar'):'')+expand+'</div>');
  if(!offline)box.insertAdjacentHTML('beforeend','<output class="yp-tip" hidden></output>');
 }
}
main.addEventListener('change',e=>{
 const el=e.target;
 if(el.classList?.contains('yp-filters')){yardFiltersOpen=el.checked;el.closest('.yp-controls').classList.toggle('yp-open',el.checked);}
 if(el.classList?.contains('yp-expand')||el.classList?.contains('yp-zoom')){
  el.closest('.panel').classList.toggle(el.classList.contains('yp-expand')?'yp-full':'yp-magnified',el.checked);
  if(el.closest('.yard-dispersion')&&el.classList.contains('yp-expand'))expandedScatter=el.checked;
  requestAnimationFrame(redraw);
 }
},opt);
main.addEventListener('keydown',e=>{
 if(e.key!=='Escape'||!yardPilot())return;
 const current=main.querySelector('.yp-expand:checked');
 if(current){current.click();current.focus({preventScroll:true});}
},opt);
main.addEventListener('click',e=>{
 if(!yardPilot()||!e.target.closest?.('svg'))return;
 const box=e.target.closest('.panel'),tip=box?.querySelector('.yp-tip');
 if(!tip||!box.querySelector('.yp-controls').getClientRects().length)return;
 const hit=e.target.closest('rect,circle,g')?.querySelector('title');
 tip.hidden=!hit;
 if(hit)tip.textContent=hit.textContent;
},opt);
function exportReportHtml(){
 const previousCharts=charts, previousCases=lastCaseRows;
 const snapshot=document.createElement('main');
 snapshot.className='report-snapshot';
 Object.assign(snapshot.style,{position:'absolute',left:'-100000px',top:'0',width:Math.max(1024,main.clientWidth)+'px'});
 try{
  exportingReport=true;charts=[];
  snapshot.innerHTML=reportFor(nav());
  for(const matrix of snapshot.querySelectorAll('.km-levels')){
   const total=matrix.querySelector('[value="total"]:checked');
   matrix.querySelectorAll(total?'.km-set-1,.km-set-2':'.km-set-0').forEach(node=>node.remove());
   if(total)matrix.classList.add('km-total-static');
   matrix.querySelector('.km-choice').remove();
  }
  snapshot.querySelectorAll('.report-private, details:has(.report-private), .filters, .pagination, .tabs, input, select, textarea, form, script, iframe, object, embed')
   .forEach(node=>node.remove());
  document.body.append(snapshot);
  for(const canvas of snapshot.querySelectorAll('canvas[data-chart]')){
   const paint=charts[Number(canvas.dataset.chart)];
   if(!paint){canvas.remove();continue;}
   paint(canvas);
   const img=document.createElement('img');
   img.src=canvas.toDataURL('image/png');
   img.alt=canvas.getAttribute('aria-label')??'Gráfico';
   img.className=canvas.className;
   img.style.cssText='display:block;width:100%;height:auto;object-fit:contain';
   canvas.replaceWith(img);
  }
  snapshot.querySelectorAll('button').forEach(button=>button.replaceWith(document.createTextNode(button.textContent??'')));
  snapshot.querySelectorAll('a').forEach(link=>link.removeAttribute('href'));
  snapshot.querySelectorAll('*').forEach(node=>{
   for(const attr of Array.from(node.attributes))if(/^on/i.test(attr.name))node.removeAttribute(attr.name);
  });
  const title=snapshot.querySelector('h1')?.textContent??'Torre Indicadores';
  const styles=[...document.querySelectorAll('head style')].map(el=>el.textContent).join('\n');
  snapshot.removeAttribute('style');
  yardMobile(snapshot,true);
  const content='<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
   '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:">'+
   '<title>'+text(title)+'</title><style>'+styles+'</style></head><body>'+snapshot.outerHTML+'</body></html>';
  const url=URL.createObjectURL(new Blob([content],{type:'text/html;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;
  link.download=title.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')+'.html';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }finally{
  snapshot.remove();exportingReport=false;charts=previousCharts;lastCaseRows=previousCases;
 }
}

function render(focusSearch=false,caret=null){
 charts=[];
 if(typeof Portal!=='undefined'&&Portal.route())return;
 const mode=nav();
 if(mode==='tempo'&&[...adherenceRoutes,'importacao'].includes(tempoRoute())&&adherenceCode&&!adherenceAutoload){
  adherenceAutoload=true;
  queueMicrotask(()=>{if(!adherenceBusy)manageAdherence('open',adherenceCode);});
 }
 for(const key of ['postos','agendamento','agendamentoDia','realizado','realizadoDia','tempo']){
  const a=document.getElementById('nav-'+key);
  const active=mode==='ciclo'&&scheduleViews[state.cycleTab]?state.cycleTab:mode;
  if(key==='tempo')a.toggleAttribute('data-active-section',key===active);
  else if(key===active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
 }
 document.getElementById('nav-despachos')?.toggleAttribute('data-active-section',mode==='ciclo'&&!!scheduleViews[state.cycleTab]);
 for(const menu of document.querySelectorAll('.cycle-links')){
  const summary=menu.querySelector('summary');
  if(summary&&!summary.id)summary.toggleAttribute('data-active-section',mode==='ciclo'&&!!menu.querySelector('a[href="#ciclo/'+state.cycleTab+'"]'));
 }
 for(const link of document.querySelectorAll('.cycle-links a')){
  const current=(mode==='ciclo'&&link.hash==='#ciclo/'+state.cycleTab)||(mode==='tempo'&&link.hash==='#tempo/'+(adherenceRoutes.includes(tempoRoute())?'aderencia':['documentacao','geocercas'].includes(tempoRoute())?'parametros':tempoRoute()));
  if(current)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  if(current)for(let menu=link.closest('details');menu;menu=menu.parentElement.closest('details'))menu.open=true;
 }
 const report=reportFor(mode);
 const activeTab=mode==='ciclo'?tabsCycle.find(([id])=>id===state.cycleTab):mode==='postos'?fuelSub.find(([id])=>id===state.fuelTab):null;
 main.innerHTML=report.replace('</header>',
  '<div class="report-actions"><button class="print-button" data-print-report="1">Imprimir</button><button class="print-button" data-export-html="1">Gerar HTML</button><button type="button" class="print-button" data-export-base="1">Gerar base de dados</button><span role="status" data-base-status></span></div></header>')+
  '<span class="print-tab">'+text(activeTab?.[1]||'')+'</span>';
 if(!yardPilot())expandedScatter=false;
 yardMobile(main);
 if(typeof Portal!=='undefined')Portal.filter();
 if(focusSearch){
  const input=main.querySelector('[data-search]');
  if(input){input.focus();if(caret!=null)input.setSelectionRange(caret,caret);}
 }
 requestAnimationFrame(redraw);
}
const removedScenarios=new Map();
const resetList=()=>{state.page=1;state.query='';state.sort='m';state.up=false;};
main.addEventListener('click',e=>{
 const point=e.target.closest('[data-yard-hour]');
 if(point?.dataset?.yardHour){showYardHour(point.dataset.yardHour);return;}
 const target=e.target.closest('button');
 if(!target)return;
 const d=target.dataset;
 if(d.retryYard!=null){readTempoConfig();render();return;}
 if(d.scheduleClearStatus!=null){const {table}=scheduleViews[state.cycleTab];table.status=[];table.open=true;state.page=1;render();return;}
 if(d.kmClear!=null){distanceFilters={};render();return;}
 if(d.adherenceClear!=null){for(const key of Object.keys(adherenceFilters))delete adherenceFilters[key];render();return;}
 if(d.adherenceAction){manageAdherence(d.adherenceAction,d.adherenceId);return;}
 if(d.otClear!=null){delete outFilter.from;delete outFilter.to;state.page=1;render();return}
 if(d.yoClear!=null){delete yardAuditFilter.from;delete yardAuditFilter.to;state.page=1;render();return;}
 if(d.accClear!=null){delete accFilters[tempoRoute()].from;delete accFilters[tempoRoute()].to;render();return;}
 if(d.addYard!=null){
  const body=main.querySelector('#yard-names');
  body.insertAdjacentHTML('beforeend',destinationInputs());
  body.lastElementChild.querySelector('input').focus();return;
 }
 if(d.saveTempo!=null){saveTempo(target);return;}
 if(d.tempoReset!=null){Object.assign(tempoOptions,{type:'',modal:'',trim:'off',critical:'on'});for(const k of Object.keys(tempoFilters))delete tempoFilters[k];Object.assign(tempoFilters,{required:[],method:'trip'});state.page=1;render();return;}
 if(d.printReport){window.print();return;}
 if((d.exportHtml||d.exportBase||d.export)&&typeof Portal!=='undefined'&&!Portal.can(Portal.mod(location.hash),'export'))return;
 if(d.exportHtml){exportReportHtml();return;}
 if(d.exportBase){exportReportBase(target);return;}
 if(d.goal){saveGoal(target);return;}
 if(d.pesoSort){
  const current=weightSort[d.pesoGroup];
  weightSort[d.pesoGroup]={key:d.pesoSort,up:d.pesoSort===current.key?!current.up:d.pesoSort==='name'};
  render();main.querySelector('[data-peso-group="'+d.pesoGroup+'"][data-peso-sort="'+d.pesoSort+'"]')?.focus();return;
 }
 if(d.scatter!=null){
  (location.hash.endsWith('/acumulado')?accFilters:tempoDayFilters).descarga.scatter=d.scatter;
  const scroll=target.parentElement.scrollLeft;
  render();
  const btn=[...main.querySelectorAll('[data-scatter]')].find(el=>el.dataset.scatter===d.scatter);
  if(btn){btn.parentElement.scrollLeft=scroll;btn.focus({preventScroll:true})}
  return;
 }
 if(d.hours){openDetail('Horas por status de '+d.hours,statusReport(d.from,d.to,d.hours),true);return;}
 if(d.agenda){selectedCrane=d.agenda;const active=nav()==='tempo'?tempoAgenda:null;openDetail('Agenda da grua '+d.agenda,active?(active.loading?statusReport(active.day,active.day,d.agenda):'')+agenda(active.rows,active.day,true):agenda(tripFilter()),true);return;}
 if(d.fraction){
  const removed=removedScenarios.get(d.fraction)||[];
  const groups=[...group(removed,r=>r[5])].sort(([a,ra],[b,rb])=>rb.length-ra.length||a.localeCompare(b));
  openDetail('Registros retirados por grua',panel('Retiradas por grua · '+text(d.fraction.replace('/',' · '))+'%',f(removed.length,0)+' viagens retiradas. Tempos do status Carregamento em minutos.',
   table(['Grua','Registros retirados','Mínimo','Máximo','Média'],groups.map(([name,list])=>[text(name),f(list.length,0),...fractionSummary(list)]))));return;
 }
 if(d.saveCap){saveCapacity(target);return;}
 if(d.restoreSource){Repositorio.restore(d.restoreSource).then(atualizarTorre).catch(e=>alert(e.message));return;}
 if(d.removeSource){Gerencia.remove(d.removeSource,atualizarTorre);}
 else if(d.tab){
  const menu=nav();
  const to='#'+menu+(d.tab==='importacao'?'/importacao':'');
  if(location.hash!==to)history.replaceState(null,'',to);
  state[menu==='ciclo'?'cycleTab':'fuelTab']=d.tab;
  resetList();render();main.querySelector('[data-tab="'+d.tab+'"]')?.focus();
 }else if(d.page){
  state.page=+d.page;render();
 }else if(d.sort){
  state.up=state.sort===d.sort?!state.up:d.sort==='label';
  state.sort=d.sort;state.page=1;render();
 }else if(d.reset!=null){
  Object.assign(state,{modal:'',meso:'',bloco:'',grua:'',destino:'',inicio:cycleMin,fim:cycleMax});resetList();render();
 }else if(d.export){downloadCases(d.export);}
},opt);
main.addEventListener('change',e=>{
 if(e.target.hasAttribute('data-schedule-file')){loadSchedule(e.target);return;}
 if(e.target.dataset.adherenceFile){
  const kind=e.target.dataset.adherenceFile;
  if(syncKinds.includes(kind))manageAdherence('import',Array.from(e.target.files??[],file=>[kind,file]));

  return;
 }
 if(e.target.hasAttribute('data-truck-file')){importTrucks(e.target);return;}
 if(e.target.dataset.sourceKind){Gerencia.add(e.target,atualizarTorre);return;}
 const k=e.target.dataset.change;
 if(k?.startsWith('yo-')){
  yardAuditFilter[k.slice(3)]=e.target.value;
  if(k==='yo-cause'&&e.target.value){
   if(e.target.value==='noTime')yardAuditFilter.view='all';
   else if(yardAuditFilter.view==='none')yardAuditFilter.view='only';
  }
  if(k==='yo-view'&&e.target.value==='none')yardAuditFilter.cause='';
  state.page=1;render();return;
 }
 if(k?.startsWith('ot-')){outFilter[k.slice(3)]=e.target.value;state.page=1;render();return}
 if(k?.startsWith('acc-')){if(tempoRoute()==='descarga')delete accFilters.descarga.scatter;accFilters[tempoRoute()][k.slice(4)]=e.target.value;render();return;}
 if(k==='peso-origem'||k==='peso-impacto'){
  if(k==='peso-origem')weightOrigin=e.target.value;else weightImpactOnly=e.target.checked;
  render();main.querySelector('[data-change="'+k+'"]')?.focus();return;
 }
 if(k?.startsWith('peso-')){
  if(e.target.value&&e.target.validity.valid)weightFilters[k.slice(5)]=e.target.value;
  render();main.querySelector('[data-change="'+k+'"]')?.focus();return;
 }
 if(k?.startsWith('km-')){
  distanceFilters[k.slice(3)]=e.target.value;if(k!=='km-view')render();return;
 }
 if(k?.startsWith('aderencia-')){
  adherenceFilters[k.slice('aderencia-'.length)]=e.target.value;
  render();main.querySelector('[data-change="'+k+'"]')?.focus();return;
 }
 if(k?.startsWith('agenda-table-')){
  const filters=scheduleViews[state.cycleTab].table;
  const field=k.slice('agenda-table-'.length), value=e.target.value;
  if(field==='status'){
   const selected=filters.status??[];
   filters.status=e.target.checked?[...new Set([...selected,value])]:selected.filter(v=>v!==value);
   filters.open=true;
  }else{filters[field]=value;filters.open=false;}
  state.page=1;render();
  const controls=Array.from(main.querySelectorAll('[data-change="'+k+'"]'));
  (field==='status'?controls.find(el=>el.value===value):controls[0])?.focus();
  return;
 }
 if(k?.startsWith('agenda-')){
  scheduleViews[state.cycleTab].filters[k.slice(7)]=e.target.value;
  state.page=1;render();main.querySelector('[data-change="'+k+'"]')?.focus();return;
 }
 if(k==='truck-operator'){
  truckOperator=e.target.value;
  render();main.querySelector('[data-change="truck-operator"]')?.focus();return;
 }
 if(k==='truck-date'){
  if(e.target.value&&e.target.validity.valid)truckDate=e.target.value;
  render();main.querySelector('[data-change="truck-date"]')?.focus();return;
 }
 if(k==='date-model'){
  const route=tempoRoute();
  if(route==='descarga')delete tempoDayFilters.descarga.scatter;
  if(route==='carga'||route==='descarga'){
   const filters=tempoDayFilters[route];
   filters.day=main.querySelector?.('[data-change="tempo-operation-day"]')?.value||filters.day;
  }
  if(route==='caminhao')truckDate=main.querySelector?.('[data-change="truck-date"]')?.value||truckDate;
  dateModel=e.target.value;
  state.page=1;selectedCrane='';tempoAgenda=null;
  render();return;
 }
 if(k?.startsWith('rule-')){
  const key=k.slice(5);
  if(tempoRoute()==='carga'&&['type','modal'].includes(key)){
   loadOptions[key]=e.target.value;
   tempoDayFilters.carga.dimension='';
  }else tempoOptions[key]=e.target.value;
  state.page=1;render();return;
 }
 if(k?.startsWith('tempo-operation-')){
  const filters=tempoDayFilters[tempoRoute()];
  if(tempoRoute()==='descarga')delete filters.scatter;
  filters[k.slice('tempo-operation-'.length)]=e.target.value;
  if(tempoRoute()==='descarga'&&k==='tempo-operation-outliers')readTempoConfig();
  if(k==='tempo-operation-day'||k==='tempo-operation-modal')delete filters.sat;
  if(k==='tempo-operation-dimension')delete filters.sat;
  render();main.querySelector('[data-change="'+k+'"]')?.focus();return;
 }
 if(k?.startsWith('tempo-')){
  const filter=k.slice(6);
  if(filter.startsWith('step-')){
   const step=Number(filter.slice(5));
   tempoFilters.required=e.target.checked?[...tempoFilters.required,step]:tempoFilters.required.filter(i=>i!==step);
  }else tempoFilters[filter]=e.target.value;
  state.page=1;render();main.querySelector('[data-change="'+k+'"]')?.focus();return;
 }
 if(k==="campoDia")selectedCrane="";
 if(!k)return;
 state[k]=e.target.value;
 if(k==='meso')Object.assign(state,{bloco:'',grua:''});
 if(k==='bloco')state.grua='';
 if(k==='inicio'&&(!state.inicio||state.inicio>state.fim))state.inicio=state.fim;
 if(k==='fim'&&(!state.fim||state.fim<state.inicio))state.fim=state.inicio;
 resetList();render();
 const target=main.querySelector('[data-change="'+k+'"]');
 if(target)target.focus();
},opt);
main.addEventListener('input',e=>{
 if(e.target.dataset.search==null)return;
 state.query=e.target.value;state.page=1;render(true,e.target.selectionStart);
},opt);
function downloadCases(mode){
 const labels=mode==='fuel'?['Data','Entrada','Posto','Transportadora','Prefixo','Fila_min','IDs_origem']:
 ['Data','ID','Prefixo','Modal','Mesorregiao','Bloco','Grua','Talhao','Situacao','Etapas_ausentes','Vazio_min','Carregamento_efetivo_min','Campo_total_min','Carregado_min','Descarga_min','Total_min','Km'];
 const val=v=>{const s=String(v??'');return '"'+(/^[=+@-]/.test(s)?"'":'')+s.replace(/"/g,'""')+'"';};
 const rows=[labels,...lastCaseRows].map(r=>r.map(val).join(';')).join('\r\n');
 const link=document.createElement('a'),url=URL.createObjectURL(new Blob(['\ufeff'+rows],{type:'text/csv;charset=utf-8'}));
 link.href=url;link.download=(mode==='fuel'?'fila-sem-abastecimento':'viagens-ciclo-florestal')+'.csv';link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
window.addEventListener('hashchange',()=>{
 if(nav()==='tempo'){
  dateModel=defaultDate(tempoRoute());
  enterCyclePage(tempoRoute());
 }
 if(nav()==='tempo'&&adherenceRoutes.includes(tempoRoute())){

  if(!adherenceBusy)adherenceAutoload=false;
 }
 const key=nav()==='ciclo'?'cycleTab':'fuelTab';
 state[key]=nav()==='ciclo'?cycleRoute():location.hash.endsWith('/importacao')?'importacao':'visao';
 if(nav()==='tempo'&&['descarga','parametros'].includes(tempoRoute()))readTempoConfig();
 resetList();render();window.scrollTo({top:0});
},opt);
readTempoConfig();
if(remoteConfig)document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&nav()==='tempo'&&tempoRoute()==='descarga'){readTempoConfig();render();}
},opt);
if(typeof fetch==='function' && location.protocol!=='file:'&&(Portal.can('tempo')||Portal.can('cycle')))fetch('/api/data/meta-campo',{cache:'no-store',signal:controller.signal}).then(async r=>{
 if(!r.ok)return;
 const parameter=await r.json();goal=parameter.grid;goalRevision=parameter.revision;if(nav()==='ciclo'||nav()==='tempo')render();
}).catch(()=>{});
if(typeof fetch==='function' && location.protocol!=='file:'&&(Portal.can('tempo')||Portal.can('cycle')))fetch('/api/data/meta-descarga',{cache:'no-store',signal:controller.signal}).then(async r=>{
 if(!r.ok)return;
 const parameter=await r.json();dropGoal=parameter.grid;dropRevision=parameter.revision;if(nav()==='ciclo'||nav()==='tempo')render();
}).catch(()=>{});
if(typeof fetch==='function'&&location.protocol!=='file:'&&Portal.can('trucks'))fetch('/api/data/caminhoes',{cache:'no-store',signal:controller.signal}).then(async r=>{
 if(!r.ok)throw Error('Cadastro indisponível.');
 fleet=await r.json();
 if(nav()==='cadastro'||nav()==='tempo'||nav()==='ciclo'&&state.cycleTab==='visao')render();
}).catch(e=>{fleetError=e.message;if(nav()==='cadastro')render();});
window.addEventListener('beforeprint',redraw,opt);
window.addEventListener('afterprint',redraw,opt);
window.addEventListener('resize',()=>requestAnimationFrame(redraw),{passive:true,...opt});
render();
}
