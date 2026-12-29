const test=require('node:test'),assert=require('node:assert/strict'),P=require('../produtividade.js');
const base=P.stamp('2026-12-22T23:30:00');
function row(j,d=3600){
 const r=Array(44).fill(null);r[6]='pm t-441';r[1]='K1';r[32]=60;
 r[11+3*j]=P.iso(base);r[12+3*j]=P.iso(base+d);return r;
}
const event=(a,b,m,areas=[])=>({k:'PMT441',p:'AAA',op:'Teste',a:base+a,b:base+b,m,s:b-a-m,on:m,areas});
const run=(r,events=[],rules=[])=>P.compute(events,[r],{limit:30,rules},()=> 'M').parts.filter(x=>x.id);
const sum=(xs,k)=>xs.reduce((s,x)=>s+x[k],0);
test('T1 de 60 min e virada do dia',()=>{
 const a=run(row(0),[event(0,2400,2400),event(2400,3000,0,[['3872 - POSTO',20000]]),event(3000,3600,0)]);
 assert.equal(sum(a,'prod'),3000);assert.equal(sum(a,'lost'),600);assert.equal(sum(a,'plan'),3600);
 assert.equal(sum(a.filter(x=>x.day==='2026-12-22'),'len'),1800);
});
test('T2.4, T4 e T3 sem sinal',()=>{
 assert.equal(sum(run(row(4)),'lost'),1800);assert.equal(sum(run(row(6)),'prod'),3600);
 assert.equal(sum(run(row(5)),'unknown'),3600);
});
test('Prioridade e rateio sem duplicar áreas e eventos',()=>{
 const ev=event(-600,4200,0,[['PÁTIO MA',9000],['FILA DE BALANÇA',1200]]);
 const xs=run(row(5),[ev,ev]);
 assert.equal(sum(xs,'len'),3600);assert.equal(sum(xs,'lost'),600);
 assert.equal(sum(run(row(5),[ev],[['PÁTIO MA',[2,999]]]),'prod'),3600);
});
test('Evento atravessa duas etapas',()=>{
 const r=row(0);r[14]=r[12];r[15]=P.iso(base+7200);
 const xs=run(r,[event(0,7200,3600)]);
 assert.equal(sum(xs,'prod'),5400);assert.equal(sum(xs,'lost'),1800);
 assert.equal(sum(xs,'plan'),3600);
});
test('18 horas em viagem e 6 em T0 fecham um dia com parada produtiva e lacuna',()=>{
 const a=P.stamp('2026-12-28T00:00:00'),r=row(0);r[39]='AAA';r[32]=1080;
 for(const [j,i,f] of [[0,0,8],[3,8,9],[5,9,17],[6,17,18]]){
  r[11+j*3]=P.iso(a+i*3600);r[12+j*3]=P.iso(a+f*3600);
 }
 const e=(i,j,m,z)=>event(a-base+i*3600,a-base+j*3600,m*3600,z);
 const ev=[e(0,18,18,[]),e(18,20,0,[['PÁTIO MA',7200]]),e(20,21,1,[])];
 const d=P.daily(P.compute(ev,[r],{limit:30,rules:[]},()=> 'Madeira').parts);
 assert.equal(d.length,1);
 assert.equal(d[0].len,86400);
 assert.deepEqual(d[0].steps[4],{stage:'T0',prod:7200,lost:14400,plan:21600});
 const s=P.summary(d);
 assert.equal(s.prod,72000);assert.equal(s.idle,4);assert.equal(s.trips,1);
 assert.equal(s.plates,1);assert.equal(Math.round(s.efficiency),83);
 assert.equal(s.carriers[0].prod,72000);
});
test('Meia-noite, sobreposição e troca de prefixo preservam placa-dia',()=>{
 const r=row(4),other=row(6);r[39]='ABC-1234';other[39]='abc1234';other[6]='OUTRO';other[1]='K2';
 const d=P.daily(P.compute([], [r,other],{limit:30,rules:[]},()=> 'Longa').parts);
 assert.equal(d.length,2);
 for(const x of d){
  assert.equal(x.prod+x.lost,86400);
  assert.equal(x.parts[0].a,P.stamp(x.day+'T00:00:00'));
  assert.equal(x.parts.at(-1).b,x.parts[0].a+86400);
  assert.equal(x.steps[4].lost,86400-1800);
 }
 assert.equal(d[1].steps[1].lost,1800);
 assert.equal(P.summary(d).plates,1);
});
test('Disponibilidade e eficiência usam a soma das placas por dia',()=>{
 const r=row(6,86400*2);r[39]='AAA';r[11+3*6]='2026-12-22T00:00:00';r[12+3*6]='2026-12-24T00:00:00';
 const other=row(0);other[39]='BBB';other[6]='B';other[1]='K2';other[12]='2026-12-22T23:55:00';
 const s=P.summary(P.daily(P.compute([], [r,other],{limit:30,rules:[]},()=> 'Longa').parts));
 assert.equal(s.availability,s.efficiency);assert.equal(s.plateDays,3);assert.equal(s.distinct,2);assert.equal(s.idle,8);assert.equal(Math.round(s.efficiency),67);
});
test('Exportação une trechos contíguos da etapa sem misturar T0 ou dias',()=>{
 const d=P.daily(P.compute([event(0,300,300),event(300,1200,0)],[row(0)],{limit:30,rules:[]},()=> 'M').parts);
 const first=P.intervals(d[0]);
 assert.equal(first.length,2);
 assert.equal(first[0].stage,'T0');
 assert.equal(first[1].a,base);assert.equal(first[1].b,base+1800);
 assert.equal(first[1].prod,300);assert.equal(first[1].lost,1500);
 assert.equal(sum(first,'len'),86400);
});
test('Disponibilidade ponderada com 60 placas-dia e 641,80 horas produtivas',()=>{
 const days=Array.from({length:60},(_,i)=>{
  const prod=(i<59?10.7:10.5)*3600;
  return {unit:'U'+i,p:'P'+i,ids:new Set(i?['V'+i]:[]),op:'A',steps:[],prod,lost:86400-prod};
 });
 const s=P.summary(days);
 assert.equal(s.plateDays,60);assert.equal(s.plates,59);
 assert.equal(s.len/3600,1440);
 assert.equal(s.availability.toFixed(1),'44.6');
 assert.equal(s.inactive.toFixed(1),'55.4');
 assert.equal(s.availability,s.carriers[0].percent);
 assert.equal(s.lost/3600,798.2);
});
