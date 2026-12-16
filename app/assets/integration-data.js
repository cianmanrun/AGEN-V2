export const $=id=>document.getElementById(id);
export function table(headers,rows){
  const wrap=document.createElement('div');wrap.className='scroll-table';
  const t=document.createElement('table'),head=t.createTHead().insertRow(),body=t.createTBody();
  for(const label of headers){const cell=document.createElement('th');cell.scope='col';cell.textContent=label;head.append(cell);}
  for(const row of rows){const tr=body.insertRow();for(const value of row)tr.insertCell().textContent=value;}
  wrap.append(t);return wrap;
}
export async function readAPI(path,signal){
  for(const host of ['api.agenc.ag','agenc.ag']){
    const url='https://'+host+path;
    let response;
    try{response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(9000)]),cache:'no-store',credentials:'omit'});}
    catch(error){if(signal.aborted)throw error;continue;}
    if(response.status===429||response.status>=500)continue;
    if(!response.ok)throw Error('AgenC returned HTTP '+response.status+'.');
    const data=await response.json();
    return {data,source:url,readAt:new Date().toISOString()};
  }
  throw Error('AgenC did not return a response. Try again shortly.');
}
export function download(name,record){
  const url=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
export function compareJSON(before,after){
  const changes=[];let count=0;
  function visit(a,b,path){
    if(a===b)return;
    const container=v=>v!==null&&typeof v==='object';
    if(container(a)&&container(b)&&Array.isArray(a)===Array.isArray(b)){
      for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
        visit(Object.hasOwn(a,k)?a[k]:undefined,Object.hasOwn(b,k)?b[k]:undefined,path+'/'+k.replaceAll('~','~0').replaceAll('/','~1'));
      }
      return;
    }
    count++;if(changes.length<100)changes.push([path||'(root)',a===undefined?'Added':b===undefined?'Removed':'Changed',preview(a),preview(b)]);
  }
  function preview(value){if(value===undefined)return '—';const s=JSON.stringify(value);return s.length>140?s.slice(0,137)+'…':s;}
  visit(before,after,'');return {count,changes};
}
const stable=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\+[\w.-]+)?$/;
export function classifyVersion(version,range){
  const match=typeof version==='string'&&version.match(stable);
  const interval=typeof range==='string'&&range.match(/^>=(\d+\.\d+\.\d+)\s+<(\d+\.\d+\.\d+)$/);
  if(!match||!interval)return 'Review manually';
  const actual=match.slice(1,4).map(BigInt);
  function cmp(bound){const parts=bound.split('.').map(BigInt);for(let i=0;i<3;i++){if(actual[i]<parts[i])return -1;if(actual[i]>parts[i])return 1;}return 0;}
  return cmp(interval[1])>=0&&cmp(interval[2])<0?'In range':'Outside range';
}