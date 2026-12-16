const prefix = 'agen-v2/run/';
const costPrefix = 'agen-v2/expense/';
export const launchPrefix = 'agen-v2/confirmed/';

export function saveRun(row) {
  localStorage.setItem(prefix + row.id, JSON.stringify(row));
  window.dispatchEvent(new Event('agen-records'));
}
function records(key) {
  let keys;
  try { keys=Object.keys(localStorage); } catch { return []; }
  return keys.filter(k=>k.startsWith(key)).flatMap(k=>{
    try { const value=JSON.parse(localStorage.getItem(k)); return value && typeof value==='object'?[value]:[]; }
    catch { return []; }
  });
}
export function runs() {
  let older=[];
  try { const data=JSON.parse(localStorage.getItem('agen-v2/document-checks/v1')||'[]'); if(Array.isArray(data))older=data.filter(r=>r?.id && Array.isArray(r.results)).map(r=>({...r,state:'completed'})); } catch {}
  return [...new Map([...older,...records(prefix)].map(r=>[r.id,r])).values()].sort((a,b)=>b.time.localeCompare(a.time));
}
export function launches() { return records(launchPrefix).sort((a,b)=>b.time.localeCompare(a.time)); }
export function expenses(mint) {return records(costPrefix).filter(r=>r.mint===mint);}
export function saveExpense(mint,amount,note,settlement) {
  if(!/^\d{1,10}(\.\d{1,9})?$/.test(amount)||!note.trim())throw Error('Enter a positive SOL amount and a description.');
  const [whole,fraction='']=amount.split('.');
  const value=BigInt(whole)*1000000000n+BigInt(fraction.padEnd(9,'0'));
  if(!value)throw Error('The cost must be greater than zero.');
  const row={id:crypto.randomUUID(),time:new Date().toISOString(),mint,lamports:value.toString(),note:note.trim(),...(settlement?{settlement}:{})};
  localStorage.setItem(costPrefix+row.id,JSON.stringify(row));
  window.dispatchEvent(new Event('agen-records'));
}
export function sol(lamports) {
  const v=BigInt(lamports),n=v<0n?-v:v;
  return (v<0n?'-':'')+(n/1000000000n).toString()+('.'+(n%1000000000n).toString().padStart(9,'0')).replace(/0+$/,'').replace(/\.$/,'')+' SOL';
}
export async function digest(text) {
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
export function evidenceHash(r) {
  return digest(JSON.stringify([1,r.repo,r.file,r.sha,r.sourceHash,r.results.map(x=>[x.line,x.target,x.status])]));
}
export function workerPath(row,rerun=false) {
  const q=new URLSearchParams();
  if(row.mint)q.set('mint',row.mint);
  if(row.creation||row.signature)q.set('receipt',row.creation||row.signature);
  if(rerun){q.set('repo',row.repo);q.set('file',row.file);if(row.sha)q.set('revision',row.sha);}
  return '/worker/'+(q.size?'?'+q:'');
}
