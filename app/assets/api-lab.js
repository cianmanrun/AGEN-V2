import {$,readAPI,compareJSON,table,download} from './integration-data.js';
const size={key:'pageSize',label:'Results per page',type:'number',value:'5',min:1,max:25};
const resources=[
  ['Recent settlements','/api/settlements',[{...size,key:'limit',label:'Number of receipts'}]],
  ['Marketplace tasks','/api/tasks',[{key:'q',label:'Search title or address'},{key:'status',label:'Task status',choices:['','open','claimed','review','settled','cancelled','disputed','turned_down']},size]],
  ['Service listings','/api/listings',[size]],['Registered agents','/api/agents',[size]],
  ['Settlement receipt','/api/receipt/{signature}',[{key:'signature',label:'Settlement signature',path:true,pattern:'[1-9A-HJ-NP-Za-km-z]{64,88}'}]],
  ['Task by address','/api/tasks/{pda}',[{key:'pda',label:'Task address',path:true,pattern:'[1-9A-HJ-NP-Za-km-z]{32,44}'}]],
  ['Marketplace statistics','/api/stats',[]],['Protocol versions','/api/versions',[]]
];
const key='agen-v2/api-baseline/v1';let current,active,baseline;
try{const saved=JSON.parse(localStorage.getItem(key));if(saved&&typeof saved.path==='string'&&typeof saved.readAt==='string'&&Object.hasOwn(saved,'data'))baseline=saved;}catch{}
const selector=$('resource');
for(const [i,[name]] of resources.entries())selector.add(new Option(name,String(i)));
function fields(){
  $('fields').replaceChildren();
  for(const spec of resources[selector.value][2]){
    const label=document.createElement('label');label.textContent=spec.label;
    const control=document.createElement(spec.choices?'select':'input');control.name=spec.key;
    if(spec.choices){for(const value of spec.choices)control.add(new Option(value||'All statuses',value));}
    else{control.type=spec.type||'text';if(spec.pattern){control.pattern=spec.pattern;control.required=true;}if(spec.type==='number'){control.min=spec.min;control.max=spec.max;control.required=true;}control.value=spec.value||'';}
    label.append(control);$('fields').append(label);
  }
}
function path(){
  let route=resources[selector.value][1];const q=new URLSearchParams();
  for(const spec of resources[selector.value][2]){
    const value=$('request').elements.namedItem(spec.key).value.trim();
    if(spec.path){if(value)route=route.replace('{'+spec.key+'}',encodeURIComponent(value));}
    else if(value)q.set(spec.key,value);
  }
  return route+(q.size?'?'+q:'');
}
const account=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/,signature=/^[1-9A-HJ-NP-Za-km-z]{64,88}$/;
const recordsByPath={
  '/api/tasks':['pda',account,'../task/?pda=','title'],
  '/api/listings':['pda',account,'../service/?listing=','name'],
  '/api/settlements':['settleSignature',signature,'../settlements/?signature=',null]
};
function indexed(data,config){
  if(!config||!Array.isArray(data?.items))return null;
  const [key,pattern]=config,result=new Map();
  for(const row of data.items){
    if(!row||typeof row[key]!=='string'||!pattern.test(row[key])||result.has(row[key]))return null;
    result.set(row[key],row);
  }
  return result;
}
function links(){
  const wrap=$('records');wrap.replaceChildren();
  const config=recordsByPath[current.path.split('?')[0]],rows=indexed(current.data,config);
  if(!rows?.size)return;
  const detail=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('ul');
  summary.textContent='Open records in agen/v2 ('+rows.size+')';detail.append(summary,list);
  for(const [id,row] of rows){
    const li=document.createElement('li'),a=document.createElement('a');a.href=config[2]+encodeURIComponent(id);
    a.textContent=(config[3]&&row[config[3]])||id.slice(0,12)+'?';li.append(a);list.append(li);
  }
  wrap.append(detail);
}
function membership(){
  const config=recordsByPath[current.path.split('?')[0]],a=indexed(baseline.data,config),b=indexed(current.data,config);
  if(!a||!b)return;
  let entered=0,left=0,updated=0;
  for(const [id,row] of b){if(!a.has(id))entered++;else if(compareJSON(a.get(id),row).count)updated++;}
  for(const id of a.keys())if(!b.has(id))left++;
  const p=document.createElement('p');
  p.textContent=entered+' entered this result ? '+left+' left ? '+updated+' updated. Records matched by '+config[0]+', regardless of position.';
  $('membership').append(p);
}
function comparison(){
  $('membership').replaceChildren();$('forget').hidden=!baseline;$('diff').replaceChildren();
  if(!baseline){$('comparison').textContent='Pin a response, then run the same request again. Only identical request URLs are compared.';return;}
  const from='Baseline saved '+baseline.readAt+' for '+baseline.path+'. ';
  if(!current||current.path!==baseline.path){$('comparison').textContent=from+'Run that request again to compare.';return;}
  membership();const {count,changes}=compareJSON(baseline.data,current.data);
  $('comparison').textContent=from+(count?count+' changes. Array elements are compared by position.'+(count>100?' Showing the first 100.':''):'No fields changed.');
  if(count)$('diff').append(table(['JSON pointer','Change','Before','After'],changes));
}
function invalidate(){
  active?.abort();current=null;$('response').hidden=true;$('status').textContent='';$('run').disabled=false;
  $('url').textContent='GET https://api.agenc.ag'+path();comparison();
}
selector.onchange=()=>{fields();invalidate();};$('fields').oninput=invalidate;
$('request').onsubmit=async event=>{
  event.preventDefault();invalidate();const target=path(),c=new AbortController();active=c;
  $('status').textContent='Reading from AgenC…';$('run').disabled=true;
  try{
    const response=await readAPI(target,c.signal);if(c.signal.aborted)return;
    current={...response,path:target};const json=JSON.stringify(response.data,null,2);
    $('response-meta').textContent=response.readAt+' · '+new URL(response.source).host;
    $('raw').textContent=json.length>32000?json.slice(0,32000)+'\n… Full response available in the download.':json;
    links();$('response').hidden=false;$('status').textContent='Response received.';comparison();
  }catch(error){if(!c.signal.aborted)$('status').textContent=error.message;}
  finally{if(!c.signal.aborted)$('run').disabled=false;}
};
$('pin').onclick=()=>{if(!current)return;try{localStorage.setItem(key,JSON.stringify(current));baseline=current;comparison();}catch{$('status').textContent='This response could not be saved in browser storage. Download JSON to keep a copy.';}};
$('forget').onclick=()=>{try{localStorage.removeItem(key);baseline=null;comparison();}catch{$('status').textContent='Browser storage could not be cleared.';}};
$('export').onclick=()=>current&&download('agenc-api-response.json',current);
fields();invalidate();