import {makeStatement,money} from './settlement-statement.js';
import {sol,saveExpense} from './work-records.js?v=settle1';
import {downloadJSON} from './release-review.js';

const signature=/^[1-9A-HJ-NP-Za-km-z]{64,88}$/;
const address=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const amount=v=>typeof v==='string'&&/^\d+$/.test(v);
const compact=v=>v.slice(0,7)+'…'+v.slice(-6);
const date=t=>t>0?new Date(t*1000).toLocaleString():'Time unavailable';
const receiptPath=(sig,task)=>'/settlements/?'+new URLSearchParams(task?{signature:sig,task}:{signature:sig});

async function api(path,signal){
  for(const host of ['api.agenc.ag','agenc.ag']){
    let r;
    try{r=await fetch('https://'+host+'/api/'+path,{signal:AbortSignal.any([signal,AbortSignal.timeout(10000)]),cache:'no-store'});}
    catch(e){if(signal.aborted)throw e;continue;}
    if(r.ok)return r.json();
    if(r.status===404)throw Error('No matching record was found in the AgenC index.');
    if(r.status<500&&r.status!==429)throw Error('AgenC returned HTTP '+r.status+'.');
  }
  throw Error('The AgenC index is unavailable. Retry shortly.');
}
export async function receipt(sig,signal){
  if(!signature.test(sig))throw Error('Enter a complete Solana transaction signature.');
  const {receipt:r}=await api('receipt/'+sig,signal);
  if(r?.signature!==sig||!address.test(r.taskPda)||!amount(r.grossAmount)||!Array.isArray(r.legs)||!r.legs.every(l=>amount(l.amount)&&address.test(l.address)&&typeof l.role==='string')||!r.currency?.kind||(r.currency.kind!=='sol'&&!address.test(r.currency.mint)))throw Error('The receipt data was incomplete or did not match the signature.');
  return r;
}
function units(raw,currency){
  return money(raw,currency);
}
function useRead(R,key,read){
  const [record,set]=R.useState(null),[version,reload]=R.useState(0);
  R.useEffect(()=>{
    if(!key)return;
    const c=new AbortController();set({key,loading:true});
    read(c.signal).then(value=>{if(!c.signal.aborted)set({key,value});}).catch(e=>{if(!c.signal.aborted)set({key,error:e.message});});
    return ()=>c.abort();
  },[key,version]);
  return [record?.key===key?record:null,()=>reload(n=>n+1)];
}
export function makeSettlements(R,{page,section,para,nav,ext}){
  const h=R.createElement;
  const btn=(name,click)=>h('button',{className:'brief-button',type:'button',onClick:click},name);
  const message=(row,retry)=>row?.error?h('div',{role:'status'},para(row.error),btn('Retry read',retry)):para('Reading AgenC…');
  const Statement=makeStatement(R,{page,section,para,ext,receipt,api});
  function Track({agent}){
    const [row,retry]=useRead(R,agent,s=>api('explorer/agents/'+agent+'/track-record',s).then(r=>{
      if(r.agent!==agent||!Number.isSafeInteger(r.completions)||r.completions<0)throw Error('Agent record unavailable.');
      return r;
    }));
    return section('Worker track record',ext('https://solscan.io/account/'+agent,agent),' · ',nav('/services/?view=provider&agent='+agent,'Full provider record'),row?.value?para(row.value.completions+' lifetime task completions reported by AgenC.'):message(row,retry));
  }
  function Detail({sig,task}){
    const [row,retry]=useRead(R,sig,s=>receipt(sig,s));const r=row?.value;
    if(!r)return section('Settlement receipt',message(row,retry));
    if(task&&r.taskPda!==task)return section('Settlement receipt',para('This signature belongs to a different task. Check the task address and signature.'));
    return h(R.Fragment,null,section('Settlement receipt',para((r.instruction||'Settlement')+' · '+date(r.blockTimeUnix)+' · slot '+r.slot),
      para('Gross settlement · '+units(r.grossAmount,r.currency)),
      h('p',null,'Task · ',ext('https://agenc.ag/tasks/'+r.taskPda,r.taskPda)),
      ...r.legs.map((l,i)=>h('article',{className:'av-record',key:i},h('h3',null,l.role+' · '+units(l.amount,r.currency)),ext('https://solscan.io/account/'+l.address,l.address))),
      amount(r.txFeeLamports)&&para('Transaction network fee · '+sol(r.txFeeLamports)),
      ext('https://agenc.ag/receipt/'+sig,'Official AgenC receipt'),' · ',ext('https://solscan.io/tx/'+sig,'Solscan transaction'),' ? ',h('a',{href:'../receipt-replay/?signature='+encodeURIComponent(sig)},'Replay on Solana'),
      r.currency.kind==='sol'&&r.legs.some(l=>l.role==='worker')&&h('p',null,nav('/planner/?payout='+sol(r.legs.filter(l=>l.role==='worker').reduce((n,l)=>n+BigInt(l.amount),0n)).split(' ')[0],'Plan with this worker payout')),
      btn('Download receipt JSON',()=>downloadJSON('agenc-receipt-'+sig+'.json',r)),' · ',h('a',{href:'?'+new URLSearchParams({view:'statement',signature:sig})},'Use in statement')),
      address.test(r.workerAgent)&&h(Track,{agent:r.workerAgent}));
  }
  function Recent({task}){
    const [row,retry]=useRead(R,'recent',async s=>{
      const data=await api('settlements?limit=40',s);if(!Array.isArray(data.items))throw Error('Settlement index unavailable.');
      return data.items.filter(i=>address.test(i.pda)&&amount(i.lamports)&&(!i.rewardMint||address.test(i.rewardMint)));
    });
    const items=row?.value?.filter(i=>!task||i.pda===task);
    return section(task?'Recent settlements for this task':'Recent settlements',para('Latest 40 settlements returned by the public AgenC index.'),task&&ext('https://agenc.ag/tasks/'+task,'Open task on AgenC'),
      row?.value?btn('Refresh settlements',retry):message(row,retry),
      items?.length===0&&para(task?'No match in this recent window. You can look up an older settlement by signature above.':'The index returned no settlements.'),
      ...((items||[]).map((i,n)=>h('article',{className:'av-record',key:(i.settleSignature||i.pda)+n},h('h3',null,units(i.lamports,i.rewardMint?{mint:i.rewardMint}:{kind:'sol'})),
        para(date(i.settledAtUnix)+' · Task '+compact(i.pda)),signature.test(i.settleSignature)?h('a',{href:'?'+new URLSearchParams({signature:i.settleSignature,task:i.pda})},'Inspect payout'):ext('https://agenc.ag/tasks/'+i.pda,'Open task on AgenC')))));
  }
  function Settlements(){
    const params=new URLSearchParams(location.search),sig=params.get('signature')||'',task=params.get('task')||'';
    if(params.get('view')==='statement')return h(Statement);
    return page('AgenC settlements','Trace a marketplace payment from its task to the accounts that received it.',
      section('Find a receipt',h('a',{href:'?view=statement'},'Build a settlement statement'),h('form',{method:'get',action:location.pathname},h('label',null,'Settlement transaction signature',h('input',{name:'signature',key:sig,defaultValue:sig,required:true,pattern:'[1-9A-HJ-NP-Za-km-z]{64,88}'})),h('button',{className:'brief-button'},'Look up receipt')),(task||sig)&&h('a',{href:location.pathname},'All recent settlements')),
      task&&!address.test(task)?para('Invalid task address.'):sig?h(Detail,{sig,task}):h(Recent,{task}));
  }
  function Reconcile({mint,agent,costs}){
    const [input,type]=R.useState(''),[sig,select]=R.useState(''),[note,describe]=R.useState(''),[cost,price]=R.useState(''),[msg,status]=R.useState('');
    const [row,retry]=useRead(R,sig,s=>receipt(sig,s));const r=row?.value;
    const matched=r&&r.workerAgent===agent;
    const related=costs.filter(c=>c.settlement===sig&&sig);
    const workerLegs=matched?r.legs.filter(l=>l.role==='worker'):[];
    const paid=workerLegs.reduce((n,l)=>n+BigInt(l.amount),0n);
    const spent=related.reduce((n,c)=>n+BigInt(c.lamports),0n);
    function add(e){e.preventDefault();if(!matched)return;
      try{saveExpense(mint,cost.trim(),note,sig);price('');describe('');status('Cost saved on this device.');}catch(e){status(e.message);}
    }
    return section('Reconcile a settlement',para('Match a settlement to this registered worker and record the SOL cost of delivering the job.'),
      h('form',{onSubmit:e=>{e.preventDefault();select(input.trim());status('');}},h('label',null,'AgenC settlement signature',h('input',{required:true,pattern:'[1-9A-HJ-NP-Za-km-z]{64,88}',value:input,onChange:e=>{type(e.target.value);select('');status('');describe('');price('');}})),h('button',{className:'brief-button'},'Match worker')),
      sig&&!r&&message(row,retry),r&&!matched&&para('The worker on this receipt does not match this coin’s registered agent.'),
      matched&&h('div',null,nav(receiptPath(sig,r.taskPda),'Inspect matched receipt'),workerLegs.length>0&&para('Worker payout · '+units(String(paid),r.currency)),para('Recorded costs for this settlement · '+sol(spent)),
        r.currency.kind==='sol'&&workerLegs.length>0&&para('Worker payout less recorded costs · '+sol(paid-spent)),
        h('form',{onSubmit:add},h('label',null,'Job cost description',h('input',{value:note,required:true,maxLength:150,onChange:e=>describe(e.target.value)})),h('label',null,'Job cost in SOL',h('input',{value:cost,inputMode:'decimal',required:true,onChange:e=>price(e.target.value)})),h('button',{className:'brief-button'},'Save cost for this settlement')),para(msg)));
  }
  return {Settlements,Reconcile};
}
