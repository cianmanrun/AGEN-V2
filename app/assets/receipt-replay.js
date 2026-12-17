import {$,download,table,readAPI} from './integration-data.js';
import {receipt} from './agenc-settlements.js';
import {money} from './settlement-statement.js';
import {reconcile,finalizedTransaction} from './receipt-replay-data.js';

const valid=/^[1-9A-HJ-NP-Za-km-z]{64,88}$/;
const field=$('signature');
let active,report;

function reset(){
  active?.abort();report=null;
  $('result').hidden=true;$('movement').hidden=true;$('status').textContent='';
  $('replay').disabled=false;$('latest').disabled=false;
}
function start(){
  reset();active=new AbortController();
  $('replay').disabled=true;$('latest').disabled=true;
  return active;
}
function show(record){
  const {checks,recipients}=record.reconciliation;
  $('check-summary').textContent=checks.filter(c=>c.matched).length+' of '+checks.length+' checks matched · slot '+record.slot+' · RPC '+new URL(record.rpc).host;
  $('checks').replaceChildren(table(['Check','Result'],checks.map(c=>[c.name,c.matched?'Matched':'Review'])));
  const format=v=>v===null?'Unavailable':money(v,record.receipt.currency);
  $('movement-summary').textContent='Receipt gross · '+format(record.receipt.grossAmount);
  $('accounts').replaceChildren(table(['Role','Receipt payout','Account net change','Difference'],recipients.map(row=>[row.roles.join(' + '),format(row.listed),format(row.net),format(row.difference)])));
  const list=$('addresses');list.replaceChildren();
  for(const row of recipients){
    const item=document.createElement('li'),link=document.createElement('a');
    link.href='https://solscan.io/account/'+row.address;link.textContent=row.roles.join(' + ')+' · '+row.address;item.append(link);list.append(item);
  }
  $('solscan').href='https://solscan.io/tx/'+record.signature;
  $('original').href='https://agenc.ag/receipt/'+record.signature;
  const link=new URL(location.href);link.search='';link.searchParams.set('signature',record.signature);
  $('permalink').href=link.href;
  $('result').hidden=false;$('movement').hidden=false;
}
async function replay(){
  const sig=field.value.trim();
  if(!valid.test(sig)){reset();$('status').textContent='Enter a complete Solana transaction signature.';return;}
  const c=start();$('status').textContent='Reading the AgenC receipt and finalized Solana transaction…';
  try{
    const [r,chain]=await Promise.all([receipt(sig,c.signal),finalizedTransaction(sig,c.signal)]);
    if(c.signal.aborted)return;
    const reconciliation=reconcile(r,chain.transaction);
    report={schema:'agen-v2.receipt-replay.v1',checkedAt:new Date().toISOString(),signature:sig,slot:chain.transaction.slot,rpc:chain.endpoint,commitment:'finalized',receipt:r,reconciliation};
    show(report);$('status').textContent='Comparison complete.';
  }catch(error){if(!c.signal.aborted)$('status').textContent=error.message;}
  finally{if(!c.signal.aborted){$('replay').disabled=false;$('latest').disabled=false;}}
}
$('form').onsubmit=e=>{e.preventDefault();replay();};
field.oninput=reset;
$('latest').onclick=async()=>{
  const c=start();$('status').textContent='Looking up the latest indexed settlement…';
  try{
    const {data}=await readAPI('/api/settlements?limit=1',c.signal);
    const sig=data?.items?.[0]?.settleSignature;
    if(!valid.test(sig))throw Error('The recent index did not return a settlement signature.');
    if(!c.signal.aborted){field.value=sig;await replay();}
  }catch(error){if(!c.signal.aborted){reset();$('status').textContent=error.message;}}
};
$('save').onclick=()=>{if(report)download('agenc-replay-'+report.signature.slice(0,10)+'.json',report);};
reset();
const initial=new URLSearchParams(location.search).get('signature');
if(initial){field.value=initial;replay();}