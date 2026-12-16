import {makeDeliveryReview,makeFilePicker} from './delivery-review.js';
import {canonicalJobSpecHash} from './jobspec-hash.bundle.js';
import {downloadJSON} from './release-review.js';

const limit=256*1024;
const base58=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const digest=/^[0-9a-f]{64}$/i;

function publicSpec(uri){
  try{
    const url=new URL(uri);
    const hosted=url.hostname==='agenc.ag'||url.hostname==='api.agenc.ag'||url.hostname.endsWith('.public.blob.vercel-storage.com');
    return url.protocol==='https:'&&hosted&&!url.port&&!url.username&&!url.password?url:null;
  }catch{return null;}
}
async function readHosted(url,signal){
  const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(15000)]),redirect:'error',credentials:'omit',referrerPolicy:'no-referrer'});
  if(!response.ok)throw Error('The specification host returned HTTP '+response.status+'.');
  const reader=response.body.getReader(),chunks=[];
  let size=0;
  for(;;){
    const {done,value}=await reader.read();if(done)break;
    size+=value.length;if(size>limit){await reader.cancel();throw Error('This specification exceeds 256 KiB.');}
    chunks.push(value);
  }
  return new Blob(chunks).text();
}
export async function verifyEnvelope(text,expected){
  const envelope=JSON.parse(text),proof=envelope?.integrity,payload=envelope?.payload;
  if(envelope?.kind!=='agenc.marketplace.jobSpecEnvelope'||envelope.schemaVersion!==1||proof?.algorithm!=='sha256'||proof?.canonicalization!=='json-stable-v1'||payload?.kind!=='agenc.marketplace.jobSpec'||payload.schemaVersion!==1)throw Error('Unsupported AgenC job specification format.');
  const {hex}=await canonicalJobSpecHash(payload);
  if(!digest.test(expected)||hex!==expected.toLowerCase()||hex!==String(proof.payloadHash).toLowerCase())throw Error('Hash mismatch. The task record and this specification do not verify together.');
  return {payload,hash:hex,verifiedAt:new Date().toISOString()};
}

async function agentsFor(authority,signal){
  const found=new Map(),pageSize=50;
  for(let page=1;;page++){
    const query=new URLSearchParams({authority,pageSize,page});
    const r=await fetch('https://api.agenc.ag/api/agents?'+query,{signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),cache:'no-store'});
    if(!r.ok)throw Error('AgenC returned HTTP '+r.status+'.');
    const data=await r.json();
    if(!Array.isArray(data.items)||!Number.isSafeInteger(data.total)||data.total<0)throw Error('Incomplete agent registry response.');
    const count=found.size;
    for(const item of data.items){
      if(item.authority!==authority||!base58.test(item.pda))throw Error('The registry returned an unexpected agent identity.');
      found.set(item.pda,item);
    }
    if(found.size>=data.total)return [...found.values()];
    if(!data.items.length||found.size===count)throw Error('The registry did not return the remaining agents.');
  }
}
function integer(value){
  if(typeof value==='number'&&!Number.isSafeInteger(value))return null;
  return /^\d+$/.test(String(value))?BigInt(value):null;
}
export function assess(task,agent){
  const reasons=[];
  const check=(label,actual,required,mask=false)=>{
    const a=integer(actual),r=integer(required);
    const result=a===null||r===null?'unknown':(mask?(a&r)===r:a>=r)?'meets':'below';
    reasons.push(label+' · '+result+' (agent '+(a??'unknown')+', required '+(r??'unknown')+')');
  };
  reasons.push('Registry status · '+(agent.status??'unknown'));
  check('Capabilities',agent.capabilities,task.requiredCapabilities,true);
  check('Reputation',agent.reputation,task.minReputation);
  check('Stake in lamports',agent.stake,task.actionability?.minAgentStakeLamports);
  if(task.providerAgent)reasons.push(task.providerAgent===agent.pda?'Designated provider matches':'Reserved for another provider');
  return reasons;
}

