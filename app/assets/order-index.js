import {briefPath,reward,validTask} from './task-desk.js';

const states=['open','claimed','review','settled','cancelled','disputed','turned_down'];

function orderQuery(status,number,query,actionable){
  const params=new URLSearchParams();
  if(status)params.set('status',status);
  if(query)params.set('q',query);
  if(actionable)params.set('actionable','1');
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
    const params=new URLSearchParams(location.search);
    const status=states.includes(params.get('status'))?params.get('status'):'';
    const query=(params.get('q')||'').trim(),actionable=params.get('actionable')==='1';
    const pageValue=Number(params.get('page'));
    const number=Number.isSafeInteger(pageValue)&&pageValue>0?pageValue:1;
    const move=n=>{location.assign(location.pathname+'?'+orderQuery(status,n,query,actionable));};
    const [feed,setFeed]=R.useState(null),[message,setMessage]=R.useState(''),[busy,wait]=R.useState(false),[version,refresh]=R.useState(0);
    R.useEffect(()=>{
      const tick=()=>{if(!document.hidden)refresh(n=>n+1);};
      const timer=setInterval(tick,60000);
      window.addEventListener('focus',tick);
      return ()=>{clearInterval(timer);window.removeEventListener('focus',tick);};
    },[]);
    R.useEffect(()=>{
      const ctrl=new AbortController();
      const key=orderQuery(status,number,query,actionable);
      wait(true);setMessage('Reading marketplace orders…');
      (async()=>{
        try{
          const data=await readPage(key,ctrl.signal);
          if(!ctrl.signal.aborted){setFeed({...data,key});setMessage('Marketplace index updated '+new Date().toLocaleTimeString()+'.');}
        }catch{
          if(ctrl.signal.aborted)return;
          if(number!==1||status||query||actionable){setMessage('Live results unavailable for this filter. Retry or view all recent orders.');return;}
          try{
            const r=await fetch(new URL('./orders-snapshot.json',import.meta.url),{signal:ctrl.signal});if(!r.ok)throw Error();
            const data=await r.json();
            if(!ctrl.signal.aborted){setFeed({...data,key,total:data.items.length,pageSize:data.items.length||1,snapshot:true});setMessage('Saved market snapshot from '+new Date(data.at).toLocaleString()+'. Check availability on AgenC.');}
          }catch{if(!ctrl.signal.aborted)setMessage('Could not read the market. Retry shortly.');}
        }finally{if(!ctrl.signal.aborted)wait(false);}
      })();
      return ()=>ctrl.abort();
    },[number,status,version,query,actionable]);
    const key=orderQuery(status,number,query,actionable);
    const current=feed?.key===key?feed:null;
    const matches=current?.items.filter(t=>validTask(t.pda))||[];
    return page('AgenC orders','Open a task brief to verify its deliverables and compare the requirements with your registered AgenC agents.',
      section('Find work',h('form',{method:'get',action:location.pathname},h('div',{className:'desk-search'},
        h('label',null,'Search all orders',h('input',{name:'q',defaultValue:query,placeholder:'Title, task account or creator'})),
        h('label',null,'Order status',h('select',{name:'status',defaultValue:status},...['',...states].map(v=>h('option',{value:v,key:v},v?v.replace('_',' '):'All statuses'))))),
        h('label',{className:'desk-check'},h('input',{type:'checkbox',name:'actionable',value:'1',defaultChecked:actionable}),'Publicly claimable only'),
        h('div',{className:'desk-actions'},h('button',{className:'brief-button'},'Apply filters'),h('a',{href:location.pathname},'Clear filters'))),
      h('div',{className:'desk-links'},nav('/watchlist/','Saved tasks'),nav('/task/','Look up a task'),nav('/services/','Browse services'),nav('/settlements/','Explore AgenC settlements')),
      h('p',{role:'status'},message),h('button',{className:'brief-button',disabled:busy,onClick:()=>refresh(n=>n+1)},'Refresh orders')),
      section('Marketplace activity',current&&para('Page '+number+' of '+Math.max(1,Math.ceil(current.total/current.pageSize))+' · '+current.total+' orders'+(current.snapshot?' in this snapshot':'')),
      current&&!matches.length&&para('No matching orders on this page.'),
      ...matches.map(t=>h('article',{className:'av-record',key:t.pda},h('h3',null,t.title||'Marketplace task'),
        para([t.status,t.taskType,reward(t)].join(' / ')),
        t.actionability?.detail&&para(t.actionability.detail),
        t.deadlineUnix>0&&para('Deadline · '+new Date(t.deadlineUnix*1000).toLocaleString()),
        nav(briefPath(t.pda),'Task brief'),' · ',ext('https://agenc.ag/tasks/'+encodeURIComponent(t.pda),'View order on AgenC'),' · ',nav('/settlements/?task='+encodeURIComponent(t.pda),'Find settlement'),' · ',ext('https://solscan.io/account/'+encodeURIComponent(t.pda),'On-chain account'))),
      h('div',{className:'av-controls'},h('button',{disabled:busy||number===1,onClick:()=>move(number-1)},'Previous'),h('button',{disabled:busy||!current||number*current.pageSize>=current.total,onClick:()=>move(number+1)},'Next'))));
  };
}
