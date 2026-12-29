'use strict';

const Fonte=(()=>{
 const fuelHeader=['data','id','transportadora','nome','prefixo','entrada cerca','entrada ionics','saida ionics','saida cerca','tempo cerca'];
 const cycleHeader=['data','id viagem','bloco','meso','talhao','grua','prefixo','modal','distancia total km','tempo logistico','tipo de operacao','inicio','fim','tempo decorrido minutos'];
 const tempoHeader=['data','id viagem','grua','prefixo','tempo logistico','tipo de operacao','inicio','fim','tempo decorrido minutos','meta tempo minutos','tempo estimado de ciclo','distancia total km','km esperado','filtro outlier','filtro id','filtro fila critica'];
 const key=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const has=v=>v!=null&&!['','-','—'].includes(String(v).trim());
 const val=v=>has(v)?String(v).trim():null;
 const num=v=>{
  const n=typeof v==='number'?v:has(v)?Number(String(v).replace(',','.')):NaN;
  return Number.isFinite(n)?n:null;
 };
 const xml=s=>s.replace(/&(?:#x([\da-f]+)|#(\d+)|(amp|lt|gt|apos|quot));/gi,(_,h,n,k)=>
  h?String.fromCodePoint(parseInt(h,16)):n?String.fromCodePoint(+n):({amp:'&',lt:'<',gt:'>',apos:"'",quot:'"'})[k.toLowerCase()]);
 const att=(s,n)=>s.match(new RegExp('(?:^|\\s)'+n+'="([^"]*)"'))?.[1];
 const texts=s=>Array.from(s.matchAll(/<(?:[\w.-]+:)?t(?=\s|>)[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?t>/g),r=>xml(r[1])).join('');
 const column=s=>[...s.replace(/\d/g,'')].reduce((a,k)=>a*26+k.charCodeAt(0)-64,0)-1;
 const day=s=>s?.slice(0,10)??null;
 const minute=s=>Math.round((+s.slice(11,13)*60 + +s.slice(14,16) + +s.slice(17,19)/60)*1000)/1000;
 const round=(x,n=6)=>Math.round(x*10**n)/10**n;
 const meanSum=(rows,k)=>rows.reduce((a,r)=>a+(r[k]??0),0);
 function date(value,mac=false){
  if(typeof value==='number'){
   if(value<1||value>2958465)return null;
   const ts=Math.round((value-(mac?24107:25569))*86400)*1000;
   return new Date(ts).toISOString().slice(0,19);
  }
  if(typeof value!=='string')return null;
  const iso=value.match(/^(\d{4}-\d\d-\d\d)(?:[T ](\d\d:\d\d(?::\d\d)?))?/);
  const br=value.match(/^(\d\d)\/(\d\d)\/(\d{4})(?:[T ](\d\d:\d\d(?::\d\d)?))?/);
  const a=iso?.[1]??(br?br[3]+'-'+br[2]+'-'+br[1]:null);
  if(!a)return null;
  const at=iso?.[2]??br?.[4]??'00:00:00';
  const result=a+'T'+(at.length===5?at+':00':at);
  return Number.isFinite(Date.parse(result+'Z'))&&new Date(result+'Z').toISOString().slice(0,10)===a?result:null;
 }
 function parseCells(body,strings){
  const values=[];
  let next=0;
  const pattern=/<(?:[\w.-]+:)?c(?=\s|>)([^>]*?)(?:\/\s*>|>([\s\S]*?)<\/(?:[\w.-]+:)?c>)/g;
  for(const cell of body.matchAll(pattern)){
   const reference=att(cell[1],'r');
   const pos=reference?column(reference):next;next=pos+1;
   const content=cell[2]||'', type=att(cell[1],'t');
   const v=content.match(/<(?:[\w.-]+:)?v(?=\s|>)[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?v>/)?.[1];
   if(type==='s')values[pos]=strings[Number(v)];
   else if(type==='inlineStr')values[pos]=texts(content);
   else if(v!=null)values[pos]=!type||type==='n'?num(v):xml(v);
  }
  return values;
 }
 const coordinate=(r,i)=>r[i]??null;
 function project(kind,r,mac){
  const x=i=>coordinate(r,i);
  const when=day(date(x(0),mac));
  if(!when)return null;
  if(kind==='fuel'){
   const name=key(x(3)), s=name.includes('puma')?0:name.includes('monte alegre')?1:null;
   const mins=num(x(11)), entry=date(x(5),mac);
   if(s===null||!has(x(1))||!entry||mins==null||mins<0)return null;
   return [when,val(x(1)),s,val(x(2)),val(x(4)),name.startsWith('fila')?0:1,entry,date(x(6),mac),date(x(8),mac),date(x(9),mac),mins];
  }
  return [when,val(x(1)),val(x(2)),val(x(3)),val(x(4)),val(x(5)),val(x(6)),val(x(7)),num(x(8)),num(x(9)),val(x(10)),date(x(11),mac),date(x(12),mac),num(x(13)),val(x(14))];
 }
 function header(kind,r){
  const indexes=kind==='fuel'?[0,1,2,3,4,5,6,8,9,11]:[0,1,2,3,4,5,6,7,8,9,10,11,12,13];
  const expected=kind==='fuel'?fuelHeader:cycleHeader;
  return indexes.every((i,j)=>key(r[i])===expected[j]);
 }
 const logColumns=cells=>{
  const names=cells.map(v=>key(v).replace(/ /g,''));
  const find=aliases=>aliases.map(n=>names.indexOf(n)).find(i=>i>=0)??-1;
  return [find(['dispatchid','bodydispatchid','requestdatadispatchid','requestdatabodydispatchid','idviagem','iddaviagem','idklaze','id','tripid','viagemid','requestdataid','requestdatatripid','responsedataid','requestdataidviagem']),
   find(['responsedatasuccess']),find(['responsedatamessage']),find(['bodytalhao','talhao']),find(['timestamp','datahora','data']),find(['bodyprefixoveiculo','prefixoveiculo','prefixo']),find(['message'])];
 };
 const maxLogRow=(cells,cols,mac)=>{
  const [id,success,responseMessage,talhao,stamp,prefixo,message]=cols.map(i=>cells[i]);
  return val(id)?[day(date(typeof stamp==='string'?stamp.trim():stamp,mac)),val(id),key(success),val(responseMessage),val(talhao),val(prefixo),...(cols[6]>=0?[val(message)]:[])]:null;
 };
 const validLogColumns=cols=>cols[0]>=0&&cols[2]>=0;
 const csvSeparators=[',',';','\t','|'];
 function readCsv(source,delimiter){
  const rows=[];
  let row=[],value='',quoted=false;
  for(let i=0;i<source.length;i++){
   const ch=source[i];
   if(quoted){
    if(ch==='"'&&source[i+1]==='"'){value+='"';i++;}
    else if(ch==='"')quoted=false;
    else value+=ch;
   }else if(ch==='"'&&!value)quoted=true;
   else if(ch===delimiter){row.push(value);value='';}
   else if(ch==='\n'||ch==='\r'){
    if(ch==='\r'&&source[i+1]==='\n')i++;
    rows.push([...row,value]);row=[];value='';
   }else value+=ch;
  }
  if(quoted)throw Error('O CSV termina com um campo entre aspas sem fechamento.');
  if(row.length||value)rows.push([...row,value]);
  return rows;
 }
 async function integrationCsv(file){
  const bytes=await file.arrayBuffer();
  const prefix=new Uint8Array(bytes,0,Math.min(2,bytes.byteLength));
  let source;
  if(prefix[0]===255&&prefix[1]===254)source=new TextDecoder('utf-16le').decode(bytes);
  else if(prefix[0]===254&&prefix[1]===255)source=new TextDecoder('utf-16be').decode(bytes);
  else{
   try{source=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
   catch{source=new TextDecoder('windows-1252').decode(bytes);}
  }
  source=source.replace(/^\uFEFF/,'').replace(/^sep=[,;\t|]\r?\n/i,'').trimStart();
  const firstLines=source.split(/\r\n|\n|\r/,20);
  let delimiter,headerIndex=-1;
  for(const [i,line] of firstLines.entries()){
   delimiter=csvSeparators.find(d=>{
    try{return validLogColumns(logColumns(readCsv(line,d)[0]??[]));}catch{return false;}
   });
   if(delimiter){headerIndex=i;break;}
  }
  if(!delimiter)throw Error('MAX CSV: não encontrei dispatchId e responseData.message no cabeçalho.');
  const input=headerIndex?source.replace(new RegExp('^(?:[^\\r\\n]*(?:\\r\\n|\\n|\\r)){'+headerIndex+'}'),''):source;
  const [head,...data]=readCsv(input,delimiter);
  const cols=logColumns(head),rows=[];
  let skipped=0;
  for(const row of data){
   if(!row.some(has))continue;
   const record=maxLogRow(row,cols);
   if(record)rows.push(record);else skipped++;
  }
  if(!rows.length)throw Error('O CSV da MAX não tem linhas com dispatchId.');
  return make('max-integracao',file.name,rows,skipped);
 }
 function scheduleTime(value,base,mac){
  if(!has(value))return null;
  if(typeof value==='number'&&value>=0&&value<1){
   const seconds=Math.round(value*86400)%86400;
   return base+'T'+[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
  }
  if(typeof value==='string'){
   const raw=value.trim();
   if(/^\d{1,2}:\d{2}(?::\d{2})?$/.test(raw))return date(base+'T'+raw.replace(/^\d:/,'0$&'),mac);
   const short=raw.match(/^(\d{1,2})\/(\d{1,2})\s+(\d{1,2}:\d{2}(?::\d{2})?)$/);
   if(short){
    const datePart=short[2].padStart(2,'0')+'-'+short[1].padStart(2,'0');
    const candidate=[-1,0,1].map(delta=>date((Number(base.slice(0,4))+delta)+'-'+datePart+'T'+short[3].replace(/^\d:/,'0$&'),mac)).filter(Boolean);
    return candidate.sort((a,b)=>Math.abs(Date.parse(a+'Z')-Date.parse(base))-Math.abs(Date.parse(b+'Z')-Date.parse(base)))[0]??null;
   }
  }
  return date(value,mac);
 }
 async function scheduleSheet(zip,workbook,name){
  const sheet=[...workbook.matchAll(/<(?:[\w.-]+:)?sheet\s+([^>]+)>/g)].find(m=>key(att(m[1],'name'))===name);
  if(!sheet)return null;
  const relations=await zip.file('xl/_rels/workbook.xml.rels')?.async('string')||'';
  const rel=[...relations.matchAll(/<(?:[\w.-]+:)?Relationship\s+([^>]+)>/g)].find(m=>att(m[1],'Id')===att(sheet[1],'r:id'));
  const target=rel&&att(rel[1],'Target');
  const path=target&&(target.startsWith('/')?target.slice(1):'xl/'+target);
  if(!path||!zip.file(path))throw Error('A aba '+name+' está ilegível.');
  return path;
 }
 const scheduleWindow=(value,base,mac)=>{
  const endpoints=String(value??'').split(/\s+(?:a|às|[-–—])\s+|(?<=\d{2}:\d{2})[-–—](?=\d{1,2}:)/);
  const start=scheduleTime(endpoints.length>1?endpoints[0]:value,base,mac);
  let end=endpoints.length>1?scheduleTime(endpoints[1],base,mac):null;
  if(end&&start&&end<start)end=new Date(Date.parse(end+'Z')+86400000).toISOString().slice(0,19);
  return [start,end];
 };
 const scheduleKey=(day,crane,window,truck)=>JSON.stringify([day,key(crane).replace(/ /g,''),window,key(truck).replace(/ /g,'')]);
 const indicationColumns=cells=>{
  const names=cells.map(key);
  return names.findIndex(n=>['indicado as','horario da indicacao','data hora da indicacao','horario da contratacao','data hora da contratacao','contratado as','agendado as'].includes(n));
 };
 async function scheduleIndications(zip,workbook,strings,mac){
  const path=await scheduleSheet(zip,workbook,'indicacoes'), result=new Map();
  if(!path)return result;
  const sheet=await zip.file(path).async('string');
  let column=-1;
  for(const line of sheet.matchAll(/<(?:[\w.-]+:)?row(?=\s|>)[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?row>/g)){
   const row=parseCells(line[1],strings);
   if(column<0){column=indicationColumns(row);continue;}
   const base=day(date(row[0],mac));
   if(!base||!has(row[1])||!has(row[3]))continue;
   const [window]=scheduleWindow(row[2],base,mac), actual=scheduleTime(row[column],base,mac);
   if(!window||!actual)continue;
   const k=scheduleKey(base,row[1],window,row[3]), previous=result.get(k);
   result.set(k,previous===undefined||previous===actual?actual:null);
  }
  return result;
 }
 function statusMinutes(value){
  if(Number.isFinite(value))return value<0?null:Math.round(value*86400)/60;
  const m=String(value??'').trim().match(/^(\d+):([0-5]\d)(?::([0-5]\d))?$/);
  return m?Number(m[1])*60+Number(m[2])+Number(m[3]||0)/60:null;
 }
 async function spreadsheet(kind,file){
  if(file.size>30_000_000)throw new Error('O arquivo excede o limite de 30 MB.');
  if(kind==='max-integracao'&&/\.csv$/i.test(file.name))return integrationCsv(file);
  if(!/\.(xlsx|xlsm)$/i.test(file.name))throw new Error(kind==='max-integracao'?'Selecione um arquivo .csv, .xlsx ou .xlsm.':'Selecione uma planilha .xlsx ou .xlsm.');
  const zip=await JSZip.loadAsync(new Uint8Array(await file.arrayBuffer()));
  const stringsXml=await zip.file('xl/sharedStrings.xml')?.async('string')||'';
  const strings=Array.from(stringsXml.matchAll(/<(?:[\w.-]+:)?si(?=\s|>)[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?si>/g),r=>texts(r[1]));
  const workbook=await zip.file('xl/workbook.xml')?.async('string')||'';
  const mac=/date1904="(?:true|1)"/.test(workbook);
  const detail=kind==='agendamento'?await scheduleSheet(zip,workbook,'detalhe'):null;
  if(kind==='agendamento'&&!detail)throw Error('O arquivo de Agendamento precisa conter a aba Detalhe.');
  const indications=detail?await scheduleIndications(zip,workbook,strings,mac):new Map();
  let missingTempoColumns=[];
  const sheets=detail?[detail]:Object.keys(zip.files).filter(k=>/^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort();
  for(const name of sheets){
   const sheet=await zip.file(name).async('string');
   const rowPattern=/<(?:[\w.-]+:)?row(?=\s|>)[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?row>/g;
   let layout=null,dest=-1,found=false, scan=0, skipped=0, embeddedCsv=null;
   const rows=[];
   for(const line of sheet.matchAll(rowPattern)){
    let cells=parseCells(line[1],strings);
    if(kind==='max-integracao'&&cells.filter(has).length===1){
     const value=cells.find(has);
     if(typeof value==='string'){
      if(!found)embeddedCsv=csvSeparators.find(d=>{
       try{return validLogColumns(logColumns(readCsv(value,d)[0]??[]));}catch{return false;}
      })??null;
      if(embeddedCsv)cells=readCsv(value,embeddedCsv)[0]??cells;
     }
    }
    if(!found){if(kind==='status-carga'){
     const names=cells.map(key);
     layout=['maquina','inicio','fim','operando','status','duracao'].map(k=>names.indexOf(k));
     found=layout.slice(0,4).every(i=>i>=0);
    }else if(kind==='realizado'){
     const names=cells.map(key);
     const fields=[['dia'],['numero do recebimento'],['talhao'],['bloco'],['volume','peso','peso toneladas','peso t'],['destino'],['grua'],['meso','mesorregiao'],['prefixo'],['data hora peso saida'],['produto']];
     layout=fields.map(aliases=>names.findIndex(n=>aliases.includes(n)));
     found=[0,2,3,4].every(i=>layout[i]>=0);
    }else if(kind==='patio'){
     const names=cells.map(key);layout=['local','date','patio','pesagem','fila de entrada','fila critica','fila de saida'].map(k=>names.findIndex(n=>n===k||(k==='date'&&n==='data')));found=layout.every(i=>i>=0);
    }else if(kind==='loading'){
     const names=cells.map(key);layout=['inicio fila','fila min','carga min','amarracao min','tempo campo min','grua realizada','inicio viagem','id klaze'].map(k=>names.indexOf(k));found=layout.every(i=>i>=0);layout.push(names.indexOf('grua programada'));
    }else if(kind==='fence'){
     const names=cells.map(key);layout=[['prefixo'],['descricao cerca'],['entrada na cerca','entrada cerca'],['saida da cerca','saida cerca']].map(aliases=>names.findIndex(n=>aliases.includes(n)));found=layout.every(i=>i>=0);
    }else if(kind==='trucks'){
     const names=cells.map(key);layout=['id da frota','operador'].map(k=>names.indexOf(k));found=layout.every(i=>i>=0);
    }else if(kind==='agendamento'){
     const names=cells.map(key);
     found=['dia','grua','janela','frota'].every((label,i)=>names[i]===label);
     if(found)layout=indicationColumns(cells);
    }else if(kind==='klaze-integracao'||kind==='max-integracao'){
     const names=cells.map(key);
     const find=aliases=>names.findIndex(n=>aliases.includes(n));
     const id=find(['id viagem','id da viagem','id','id klaze','trip id','tripid','viagem id','requestdata id','requestdata tripid','responsedata id','requestdata id viagem']);
     layout=kind==='klaze-integracao'?[find(['data','dia']),id,find(['talhao']),find(['prefixo','frota','prefixo veiculo','prefixo do veiculo']),find(['grua programada','grua planejada','grua prevista']),
      find(['origem','codigo origem','area origem']),find(['destino','codigo destino','area destino']),
      find(['bloco','codigo bloco']),find(['inicio viagem','inicio da viagem','data hora inicio viagem'])]:logColumns(cells);
     found=kind==='max-integracao'?validLogColumns(layout):layout.slice(0,2).every(i=>i>=0);
    }else if(kind==='tempo'){
     const names=cells.map(key);
     if(names.includes('id klaze')&&names.includes('id maxtrack')){
      const fields=['id klaze','id maxtrack','inicio viagem klaze','grua programada klaze','prefixo klaze','prefixo maxtrack','bloco','meso','talhao','progresso viagem klaze',
       ...['t1 trajeto vazio','t2 1 fila critica','t2 2 fila','t2 3 carregamento','t2 4 amarracao de carga','t3 trajeto carregado','t4 tempo de patio'].flatMap(stage=>['inicio','fim','tempo decorrido'].map(k=>stage+' '+k+' maxtrack')),
       'tempo estimado de ciclo','dmt total','grua maxtrack','distancia total km maxtrack'];
      layout=fields.map(k=>names.indexOf(k));
      if(layout.includes(-1))throw Error('Colunas ausentes no extrato Klaze: '+fields.filter((_,i)=>layout[i]<0).join(', '));
      const extras=[['grua klabin'],['destino smart'],['origem smart','origem maxtrack','origem klaze','origem','area origem'],['placa maxtrack','placa veiculo','placa caminhao','placa','placa klaze'],['transportador','transportadora','transportadora maxtrack','transportador maxtrack','transportadora klaze','transportador klaze','codigo transportadora']].map(options=>options.map(k=>names.indexOf(k)).find(i=>i>=0)??-1);
      if(names.includes('destino realizado')||names.includes('destino klaze')){
       extras.push(names.indexOf('destino klaze'),names.indexOf('destino realizado'),names.indexOf('destino smart'));
      }else while(extras.at(-1)===-1)extras.pop();
      // Não confundir as durações Maxtrack com as distâncias por perna.
      const legs=['t1','t3'].flatMap((stage,i)=>['programado','realizado'].map((mode,j)=>{
       const leg=i?'carregado':'vazio';
       return names.findIndex(n=>{
        const terms=n.split(' ');
        if(!terms.includes(stage)&&!terms.includes(leg))return false;
        if(/tempo|inicio|fim|velocidade/.test(n))return false;
        const distance=/\b(km|dmt|distancia)\b/.test(n);
        const planned=/programad|planejad|previst|estimad|klaze/.test(n);
        const actual=/realizad|\breal\b|executad|maxtrack/.test(n);
        if(!distance&&!n.startsWith(stage+' '))return false;
        return j?actual&&!planned:planned||(!actual&&terms.includes('dmt'));
       });
      }));
      if(legs.some(i=>i>=0)){
       while(extras.length<8)extras.push(-1);
       layout.legOnlySmart=!names.includes('destino realizado')&&!names.includes('destino klaze');
       extras.push(...legs);
      }
      layout.push(...extras);
      found=true;
      continue;
     }
     layout=tempoHeader.map(k=>names.indexOf(k));
     const legacyGrua=layout[2];
     const maxGrua=names.indexOf('grua maxtrack');
     const plannedGrua=names.findIndex(n=>['grua programada desp','grua programada despacho','grua programada'].includes(n));
     layout[2]=maxGrua>=0?maxGrua:plannedGrua>=0?plannedGrua:legacyGrua;
     found=layout.every(i=>i>=0);
     if(!found&&['id viagem','tempo logistico','tipo de operacao'].every(n=>names.includes(n))){
      missingTempoColumns=tempoHeader.filter((_,i)=>layout[i]<0);
     }
     layout.push(maxGrua>=0?plannedGrua:-1,...['modal','meso','bloco','destino'].map(k=>names.indexOf(k)));
    }else if(kind==='cycle'){
     const names=cells.map(key);layout=cycleHeader.map(k=>names.indexOf(k));
     found=layout.every(i=>i>=0);dest=names.indexOf('destino');
     layout.push(names.indexOf('modal',layout[7]+1));
    }else found=header(kind,cells);if(!found&&++scan>=25)break;continue;}
    if(!cells.some(v=>v!=null&&v!==''))continue;
    if(kind==='agendamento'){
     const when=day(date(cells[0],mac));
     if(!when){skipped++;continue;}
     const at=i=>scheduleTime(cells[i],when,mac);
     const [windowStart,windowEnd]=scheduleWindow(cells[2],when,mac);
     const booked=at(layout)??indications.get(scheduleKey(when,cells[1],windowStart,cells[3]))??null;
     rows.push([when,val(cells[1]),windowStart,val(cells[3]),val(cells[4]),val(cells[5]),num(cells[6]),val(cells[7]),val(cells[8]),
      at(9),at(10),num(cells[11]),at(12),num(cells[13]),num(cells[14]),at(15),at(16),at(17),num(cells[18]),num(cells[19]),val(cells[20]),windowEnd,booked]);
     continue;
    }
    if(kind==='realizado'){
     const [when,receipt,talhao,bloco,volume,destination,grua,meso,prefix,exit,produto]=layout.map(i=>cells[i]);
     const stamp=day(date(when,mac)), weight=num(volume);
     if(stamp&&weight>0&&(has(talhao)||has(bloco))){
      rows.push([stamp,val(receipt),val(talhao),val(bloco),Math.round(weight*100)/100,val(destination),val(grua),val(meso),val(prefix),date(exit,mac),val(produto)]);
     }else skipped++;
     continue;
    }
    if(kind==='klaze-integracao'){
     const [when,id,talhao,prefixo,grua,origem,destino,bloco,inicio]=layout.map(i=>cells[i]);
     const stamp=date(when,mac);
     if(stamp&&val(id))rows.push([day(stamp),val(id),val(talhao),val(prefixo),val(grua),
      val(origem),val(destino),val(bloco),typeof inicio==='number'||String(inicio??'').includes(':')?scheduleTime(inicio,day(stamp),mac):null]);else skipped++;
     continue;
    }
    if(kind==='max-integracao'){
     const record=maxLogRow(cells,layout,mac);
     if(record)rows.push(record);else skipped++;
     continue;
    }
    if(kind==='tempo'){
     if([35,36,37,38,39,40,43,47].includes(layout.length)){
      const values=layout.map((col,i)=>i===2||(i>=10&&i<=30&&(i-10)%3!==2)?date(cells[col],mac):
       (i>=10&&i!==33&&i<35)||i>=43?num(cells[col]):val(cells[col]));
      if(layout.length===47&&layout.legOnlySmart)values[42]=values[36];
      else if(layout.length>=43)values[36]=values[41]||values[40];
      // Uma exportação acumulada pode trazer outro layout no mesmo arquivo.
      // A troca de data por grua identifica o trecho. Os pares têm fim antes do início.
      if(!values[2]&&date(cells[layout[3]],mac)){
       values[2]=date(cells[layout[3]],mac);
       values[3]=val(cells[layout[2]]);
       for(let i=10;i<=28;i+=3){
        if(values[i]&&values[i+1]&&values[i]>values[i+1])
         [values[i],values[i+1]]=[values[i+1],values[i]];
       }
      }
      if(values[0]&&values[2])rows.push([day(values[2]),...values]);else skipped++;
      continue;
     }
     const [when,id,grua,prefix,stage,operation,start,end,minutes,target,estimate,km,expected,outlier,idFlag,queue,plannedGrua,...dimensions]=layout.map(i=>cells[i]);
     const stamp=date(when,mac),step=num(stage);
     if(stamp&&[1,2,3,4].includes(step)&&val(operation)){
      rows.push([day(stamp),val(id),val(grua)??val(plannedGrua),val(prefix),step,val(operation),date(start,mac),date(end,mac),num(minutes),num(target),num(estimate),num(km),num(expected),val(outlier),val(idFlag),val(queue),...dimensions.map(val)]);
     }else skipped++;
     continue;
    }
    if(kind==='trucks'){
     const [prefix,operator]=layout.map(i=>val(cells[i]));
     if(prefix && (operator||prefix.toUpperCase().startsWith('TLD')))rows.push([prefix,prefix.toUpperCase().startsWith('TLD')?'TLD':operator]);
     continue;
    }
    if(kind==='patio'){
     const [local,when,...values]=layout.map(i=>cells[i]);
     const stamp=date(when,mac),times=values.map(num);
     if(has(local)&&key(local)!=='total'&&stamp&&times.some(Number.isFinite))rows.push([day(stamp),val(local),...times]);
     else skipped++;
     continue;
    }
    if(kind==='loading'){
     const [entry,q,c,a,field,crane,tripStart,id,planned]=layout.map(i=>cells[i]);
     const arrival=date(entry,mac),stamp=arrival||date(tripStart,mac);
     const times=[q,c,a,field].map(v=>typeof v==='number'&&Number.isFinite(v)?v:null);
     if(stamp&&(arrival||times.some(t=>t!==null)))rows.push([day(stamp),val(id)||file.name+'#'+line.index,arrival,...times,val(crane)||(val(planned)?'Programada · '+val(planned):null)]);
     else skipped++;
     continue;
    }
    if(kind==='status-carga'){
     const [machine,from,to,operating,status,duration]=layout.map(i=>cells[i]);
     const a=date(from,mac),b=date(to,mac),label=key(operating);
     const state=['trabalhando','trabalhando s envios'].includes(label)?'Aberto':['fechada','reserva'].includes(label)?'Fechado':'';
     if(!machine&&!from&&!to&&!operating)continue;
     const minutes=statusMinutes(duration);
     if(val(machine)&&a&&b&&a<b&&(state||val(status)&&minutes!=null)){
      const row=[day(a),val(machine),state,a,b];
      if(layout[4]>=0&&layout[5]>=0)row.push(val(status),minutes);
      rows.push(row);
     }
     else skipped++;
     continue;
    }
    if(kind==='fence'){
     const [prefix,label,entry,exit]=layout.map(i=>cells[i]);
     const start=date(entry,mac),end=date(exit,mac);
     if(has(prefix)&&has(label)&&start&&end&&end>start)rows.push([day(start),val(prefix),val(label),start,end]);else skipped++;
     continue;
    }
    const row=project(kind,layout?layout.map(i=>cells[i]):cells,mac);
    if(row&&dest>=0)row.push(val(cells[dest]));
    if(row)rows.push(row);else skipped++;
   }
   if(found){
    if(kind==='trucks'){if(!rows.length)throw Error('Nenhum caminhão válido.');return rows;}
    if(!rows.length||(kind==='cycle'&&!rows.some(r=>r[1])))throw new Error('A aba de dados não tem registros elegíveis para este painel.');
    return make(kind,file.name,rows,skipped);
   }
  }
  if(kind==='agendamento')throw Error('Confira o cabeçalho Dia, Grua, Janela e Frota na aba Detalhe.');
  if(kind==='klaze-integracao')throw Error('A base KLAZE precisa conter Data e ID Viagem.');
  if(kind==='max-integracao')throw Error('MAX XLSX: não encontrei uma aba com dispatchId (ou ID Viagem), responseData.success e responseData.message. Se tiver o CSV original, selecione-o diretamente no campo Log de integração MAX.');
  if(kind==='tempo'){
   if(missingTempoColumns.length)throw Error('Colunas obrigatórias ausentes na base MAX: '+missingTempoColumns.join(', ')+'.');
   throw Error('Confira a aba MAX e os cabeçalhos de tempo, distância e filtros do extrato original.');
  }
  if(kind==='realizado')throw Error('Confira as colunas Dia, Talhão, Bloco e Volume (peso em toneladas) na planilha de Realizado.');
  if(kind==='patio')throw Error('Confira Local, Date ou Data, Pátio, Pesagem, Fila de Entrada, Fila Crítica e Fila de Saída.');
  if(kind==='loading')throw Error('Confira na aba BASE os cabeçalhos de fila, carga, amarração, grua e viagem.');
  if(kind==='status-carga')throw Error('Status Carregamento requer Máquina, Início, Fim e Operando.');
  if(kind==='fence')throw Error('Cabeçalhos esperados: Prefixo, Descrição Cerca, Entrada na Cerca e Saída da Cerca.');
  if(kind==='trucks')throw Error('Cabeçalhos esperados: Id da Frota e Operador.');
  throw new Error(kind==='fuel'?'Não encontrei os cabeçalhos da base de postos (Entrada Cerca, Entrada IONICS, Saída IONICS e Tempo Cerca).':
   'Não encontrei os cabeçalhos da base de ciclo (ID Viagem, Tempo Logístico e Tempo Decorrido).');
 }
 async function make(kind,name,rows,skipped=0){
  const identity=kind==='klaze-integracao'?rows.map(r=>r.slice(0,2)):kind==='max-integracao'?rows.map(r=>r.slice(0,5)):rows;
  const raw=new TextEncoder().encode(JSON.stringify(identity));
  const digest=await crypto.subtle.digest('SHA-256',raw);
  const id=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
  let start=null,end=null;
  for(const r of rows){if(r[0]&&(!start||r[0]<start))start=r[0];if(r[0]&&(!end||r[0]>end))end=r[0];}
  if(kind==='status-carga')for(const r of rows){
   const last=new Date(Date.parse(r[4]+'Z')-1).toISOString().slice(0,10);
   if(last>end)end=last;
  }
  return {id,kind,name,rows,skipped,start,end,imported:new Date().toISOString(),count:rows.length};
 }
 function consolidateFuel(sources){
  const sourceCount=sources.reduce((a,s)=>a+s.rows.length+s.skipped,0);
  const byId=new Map(), groups=new Map(), movements=[],pump=[],days=new Map();
  for(const s of sources)for(const r of s.rows)byId.set(r[2]+'|'+r[1],r);
  for(const r of byId.values()){
   const k=JSON.stringify([r[2],r[3],r[4],...(r[7]&&r[8]?[r[7],r[8]]:['linha',r[1]])]);
   if(!groups.has(k))groups.set(k,[]);
   groups.get(k).push(r);
  }
  for(const a of groups.values()){
   const q=a.filter(r=>r[5]===0),p=a.filter(r=>r[5]===1),firstP=p.map(r=>r[6]).sort()[0];
   const early=q.map(r=>r[6]).filter(d=>!firstP||d<=firstP).sort();
   const arrival=early[0]??firstP;
   const r=a[0];
   const clean=q.length===1&&p.length===1&&!!q[0][9]&&q[0][9]<=p[0][6];
   movements.push([day(arrival),r[2],r[4],r[3],minute(arrival),q.length?round(meanSum(q,10)):null,p.length?round(meanSum(p,10)):null,q.length,p.length,clean,p.length?null:q.map(r=>r[1]).join(', '),arrival,q.map(r=>r[1]),p.map(r=>r[1])]);
   for(const row of a){
    const k=row[0]+'|'+row[2];
    if(!days.has(k))days.set(k,[row[0],row[2],0,0,0,0,0,0]);
    const s=days.get(k),t=row[5]*2+2;
    s[t]+=row[10];s[t+1]++;
    if(!row[5]&&p.length){s[6]+=row[10];s[7]++;}
    if(row[5])pump.push([day(row[6]),row[2],minute(row[6]),round(row[10])]);
   }
  }
  const order=(a,b)=>a[0].localeCompare(b[0])||a[1]-b[1];
  const d=[...days.values()].sort(order),month=d.at(-1)?.[0].slice(0,7);
  return {day:d,allMovements:movements.sort((a,b)=>order(a,b)||a[4]-b[4]),movements:movements.filter(r=>month&&r[0].startsWith(month)),
   pump:pump.filter(r=>month&&r[0].startsWith(month)).sort(order),
   audit:{source:sourceCount,rows:byId.size}};
 }
 function consolidateCycle(sources,collect){
  let rows=0,noId=0,invalidMinutes=0,unmapped=0;
  const unique=new Map(),trips=[],statuses=['fila de carga','fila critica de carga','carregamento','amarracao de carga'];
  for(const source of sources)for(const r of source.rows){
   if(!r[1]){rows++;noId++;continue;}
   const event=JSON.stringify([r[9],key(r[10]),r[11],r[12]]);
   if(!unique.has(r[1]))unique.set(r[1],new Map());
   const events=unique.get(r[1]), prior=events.get(event);
   // O registro mais recente prevalece. Campos vazios aproveitam a versão anterior.
   events.set(event,prior?r.map((v,i)=>v??prior[i]):r);
  }
  for(const [id,events] of unique){
   const a=[...events.values()].sort((x,y)=>(x[11]??x[0]).localeCompare(y[11]??y[0]));
   if(collect)collect(id,a);
   rows+=a.length;
   const sets=[1,2,3,4].map(n=>a.filter(r=>r[9]===n));
   let mask=0;
   const steps=sets.map((list,i)=>{
    if(!list.length)return null;
    mask|=1<<i;
    const invalid=list.filter(r=>r[13]==null||r[13]<0).length;
    invalidMinutes+=invalid;
    return invalid?null:round(meanSum(list,13),4);
   });
   unmapped+=a.length-sets.reduce((n,r)=>n+r.length,0);
   const by=(i,x)=>a.find(r=>has(r[i]))?.[i]??x;
   const list=sets[1];
   const gruas=r=>[...new Set(r.map(x=>x[5]).filter(has))];
   const preferred=gruas(list.filter(r=>key(r[10])==='carregamento'));
   const cranes=preferred.length?preferred:gruas(list);
   const crane=cranes.length>1?'Múltiplas gruas':cranes[0]??'Sem grua';
   const distance=sets.flat().map(r=>r[8]).filter(x=>x!=null&&x>=0);
   const sub=statuses.map(s=>{
    const subset=list.filter(r=>key(r[10])===s);
    return steps[1]!=null&&subset.length?round(meanSum(subset,13),4):null;
   });
   const first=list.find(r=>r[11])?.[11]??null;
   const field=list.map(r=>({part:statuses.indexOf(key(r[10])),minutes:r[13]}));
   const aggregate=events=>events.length&&events.every(e=>e.minutes!=null)?
    [round(events.reduce((v,e)=>v+e.minutes,0),4),...statuses.map((_,i)=>{
     const hits=events.filter(e=>e.part===i);
     return hits.length?round(hits.reduce((v,e)=>v+e.minutes,0),4):null;
    })]:[null,null,null,null,null];
   const kept=field.filter(({part,minutes:m})=>m==null||part<0||m>=0&&(part===1?m<120:m<=[240,120,60,60][part]));
   trips.push([(sets[0][0]??a[0])[0],id,by(7,by(14,'Sem modal')),by(3,'Sem mesorregião'),by(2,'Sem bloco'),crane,by(4,'Sem talhão'),by(6,'Sem prefixo'),
    distance.length?round(distance.reduce((x,y)=>x+y,0),3):null,mask,...steps,...sub,first,aggregate(field),aggregate(kept),
    list.filter(r=>key(r[10])==='carregamento').map(r=>[r[11],r[12],r[5]||crane,r[6]||by(6,'Sem prefixo')]),
    sets[3].find(r=>has(r[15]))?.[15]??by(15,'Sem destino informado'),sets[3].find(r=>r[11])?.[11]??null,
    sets[3].filter(r=>r[11]&&r[12]>r[11]).map(r=>[r[6]||by(6,''),r[11],r[12]])]);
  }
  return {trips:trips.sort((a,b)=>a[0].localeCompare(b[0])||a[1].localeCompare(b[1])),audit:{rows,noId,invalidMinutes,unmapped}};
 }
 const truckKey=s=>String(s||'').trim().toUpperCase().replace(/[\s-]/g,'');
 const instant=s=>Date.parse(s+'Z');
 function fenceIndex(sources){
  const index=new Map();
  for(const src of sources)for(const [,prefix,label,start,end] of src.rows){
   const k=truckKey(prefix);
   if(!index.has(k))index.set(k,[]);
   index.get(k).push({label,start:instant(start),end:instant(end)});
  }
  for(const events of index.values()){
   events.sort((a,b)=>a.start-b.start);
   let end=0;for(const e of events){end=Math.max(end,e.end);e.maxEnd=end;}
  }
  return index;
 }
 function fenceBreakdown(trips,index,collect){
  const totals=new Map();let matched=0,minutes=0;
  for(const trip of trips){
   const edges=[];
   for(const [prefix,start,end] of trip[24]||[]){
    const events=index.get(truckKey(prefix))||[],a=instant(start),b=instant(end);
    let lo=0,hi=events.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(events[mid].maxEnd<=a)lo=mid+1;else hi=mid;}
    for(let i=lo;i<events.length&&events[i].start<b;i++){
     const e=events[i],left=Math.max(a,e.start),right=Math.min(b,e.end);
     if(left<right)edges.push([left,e.label,1],[right,e.label,-1]);
    }
   }
   if(!edges.length)continue;
   matched++;minutes+=trip[13];
   edges.sort((a,b)=>a[0]-b[0]);const active=new Map();let prev=edges[0][0];
   for(const [time,label,delta] of edges){
    if(time>prev&&active.size){
     const name=[...active.keys()].sort().join(' + ');
     const segment=(time-prev)/60000;
     totals.set(name,(totals.get(name)||0)+segment);
     if(collect)collect(trip,name,prev,time,segment);
    }
    const n=(active.get(label)||0)+delta;if(n)active.set(label,n);else active.delete(label);
    prev=time;
   }
  }
  return {matched,minutes,totals};
 }
 function consolidate(sources){
  return {fences:fenceIndex(sources.filter(s=>s.kind==='fence')),fuel:consolidateFuel(sources.filter(s=>s.kind==='fuel')),cycle:consolidateCycle(sources.filter(s=>s.kind==='cycle'))};
 }
 return {statusMinutes,spreadsheet,make,consolidate,consolidateCycle,fenceIndex,fenceBreakdown};
})();
if(typeof module!=='undefined')module.exports=Fonte;
