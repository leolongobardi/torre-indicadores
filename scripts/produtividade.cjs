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
