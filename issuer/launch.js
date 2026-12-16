import {identity, terms, registration, verify, workerUrl} from './agent.js';
import {Connection, PublicKey, Keypair, VersionedTransaction, TransactionMessage, ComputeBudgetProgram} from '@solana/web3.js';
import {PUMP_SDK, OnlinePumpSdk, getBuyTokenAmountFromSolAmount} from '@pump-fun/pump-sdk';
import BN from 'bn.js';
import bs58 from 'bs58';
import {publish} from './storage.js';

const pumpProgram=new PublicKey('6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P');
const [launchIndex]=PublicKey.findProgramAddressSync([new TextEncoder().encode('agen-v2-launch-directory-v1')],pumpProgram);
const mainnet = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
const endpoints = ['https://solana.api.pocket.network','https://solana-rpc.publicnode.com','https://api.mainnet-beta.solana.com'];
let preferred=0;
async function rpcFetch(_,options) {
  const method=JSON.parse(options.body).method;
  const first=preferred;
  let last;
  for(let i=0;i<endpoints.length;i++){
    const index=(first+i)%endpoints.length;
    try {
      const response=await fetch(endpoints[index],{...options,signal:AbortSignal.timeout(16000)});
      if(!response.ok)throw Error('RPC returned HTTP '+response.status);
      const payload=await response.clone().json();
      if(payload.error && [-32005,-32603,429,-32016].includes(payload.error.code))throw Error(payload.error.message);
      preferred=index;return response;
    } catch(error){last=error;if(method==='sendTransaction')throw error;}
  }
  throw last;
}
export async function mainnetConnection() {
  const c=new Connection(endpoints[0],{commitment:'confirmed',disableRetryOnRateLimit:true,fetch:rpcFetch});
  if(await c.getGenesisHash()!==mainnet)throw Error('Unable to verify Solana mainnet.');
  return c;
}
export async function prepare(c,payer,mint,draft,uri) {
  const amount = Math.round(draft.buyAmount*1e9);
  if (!Number.isSafeInteger(amount)||amount<0) throw Error('Enter a valid SOL amount.');
  const opts={mint,name:draft.tokenName,symbol:draft.tokenSymbol,uri,creator:payer,user:payer,mayhemMode:false};
  let instructions;
  if (!amount) instructions=[await PUMP_SDK.createV2Instruction(opts)];
  else {
    const sdk=new OnlinePumpSdk(c);
    const [global,feeConfig]=await Promise.all([sdk.fetchGlobal(),sdk.fetchFeeConfig()]);
    const solAmount=new BN(amount);
    const tokens=getBuyTokenAmountFromSolAmount({global,feeConfig,mintSupply:null,bondingCurve:null,amount:solAmount});
    if(tokens.isZero()) throw Error('The initial buy is too small.');
    instructions=await PUMP_SDK.createV2AndBuyInstructions({...opts,global,amount:tokens,solAmount});
  }
  if(draft.approvedStake!=null){
    const quote=await terms(c);
    if(quote.paused)throw Error('AgenC has paused registration. No transaction was submitted.');
    if(draft.approvedStake!==quote.stake)throw Error('The registration stake changed. Reload to review it.');
    instructions.push(registration(payer,mint,quote.stake));
  }
  const {blockhash,lastValidBlockHeight}=await c.getLatestBlockhash('confirmed');
  const budget=ComputeBudgetProgram.setComputeUnitLimit({units:600000});
  budget.keys.push({pubkey:launchIndex,isSigner:false,isWritable:false});
  const template=new TransactionMessage({payerKey:payer,recentBlockhash:blockhash,instructions:[budget,...instructions]});
  const fit=tables=>{
    const candidate=new VersionedTransaction(template.compileToV0Message(tables));
    try { return candidate.serialize().length<=1232 ? candidate : null; } catch (error) {
      if(error instanceof RangeError)return null;
      throw error;
    }
  };
  let tx=fit([]);
  if(!tx){
    // Only addresses used by the two locally constructed program instructions can be selected.
    const keys=['Dsxou6Q8nWqh5LMQyFK8vgBsaBZERyQko9XvcLU5qWdZ','EfF1b7xp3uZdNJRTNggbALLhSSjaik6PnVQX8qs62uTA','Hyif6eWb8x88RVrvjPfabsgRYnwkVnyByEXTVTXbUcyP'];
    const reads=await Promise.allSettled(keys.map(k=>c.getAddressLookupTable(new PublicKey(k))));
    const tables=reads.filter(r=>r.status==='fulfilled'&&r.value.value?.isActive()).map(r=>r.value.value);
    tx=fit(tables);
    if(!tx)throw Error('The required address lookup tables are unavailable. Retry before signing.');
  }
  return {tx,lastValidBlockHeight};
}
async function optimize(file) {
  if(file.size<100000) return file;
  if(!file.type.startsWith('image/')) throw Error('Use an image or a video smaller than 96 KB for this uploader.');
  const bitmap=await createImageBitmap(file);
  try {
    for(const edge of [640,480,320,224]){
      const scale=Math.min(1,edge/Math.max(bitmap.width,bitmap.height)),cv=document.createElement('canvas');
      cv.width=Math.max(1,Math.round(bitmap.width*scale));cv.height=Math.max(1,Math.round(bitmap.height*scale));
      cv.getContext('2d').drawImage(bitmap,0,0,cv.width,cv.height);
      const blob=await new Promise(resolve=>cv.toBlob(resolve,'image/webp',0.8));
      if(blob && blob.size<100000)return blob;
    }
  } finally {bitmap.close();}
  throw Error('Choose a smaller image.');
}
const pendingKey=address=>'agen-v2/launch/'+address;
async function confirm(c,entry,key) {
  for(let i=0;i<40;i++){
    const result=(await c.getSignatureStatuses([entry.signature],{searchTransactionHistory:true})).value[0];
    if(result?.err){localStorage.removeItem(key);throw Error('Transaction failed on chain. '+entry.signature);}
    if(['confirmed','finalized'].includes(result?.confirmationStatus)){
      try{localStorage.setItem('agen-v2/confirmed/'+entry.signature,JSON.stringify({...entry,time:new Date().toISOString()}));}catch{}
      localStorage.removeItem(key);return entry;
    }
    if(!result && await c.getBlockHeight('finalized')>entry.lastValidBlockHeight){
      const status=(await c.getSignatureStatuses([entry.signature],{searchTransactionHistory:true})).value[0];
      if(!status && !(await c.getAccountInfo(new PublicKey(entry.mint),'finalized'))){
        localStorage.removeItem(key);throw Error('Transaction expired without confirmation. You may try again.');
      }
    }
    await new Promise(r=>setTimeout(r,1500));
  }
  throw Error('Confirmation pending. Check again on this page. Signature: '+entry.signature);
}
export async function issue(wallet,draft,progress) {
  if(!wallet?.signTransaction||!wallet?.signMessage)throw Error('Connect a Solana wallet with transaction and message signing.');
  const key=pendingKey(wallet.address),prior=localStorage.getItem(key),c=await mainnetConnection();
  if(prior){progress('Checking your previous submission');return confirm(c,JSON.parse(prior),key);}
  const payer=new PublicKey(wallet.address),mint=Keypair.generate();
  if(new TextEncoder().encode(draft.tokenName).length>32)throw Error('Coin names may use up to 32 UTF-8 bytes.');
  if(!draft.tokenName.trim()||!/^[A-Z0-9]{1,10}$/.test(draft.tokenSymbol))throw Error('Enter a coin name and a ticker of up to 10 letters or digits.');
  const lamports=Math.round(draft.buyAmount*1e9);
  if(!Number.isSafeInteger(lamports)||lamports<0||(draft.buyAmount>0&&!lamports))throw Error('Enter an initial buy of zero or at least one lamport.');
  if(draft.approvedStake!=null){
    const current=await terms(c);
    if(current.paused||current.stake!==draft.approvedStake)throw Error('Registration terms have changed. Refresh the stake quote before signing.');
  }
  const uri=await publish({...wallet,publicKey:payer},{name:draft.tokenName,symbol:draft.tokenSymbol,description:draft.description,service:{...draft.service,skill:"documentation-checker",mint:mint.publicKey.toBase58(),worker:workerUrl(mint.publicKey)},website:draft.website,x:draft.twitter,telegram:draft.telegram},await optimize(draft.imageFile),progress);
  progress('Simulating your launch on Solana');
  const {tx,lastValidBlockHeight}=await prepare(c,payer,mint.publicKey,draft,uri);
  const sim=await c.simulateTransaction(tx,{sigVerify:false,commitment:'confirmed'});
  if(sim.value.err){
    const logs=(sim.value.logs||[]).join(' ');
    const reason=/ProtocolPaused/.test(logs)?'AgenC registration is paused. Review the registration option.':
      /insufficient (lamports|funds)/i.test(logs)?'Your wallet has insufficient funds for this launch.':
      'The programs rejected the launch simulation: '+JSON.stringify(sim.value.err);
    throw Error(reason+' No transaction was submitted.');
  }
  tx.sign([mint]);progress('Review the launch in your wallet');
  const signed=await wallet.signTransaction(tx);
  const raw=signed.serialize(),entry={name:draft.tokenName,mint:mint.publicKey.toBase58(),worker:true,agent:draft.approvedStake!=null?identity(mint.publicKey).toBase58():null,signature:bs58.encode(signed.signatures[0]),lastValidBlockHeight};
  localStorage.setItem(key,JSON.stringify(entry));progress('Waiting for Solana confirmation');
  try {await c.sendRawTransaction(raw,{skipPreflight:false,maxRetries:4});}catch(e){throw Error('Submission status unknown. Check confirmation before retrying. '+entry.signature+' '+e.message);}
  return confirm(c,entry,key);
}
export async function resume(wallet,progress) {
  const key=pendingKey(wallet.address),entry=localStorage.getItem(key);
  if(!entry)return null;
  progress('Checking previous submission');return confirm(await mainnetConnection(),JSON.parse(entry),key);
}

