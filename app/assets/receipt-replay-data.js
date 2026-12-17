const program='HJsZ53Zb27b8QMRbQpuDngE44AdwCGxvEZr61Zmxw1xK';
const endpoints=['https://solana-rpc.publicnode.com','https://api.mainnet-beta.solana.com'];
export async function finalizedTransaction(signature,signal){
  const payload={jsonrpc:'2.0',id:1,method:'getTransaction',params:[signature,{commitment:'finalized',encoding:'jsonParsed',maxSupportedTransactionVersion:0}]};
  for(const endpoint of endpoints){
    try{
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.any([signal,AbortSignal.timeout(10000)]),credentials:'omit'});
      if(!response.ok)continue;
      const data=await response.json();
      if(data.result?.meta)return {transaction:data.result,endpoint};
    }catch(error){if(signal.aborted)throw error;}
  }
  throw Error('A finalized transaction could not be retrieved from the public Solana RPCs. Retry in a moment.');
}
function netMovement(meta,index,currency){
  if(index<0)return null;
  if(currency.kind==='sol'){
    const before=meta.preBalances?.[index],after=meta.postBalances?.[index];
    return Number.isSafeInteger(before)&&Number.isSafeInteger(after)?BigInt(after)-BigInt(before):null;
  }
  const [before,after]=[meta.preTokenBalances,meta.postTokenBalances];
  if(!Array.isArray(before)||!Array.isArray(after))return null;
  const at=rows=>rows.find(row=>row.accountIndex===index&&row.mint===currency.mint);
  const a=at(before),b=at(after);
  if(!a&&!b)return null;
  const units=row=>row?.uiTokenAmount?.amount;
  if((a&&!/^\d+$/.test(units(a)))||(b&&!/^\d+$/.test(units(b))))return null;
  return BigInt(units(b)??'0')-BigInt(units(a)??'0');
}
export function reconcile(receipt,tx){
  const message=tx.transaction?.message,meta=tx.meta;
  if(!meta||!Array.isArray(message?.accountKeys)||!Array.isArray(message.instructions))throw Error('The RPC transaction is incomplete.');
  const keys=message.accountKeys.map(k=>typeof k==='string'?k:k.pubkey);
  const instructions=[...message.instructions,...(meta.innerInstructions||[]).flatMap(i=>i.instructions||[])];
  const programCalls=instructions.filter(i=>i.programId===program);
  const sum=receipt.legs.reduce((n,l)=>n+BigInt(l.amount),0n);
  const checks=[
    ['Transaction signature',tx.transaction.signatures?.[0]===receipt.signature],
    ['Finalized execution succeeded',meta.err===null],
    ['Receipt slot',tx.slot===receipt.slot],
    ['AgenC instruction includes task',programCalls.some(ix=>ix.accounts?.includes(receipt.taskPda))],
    ['Fee payer',keys[0]===receipt.feePayer],
    ['Transaction fee',Number.isSafeInteger(meta.fee)&&String(meta.fee)===String(receipt.txFeeLamports)],
    ['Receipt legs sum to gross',sum===BigInt(receipt.grossAmount)]
  ];
  const byAddress=new Map();
  for(const leg of receipt.legs){
    const entry=byAddress.get(leg.address)||{address:leg.address,roles:[],amount:0n};
    entry.roles.push(leg.role);entry.amount+=BigInt(leg.amount);byAddress.set(leg.address,entry);
  }
  const recipients=Array.from(byAddress.values(),entry=>{
    const delta=netMovement(meta,keys.indexOf(entry.address),receipt.currency);
    return {address:entry.address,roles:entry.roles,listed:String(entry.amount),net:delta===null?null:String(delta),difference:delta===null?null:String(delta-entry.amount)};
  });
  return {checks:checks.map(([name,matched])=>({name,matched})),recipients};
}