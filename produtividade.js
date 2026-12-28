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
  function fleet(k){
   if(!by.has(k))by.set(k,{ev:[],tr:[],days:new Set()});
   return by.get(k);
  }
  for(const e of events){
   if(e.b<=start||e.a>=end)continue;
   const g=fleet(e.k);g.ev.push(e);prefixes.add(e.k);
   for(let t=Math.floor(e.a/day)*day;t<e.b;t+=day)g.days.add(t);
  }
  for(const r of rows){
   if(((range.from&&r[0]<range.from)||(range.to&&r[0]>range.to))&&!stages.some((_,j)=>stamp(r[11+3*j])<end&&stamp(r[12+3*j])>start))continue;
   const k=key(r[6]),id=r[1];
   if(!id||!k){count('Sem ID ou prefixo Maxtrack');continue}
   const tr=[],meta={id,k,p:r[39],op:r[40],modal:modal(r),dest:r[42]||r[41]||r[37]||'—',plan:r[32]>0?r[32]*60:0};
   if(!meta.plan)count('Viagens sem estimativa válida');
   for(let j=0;j<7;j++){
    const a=stamp(r[11+3*j]),b=stamp(r[12+3*j]);
    if(!(b>a)||b-a>31*day){count('Etapas ausentes ou inválidas');continue}
    tr.push({a,b,j,meta});
   }
   if(!tr.length){count('Viagens sem horário válido');continue}
   if(!prefixes.has(k))count('Viagens sem frota correspondente');
   meta.span=tr.reduce((s,x)=>s+x.b-x.a,0);
   const g=fleet(k);g.tr.push(...tr);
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
    const lost=!x?0:excess?len:road&&cat>2?stop:0;
    const prod=!x?0:road?move+(cat<3?stop:0):len-lost;
    const motor=e&&Number.isFinite(e.on)?Math.min(len,e.on*len/(e.b-e.a)):null;
    parts.push({a,b,len,k,p:e?.p||(plates.size===1?ref.p:meta?.p||first?.p||'—'),op:meta?.op||e?.op||ref?.op||first?.op||'—',
     modal:meta?.modal||first?.modal||'—',dest:meta?.dest||'—',id:meta?.id||'',stage:x?stages[x.j]:'Sem viagem',day:date(a),
     cat:cats[cat],area:z?.n||cats[9],move,stop,gap,lost,prod,motor,unknown:road?gap:0,
     plan:meta?meta.plan*len/meta.span:0,estimate:!!e&&!!(z||e.m&&e.s||e.m+e.s>e.b-e.a||e.on>0&&e.on<e.b-e.a)});
   }
  }
  count('Frotas sem cruzamento temporal',prefixes.size-matched.size);
  return {parts,issues};
 }
 return {compute,parse,rule,cats,date,iso,stamp};
})();
if(typeof module!=='undefined')module.exports=Produtividade;
