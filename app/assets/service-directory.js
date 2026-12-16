import {makeServiceResearch,researchUrl} from './service-research.js';
import {sol} from './work-records.js';
import {validTask as address} from './task-desk.js?v=follow2';

const detail=id=>'/service/?listing='+encodeURIComponent(id);
const state=value=>['Active','Paused','Retired'][value]??'Unknown';
function price(raw,mint){
  if(!/^\d+$/.test(String(raw??'')))return 'Not reported';
  return mint?raw+' base units · '+mint:sol(raw);
}
async function read(path,signal){
  const url='https://api.agenc.ag/api/'+path;
  for(let attempt=0;attempt<2;attempt++){
    let response;
    try{response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(10000)]),cache:'no-store'});}
    catch(error){if(signal.aborted||attempt)throw error;}
    if(response?.ok)return response.json();
    if(response&&(response.status<500||attempt))throw Error(response.status===404?'No record was found for that address.':'AgenC returned HTTP '+response.status+'.');
    await new Promise(resolve=>setTimeout(resolve,350));
    signal.throwIfAborted();
  }
}
async function catalog(provider,hireable,signal){
  const found=new Map();
  const params=new URLSearchParams({pageSize:'50'});
  if(provider)params.set('providerAgent',provider);
  if(hireable)params.set('hireable','1');
  let pages=1;
  for(let i=1;i<=pages;i++){
    params.set('page',String(i));
    const data=await read('listings?'+params,signal);
    if(!Array.isArray(data.items)||!Number.isSafeInteger(data.total)||!Number.isSafeInteger(data.pageSize)||data.pageSize<1||data.page!==i)throw Error('Incomplete service index response.');
    if(i===1)pages=Math.ceil(data.total/data.pageSize);
    for(const item of data.items)if(address(item.pda)&&(!provider||item.providerAgent===provider))found.set(item.pda,item);
  }
  return Array.from(found.values());
}
function useRead(R,key,load){
  const [record,set]=R.useState(null),[version,reload]=R.useState(0);
  R.useEffect(()=>{
    if(!key)return;
    const ctrl=new AbortController();
    set({key});
    load(ctrl.signal).then(value=>{if(!ctrl.signal.aborted)set({key,value});})
      .catch(err=>{if(!ctrl.signal.aborted)set({key,error:err.message});});
    return ()=>ctrl.abort();
  },[key,version]);
  return [record?.key===key?record:null,()=>reload(n=>n+1)];
}
export function makeServices(R,{page,section,para,nav,ext}){
  const h=R.createElement;
  const btn=(text,click,disabled=false)=>h('button',{className:'desk-button',type:'button',onClick:click,disabled},text);
  const fact=(name,value)=>h('div',{key:name},h('dt',null,name),h('dd',null,value??'Not reported'));
  const pending=(record,retry)=>h('div',{role:'status'},para(record?.error||'Reading the AgenC index…'),record?.error&&btn('Retry',retry));
  const account=id=>ext('https://solscan.io/account/'+id,id);
  const {Compare,Provider}=makeServiceResearch(R,{page,section,para,nav,ext,catalog,read,useRead,address,price,pending,btn,fact});
  function Services(){
    const params=new URLSearchParams(location.search);
    if(params.get('view')==='compare')return h(Compare);
    if(params.get('view')==='provider')return h(Provider,{key:params.get('agent')});
    return h(Directory);
  }
  function Directory(){
    const params=new URLSearchParams(location.search);
    const provider=params.get('provider')||'';
    const initialPage=Number(params.get('page'));
    const [hireable,restrict]=R.useState(params.has('hireable')?params.get('hireable')==='1':!provider);
    const [query,search]=R.useState(params.get('q')||'');
    const [sort,order]=R.useState(['hires','name'].includes(params.get('sort'))?params.get('sort'):'index');
    const [num,pageTo]=R.useState(Number.isSafeInteger(initialPage)&&initialPage>0?initialPage-1:0);
    const key=(!provider||address(provider))?JSON.stringify([provider,hireable]):'';
    const [record,reload]=useRead(R,key,s=>catalog(provider,hireable,s));
    const all=record?.value||[];
    const matches=all.filter(r=>[r.name,r.pda,r.providerAgent,r.authority].some(v=>String(v??'').toLowerCase().includes(query.trim().toLowerCase())));
    if(sort==='name')matches.sort((a,b)=>(a.name||'').localeCompare(b.name||'')||a.pda.localeCompare(b.pda));
    if(sort==='hires')matches.sort((a,b)=>{
      const count=v=>/^\d+$/.test(String(v??''))?BigInt(v):-1n;
      const first=count(a.totalHires),second=count(b.totalHires);
      return second>first?1:second<first?-1:a.pda.localeCompare(b.pda);
    });
    const limit=10,pages=Math.max(1,Math.ceil(matches.length/limit)),current=Math.min(num,pages-1);
    R.useEffect(()=>{
      const url=new URL(location.href);
      const update=(key,value)=>value?url.searchParams.set(key,value):url.searchParams.delete(key);
      update('hireable',hireable===!provider?'':hireable?'1':'0');
      update('q',query);update('sort',sort==='index'?'':sort);
      const pageNumber=record?.value?current:num;
      update('page',pageNumber?String(pageNumber+1):'');
      if(location.href!==url.href)window.history.replaceState(window.history.state,'',url.href);
    },[hireable,query,sort,num,current,provider,record]);
    return page('Service directory','Find a standing service on AgenC, inspect its terms and follow the work behind it.',
      section('Find a service',
        provider&&h('p',null,'Provider · ',address(provider)?account(provider):'Invalid provider address',' · ',h('a',{href:location.pathname},'Clear provider')),
        h('div',{className:'desk-search'},h('label',null,'Search services',h('input',{type:'search',value:query,placeholder:'Service name, listing or provider address',onChange:e=>{search(e.target.value);pageTo(0);}})),
        h('label',null,'Sort services',h('select',{value:sort,onChange:e=>{order(e.target.value);pageTo(0);}},h('option',{value:'index'},'Index order'),h('option',{value:'hires'},'Most hires'),h('option',{value:'name'},'Name A–Z')))),
        h('label',{className:'desk-check'},h('input',{type:'checkbox',checked:hireable,onChange:e=>{restrict(e.target.checked);pageTo(0);}}),'Currently hireable on AgenC'),
        h('div',{className:'desk-links'},h('a',{href:researchUrl('compare')},'Compare services'),nav('/service/','Look up a listing'),nav('/orders/','Explore posted tasks'))),
      section('Listings',!key?para('Enter a valid Solana provider address.'):!record?.value?pending(record,reload):h(R.Fragment,null,
        h('div',{className:'desk-actions'},h('span',{role:'status'},matches.length+' matching services'),btn('Refresh listings',reload)),
        ...matches.slice(current*limit,(current+1)*limit).map(r=>h('article',{className:'av-record',key:r.pda},h('h3',null,nav(detail(r.pda),r.name||'Service listing')),para(price(r.priceLamports,r.priceMint)+' · '+state(r.state)+' · '+(r.totalHires??'Unknown')+' total hires'),h('a',{href:researchUrl('compare',{left:r.pda})},'Compare this service'))),
        !matches.length&&para('No listings match the current filters.'),
        pages>1&&h('div',{className:'desk-actions'},btn('Previous',()=>pageTo(current-1),current===0),para('Page '+(current+1)+' of '+pages),btn('Next',()=>pageTo(current+1),current===pages-1)))));
  }
  function Hires({id}){
    const [record,reload]=useRead(R,id,async s=>{
      const data=await read('explorer/listings/'+id+'/hires',s);
      if(data.success!==true||!Array.isArray(data.items))throw Error('Hire records are unavailable.');
      return data.items.filter(x=>x.listing===id&&address(x.taskPda)&&address(x.hireRecordPda));
    });
    const [n,more]=R.useState(8);
    return section('Indexed hires',para('Each record links this service to a task. Open the task or look up its settlement to check the outcome.'),
      !record?.value?pending(record,reload):h(R.Fragment,null,para(record.value.length+' indexed hire records'),
      ...record.value.slice(0,n).map(x=>h('article',{className:'av-record',key:x.hireRecordPda},h('h3',null,nav('/task/?pda='+x.taskPda,'Task '+x.taskPda.slice(0,8)+'…')),address(x.buyer)&&h('p',null,'Buyer · ',account(x.buyer)),h('div',{className:'desk-links'},nav('/settlements/?task='+x.taskPda,'Find settlement'),ext('https://solscan.io/account/'+x.hireRecordPda,'Hire record')))),
      !record.value.length&&para('The public index returned no hire records for this service.'),n<record.value.length&&btn('Show more hires',()=>more(x=>x+8))));
  }
  function Service(){
    const id=new URLSearchParams(location.search).get('listing')||'';
    const [record,reload]=useRead(R,address(id)?id:'',async s=>{
      const data=await read('explorer/listings/'+id,s);
      if(data.listing?.pda!==id||!data.listing.decoded)throw Error('The listing response did not match the requested account.');
      return data.listing.decoded;
    });
    const d=record?.value;
    return page('Service brief',d?.name||'Look up a public AgenC listing by its account address.',
      !address(id)?section('Listing lookup',id&&para('Enter a valid Solana listing address.'),h('form',{method:'get',action:location.pathname},h('label',null,'Listing account',h('input',{name:'listing',defaultValue:id,pattern:'[1-9A-HJ-NP-Za-km-z]{32,44}',required:true})),h('button',{className:'brief-button'},'Open listing'))):
      section('Service terms',!d?pending(record,reload):h(R.Fragment,null,
        h('dl',{className:'desk-facts'},fact('Listed price',price(d.price,d.priceMint)),fact('Listing state',state(d.state)),fact('Category',d.category||null),fact('Open jobs',d.openJobs),fact('Total hires',d.totalHires),fact('Version',d.version)),
        Array.isArray(d.tags)&&d.tags.length>0&&para('Tags · '+d.tags.join(', ')),
        address(d.provider)&&h('p',null,'Registered provider · ',account(d.provider)),
        address(d.authority)&&h('p',null,'Authority wallet · ',account(d.authority)),
        h('div',{className:'desk-links'},ext('https://agenc.ag/listings/'+id,'Open listing on AgenC'),h('a',{href:researchUrl('compare',{left:id})},'Compare this service'),address(d.provider)&&h('a',{href:researchUrl('provider',{agent:d.provider})},'Provider record'),address(d.provider)&&nav('/services/?provider='+d.provider,'More from this provider'),ext('https://solscan.io/account/'+id,'Listing account')))),
      d&&h(Hires,{key:id,id}),nav('/services/','Browse service directory'));
  }
  return {Services,Service};
}