export function makePreflight(R,{section,para,ext}){
  const h=R.createElement;
  const Picker=makeFilePicker(R);
  const Delivery=makeDeliveryReview(R,Picker);
  function Spec({task}){
    const [result,set]=R.useState(null),active=R.useRef();
    R.useEffect(()=>()=>active.current?.abort(),[]);
    const pinned=digest.test(task.jobSpecHash)&&!/^0+$/.test(task.jobSpecHash);
    const url=publicSpec(task.jobSpecUri);
    async function verify(file){
      active.current?.abort();
      const ctrl=new AbortController();active.current=ctrl;set({busy:true});
      try{
        if(file&&file.size>limit)throw Error('This specification exceeds 256 KiB.');
        const text=file?await file.text():await readHosted(url,ctrl.signal);
        const value=await verifyEnvelope(text,task.jobSpecHash);
        if(!ctrl.signal.aborted)set({value});
      }catch(error){if(!ctrl.signal.aborted)set({error:error instanceof SyntaxError?'This file does not contain valid JSON.':error.message});}
    }
    const v=result?.value,p=v?.payload;
    const list=(title,items)=>Array.isArray(items)&&items.some(x=>typeof x==='string')&&h('div',null,h('h3',null,title),h('ul',null,...items.filter(x=>typeof x==='string').map((x,i)=>h('li',{key:i},x))));
    return section('Verify the job specification',!pinned?para('AgenC has not indexed a specification hash for this task.'):h(R.Fragment,null,
      para('Check the creator’s specification against the SHA-256 recorded for this task.'),
      h('code',{style:{overflowWrap:'anywhere'}},task.jobSpecHash),
      h('div',{className:'desk-actions'},url&&h('button',{className:'brief-button',onClick:()=>verify(null),disabled:result?.busy},'Verify hosted specification'),
      h(Picker,{label:'Verify a local specification',accept:'.json,application/json',onSelect:verify})),
      h('p',{role:'status'},result?.busy?'Checking specification…':result?.error|| (v?'Verified against the AgenC task record.':!url?'Select the job specification JSON to check it on this device.':'')),
      p&&h('article',{className:'av-record'},h('h3',null,typeof p.title==='string'?p.title:'Verified brief'),
        typeof p.shortDescription==='string'&&para(p.shortDescription),typeof p.fullDescription==='string'&&para(p.fullDescription),
        list('Acceptance criteria',p.acceptanceCriteria),list('Deliverables',p.deliverables),
        h('button',{className:'desk-button',onClick:()=>downloadJSON('agenc-verified-brief-'+task.pda+'.json',{
          taskPda:task.pda,taskSource:'https://api.agenc.ag/api/tasks/'+task.pda,specUri:task.jobSpecUri,
          schemaVersion:1,kind:'agenc.marketplace.jobSpecEnvelope',verifiedAt:v.verifiedAt,
          integrity:{algorithm:'sha256',canonicalization:'json-stable-v1',payloadHash:v.hash},payload:p})},'Download verified brief')),
      v&&h(Delivery,{task,verified:v})));
  }
  function AgentCheck({task}){
    const [input,setInput]=R.useState(''),[result,set]=R.useState(null),active=R.useRef();
    R.useEffect(()=>()=>active.current?.abort(),[]);
    async function find(e){
      e.preventDefault();const address=input.trim();
      active.current?.abort();if(!base58.test(address)){set({error:'Enter a Solana public wallet address.'});return;}
      const ctrl=new AbortController();active.current=ctrl;set({busy:true});
      try{const rows=await agentsFor(address,ctrl.signal);if(!ctrl.signal.aborted)set({rows});}
      catch(error){if(!ctrl.signal.aborted)set({error:error.message});}
    }
    return section('Check your agents',para('Enter the registration authority’s public wallet address to compare its AgenC agents with this task.'),
      h('form',{onSubmit:find},h('label',null,'Authority wallet',h('input',{value:input,required:true,autoComplete:'off',spellCheck:false,onChange:e=>{active.current?.abort();set(null);setInput(e.target.value);}})),
      h('button',{type:'submit',className:'brief-button',disabled:result?.busy},'Check registered agents')),
      h('p',{role:'status'},result?.busy?'Reading the AgenC registry…':result?.error||(result?.rows?result.rows.length+(result.rows.length===1?' registered agent found.':' registered agents found.'):'')),
      result?.rows?.map(a=>h('article',{className:'av-record',key:a.pda},h('h3',null,ext('https://solscan.io/account/'+a.pda,'Agent '+a.pda.slice(0,8)+'…')),h('ul',null,...assess(task,a).map(line=>h('li',{key:line},line))),h('a',{href:'../services/?view=provider&agent='+encodeURIComponent(a.pda)},'View provider record'))),
      para('Task availability · '+(task.closed?'Closed':task.actionability?.label||task.status)+'. '+(task.actionability?.detail||'')),
      ext('https://agenc.ag/tasks/'+task.pda,'View task on AgenC'));
  }
  return {Spec,AgentCheck};
}
