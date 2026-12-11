'use strict';

const Exportacao=(()=>{
 const xml=value=>String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,'')
  .replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 const start='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const xls='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
 const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const pkg='http://schemas.openxmlformats.org/package/2006/relationships';
 const col=i=>{
  let name='';
  for(let n=i+1;n;n=Math.floor((n-1)/26))name=String.fromCharCode(65+(n-1)%26)+name;
  return name;
 };
 function rowsXml(headers,rows){
  const columns=headers.map((_,i)=>col(i));
  const cell=(v,ref)=>{
   if(v==null||v==='')return '';
   if(typeof v==='number'&&Number.isFinite(v))return '<c r="'+ref+'"><v>'+v+'</v></c>';
   if(typeof v==='boolean')return '<c r="'+ref+'" t="b"><v>'+Number(v)+'</v></c>';
   const string=typeof v==='object'?JSON.stringify(v):String(v);
   return '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xml(string.slice(0,32767))+'</t></is></c>';
  };
  const data=[headers,...rows].map((r,i)=>'<row r="'+(i+1)+'">'+columns.map((c,j)=>cell(r[j],c+(i+1))).join('')+'</row>').join('');
  return start+'<worksheet xmlns="'+xls+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>'+
   data+'</sheetData>'+(rows.length?'<autoFilter ref="A1:'+columns.at(-1)+(rows.length+1)+'"/>':'')+'</worksheet>';
 }
 async function workbook(sheets,Zip=JSZip,type='uint8array'){
  const zip=new Zip(), names=new Set(), entries=[];
  const nameFor=value=>{
   const base=String(value).replace(/[\\/?:*\[\]]/g,' ').trim().replace(/^'+|'+$/g,'')||'Dados';
   let name=base.slice(0,31), suffix=1;
   while(names.has(name.toLowerCase())){
    const extra=' '+(++suffix);
    name=base.slice(0,31-extra.length)+extra;
   }
   names.add(name.toLowerCase());
   return name;
  };
  for(const {title,headers,rows} of sheets){
   const limit=1_048_575;
   const parts=Math.max(1,Math.ceil(rows.length/limit));
   for(let k=0;k<parts;k++){
    const id=entries.length+1;
    entries.push({id,name:nameFor(title)});
    zip.file('xl/worksheets/sheet'+id+'.xml',rowsXml(headers,rows.slice(k*limit,(k+1)*limit)));
   }
  }
  zip.file('[Content_Types].xml',start+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
   '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+
   entries.map(({id})=>'<Override PartName="/xl/worksheets/sheet'+id+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>');
  zip.file('_rels/.rels',start+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  zip.file('xl/_rels/workbook.xml.rels',start+'<Relationships xmlns="'+pkg+'">'+entries.map(({id})=>'<Relationship Id="rId'+id+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+id+'.xml"/>').join('')+'</Relationships>');
  zip.file('xl/workbook.xml',start+'<workbook xmlns="'+xls+'" xmlns:r="'+rel+'"><bookViews><workbookView/></bookViews><sheets>'+
   entries.map(({id,name})=>'<sheet name="'+xml(name)+'" sheetId="'+id+'" r:id="rId'+id+'"/>').join('')+'</sheets></workbook>');
  return zip.generateAsync({type,compression:'DEFLATE',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 }
 return {workbook};
})();
if(typeof module!=='undefined')module.exports=Exportacao;
