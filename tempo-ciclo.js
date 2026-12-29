'use strict';

const TempoCiclo=(()=>{
 const steps=[1,2,3,4];
 const columns={outlier:13,id:14,queue:15};
 const unclassified='Sem classificação';
 const flag=(row,i)=>row[i]??unclassified;
 const add=(values)=>values.reduce((total,value)=>total+value,0);
 const available=values=>values.filter(Number.isFinite);
 const sum=values=>{const a=available(values);return a.length?add(a):null;};
 const average=values=>{const a=available(values);return a.length?add(a)/a.length:null;};
 const maximum=values=>{const a=available(values);return a.length?Math.max(...a):null;};
 function group(rows,key){
  const result=new Map();
  for(const row of rows){
   const value=key(row);
   if(!result.has(value))result.set(value,[]);
   result.get(value).push(row);
  }
  return result;
 }
 const limits=[[null,120],[null,100],[10,50],[5,40]];
 const stages=['Trajeto vazio','Fila crítica de carga','Fila de carga','Carregamento','Amarração de carga','Trajeto carregado','Tempo de pátio'];
 const craneFor=row=>row[36]?.trim()||row[4]?.trim()||'Sem grua';
 function classify(row,mapping){
  const crane=craneFor(row);
  return mapping.get(crane)??[/^MA/i.test(crane)?'Pátio':'Campo','Longa'];
 }
 function matches(row,mapping,filters){
  const [type,modal]=classify(row,mapping);
  return (!filters.type||filters.type===type)&&(!filters.modal||filters.modal===modal);
 }
 // A data de referência não altera os horários dos eventos nem a base importada.
 // Os horários locais vêm normalizados em ISO na importação.
 function loadingStart(row){
  let first=null;
  for(const i of [14,17,20,23]){
   const stamp=row[i]?.trim();
   if(!stamp||!Number.isFinite(Date.parse(stamp+'Z'))||
      new Date(stamp+'Z').toISOString().slice(0,10)!==stamp.slice(0,10))continue;
   if(!first||stamp<first)first=stamp;
  }
  return first;
 }
 function byDate(rows,model){
  if(model!=='end'&&model!=='loading')return rows;
  const selected=[];
  for(const row of rows){
   const day=(model==='loading'?loadingStart(row):row[30])?.slice(0,10);
   if(!day||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||
      new Date(day).toISOString().slice(0,10)!==day)continue;
   const copy=row.slice();
   copy[0]=day;
   selected.push(copy);
  }
  return selected;
 }
 function expand(data,settings,mapping,filters={}){
  const events=[];
  for(const r of data){
   if(!r[2]||!matches(r,mapping,filters))continue;
   const [,modal]=classify(r,mapping);
   let first=true;
   for(let j=0;j<7;j++){
    const i=11+j*3;
    let value=r[i+2];
    if(value==null&&!r[i]&&!r[i+1])continue;
    const step=[1,2,2,2,2,3,4][j];
    if(step===2){
     const [min,max]=settings[j-1];
     if((j===1&&filters.critical==='off')||(filters.trim==='on'&&
      ((min!=null&&value<min)||(max!=null&&value>max))))value=null;
    }
    const event=[r[0],r[1],craneFor(r),r[6]||r[5],step,stages[j],r[i],r[i+1],value,null,r[32],first?r[35]:null,r[33],null,'Com ID',null,modal,r[8],r[7],r[37]??null];
    event.raw=r;event.sourceMinutes=r[i+2];
    events.push(event);
    first=false;
   }
  }
  return events;
 }
 function parts(rows){
  return stages.slice(1,5).map(name=>sum(rows.filter(r=>r[5]===name).map(r=>r[8])));
 }
 // Cada viagem válida entra uma única vez, com seu próprio T2.
 function modelParts(items){
  const valid=items.filter(a=>a.some(Number.isFinite));
  return [0,1,2,3].map(i=>valid.length?add(valid.map(a=>a[i]??0))/valid.length:null);
 }
 function model2(trips){
  return average([...group(trips,t=>t.day).values()].map(list=>average(list.map(t=>t.time[1]))));
 }
 // Alguns extratos invertem os pares início/fim mesmo com a alocação correta.
 // Só inverter pares com duração não negativa e compatível com os horários.
 function chronological(row){
  let result=row;
  for(let i=11;i<=29;i+=3){
   const start=row[i],end=row[i+1],minutes=row[i+2];
   if(!start||!end||start<=end||!Number.isFinite(minutes)||minutes<0)continue;
   const span=(Date.parse(start+'Z')-Date.parse(end+'Z'))/60000;
   if(!Number.isFinite(span)||Math.abs(span-minutes)>1.01)continue;
   if(result===row)result=row.slice();
   result[i]=end;result[i+1]=start;
  }
  return result;
 }
 function records(sources){
  const wide=sources.filter(s=>s.kind==='tempo'&&s.rows[0]?.length>=36);
  if(wide.length)return [...new Map(wide.flatMap(s=>s.rows.map(r=>[r[1].toLowerCase(),r]))).values()].map(chronological);
  const unique=new Map();
  for(const source of sources.filter(s=>s.kind==='tempo')){
   source.rows.forEach((row,index)=>{
    const identity=row[1]&&row[6]&&row[7]
     ?[row[1],row[4],row[5],row[6],row[7]]
     :[source.id,index];
    unique.set(JSON.stringify(identity),row);
   });
  }
  return [...unique.values()];
 }
 function trips(rows,filters,operatorFor){
  const groups=group(rows,row=>row[1]);
  // Keep each unlinked record separate. It cannot establish a multi-stage trip.
  if(groups.has(null)){
   const unlinked=groups.get(null);
   groups.delete(null);
   unlinked.forEach((row,i)=>groups.set(i,[row]));
  }
  const result=[];
  for(const list of groups.values()){
   const original=list.slice().sort((a,b)=>(a[6]??a[0]).localeCompare(b[6]??b[0]));
   const initial=original.filter(r=>r[4]===1);
   const day=(initial.length?initial:original).map(r=>r[0]).sort()[0];
   const id=original[0][1];
   const grua=original.find(r=>r[2]&&r[5].toLowerCase()==='carregamento')?.[2]??original.find(r=>r[2])?.[2]??'Sem grua';
   const prefix=original.find(r=>r[3])?.[3]??'Sem prefixo';
   const operator=operatorFor(prefix);
   if((filters.from&&day<filters.from)||(filters.to&&day>filters.to)||
    (filters.grua&&grua!==filters.grua)||(filters.prefix&&prefix!==filters.prefix)||
    (filters.operator&&operator!==filters.operator))continue;
   const ordered=original.filter(row=>Object.entries(columns).every(([name,i])=>!filters[name]||flag(row,i)===filters[name]));
   if(!ordered.length)continue;
   const stages=steps.map(step=>ordered.filter(r=>r[4]===step));
   const missing=steps.filter(step=>!stages[step-1].length);
   const time=stages.map(list=>sum(list.map(r=>r[8])));
   const targets=stages.map(list=>maximum(list.map(r=>r[9])));
   const cycle=id&&time.every(Number.isFinite)?add(time):null;
   const estimate=maximum(ordered.map(r=>r[10]).filter(v=>v>0));
   const km=sum(ordered.map(r=>r[11]));
   const expected=maximum(ordered.map(r=>r[12]));
   const kmComparable=ordered[0].raw?km!=null:stages[0].length&&stages[2].length&&[...stages[0],...stages[2]].every(r=>Number.isFinite(r[11]));
   result.push({day,id,grua,prefix,operator,missing,time,targets,cycle,estimate,km,expected,
    kmDelta:kmComparable&&Number.isFinite(expected)?km-expected:null,rows:ordered});
  }
  return result;
 }
 function summarize(all,required,method){
  const selected=all.filter(trip=>required.every(step=>!trip.missing.includes(step)));
  const identified=selected.filter(trip=>trip.id);
  const fieldTrips=identified.filter(t=>!t.fieldReason&&Number.isFinite(t.time[1]));
  const contributions=new Map(fieldTrips.map(t=>[t,t.time[1]]));
  const operations=new Map();
  for(const trip of selected){
   for(const row of trip.rows){
    if(!Number.isFinite(row[8]))continue;
    const key=JSON.stringify([row[4],row[5]]);
    const op=operations.get(key)??{step:row[4],name:row[5],sum:0,count:0};
    op.sum+=row[8];
    op.count++;
    operations.set(key,op);
   }
  }
  const processes=[...operations.values()].map(op=>({...op,mean:op.sum/op.count})).sort((a,b)=>a.step-b.step||a.name.localeCompare(b.name,'pt-BR'));
  const processSteps=steps.map(step=>sum(processes.filter(p=>p.step===step).map(p=>p.mean)));
  const processCycle=processSteps.every(Number.isFinite)?add(processSteps):null;
  const complete=fieldTrips.filter(t=>Number.isFinite(t.cycle));
  const periodMean=(rows,key)=>method==='model2'
   ?average([...group(rows,t=>t.day).values()].map(list=>average(list.map(key))))
   :average(rows.map(key));
  const means=steps.map((_,i)=>average(identified.map(t=>t.time[i])));
  means[1]=method==='model2'?model2(fieldTrips):average([...contributions.values()]);
  const cycle=periodMean(complete,t=>t.cycle);
  return {selected,fieldTrips,contributions,ids:all.filter(t=>t.id).length,complete:all.filter(t=>t.id&&!t.missing.length).length,selectedIds:identified.length,
   noId:selected.length-identified.length,steps:method==='process'?processSteps:means,
   cycle:method==='process'?processCycle:cycle,estimate:average(identified.map(t=>t.estimate)),
   cycleDelta:method==='process'?null:periodMean(complete.filter(t=>t.estimate!=null),t=>t.cycle-t.estimate),
   km:average(identified.map(t=>t.km)),expected:average(identified.map(t=>t.expected)),kmDelta:average(identified.map(t=>t.kmDelta)),
   kmCount:identified.filter(t=>t.kmDelta!=null).length,processes};
 }
 function truckDay(rows,day,truckKey,collect){
  const first=Date.parse(day+'T00:00:00Z');
  const last=first+86_400_000;
  const trucks=new Map();
  for(const row of rows){
   if(!row[3])continue;
   const start=row[6]?Date.parse(row[6]+'Z'):NaN;
   const end=row[7]?Date.parse(row[7]+'Z'):NaN;
   const valid=Number.isFinite(start)&&Number.isFinite(end)&&end>start;
   const overlaps=valid&&start<last&&end>first;
   if(!overlaps&&(valid||![row[0],row[6]?.slice(0,10),row[7]?.slice(0,10)].includes(day)))continue;
   const key=truckKey(row[3]);
   if(!key)continue;
   const truck=trucks.get(key)??{prefix:row[3],spans:[],invalid:0};
   if(collect)collect(row,key,overlaps?Math.max(start,first):null,overlaps?Math.min(end,last):null);
   if(overlaps)truck.spans.push([Math.max(start,first),Math.min(end,last)]);
   else truck.invalid++;
   trucks.set(key,truck);
  }
  return [...trucks.values()].map(({prefix,spans,invalid})=>{
   spans.sort((a,b)=>a[0]-b[0]);
   let occupied=0,covered=first;
   for(const [start,end] of spans){
    occupied+=Math.max(0,end-Math.max(start,covered));
    covered=Math.max(covered,end);
   }
   const service=spans.length?Math.round(occupied/60_000):null;
   return {prefix,service,without:service===null?null:1440-service,invalid};
  }).sort((a,b)=>a.prefix.localeCompare(b.prefix,'pt-BR',{numeric:true}));
 }
 const fieldPartLimits=new Map([['fila critica de carga',120],['fila de carga',240],['carregamento',60],['amarracao de carga',60]]);
 function fieldOutlier(operation,minutes){
  const limit=fieldPartLimits.get(operation);
  if(limit===undefined||!Number.isFinite(minutes))return false;
  return minutes<0||(operation==='fila critica de carga'?minutes>=limit:minutes>limit);
 }
 function loadingMinutes(rows){
  return sum(rows.filter(r=>r[4]===2&&r[5]?.trim().toLowerCase()==='carregamento').map(r=>r[8]));
 }
 const integrationId=id=>String(id??'').replace(/[\u200B-\u200D\uFEFF]/g,'').trim().replace(/^['"]|['"]$/g,'').trim().toLowerCase();
 const unsentYard=trip=>trip[9]?trip[9]==='Pátio':/^MA/i.test(String(trip[4]??'').trim());
 function integration(klaze,max,collect,dailyOnly=false){
  const isSuccess=s=>['sim','true','1','yes'].includes(s);
  const attempts=new Map(), errors=new Map();
  const counts=()=>dailyOnly?[0,0,0,0]:[0,0,0];
  for(const [date,id,success,message,talhao,,logMessage] of max){
   const key=integrationId(id), previous=attempts.get(key);
   const routeError=dailyOnly&&/rota\.areaDestino/i.test(logMessage??'');
   // Sem ID Maxtrack, preservar a falha explicativa mesmo após um novo envio com sucesso.
   if(key&&message?.trim()&&!isSuccess(success)&&(!errors.has(key)||(date||'')>=errors.get(key).date))
    errors.set(key,{success,message,talhao,logMessage,routeError,date:date||''});
   if(key&&(!previous||(!previous.routeError&&(routeError||!isSuccess(previous.success))))){
    attempts.set(key,{success,message,talhao,logMessage,routeError});
   }
  }
  const cause=message=>{
   const s=String(message??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
   if(/ja existe|duplicad|already exists|duplicate/.test(s))return 'Registro duplicado';
   if(/timeout|timed out|conexao|connection|indispon|network|gateway/.test(s))return 'Conexão ou indisponibilidade';
   if(/401|403|unauthor|forbidden|autentic|credencia/.test(s))return 'Autenticação ou permissão';
   if(/nao encontr|not found|nao cadastrad|inexistente/.test(s))return 'Cadastro ou registro ausente';
   if(/invalid|obrigator|required|validacao|formato|must be|should not be empty|nao pode ser (nulo|vazio)/.test(s))return 'Dados inválidos ou obrigatórios';
   return 'Outros';
  };
  const invalidReason=message=>{
   const m=String(message??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
   if(/rota|tracado|area de (inicio|fim)|geofence|coordenad/.test(m))return 'Rota, traçado ou área';
   if(/talhao|especie|origem|destino/.test(m))return 'Talhão, espécie, origem ou destino';
   if(/placa|prefixo|veiculo|frota/.test(m))return 'Identificação do veículo';
   if(/enddate|startdate|data|horario/.test(m))return 'Datas ou horários';
   if(/km|quilometr|distancia/.test(m))return 'Distância ou quilometragem';
   if(/obrigator|required|ausente|missing/.test(m))return 'Campo obrigatório ausente';
   if(/formato|invalid|validacao/.test(m))return 'Formato ou valor inválido';
   return 'Outros dados inválidos';
  };
  const daily=new Map(), hourly=new Map(), integrated=[], unsent=[], reasons=new Map(), byTalhao=new Map(), invalidDetails=new Map(), seen=new Set();
  for(const trip of klaze.slice().sort((a,b)=>a[0].localeCompare(b[0])||b.length-a.length)){
   const [day,id,,,,,,,start]=trip;
   const key=integrationId(id);
   if(!key||seen.has(key))continue;
   seen.add(key);
   const row=daily.get(day)??counts();
   const primary=attempts.get(key);
   const attempt=trip.length>=12&&!trip[11]&&!primary?.routeError?(errors.get(key)??primary):primary;
   const status=trip.length>=12?(trip[11]?0:attempt?1:dailyOnly&&unsentYard(trip)?3:2):!attempt?(dailyOnly&&unsentYard(trip)?3:2):!attempt.routeError&&isSuccess(attempt.success)?0:1;
   row[status]++;
   daily.set(day,row);
   const clock=start?.slice(11,13);
   const bucket=dailyOnly&&clock?String(Math.floor(Number(clock)/6)*6).padStart(2,'0'):clock;
   const slot=day+'T'+(bucket||'sem hora');
   const hour=hourly.get(slot)??counts();
   hour[status]++;
   hourly.set(slot,hour);
   if(status===0)integrated.push([day,key]);
   if(status>=2)unsent.push(trip);
   const reason=status===0?null:trip.length>=12&&status>=2?'Sem ID Maxtrack e sem log':status===3?'Não enviado para MAX - Pátio':status===2?'Não enviado para MAX':attempt.routeError?
    'Dados inválidos ou obrigatórios':status===1?(trip.length>=12&&isSuccess(attempt.success)?'Sem ID Maxtrack após envio':cause(attempt.message)):null;
   const detail=reason==='Dados inválidos ou obrigatórios'?invalidReason(attempt.routeError?attempt.logMessage:attempt.message):null;
   if(collect)collect(trip,status,reason,attempt,detail,slot);
   if(status){
    reasons.set(reason,(reasons.get(reason)??0)+1);
    if(reason==='Dados inválidos ou obrigatórios'){
     const plot=(trip.length>=12?trip[2]:null)||attempt.talhao||(dailyOnly?trip[2]:null)||'Talhão não informado';
     byTalhao.set(plot,(byTalhao.get(plot)??0)+1);
     invalidDetails.set(detail,(invalidDetails.get(detail)??0)+1);
    }
   }
  }
  if(dailyOnly)for(const day of daily.keys())for(const h of ['00','06','12','18']){
   const slot=day+'T'+h;
   if(!hourly.has(slot))hourly.set(slot,counts());
  }
  return {daily:[...daily],hourly:[...hourly].sort(([a],[b])=>a.localeCompare(b)),integrated,unsent,invalidDetails:[...invalidDetails].sort((a,b)=>b[1]-a[1]),byTalhao:[...byTalhao].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'pt-BR')),reasons:[...reasons].sort((a,b)=>b[1]-a[1])};
 }
 function cycleCoverage(integrated,rows){
  const byId=new Map(integrated.map(([,id])=>[id,new Set()]));
  for(const [,id,,,step] of rows){
   if(steps.includes(step))byId.get(integrationId(id))?.add(step);
  }
  const summarize=key=>[...group(integrated,key)].map(([period,entries])=>{
   const coverage=steps.map(()=>0);
   let complete=0;
   for(const [,id] of entries){
    const present=byId.get(id);
    for(const step of present)coverage[step-1]++;
    if(present.size===steps.length)complete++;
   }
   return {period,total:entries.length,complete,coverage};
  });
  return {daily:summarize(([day])=>day),monthly:summarize(([day])=>day.slice(0,7)),byId};
 }
 const machineKey=name=>String(name??'').trim().toUpperCase().replace(/[\s-]/g,'');
 // Recorta por hora local. União de intervalos evita contar a mesma parada
 // duas vezes quando uma segunda planilha repete parte do período.
 function statusAgenda(sources,day){
  const start=Date.parse(day+'T00:00:00Z'),hour=3600000;
  const map=new Map();
  for(const file of sources){
   if(file.kind!=='status-carga'||file.archived)continue;
   for(const [,name,state,from,to] of file.rows){
    if(from.slice(0,10)>day||to.slice(0,10)<day)continue;
    const a=Math.max(0,Date.parse(from+'Z')-start),b=Math.min(24*hour,Date.parse(to+'Z')-start);
    const id=machineKey(name);
    if(!id||!['Aberto','Fechado'].includes(state))continue;
    for(let h=Math.floor(a/hour);h*hour<b;h++){
     const lo=Math.max(a,h*hour),hi=Math.min(b,(h+1)*hour);
     if(hi-lo<900000)continue;
     if(!map.has(id))map.set(id,Array.from({length:24},()=>[[],[]]));
     map.get(id)[h][state==='Aberto'?0:1].push([lo,hi]);
    }
   }
  }
  function duration(list){
   let end=0,total=0;
   for(const [a,b] of list.sort((x,y)=>x[0]-y[0])){
    total+=Math.max(0,b-Math.max(end,a));end=Math.max(end,b);
   }
   return total;
  }
  for(const [id,slots] of map)map.set(id,slots.map(pair=>{
   const [a,b]=pair.map(duration);
   return {state:a===b?'':a>b?'Aberto':'Fechado',open:a/60000,closed:b/60000};
  }));
  return map;
 }

 const statusKey=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const statusPairs=Object.entries({
  'Trabalhando':['Trabalhando','Operação Terceiro','Finalizando Madeira','Fila','Op. Campo-Pátio','Operando em Pátio','Controle de envio','Testando Grua','Fila no cliente'],
  'Não operando':['Maquina Reserva','Fora de Operação','Desativada'],
  'Baldeio':['Baldeio'],
  'Restrição comunidade':['Restrição de Tráfego-Fim de Ano','Restrição Comunidade'],
  'Manutenção':['Manutenção Corretiva','Manutenção Corretiva TP','Obstrução de trajeto','Manutenção preventiva','Lavagem','Aguardando Apoio'],
  'Sem condição do trecho':['Aguardando Retorno L2/L3','Condição ruim do trecho','Sem Condição de Baldeio','Falta de madeira em L1','Sem material disponível'],
  'Aguardando Prancha':['Aguardando Prancha'],
  'Sem operação':['Sem operação no 1º Turno','Aguardando Avaliação do Campo DSR','Falta de operador - DSR'],
  'Mudança':['Mudança de RF','Mudança de Bloco','Mudança de talhão'],
  'Preservação':['Preservação de L1','Preservando Pátio'],
  'Aguardando Produção Baldeio':['Aguardando Produção Baldeio']
 }).flatMap(([dest,names])=>names.map(name=>[name,dest]));
 function statusTotals(sources,from,to,pairs,accept=()=>true){
  const labels=new Map(pairs.map(([k,v])=>[statusKey(k),v])),byMachine=new Map();
  const begin=Date.parse(from+'T00:00:00Z'),end=Date.parse(to+'T00:00:00Z')+86400000;
  const records=new Map();
  let legacy=false,missing=0;
  for(const file of sources){
   if(file.kind!=='status-carga'||file.archived)continue;
   for(const row of file.rows){
    const [,name,,a,b,status,minutes]=row;
    if(b.slice(0,10)<from||a.slice(0,10)>to||!accept(name))continue;
    if(row.length<7){legacy=true;continue}
    const k=machineKey(name);
    records.set(JSON.stringify([k,a,b]),row);
   }
  }
  for(const [,name,,a,b,status,minutes] of records.values()){
   const x=Date.parse(a+'Z'),y=Date.parse(b+'Z'),span=Math.min(y,end)-Math.max(x,begin);
   if(!(span>0))continue;
   if(!Number.isFinite(minutes)){missing++;continue}
   const category=labels.get(statusKey(status))||status||'Sem status',id=machineKey(name);
   if(!byMachine.has(id))byMachine.set(id,{name,values:new Map()});
   const out=byMachine.get(id).values;
   out.set(category,(out.get(category)||0)+minutes*span/(y-x));
  }
  return {byMachine,legacy,missing};
 }
 function distortions(rows){
  const out=[];
  for(const [i,label] of [[14,'Fila de carga'],[16,'Carregamento'],[17,'Amarração']]){
   const eligible=rows.filter(r=>Number.isFinite(r[i])&&(i!==14||r[i]>0)&&r[5]&&r[5]!=='Sem grua');
   const reference=average(eligible.map(r=>r[i]));
   for(const [crane,items] of group(eligible,r=>r[5])){
    const actual=average(items.map(r=>r[i])),delta=actual-reference;
    if(delta>1e-8)out.push({crane,label,reference,actual,delta,n:items.length,lost:delta*items.length/60});
   }
  }
  return out.sort((a,b)=>b.lost-a.lost||b.delta-a.delta||a.crane.localeCompare(b.crane));
 }
 return {statusPairs,statusKey,statusTotals,distortions,machineKey,statusAgenda,loadingStart,byDate,matches,craneFor,parts,limits,classify,expand,modelParts,model2,truckDay,integrationId,integration,unsentYard,cycleCoverage,fieldOutlier,loadingMinutes,records,trips,summarize,group,columns,flag,steps};
})();
if(typeof module!=='undefined')module.exports=TempoCiclo;
