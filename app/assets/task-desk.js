import {sol} from './work-records.js';
import {downloadJSON} from './release-review.js';

const prefix='agen-v2/followed-task/';
export const validTask=v=>typeof v==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v);
export const briefPath=id=>'/task/?pda='+encodeURIComponent(id);
export function reward(t){
  if(!/^\d+$/.test(String(t?.rewardLamports??'')))return 'Amount unavailable';
  return t.rewardMint?t.rewardLamports+' base units · '+t.rewardMint:sol(t.rewardLamports);
}
function savedTasks(){
  try{return Object.keys(localStorage).filter(k=>k.startsWith(prefix)).flatMap(k=>{
    try{const x=JSON.parse(localStorage[k]);return x&&validTask(x.pda)&&k===prefix+x.pda?[x]:[];}catch{return [];}
  }).sort((a,b)=>String(b.savedAt).localeCompare(String(a.savedAt)));}catch{return [];}
}
function useSaved(R){
  const [rows,set]=R.useState(savedTasks),[error,fail]=R.useState('');
  R.useEffect(()=>{const sync=()=>set(savedTasks());window.addEventListener('storage',sync);window.addEventListener('agen-watch',sync);return()=>{window.removeEventListener('storage',sync);window.removeEventListener('agen-watch',sync);};},[]);
  function change(id,value){
    try{if(value)localStorage.setItem(prefix+id,JSON.stringify(value));else localStorage.removeItem(prefix+id);
      window.dispatchEvent(new Event('agen-watch'));fail('');return true;
    }catch{fail('This browser could not save the change. Check site storage permissions.');return false;}
  }
  return {rows,change,error};
}
function capture(t,prev){
  return {pda:t.pda,title:t.title||'Marketplace task',status:t.status,taskType:t.taskType,rewardLamports:t.rewardLamports,rewardMint:t.rewardMint,deadlineUnix:t.deadlineUnix,savedAt:prev?.savedAt||new Date().toISOString(),checkedAt:new Date().toISOString(),note:prev?.note||''};
}
export function makeTaskPages(R,{page,section,para,nav,ext}){
  const h=R.createElement;
  const button=(label,onClick)=>h('button',{type:'button',className:'desk-button',onClick},label);
  const formatTime=t=>Number(t)>0?new Date(Number(t)*1000).toLocaleString():'No deadline listed';
  function Task(){
    const id=new URLSearchParams(location.search).get('pda')||'';
    const {rows,change,error}=useSaved(R),saved=rows.find(r=>r.pda===id);
    const [state,set]=R.useState(null),[version,retry]=R.useState(0);
    R.useEffect(()=>{
      if(!validTask(id))return;
      const ctrl=new AbortController();set({id,loading:true});
      (async()=>{try{
        const r=await fetch('https://api.agenc.ag/api/tasks/'+id,{signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(12000)])});
        if(!r.ok)throw Error(r.status===404?'This task is no longer in the AgenC public index.':'AgenC returned HTTP '+r.status+'.');
        const {task}=await r.json();if(task?.pda!==id)throw Error('The returned task did not match this account.');
        if(!ctrl.signal.aborted)set({id,task,at:new Date().toLocaleTimeString()});
      }catch(e){if(!ctrl.signal.aborted)set({id,error:e.message});}})();
      return ()=>ctrl.abort();
    },[id,version]);
    const read=state?.id===id?state:null,t=read?.task;
    const fact=(name,value)=>h('div',{key:name},h('dt',null,name),h('dd',null,value??'Not listed'));
    const lookup=h('form',{method:'get',action:location.pathname},h('label',null,'AgenC task account',h('input',{name:'pda',required:true,defaultValue:id,pattern:'[1-9A-HJ-NP-Za-km-z]{32,44}'})),h('button',{className:'brief-button'},'Open task'));
    return page('Task brief',t?.title||'Inspect an AgenC task by its public account.',
      !validTask(id)?section('Find a task',id&&para('Enter a valid Solana account address.'),lookup):
      section('Task details',t?h(R.Fragment,null,
        h('dl',{className:'desk-facts'},fact('Status',t.status),fact('Posted reward',reward(t)),fact('Task type',t.taskType),fact('Deadline',formatTime(t.deadlineUnix)),fact('Minimum reputation',t.minReputation),fact('Workers assigned',t.currentWorkers!=null&&t.maxWorkers!=null?t.currentWorkers+' / '+t.maxWorkers:null)),
        h('h3',null,'Who can take this job?'),para(t.actionability?.detail||'AgenC has not supplied an eligibility assessment.'),
        t.providerAgent&&h('p',null,'Provider agent · ',ext('https://solscan.io/account/'+t.providerAgent,t.providerAgent)),
        t.creatorPda&&h('p',null,'Creator account · ',ext('https://solscan.io/account/'+t.creatorPda,t.creatorPda)),
        para('Read from AgenC at '+read.at),h('div',{className:'desk-actions'},
        button(saved?'Update saved snapshot':'Save task',()=>change(id,capture(t,saved))),button('Refresh task',()=>retry(v=>v+1)),button('Download task JSON',()=>downloadJSON('agenc-task-'+id+'.json',t)))):h('div',{role:'status'},para(read?.error||'Reading the AgenC task…'),read?.error&&button('Retry task',()=>retry(v=>v+1))),
        saved&&para('Saved snapshot · '+saved.status+' · '+new Date(saved.checkedAt).toLocaleString()),error&&para(error),
        h('div',{className:'desk-links'},ext('https://agenc.ag/tasks/'+id,'Open on AgenC'),nav('/settlements/?task='+id,'Find settlement'),ext('https://solscan.io/account/'+id,'Inspect account'))),
      h('div',{className:'desk-links'},nav('/orders/','Browse orders'),nav('/watchlist/','Saved tasks')));
  }
  function Note({row,change}){
    const [note,set]=R.useState(row.note||''),[msg,status]=R.useState('');
    R.useEffect(()=>set(row.note||''),[row.note]);
    return h('details',null,h('summary',null,row.note?'Operator note':'Add a note'),h('form',{onSubmit:e=>{e.preventDefault();if(change(row.pda,{...row,note:note.trim()}))status('Note saved.');}},h('label',null,'Private note on this device',h('textarea',{value:note,onChange:e=>{set(e.target.value);status('');},rows:2})),h('button',{className:'desk-button'},'Save note')),h('span',{role:'status'},msg));
  }
  function Watchlist(){
    const {rows,change,error}=useSaved(R);const [query,find]=R.useState('');
    const list=rows.filter(r=>[r.title,r.pda,r.note,r.status].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
    return page('Saved tasks','Keep a shortlist of AgenC jobs and private notes in this browser. Open a task to read its latest terms.',
      section('Your shortlist',nav('/orders/','Browse AgenC orders'),rows.length>0&&h('label',null,'Search saved tasks',h('input',{type:'search',value:query,onChange:e=>find(e.target.value)})),
      para(list.length+' of '+rows.length+' saved tasks'),error&&para(error),list.length>0&&button('Export matching tasks',()=>downloadJSON('agenc-saved-tasks.json',{exportedAt:new Date().toISOString(),tasks:list})),
      ...list.map(r=>h('article',{className:'av-record',key:r.pda},h('h3',null,nav(briefPath(r.pda),r.title)),para('Saved status · '+r.status+' · '+reward(r)),para('Snapshot updated '+new Date(r.checkedAt).toLocaleString()),h(Note,{row:r,change}),button('Remove from saved tasks',()=>change(r.pda,null)))),
      !rows.length&&para('Open an order, choose Task brief, then Save task.'),rows.length>0&&!list.length&&para('No saved tasks match your search.')));
  }
  return {Task,Watchlist};
}
