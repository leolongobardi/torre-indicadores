'use strict';
const Produtividade=(()=>{
 const day=86400,iso=t=>new Date(t*1000).toISOString().slice(0,19),date=t=>iso(t).slice(0,10);
 const key=v=>String(v||'').toUpperCase().replace(/[\s-]/g,'');
 const clean=v=>String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
 const stages=['T1','T2.1','T2.2','T2.3','T2.4','T3','T4'];
 const cats=['Cliente','Posto','Pátio operacional','Fila de pátio','Balança','Fila de balança','Descarga','Circulação interna','Outras áreas','Sem identificação'];
 const sec=v=>/^\d+:[0-5]\d:[0-5]\d$/.test(v)?v.split(':').reduce((n,x)=>n*60+Number(x),0):NaN;
 function stamp(v){
  const s=String(v).replace(/^(\d\d)\/(\d\d)\/(\d{4}) /,'$3-$2-$1T').replace(' ','T');
  const t=Date.parse(s+'Z')/1000;
  return Number.isFinite(t)&&date(t)===s.slice(0,10)?t:NaN;
 }
 function parse(csv){
  const lines=csv.trim().split(/\r?\n/),cols=s=>s.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(x=>x.trim().replace(/^"|"$/g,'').replace(/""/g,'"'));
  const header=cols(lines.shift()).map(clean);
  const idx=['Tipo','Frota','Identificador/Placa','Operador','Início','Fim','Tempo de Condução','Tempo Parado','Tempo de Motor Ligado','Área(s)','Duração'].map(x=>{
   const i=header.indexOf(clean(x));if(i<0)throw Error('Coluna ausente no CSV Maxtrack — '+x);return i;
  });
  const events=[],seen=new Set();
  let bad=0,duplicates=0,delta=0,mismatch=0;
  for(const line of lines){
   if(!line.trim())continue;
   if(seen.has(line)){duplicates++;continue}seen.add(line);
   const cells=cols(line),[type,f,p,op,start,end,m,s,on,area,d]=idx.map(i=>cells[i]||'');
   const a=stamp(start),b=stamp(end),k=key(f),loss=/missing/i.test(type);
   if(!k||!p||!(b>a)||b-a>31*day){bad++;continue}
   if(loss)delta++;
   if(sec(d)!==b-a||(!loss&&sec(m)+sec(s)!==b-a))mismatch++;
   const areas=area.split(/\s+\/\s+/).map(x=>{
    const match=x.match(/\s*\((\d+:\d\d:\d\d|null)\)$/i);
    return [x.slice(0,match?.index??x.length).trim(),match?sec(match[1]):null];
   }).filter(([n])=>n&&n!=='-');
   events.push({k,p,op,a,b,m:loss?0:sec(m)||0,s:loss?0:sec(s)||0,on:loss?null:sec(on),areas,loss});
  }
  if(!events.length)throw Error('Nenhum evento com frota, placa e horários válidos.');
  return {events,bad,duplicates,delta,mismatch};
 }
 function rule(n){
  const x=clean(n),scale=/BALAN|BALNC/.test(x);
  const i=/FILA/.test(x)?scale?5:3:scale?4:/DESCARG/.test(x)?6:/CLIENTE|BRASPINE JGV/.test(x)?0:/^(3872|3879)\b|POSTO COMBUSTIVEL/.test(x)?1:/CIRCULACAO INTERNA/.test(x)?7:/^PATIO\b/.test(x)?2:8;
  return [i,[80,80,20,85,85,95,90,75,10][i]];
 }
 function compute(events,rows,cfg,modal,range={}){
  const start=range.from?stamp(range.from+'T00:00:00'):-Infinity,end=range.to?stamp(range.to+'T00:00:00')+day:Infinity;
  const by=new Map(),parts=[],issues={},names=new Map(cfg.rules),prefixes=new Set(),matched=new Set();
  const count=(k,n=1)=>issues[k]=(issues[k]||0)+n;
  // Uma placa pode mudar de prefixo. Só inferir a placa se o vínculo for único.
  const platesByPrefix=new Map(),dailyPlates=new Map(),fleetRef=new Map();
  function remember(map,k,v){
   if(!k||!v)return;
   if(!map.has(k))map.set(k,v);
   else if(map.get(k)!==v)map.set(k,null);
  }
  const plate=v=>['','0','NA','N/A','NULL','SEMPLACA','—'].includes(key(v))?'':key(v);
  function identity(k,p,a){
   const id=plate(p)||dailyPlates.get(k+'|'+date(a))||platesByPrefix.get(k);
   return id?'P:'+id:'F:'+k;
  }
  for(const e of events){
   remember(platesByPrefix,e.k,plate(e.p));
   for(let t=Math.floor(e.a/day)*day;t<e.b;t+=day)remember(dailyPlates,e.k+'|'+date(t),plate(e.p));
  }
  for(const r of rows){
   const k=key(r[6]),p=plate(r[39]);
   remember(platesByPrefix,k,p);
   if(p&&r[0])remember(dailyPlates,k+'|'+r[0],p);
   if(k)fleetRef.set(k,{modal:modal(r),op:r[40]});
  }
  function fleet(k){
   if(!by.has(k))by.set(k,{ev:[],tr:[],days:new Set()});
   return by.get(k);
  }
  for(const e of events){
   if(e.b<=start||e.a>=end)continue;
   const id=identity(e.k,e.p,e.a),g=fleet(id);g.ev.push(e);prefixes.add(id);
   for(let t=Math.floor(e.a/day)*day;t<e.b;t+=day)g.days.add(t);
  }
  for(const r of rows){
   if(((range.from&&r[0]<range.from)||(range.to&&r[0]>range.to))&&!stages.some((_,j)=>stamp(r[11+3*j])<end&&stamp(r[12+3*j])>start))continue;
   const k=key(r[6]),id=r[1];
   if(!id||(!k&&!plate(r[39]))){count('Sem ID ou prefixo Maxtrack');continue}
   const tr=[],meta={id,k,p:r[39],op:r[40],modal:modal(r),dest:r[42]||r[41]||r[37]||'—',plan:r[32]>0?r[32]*60:0};
   if(!meta.plan)count('Viagens sem estimativa válida');
   for(let j=0;j<7;j++){
    const a=stamp(r[11+3*j]),b=stamp(r[12+3*j]);
    if(!(b>a)||b-a>31*day){count('Etapas ausentes ou inválidas');continue}
    tr.push({a,b,j,meta});
   }
   if(!tr.length){count('Viagens sem horário válido');continue}
   const unit=identity(k,r[39],tr[0].a);
   if(!prefixes.has(unit))count('Viagens sem frota correspondente');
   meta.span=tr.reduce((s,x)=>s+x.b-x.a,0);
   const g=fleet(unit);g.tr.push(...tr);
   for(const x of tr)for(let t=Math.floor(x.a/day)*day;t<x.b;t+=day)g.days.add(t);
  }
  for(const [k,g] of by){
   const points=new Map(),ev=new Set(),tr=new Set();
   function add(t,x){if(!points.has(t))points.set(t,[]);if(x)points.get(t).push(x)}
   for(const t of g.days){add(t);add(t+day)}
   for(const x of g.tr){
    add(x.a,x);add(x.b,x);
    const cap=x.a+cfg.limit*60;
    if(x.j===4&&cap<x.b)add(cap);
   }
   for(const e of g.ev){
    add(e.a,e);add(e.b,e);
    // A permanência acumulada termina no horário final do registro.
    e.zones=e.areas.map(([n,d])=>{
     const [cat,priority]=names.get(n)||rule(n),from=d>0?Math.max(e.a,e.b-d):e.a;
     add(from);return {n,cat,priority,from};
    }).sort((a,b)=>b.priority-a.priority||a.n.localeCompare(b.n));
   }
   const ts=[...points.keys()].sort((a,b)=>a-b);
   const plates=new Set(g.ev.map(e=>e.p));
   if(plates.size>1)count('Prefixos com várias placas');
   const ref=g.ev[0],first=g.tr[0]?.meta;
   for(let i=0;i<ts.length-1;i++){
    const a=ts[i],b=ts[i+1],len=b-a;
    for(const x of points.get(a)){
     const set=x.meta?tr:ev;
     if(x.a===a)set.add(x);else set.delete(x);
    }
    if(a<start||a>=end||!g.days.has(Math.floor(a/day)*day))continue;
    const x=tr.values().next().value,meta=x?.meta;
    if(tr.size>1)count(new Set([...tr].map(t=>t.meta.id)).size>1?'Viagens simultâneas (trechos)':'Etapas sobrepostas (trechos)');
    if(ev.size>1)count('Telemetria sobreposta (trechos)');
    const e=[...ev].find(v=>!v.loss);
    if(e&&meta)matched.add(k);
    const z=e?.zones.find(v=>v.from<=a),cat=z?.cat??9;
    const scale=e?len/Math.max(e.b-e.a,e.m+e.s):0;
    const move=(e?.m||0)*scale,stop=(e?.s||0)*scale,gap=Math.max(0,len-move-stop);
    const road=x?.j===0||x?.j===5,excess=x?.j===4&&a>=x.a+cfg.limit*60;
    const prod=!x?(cat<3?len:0):road?Math.min(len,move+(cat<3?stop:0)):excess?0:len;
    const lost=len-prod;
    const motor=e&&Number.isFinite(e.on)?Math.min(len,e.on*len/(e.b-e.a)):null;
    const prefix=meta?.k||e?.k||first?.k||ref?.k||k.slice(2);
    parts.push({a,b,len,k:prefix,unit:k,p:k.startsWith('P:')?k.slice(2):'—',
     op:meta?.op||e?.op||ref?.op||first?.op||fleetRef.get(prefix)?.op||'Sem identificação',
     modal:meta?.modal||first?.modal||fleetRef.get(prefix)?.modal||'Sem identificação',dest:meta?.dest||'—',id:meta?.id||'',stage:x?stages[x.j]:'T0',day:date(a),
     cat:cats[cat],area:z?.n||cats[9],move,stop,gap,lost,prod,motor,unknown:road?gap:0,
     plan:meta?meta.plan*len/meta.span:0,estimate:!!e&&!!(z||e.m&&e.s||e.m+e.s>e.b-e.a||e.on>0&&e.on<e.b-e.a)});
   }
  }
  count('Frotas sem cruzamento temporal',prefixes.size-matched.size);
  return {parts,issues};
 }
 const stepNames=['T1','T2','T3','T4','T0'];
 function daily(parts){
  const days=new Map();
  for(const x of parts){
   const id=x.unit+'|'+x.day;
   if(!days.has(id))days.set(id,{day:x.day,unit:x.unit,p:x.p,parts:[],ids:new Set(),prod:0,lost:0,len:0,steps:stepNames.map(stage=>({stage,plan:0,prod:0,lost:0})),complete:true});
   const d=days.get(id),step=d.steps[stepNames.indexOf(x.stage.slice(0,2))];
   d.parts.push(x);
   if(x.id){d.ids.add(x.id);if(!x.plan)d.complete=false}
   d.len+=x.len;d.prod+=x.prod;d.lost+=x.lost;
   step.plan+=x.plan;step.prod+=x.prod;step.lost+=x.lost;
  }
  for(const d of days.values()){
   if(Math.abs(d.len-day)>.001)throw Error('Dia incompleto para '+d.unit+' em '+d.day);
   const source=d.ids.size?d.parts.filter(x=>x.id):d.parts;
   for(const k of ['op','modal','k']){
    const weights=new Map();
    for(const x of source)weights.set(x[k],(weights.get(x[k])||0)+x.len);
    d[k]=[...weights].sort((a,b)=>b[1]-a[1])[0][0];
   }
   d.parts.sort((a,b)=>a.a-b.a);
   d.steps[4].plan=d.complete?Math.max(0,day-d.steps.reduce((n,s)=>n+s.plan,0)):0;
  }
  return [...days.values()].sort((a,b)=>a.day.localeCompare(b.day)||a.k.localeCompare(b.k));
 }
 function summary(days){
  const trucks=new Map(),plates=new Set(),trips=new Set(),carriers=new Map();
  const steps=stepNames.map(stage=>({stage,plan:0,prod:0,lost:0}));
  let prod=0,lost=0;
  for(const d of days){
   if(d.p!=='—'&&d.ids.size)plates.add(d.p);
   for(const id of d.ids)trips.add(id);
   if(!trucks.has(d.unit))trucks.set(d.unit,{prod:0,lost:0,n:0});
   if(!carriers.has(d.op))carriers.set(d.op,{name:d.op,prod:0,n:0});
   const t=trucks.get(d.unit),c=carriers.get(d.op);
   t.prod+=d.prod;t.lost+=d.lost;t.n++;c.prod+=d.prod;c.n++;
   prod+=d.prod;lost+=d.lost;
   d.steps.forEach((s,i)=>{for(const k of ['plan','prod','lost'])steps[i][k]+=s[k]});
  }
  const mean=k=>trucks.size?[...trucks.values()].reduce((n,t)=>n+t[k]/t.n,0)/trucks.size:0;
  return {steps,carriers:[...carriers.values()].sort((a,b)=>b.prod/b.n-a.prod/a.n),trips:trips.size,plates:plates.size,
   prod,lost,len:days.length*day,availability:100*mean('prod')/day,idle:mean('lost')/3600,
   efficiency:days.length?100*prod/(days.length*day):0};
 }
 function intervals(d){
  const groups=[];
  for(const x of d.parts){
   const last=groups.at(-1);
   const reason=x.stage==='T0'?(x.prod?'Cerca produtiva':'Fora de cerca produtiva ou sem localização válida'):
    x.stage==='T1'||x.stage==='T3'?'Condução e parada autorizada. Lacuna sem sinal improdutiva':
    x.stage==='T2.4'&&x.lost?'Acima do limite de amarração':'Etapa produtiva';
   if(last&&last.b===x.a&&last.stage===x.stage&&last.id===x.id&&last.k===x.k&&last.reason===reason){
    last.b=x.b;
    for(const k of ['prod','lost','len','gap','move','stop','plan'])last[k]+=x[k];
    last.estimate||=x.estimate;
    last.areas.add(x.area);last.categories.add(x.cat);
   }else groups.push({...x,reason,areas:new Set([x.area]),categories:new Set([x.cat])});
  }
  return groups;
 }
 return {compute,parse,rule,cats,date,iso,stamp,daily,summary,intervals};
})();
if(typeof module!=='undefined')module.exports=Produtividade;
