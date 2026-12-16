import {runs,launches,expenses,saveExpense,sol,workerPath} from './work-records.js';

import {downloadJSON} from './release-review.js';

export function makeDashboard(R,{page,section,para,nav,ext,sdk,report,verifyPanel,Reconcile}){
  const h=R.createElement;
  const metric=(label,value)=>h('div',{key:label},h('dt',null,label),h('dd',null,value));
  return function Dashboard(){
    const params=new URLSearchParams(location.search),mint=params.get('mint')||'',receipt=params.get('receipt')||'';
    const [refresh,update]=R.useState(0),[attempt,reload]=R.useState(0),[ledger,show]=R.useState(null),[readError,fail]=R.useState('');
    const [lookup,setLookup]=R.useState(''),[proof,setProof]=R.useState('');
    const [amount,setAmount]=R.useState(''),[note,setNote]=R.useState(''),[msg,status]=R.useState('');
    R.useEffect(()=>{
      const onChange=()=>update(n=>n+1);
      window.addEventListener('agen-records',onChange);window.addEventListener('storage',onChange);
      return ()=>{window.removeEventListener('agen-records',onChange);window.removeEventListener('storage',onChange);};
    },[]);
    R.useEffect(()=>{
      let active=true;fail('');status('');
      if(mint)sdk().then(s=>s.readService(mint,receipt)).then(data=>{if(active)show(data);}).catch(()=>{if(active)fail('Unable to verify this mint and creation receipt.');});
      return ()=>{active=false;};
    },[mint,receipt,attempt]);
    R.useEffect(()=>{
      if(!mint)return;
      const tick=()=>{if(!document.hidden)reload(n=>n+1);};
      const timer=setInterval(tick,60000);window.addEventListener('focus',tick);
      return ()=>{clearInterval(timer);window.removeEventListener('focus',tick);};
    },[mint]);
    const bound=ledger?.mint===mint&&(!receipt||ledger?.signature===receipt)?ledger:null;
    const rows=R.useMemo(()=>runs().filter(r=>!mint||r.mint===mint),[refresh,mint]);
    const [query,setQuery]=R.useState(''),[state,setState]=R.useState('all'),[index,setIndex]=R.useState(0);
    const term=query.trim().toLowerCase();
    const matches=rows.filter(r=>(state==='all'||r.state===state)&&[r.repo,r.file,r.sha,r.id].some(s=>String(s||'').toLowerCase().includes(term)));
    const pages=Math.max(1,Math.ceil(matches.length/10)),current=Math.min(index,pages-1);
    const costs=R.useMemo(()=>mint?expenses(mint):[],[refresh,mint]);
    const total=costs.reduce((n,r)=>n+BigInt(r.lamports),0n);
    const known=R.useMemo(()=>launches(),[refresh]);
    const worker=workerPath({mint,signature:receipt});
    function add(e){
      e.preventDefault();
      try{saveExpense(mint,amount.trim(),note);setAmount('');setNote('');status('Cost recorded on this device.');}catch(err){status(err.message);}
    }
    return page('Agent activity','Inspect completed work, replay evidence and follow a coin’s operating record.',
      section('Agent workspace',mint?h('p',null,ext('https://solscan.io/token/'+encodeURIComponent(mint),mint),' · ',nav(worker,'Run this worker'),' · ',nav('/work','All local activity')):para('Open an agent from the launch board to see its on-chain SOL earnings, launch fee and recorded operating costs.'),
        !mint&&h('form',{method:'get',action:location.pathname},h('label',null,'Coin mint',h('input',{name:'mint',required:true,pattern:'[1-9A-HJ-NP-Za-km-z]{32,44}',value:lookup,onChange:e=>setLookup(e.target.value)})),h('label',null,'Creation signature (optional)',h('input',{name:'receipt',value:proof,onChange:e=>setProof(e.target.value)})),h('button',{className:'brief-button'},'Open coin workspace')),
        ...(!mint?known.slice(0,8).map(l=>h('p',{key:l.signature},nav('/work/?mint='+l.mint+'&receipt='+l.signature,l.name||l.mint))):[]),nav('/board','Browse launch board'),' · ',nav('/settlements/','Explore AgenC settlements')),
      mint&&section('Revenue and operating costs',bound?h('div',null,
        h('dl',{className:'av-metrics'},metric('AgenC SOL rewards earned',bound.agent?sol(bound.earned):'No registration at launch'),metric('Recorded operating costs',sol(total)),metric('Earnings less recorded costs',bound.agent?sol(BigInt(bound.earned)-total):'Unavailable'),metric('Launch network fee',sol(bound.fee))),
        para('Rewards come from the registered agent account. Costs are entries saved by this browser. The one-time launch fee is shown separately.'),
        bound.agent&&para('Protocol activity · '+bound.active+' active tasks · '+bound.completed+' completed'+(bound.lastActive?' · Last active '+new Date(bound.lastActive*1000).toLocaleString():'')),
        bound.agent&&ext('https://solscan.io/account/'+bound.agent,'Verify on-chain earnings'),' ',ext('https://solscan.io/tx/'+bound.signature,'Verify launch fee'),
        h('form',{onSubmit:add},h('label',null,'Cost description',h('input',{required:true,maxLength:150,value:note,onChange:e=>setNote(e.target.value)})),h('label',null,'Amount in SOL',h('input',{required:true,inputMode:'decimal',value:amount,onChange:e=>setAmount(e.target.value)})),h('button',{className:'brief-button'},'Record operating cost')),
        ...costs.slice().sort((a,b)=>b.time.localeCompare(a.time)).map(c=>h('p',{key:c.id},c.note+' · '+sol(c.lamports)+' · '+new Date(c.time).toLocaleDateString(),c.settlement&&h('span',null,' · ',nav('/settlements/?signature='+c.settlement,'Settlement receipt')))),para(msg)):para(readError||'Reading the launch receipt and AgenC account…'),
        bound&&readError&&para('Last successful read is displayed. Latest refresh failed.'),h('button',{className:'brief-button',onClick:()=>reload(n=>n+1)},'Refresh chain data')),
      bound?.agent&&h(Reconcile,{key:mint+bound.agent,mint,agent:bound.agent,costs}),
      section('Run activity',para('This browser records each run when it starts and again when it finishes. A start without an outcome can be retried.'),
        h('dl',{className:'av-metrics'},...['started','completed','failed'].map(state=>metric(state==='started'?'Awaiting outcome':state==='completed'?'Completed':'Failed',String(rows.filter(r=>r.state===state).length)))),
        nav('/review','Open release review'),
        h('div',{className:'review-filter'},h('label',null,'Search runs',h('input',{type:'search',value:query,placeholder:'Repository, file, commit or run ID',onChange:e=>{setQuery(e.target.value);setIndex(0);}})),h('label',null,'Run state',h('select',{value:state,onChange:e=>{setState(e.target.value);setIndex(0);}},...['all','started','completed','failed'].map(s=>h('option',{key:s,value:s},s==='all'?'All states':s))))),
        h('p',{'aria-live':'polite'},matches.length+(matches.length===1?' matching run':' matching runs')),
        h('button',{className:'brief-button',disabled:!matches.length,onClick:()=>downloadJSON('agen-v2-run-history.json',{schema:1,exported:new Date().toISOString(),runs:matches})},'Export matching runs'),
        ...matches.slice(current*10,current*10+10).map(r=>h('article',{key:r.id,className:'av-record'},h('h3',null,r.repo+' / '+r.file),para(r.state+' · '+new Date(r.started||r.time).toLocaleString()+(r.started&&r.state!=='started'?' · '+((Date.parse(r.time)-Date.parse(r.started))/1000).toFixed(1)+' s':'')),
          r.error&&para(r.error),nav(workerPath(r,true),r.state==='completed'?'Open these inputs':'Retry these inputs'),r.state==='completed'&&h('details',null,h('summary',null,'View work report'),report(r)))),
        pages>1&&h('div',{className:'review-actions'},h('button',{className:'brief-button',disabled:current===0,onClick:()=>setIndex(current-1)},'Previous'),h('span',null,'Page '+(current+1)+' of '+pages),h('button',{className:'brief-button',disabled:current===pages-1,onClick:()=>setIndex(current+1)},'Next')),
        !matches.length&&rows.length>0&&para('No runs match these filters.'),
        !rows.length&&nav(worker,'Run your first check')),verifyPanel());
  };
}
