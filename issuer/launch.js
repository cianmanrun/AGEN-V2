import {Connection, PublicKey, Keypair, VersionedTransaction, TransactionMessage, ComputeBudgetProgram} from '@solana/web3.js';
import {PUMP_SDK, OnlinePumpSdk, getBuyTokenAmountFromSolAmount} from '@pump-fun/pump-sdk';
import BN from 'bn.js';
import bs58 from 'bs58';
import {publish} from './storage.js';

const mainnet = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
const endpoints = ['https://solana.api.pocket.network','https://solana-rpc.publicnode.com','https://api.mainnet-beta.solana.com'];
async function mainnetConnection() {
  for (const endpoint of endpoints) {
    const c = new Connection(endpoint,{commitment:'confirmed',disableRetryOnRateLimit:true,fetch:(u,o)=>fetch(u,{...o,signal:AbortSignal.timeout(10000)})});
    try { if (await c.getGenesisHash()===mainnet) return c; } catch {}
  }
  throw Error('Solana mainnet is unavailable. Try again shortly.');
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
  const {blockhash,lastValidBlockHeight}=await c.getLatestBlockhash('confirmed');
  const message=new TransactionMessage({payerKey:payer,recentBlockhash:blockhash,instructions:[ComputeBudgetProgram.setComputeUnitLimit({units:600000}),...instructions]}).compileToV0Message();
  return {tx:new VersionedTransaction(message),lastValidBlockHeight};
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
  const uri=await publish({...wallet,publicKey:payer},{name:draft.tokenName,symbol:draft.tokenSymbol,description:draft.description,website:draft.website,x:draft.twitter,telegram:draft.telegram},await optimize(draft.imageFile),progress);
  progress('Simulating your launch on Solana');
  const {tx,lastValidBlockHeight}=await prepare(c,payer,mint.publicKey,draft,uri);
  const sim=await c.simulateTransaction(tx,{sigVerify:false,commitment:'confirmed'});
  if(sim.value.err)throw Error('Launch simulation failed. Check your SOL balance. '+JSON.stringify(sim.value.err));
  tx.sign([mint]);progress('Review the launch in your wallet');
  const signed=await wallet.signTransaction(tx);
  const raw=signed.serialize(),entry={mint:mint.publicKey.toBase58(),signature:bs58.encode(signed.signatures[0]),lastValidBlockHeight};
  localStorage.setItem(key,JSON.stringify(entry));progress('Waiting for Solana confirmation');
  try {await c.sendRawTransaction(raw,{skipPreflight:false,maxRetries:4});}catch(e){throw Error('Submission status unknown. Check confirmation before retrying. '+entry.signature+' '+e.message);}
  return confirm(c,entry,key);
}
export async function resume(wallet,progress) {
  const key=pendingKey(wallet.address),entry=localStorage.getItem(key);
  if(!entry)return null;
  progress('Checking previous submission');return confirm(await mainnetConnection(),JSON.parse(entry),key);
}