export async function directory(before) {
  const c=await mainnetConnection();
  const signatures=await c.getSignaturesForAddress(launchIndex,{before,limit:12},'confirmed');
  const records=[];
  for(const item of signatures.filter(x=>!x.err)){
    const tx=await c.getParsedTransaction(item.signature,{commitment:'confirmed',maxSupportedTransactionVersion:0});
    if(!tx)throw Error('Transaction details are temporarily unavailable.');
    const ins=tx.transaction.message.instructions;
    if(!ins.some(ix=>ix.programId.equals(ComputeBudgetProgram.programId)&&ix.accounts?.some(k=>k.equals(launchIndex))))continue;
    for(const ix of ins){
      if(!ix.programId.equals(pumpProgram)||!ix.data)continue;
      const bytes=Buffer.from(bs58.decode(ix.data));
      if(bytes.subarray(0,8).toString('hex')!=='d6904cec5f8b31b4')continue;
      let offset=8;
      function string(){const n=bytes.readUInt32LE(offset);offset+=4;const value=bytes.subarray(offset,offset+n).toString('utf8');offset+=n;return value;}
      const name=string(),symbol=string(),uri=string();
      records.push({name,symbol,uri,mint:ix.accounts[0].toBase58(),payer:ix.accounts[5].toBase58(),signature:item.signature});
    }
  }
  return {records,next:signatures.length===12?signatures.at(-1).signature:null};
}
export async function inspectMint(value){
  const mint=new PublicKey(value.trim());
  const c=await mainnetConnection();
  const account=(await c.getParsedAccountInfo(mint,'confirmed')).value;
  const parsed=account?.data?.parsed;
  if(parsed?.type!=='mint')throw Error('No mint account found at that address.');
  const meta=parsed.info.extensions?.find(e=>e.extension==='tokenMetadata')?.state;
  return {mint:mint.toBase58(),name:meta?.name,symbol:meta?.symbol,uri:meta?.uri,decimals:parsed.info.decimals};
}

