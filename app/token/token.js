import {makeTraceView} from './burn-trace-view.js';
const mint = 'HYi3Kg8mBRXxu4sFKB5mVFPbia3NJbgPE9a1bzPApump';
const program = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const wallet = 'Cj2xZPNrcULHUMmBWjrRvBi3NXCcs8obUE2Sk9TQSnaL';
const endpoints = ['https://solana-rpc.publicnode.com','https://api.mainnet-beta.solana.com','https://solana.api.pocket.network'];
const archive = 'https://raw.githubusercontent.com/cianmanrun/AGEN-V2/token-ledger/official-ledger.json';
const $ = id => document.getElementById(id);
const put = (id, value) => { $(id).textContent = value; };
const stamp = seconds => new Date(seconds*1000).toISOString().replace('T',' ').slice(0,19);
const short = key => key.slice(0,6) + '…' + key.slice(-5);
const usd = (n, digits=0) => n == null || !Number.isFinite(Number(n)) ? 'Unavailable' :
  Number(n).toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:digits});
function units(raw, decimals) {
  const n=BigInt(raw), scale=10n**BigInt(decimals);
  const fraction=(n%scale).toString().padStart(decimals,'0').replace(/0+$/,'');
  return (n/scale).toLocaleString('en-US')+(fraction?'.'+fraction:'');
}
function link(url, title) {
  const a=document.createElement('a'); a.href=url; a.textContent=title;
  a.target='_blank'; a.rel='noopener noreferrer'; return a;
}
const traceView=makeTraceView({units,stamp,short,link});
let burnedRaw=null, allowArchiveSupply=false, supplySource='';
let ledger, market, supplySlot=-1, supplyTime=0, selected='burns', page=0, socket, subscribed=false, stopped=false;
let supplyBusy=false, archiveBusy=false, marketBusy=false, recentBusy=false;
const recentBurns=new Map(), checked=new Set(), inFlight=new Set();
function showSupply(raw, slot, time, source) {
  if (!/^\d+$/.test(raw) || slot<supplySlot || BigInt(raw)>1000000000000000n) return;
  if (slot===supplySlot && (time<supplyTime || (supplySource==='Finalized on Solana' && source!==supplySource))) return;
  supplySource=source;
  supplySlot=slot; supplyTime=time;
  const burned=1000000000000000n-BigInt(raw);burnedRaw=burned;
  put('supply', units(raw,6)); put('burn-total',units(burned,6));
  put('percent',(Number(burned)/1e13).toFixed(4)+'% of original issuance');
  put('supply-status',source+' · slot '+slot.toLocaleString('en-US')+' · '+stamp(time)+' UTC');
  reconcile();
}
function burnRows(){
  return [...new Map([...recentBurns,...(ledger?.burns||[]).map(r=>[r.id,r])]).values()];
}
function reconcile(){
  if(burnedRaw===null||!ledger)return;
  const rows=burnRows().filter(r=>r.slot<=supplySlot);
  const sum=rows.reduce((n,r)=>n+BigInt(r.amount),0n);
  const treasury=rows.reduce((n,r)=>n+(r.authority===wallet?BigInt(r.amount):0n),0n);
  const gap=burnedRaw-sum;
  put('burn-reconciliation','Matched to burn receipts: '+units(sum,6)+' AGEN/V2, including '+units(treasury,6)+' with the treasury as burn authority. '+
    (gap>0n?units(gap,6)+' AGEN/V2 still await receipt matching.':gap===0n?'All burned units are matched at this supply slot.':'Receipt totals exceed this slot’s supply reduction. Reconciliation pending.'));

}
function draw() {
  if(!ledger) return;
  const rows=selected==='buys'?ledger.buys:burnRows().sort((a,b)=>b.slot-a.slot || a.id.localeCompare(b.id));
  const pages=Math.max(1,Math.ceil(rows.length/10));
  page=Math.min(page,pages-1);
  const body=$('rows'); body.replaceChildren();
  put('detail-col',selected==='buys'?'Spent · SOL':'Burn authority');
  for(const r of rows.slice(page*10,page*10+10)){
    const tr=body.insertRow();
    tr.insertCell().textContent=r.time?stamp(r.time):'Slot '+r.slot;
    tr.insertCell().textContent=units(r.amount,6);
    const detail=tr.insertCell();
    if(selected==='buys') detail.textContent=r.cost==null?'Unresolved':units(r.cost,9);
    else if(r.authority) detail.append(link('https://solscan.io/account/'+r.authority,short(r.authority)));
    else detail.textContent='Unavailable';
    const cell=tr.insertCell();cell.append(link('https://solscan.io/tx/'+r.signature,short(r.signature)));
    const trace=selected==='burns'&&traceView.button(r.id);if(trace)cell.append(trace);
  }
  const label=selected==='buys'?'purchase receipts':'burn instructions';
  put('history-note',rows.length.toLocaleString('en-US')+' verified '+label+
      (selected==='burns'?' · '+units(rows.reduce((n,r)=>n+BigInt(r.amount),0n),6)+' AGEN/V2 matched to receipts':''));
  reconcile();
  put('page',(page+1)+' / '+pages);
  $('next').disabled=page+1>=pages; $('previous').disabled=page===0;
  for(const tab of ['burns','buys']) $(tab).setAttribute('aria-pressed',String(tab===selected));
}
function showLedger(l){
  if(l.mint!==mint || l.wallet!==wallet || (ledger && l.updated<ledger.updated)) return;
  ledger=l;
  traceView.update(l);
  if(allowArchiveSupply) showSupply(l.supply,l.supplySlot,l.updated,'Last archived supply · live read unavailable');
  put('rewards',units(l.rewards,9)); put('spend',units(l.buys.reduce((n,r)=>n+BigInt(r.cost||0),0n),9));
  put('repurchased',units(l.buys.reduce((n,r)=>n+BigInt(r.amount),0n),6));
  put('buy-count',l.buys.length+' purchases · '+l.buys.filter(r=>r.cost==null).length+' unresolved costs');
  put('coverage','Archive · '+stamp(l.updated)+' UTC');
  put('coverage-note',l.checked.toLocaleString('en-US')+' finalized receipts checked · '+l.trades.toLocaleString('en-US')+' matched trades. '+
    (l.pending?l.pending.toLocaleString('en-US')+' receipts await indexing. Fee and purchase totals cover the receipts checked so far.':'All successful mint receipts through the archive checkpoint have been checked.'));
  draw();
}
async function read(url,options={}){
  const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(10000),...options});
  if(!r.ok) throw Error(String(r.status));
  return r.json();
}
async function rpc(method,params){
  for(const url of endpoints){ try{
    const j=await read(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
    if(j.result!=null)return j.result;
  }catch{} }
  throw Error('RPC unavailable');
}
async function fetchArchive(){
  if(archiveBusy)return; archiveBusy=true;
  try{showLedger(await read(archive+'?checkpoint='+Math.floor(Date.now()/60000)));}
  catch{if(!ledger)put('coverage','Archive temporarily unavailable');}
  finally{archiveBusy=false;}
}
async function supply(){
  if(supplyBusy)return; supplyBusy=true;
  let fresh=false;
  async function sample(url){
    const j=await read(url,{method:'POST',signal:AbortSignal.timeout(5500),headers:{'Content-Type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getAccountInfo',params:[mint,{encoding:'jsonParsed',commitment:'finalized'}]})});
    if(receiveAccount(j.result))fresh=true;
  }
  try{
    await Promise.allSettled(endpoints.slice(0,2).map(sample));
    if(!fresh)await sample(endpoints[2]);
  }catch{}finally{
    supplyBusy=false;
    if(!fresh && Date.now()/1000-supplyTime>15){
      allowArchiveSupply=true;
      if(ledger && ledger.supplySlot>=supplySlot)showSupply(ledger.supply,ledger.supplySlot,ledger.updated,'Last archived supply · live read unavailable');
      if(supplySlot<0)put('supply-status','Finalized supply temporarily unavailable');
      else if(supplySource==='Finalized on Solana')put('supply-status','Live read unavailable · last finalized slot '+supplySlot.toLocaleString('en-US')+' · '+stamp(supplyTime)+' UTC');
    }
  }
}
function receiveAccount(r){
  const info=r?.value?.data?.parsed?.info,slot=r?.context?.slot;
  if(r?.value?.owner!==program||info?.mintAuthority!==null||info.decimals!==6||!Number.isSafeInteger(slot)||slot<supplySlot||
    typeof info.supply!=='string'||!/^\d+$/.test(info.supply)||BigInt(info.supply)>1000000000000000n)return false;
  allowArchiveSupply=false;
  showSupply(info.supply,slot,Date.now()/1000,'Finalized on Solana');
  return true;
}
function showMarket(pair,time,source){
  if(!pair || pair.baseToken?.address!==mint || pair.chainId!=='solana' || (market && time<market))return;
  market=time;
  put('price',usd(pair.priceUsd,10));put('cap',usd(pair.marketCap));put('volume',usd(pair.volume?.h24));put('liquidity',usd(pair.liquidity?.usd));
  put('market-status',source+' · '+stamp(time)+' UTC');
  $('pair').href='https://dexscreener.com/solana/'+encodeURIComponent(pair.pairAddress);
}
async function fetchMarket(){
  if(marketBusy)return; marketBusy=true;
  try{const pairs=await read('https://api.dexscreener.com/token-pairs/v1/solana/'+mint);
    const best=pairs.filter(p=>p.chainId==='solana'&&p.baseToken?.address===mint).sort((a,b)=>(b.liquidity?.usd||0)-(a.liquidity?.usd||0))[0];
    if(!best)throw Error(); showMarket(best,Date.now()/1000,'DEX Screener');
  }catch{put('market-status',market?'Last available market quote · '+stamp(market)+' UTC':'Market quote temporarily unavailable');}
  finally{marketBusy=false;}
}
async function inspect(signature){
  if(checked.has(signature)||inFlight.has(signature))return;
  inFlight.add(signature);
  try{
    const tx=await rpc('getTransaction',[signature,{encoding:'jsonParsed',commitment:'finalized',maxSupportedTransactionVersion:1}]);
    if(tx.transaction.signatures[0]!==signature||tx.meta.err) return;
    const groups=[['top',tx.transaction.message.instructions],...(tx.meta.innerInstructions||[]).map(g=>[String(g.index),g.instructions])];
    for(const [group,ixs] of groups) ixs.forEach((ix,i)=>{
      const info=ix.parsed?.info;
      if(ix.programId!==program||info?.mint!==mint||!['burn','burnChecked'].includes(ix.parsed?.type))return;
      const amount=info.amount??info.tokenAmount?.amount;
      if(!/^\d+$/.test(amount))return;
      const id=signature+':'+group+'.'+i;
      recentBurns.set(id,{id,signature,amount,slot:tx.slot,time:tx.blockTime,authority:info.authority||info.multisigAuthority});
    });
    checked.add(signature);if(checked.size>2000)checked.delete(checked.values().next().value);draw();
  }catch{}finally{inFlight.delete(signature);}
}
async function recent(){
  if(recentBusy||document.hidden)return; recentBusy=true;
  try{const rows=await rpc('getSignaturesForAddress',[mint,{limit:12,commitment:'finalized'}]);
    const candidates=rows.filter(r=>r.err===null&&!checked.has(r.signature));
    for(let i=0;i<candidates.length;i+=3)await Promise.all(candidates.slice(i,i+3).map(r=>inspect(r.signature)));
  }catch{}finally{recentBusy=false;}
}
const sockets=['wss://solana-rpc.publicnode.com','wss://api.mainnet-beta.solana.com'];
let connectionAttempts=0;
function connect(){
  if(stopped)return;
  socket=new WebSocket(sockets[connectionAttempts++%sockets.length]);
  const ws=socket;
  const timer=setTimeout(()=>{if(!subscribed)ws.close();},12000);
  ws.onopen=()=>{
    for(const [id,method,params] of [[1,'logsSubscribe',[{mentions:[mint]},{commitment:'finalized'}]],[2,'accountSubscribe',[mint,{commitment:'finalized',encoding:'jsonParsed'}]]])
      ws.send(JSON.stringify({jsonrpc:'2.0',id,method,params}));
  };
  ws.onmessage=e=>{
    const m=JSON.parse(e.data);
    if(m.id===1 && Number.isInteger(m.result)){subscribed=true;connectionAttempts=0;clearTimeout(timer);put('live','Listening for finalized burns');}
    if(m.method==='accountNotification')receiveAccount(m.params.result);
    const event=m.params?.result?.value;
    if(m.method==='logsNotification'&&!event.err&&event.logs?.some(l=>/Instruction: Burn(Checked)?$/.test(l)))inspect(event.signature);
  };
  ws.onerror=()=>ws.close();
  ws.onclose=()=>{clearTimeout(timer);subscribed=false;put('live','Polling recent finalized receipts');if(!stopped)setTimeout(connect,15000);};
}
for(const tab of ['burns','buys'])$(tab).onclick=()=>{selected=tab;page=0;draw();};
$('next').onclick=()=>{page++;draw();};$('previous').onclick=()=>{page=Math.max(0,page-1);draw();};
read('./snapshot.json').then(l=>{showLedger(l);if(l.market)showMarket(l.market,l.marketTime,'Archived DEX Screener quote');}).catch(()=>{});
fetchArchive();supply();fetchMarket();recent();connect();
setInterval(()=>{if(!document.hidden){fetchArchive();fetchMarket();}},60000);
setInterval(()=>{if(!document.hidden){supply();if(!subscribed)recent();}},20000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){fetchArchive();supply();fetchMarket();recent();}});
window.addEventListener('pagehide',()=>{stopped=true;socket?.close();});
window.addEventListener('pageshow',e=>{if(e.persisted){stopped=false;connect();}});
