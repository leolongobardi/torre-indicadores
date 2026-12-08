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
 function records(sources){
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
   const kmComparable=stages[0].length&&stages[2].length&&[...stages[0],...stages[2]].every(r=>Number.isFinite(r[11]));
   result.push({day,id,grua,prefix,operator,missing,time,targets,cycle,estimate,km,expected,
    kmDelta:kmComparable&&Number.isFinite(expected)?km-expected:null,rows:ordered});
  }
  return result;
 }
 function summarize(all,required,method){
  const selected=all.filter(trip=>required.every(step=>!trip.missing.includes(step)));
  const identified=selected.filter(trip=>trip.id);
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
  const tripCycle=average(identified.map(t=>t.cycle));
  return {selected,ids:all.filter(t=>t.id).length,complete:all.filter(t=>t.id&&!t.missing.length).length,selectedIds:identified.length,
   noId:selected.length-identified.length,steps:method==='process'?processSteps:steps.map((_,i)=>average(identified.map(t=>t.time[i]))),
   cycle:method==='process'?processCycle:tripCycle,estimate:average(identified.map(t=>t.estimate)),
   cycleDelta:method==='process'?null:average(identified.map(t=>t.cycle!=null&&t.estimate!=null?t.cycle-t.estimate:null)),
   km:average(identified.map(t=>t.km)),expected:average(identified.map(t=>t.expected)),kmDelta:average(identified.map(t=>t.kmDelta)),
   kmCount:identified.filter(t=>t.kmDelta!=null).length,processes};
 }
 function truckDay(rows,day,truckKey){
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
 function adherence(transport,maxRows,bridge=[]){
  const receiptKey=(receipt,prefix,destination)=>{
   const raw=String(receipt??'').trim().toUpperCase();
   const compound=raw.match(/^([A-Z0-9]+)-(\d+)$/);
   const number=compound?.[2]??raw;
   const site=compound?.[1]??String(destination??'').trim().toUpperCase();
   const truck=String(prefix??'').trim().toUpperCase().replace(/[\s-]/g,'');
   return /^[0-9]+$/.test(number)&&truck?JSON.stringify([site,number.replace(/^0+(?=\d)/,''),truck]):null;
  };
  const crosswalk=new Map();
  for(const [,id,prefix,receipt] of bridge){
   const key=receiptKey(receipt,prefix);
   if(!key)continue;
   if(!crosswalk.has(key))crosswalk.set(key,new Set());
   crosswalk.get(key).add(String(id).trim().toLowerCase());
  }
  const ids=new Map();
  const normalized=id=>String(id??'').trim().toLowerCase();
  for(const row of maxRows){
   const id=normalized(row[1]);
   if(!id)continue;
   const bit=steps.includes(row[4])?1<<(row[4]-1):0;
   ids.set(id,(ids.get(id)??0)|bit);
  }
  const total={expected:0,found:0,complete:0,noId:0,missing:[0,0,0,0]};
  const daily=new Map();
  for(const [date,rawId,receipt,prefix,destination] of transport){
   const links=crosswalk.get(receiptKey(receipt,prefix,destination));
   const id=normalized(rawId)||(links?.size===1?[...links][0]:'');
   const mask=ids.get(id);
   const stats=daily.get(date)??{expected:0,found:0,complete:0,noId:0,missing:[0,0,0,0]};
   for(const bucket of [stats,total]){
    bucket.expected++;
    if(!id)bucket.noId++;
    if(mask===undefined)continue;
    bucket.found++;
    if(mask===15)bucket.complete++;
    steps.forEach((_,i)=>{if(!(mask&(1<<i)))bucket.missing[i]++;});
   }
   daily.set(date,stats);
  }
  return {total,daily:[...daily].sort(([a],[b])=>a.localeCompare(b))};
 }
 return {truckDay,adherence,records,trips,summarize,group,columns,flag,steps};
})();
if(typeof module!=='undefined')module.exports=TempoCiclo;