export async function agentTerms(){return terms(await mainnetConnection());}
export async function readAgent(mint){return verify(await mainnetConnection(),new PublicKey(mint));}
export function agentAddress(mint){return identity(new PublicKey(mint)).toBase58();}

export async function readService(value,receipt) {
  const mint=new PublicKey(value);
  const c=await mainnetConnection();
  const batch=receipt?[{signature:receipt}]:await c.getSignaturesForAddress(mint,{limit:8},'confirmed');
  for(const row of batch.filter(r=>!r.err).reverse()){
    const tx=await c.getParsedTransaction(row.signature,{commitment:'confirmed',maxSupportedTransactionVersion:0});
    if(!tx||tx.meta?.err)continue;
    const ix=tx.transaction.message.instructions;
    if(!ix.some(i=>i.programId.equals(ComputeBudgetProgram.programId)&&i.accounts?.some(k=>k.equals(launchIndex))))continue;
    const create=ix.find(i=>i.programId.equals(pumpProgram)&&i.accounts?.[0].equals(mint)&&i.data&&Buffer.from(bs58.decode(i.data)).subarray(0,8).toString('hex')==='d6904cec5f8b31b4');
    if(!create)continue;
    const registered=ix.some(i=>i.programId.toBase58()==='HJsZ53Zb27b8QMRbQpuDngE44AdwCGxvEZr61Zmxw1xK'&&i.accounts?.[0].equals(identity(mint)));
    const record=registered?await verify(c,mint):{};
    return {...record,mint:value,fee:String(tx.meta.fee),signature:row.signature,creator:create.accounts[5].toBase58()};
  }
  throw Error('Launch receipt not found. Open the checker from the launch board or paste the creation signature.');
}
