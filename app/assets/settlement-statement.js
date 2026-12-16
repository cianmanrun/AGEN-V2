const usdc='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const key=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const signature=/^[1-9A-HJ-NP-Za-km-z]{64,88}$/;

function asset(currency){
  if(currency.kind==='sol')return {id:'SOL',label:'SOL',decimals:9};
  if(!key.test(currency.mint))throw Error('Missing settlement token mint.');
  if(currency.mint===usdc)return {id:usdc,label:'USDC',decimals:6};
  const d=currency.decimals;
  return {id:currency.mint,label:currency.mint.slice(0,6)+'…'+currency.mint.slice(-5),decimals:Number.isInteger(d)&&d>=0&&d<=255?d:null};
}
export function money(raw,currency){
  const {label,decimals}=asset(currency);
  if(decimals===null)return String(raw)+' base units · '+label;
  const n=BigInt(raw),units=n<0n?-n:n,scale=10n**BigInt(decimals);
  const fraction=(units%scale).toString().padStart(decimals,'0').replace(/0+$/,'');
  return (n<0n?'-':'')+(units/scale).toString()+(fraction?'.'+fraction:'')+' '+label;
}
function summarize(records){
  const groups=new Map();
  for(const r of records){
    const a=asset(r.currency);
    let g=groups.get(a.id);
    if(!g){g={currency:{...r.currency},gross:0n,paid:0n,roles:new Map(),receipts:0,mismatches:0};groups.set(a.id,g);}
    if(asset(g.currency).decimals!==a.decimals)g.currency.decimals=null;
    const gross=BigInt(r.grossAmount);let paid=0n;
    for(const l of r.legs){const n=BigInt(l.amount);paid+=n;g.roles.set(l.role,(g.roles.get(l.role)||0n)+n);}
    g.receipts++;g.gross+=gross;g.paid+=paid;if(paid!==gross)g.mismatches++;
  }
  return [...groups.values()];
}
function exportRows(records){
  const header=['signature','task','slot','kind','role','account','asset','decimals','amount_base_units','source'];
  const rows=[header];
  for(const r of records){
    const a=asset(r.currency),source='https://agenc.ag/receipt/'+r.signature;
    for(const l of r.legs)rows.push([r.signature,r.taskPda,r.slot,'payout',l.role,l.address,a.id,a.decimals,l.amount,source]);
    if(/^\d+$/.test(String(r.txFeeLamports??'')))rows.push([r.signature,r.taskPda,r.slot,'network_fee','fee payer',r.feePayer,'SOL',9,r.txFeeLamports,source]);
  }
  const cell=value=>{let s=String(value??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
  const url=URL.createObjectURL(new Blob([rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.download='agenc-settlement-statement.csv';a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}

export function makeStatement(R,{page,section,para,ext,receipt,api}){
  const h=R.createElement;
  const button=(name,fn,disabled=false)=>h('button',{type:'button',className:'desk-button',onClick:fn,disabled},name);
  return function Statement(){
    const first=new URLSearchParams(location.search).get('signature')||'';
    const [input,setInput]=R.useState(first),[busy,setBusy]=R.useState(false),[status,tell]=R.useState(''),[report,setReport]=R.useState(null);
    const active=R.useRef();
    R.useEffect(()=>()=>active.current?.abort(),[]);
    function edit(v){active.current?.abort();setInput(v);setReport(null);tell('');setBusy(false);}
    function start(){active.current?.abort();const c=new AbortController();active.current=c;setBusy(true);tell('');setReport(null);return c;}
    async function recent(){
      const c=start();
      try{
        const data=await api('settlements?limit=3',c.signal);
        if(!Array.isArray(data.items))throw Error('The recent settlement index is unavailable.');
        const list=[...new Set(data.items.map(x=>x.settleSignature).filter(v=>typeof v==='string'&&signature.test(v)))];
        if(!list.length)throw Error('No indexed signatures in the latest three settlements.');
        if(!c.signal.aborted){setInput(list.join('\n'));tell(list.length+' recent signatures loaded.');}
      }catch(e){if(!c.signal.aborted)tell(e.message);}
      finally{if(!c.signal.aborted)setBusy(false);}
    }
    async function build(event){
      event.preventDefault();const c=start();
      try{
        const entries=input.trim().split(/\s+/).filter(Boolean),ids=[...new Set(entries)];
        if(!ids.length||ids.some(v=>!signature.test(v)))throw Error('Enter complete Solana transaction signatures, separated by whitespace.');
        let cursor=0,done=0;const results=new Array(ids.length);
        async function worker(){
          while(cursor<ids.length&&!c.signal.aborted){
            const i=cursor++;
            try{const r=await receipt(ids[i],c.signal);asset(r.currency);results[i]={r};}
            catch(e){results[i]={sig:ids[i],error:e.message};}
            if(!c.signal.aborted)tell('Reading receipts · '+(++done)+' / '+ids.length);
          }
        }
        await Promise.all(Array.from({length:Math.min(ids.length,3)},worker));
        if(c.signal.aborted)return;
        const records=results.filter(x=>x.r).map(x=>x.r),errors=results.filter(x=>x.error);
        const fees=records.filter(r=>/^\d+$/.test(String(r.txFeeLamports??'')));
        setReport({records,errors,groups:summarize(records),feeCount:fees.length,feeTotal:fees.reduce((sum,r)=>sum+BigInt(r.txFeeLamports),0n)});
        tell(records.length+' of '+ids.length+' unique receipts loaded.'+(entries.length>ids.length?' Duplicate signatures counted once.':''));
      }catch(e){if(!c.signal.aborted)tell(e.message);}
      finally{if(!c.signal.aborted)setBusy(false);}
    }
    return page('Settlement statement','Reconcile AgenC payouts across transactions and download the recipient-level entries.',
      section('Choose receipts',h('form',{onSubmit:build},h('label',null,'Settlement signatures',h('textarea',{rows:3,value:input,spellCheck:false,placeholder:'Paste a settlement signature on each line',onChange:e=>edit(e.target.value)})),
        h('div',{className:'desk-actions'},h('button',{className:'brief-button',disabled:busy||!input.trim()},'Build statement'),button('Use latest three',recent,busy))),
        h('p',{role:'status'},status),h('a',{href:location.pathname},'Browse settlement receipts')),
      report&&section('Payout totals',
        ...report.errors.map(x=>h('p',{key:x.sig},'Excluded '+x.sig.slice(0,10)+'… · '+x.error)),
        ...report.groups.map(g=>h('article',{className:'av-record',key:asset(g.currency).id},h('h3',null,money(g.gross,g.currency)+' gross'),
          h('dl',{className:'desk-facts'},...Array.from(g.roles,([role,n])=>h('div',{key:role},h('dt',null,role),h('dd',null,money(n,g.currency))))),
          para(g.mismatches?g.mismatches+' receipts have payout legs that differ from their gross.':'All '+g.receipts+' '+(g.receipts===1?'receipt balances':'receipts balance')+' to the gross amount.'),
          g.currency.kind!=='sol'&&ext('https://solscan.io/token/'+g.currency.mint,'Inspect settlement mint'))),
        report.records.length>0&&h(R.Fragment,null,para(report.feeCount?'Network fees · '+money(report.feeTotal,{kind:'sol'})+' reported across '+report.feeCount+' of '+report.records.length+' receipts.':'Network fees were not reported for these receipts.'),button('Download statement CSV',()=>exportRows(report.records)))),
      report?.records.length>0&&section('Source receipts',...report.records.map(r=>h('article',{className:'av-record',key:r.signature},
        h('h3',null,money(r.grossAmount,r.currency)),h('div',{className:'desk-links'},h('a',{href:'?'+new URLSearchParams({signature:r.signature,task:r.taskPda})},'Receipt '+r.signature.slice(0,9)+'…'),ext('https://solscan.io/tx/'+r.signature,'View transaction'))))));
  };
}
