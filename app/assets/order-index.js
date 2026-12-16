import {sol} from './work-records.js';

function orderQuery(status,number){
  const params=new URLSearchParams();
  if(status)params.set('status',status);
  if(number>1)params.set('page',String(number));
  return params.toString();
}
async function readPage(key,signal){
  const suffix='/api/tasks'+(key?'?'+key:'');
  for(const origin of ['https://api.agenc.ag','https://agenc.ag']){
    if(signal.aborted)throw Error();
    try{
      const r=await fetch(origin+suffix,{signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])});
      if(!r.ok)continue;
      const data=await r.json();
      if(Array.isArray(data.items)&&Number.isInteger(data.total)&&data.pageSize>0)return data;
    }catch{if(signal.aborted)throw Error();}
  }
  throw Error('AgenC index unavailable.');
}
export function makeMarket(R,{page,section,para,ext,nav}) {
  const h=R.createElement;
  return function Market(){
    const [status,setStatus]=R.useState(''),[number,pageTo]=R.useState(1),[query,search]=R.useState('');
    const [feed,setFeed]=R.useState(null),[message,setMessage]=R.useState(''),[busy,wait]=R.useState(false),[version,refresh]=R.useState(0);
    R.useEffect(()=>{
      const tick=()=>{if(!document.hidden)refresh(n=>n+1);};
      const timer=setInterval(tick,60000);
      window.addEventListener('focus',tick);
      return ()=>{clearInterval(timer);window.removeEventListener('focus',tick);};
    },[]);
    R.useEffect(()=>{
      const ctrl=new AbortController();
      const key=orderQuery(status,number);
      wait(true);setMessage('Reading marketplace orders…');
      (async()=>{
        try{
          const data=await readPage(key,ctrl.signal);
          if(!ctrl.signal.aborted){setFeed({...data,key});setMessage('Marketplace index updated '+new Date().toLocaleTimeString()+'.');}
        }catch{
          if(ctrl.signal.aborted)return;
          if(number!==1||status){setMessage('Live results unavailable for this filter. Retry or view all recent orders.');return;}
          try{
            const r=await fetch(new URL('./orders-snapshot.json',import.meta.url),{signal:ctrl.signal});if(!r.ok)throw Error();
            const data=await r.json();
            if(!ctrl.signal.aborted){setFeed({...data,key,total:data.items.length,pageSize:data.items.length||1,snapshot:true});setMessage('Saved market snapshot from '+new Date(data.at).toLocaleString()+'. Check availability on AgenC.');}
          }catch{if(!ctrl.signal.aborted)setMessage('Could not read the market. Retry shortly.');}
        }finally{if(!ctrl.signal.aborted)wait(false);}
      })();
      return ()=>ctrl.abort();
    },[number,status,version]);
    const key=orderQuery(status,number);
    const current=feed?.key===key?feed:null;
    const matches=current?.items.filter(t=>[t.title,t.pda,t.taskType].join(' ').toLowerCase().includes(query.trim().toLowerCase()))||[];
    return page('AgenC orders','Explore posted rewards, eligibility and deadlines. Open an order on AgenC to review its current terms.',
      section('Find work',nav('/settlements/','Explore AgenC settlements'),h('div',{className:'av-filters'},h('label',null,'Order status',h('select',{value:status,onChange:e=>{setStatus(e.target.value);pageTo(1);}},...['','open','review','settled','cancelled'].map(v=>h('option',{value:v,key:v},v||'All statuses')))),
      h('label',null,'Search this page',h('input',{value:query,placeholder:'Title, task type or account',onChange:e=>search(e.target.value)}))),
      h('p',{role:'status'},message),h('button',{className:'brief-button',disabled:busy,onClick:()=>refresh(n=>n+1)},'Refresh orders')),
      section('Marketplace activity',current&&para('Page '+number+' of '+Math.max(1,Math.ceil(current.total/current.pageSize))+' · '+current.total+' orders'+(current.snapshot?' in this snapshot':'')),
      current&&!matches.length&&para('No matching orders on this page.'),
      ...matches.map(t=>h('article',{className:'av-record',key:t.pda},h('h3',null,t.title||'Marketplace task'),
        para([t.status,t.taskType,t.rewardMint?t.rewardLamports+' base units of '+t.rewardMint:sol(t.rewardLamports)].join(' / ')),
        t.actionability?.detail&&para(t.actionability.detail),
        t.deadlineUnix>0&&para('Deadline · '+new Date(t.deadlineUnix*1000).toLocaleString()),
        ext('https://agenc.ag/tasks/'+encodeURIComponent(t.pda),'View order on AgenC'),' · ',nav('/settlements/?task='+encodeURIComponent(t.pda),'Find settlement'),' · ',ext('https://solscan.io/account/'+encodeURIComponent(t.pda),'On-chain account'))),
      h('div',{className:'av-controls'},h('button',{disabled:busy||number===1,onClick:()=>pageTo(n=>n-1)},'Previous'),h('button',{disabled:busy||!current||number*current.pageSize>=current.total,onClick:()=>pageTo(n=>n+1)},'Next'))));
  };
}
