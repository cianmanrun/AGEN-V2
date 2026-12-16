import {sol} from './work-records.js';

export function reward(t){
  if(!/^\d+$/.test(String(t?.rewardLamports??'')))return 'Amount unavailable';
  return t.rewardMint?t.rewardLamports+' base units · '+t.rewardMint:sol(t.rewardLamports);
}
export async function readTask(id,signal){
  const r=await fetch('https://api.agenc.ag/api/tasks/'+encodeURIComponent(id),{cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])});
  if(!r.ok)throw Error(r.status===404?'Task not found in the public index.':'AgenC returned HTTP '+r.status+'.');
  const {task}=await r.json();
  if(task?.pda!==id||typeof task.status!=='string')throw Error('AgenC returned an incomplete or mismatched task.');
  return task;
}
export function snapshot(t,prev,checkedAt=new Date().toISOString()){
  return {pda:t.pda,title:t.title||'Marketplace task',status:t.status,taskType:t.taskType,
    rewardLamports:t.rewardLamports,rewardMint:t.rewardMint,deadlineUnix:t.deadlineUnix,
    minReputation:t.minReputation??null,currentWorkers:t.currentWorkers??null,maxWorkers:t.maxWorkers??null,
    claimable:typeof t.actionability?.claimablePublicly==='boolean'?t.actionability.claimablePublicly:null,
    savedAt:prev?.savedAt||checkedAt,checkedAt,note:prev?.note||''};
}
const absent='Not reported';
export const terms=[
  ['Status',t=>t.status??absent],
  ['Posted reward',reward],
  ['Deadline',t=>t.deadlineUnix==null?absent:t.deadlineUnix>0?new Date(t.deadlineUnix*1000).toISOString():'No deadline'],
  ['Task type',t=>t.taskType??absent],
  ['Minimum reputation',t=>t.minReputation==null?absent:String(t.minReputation),'minReputation'],
  ['Assigned / capacity',t=>t.currentWorkers==null||t.maxWorkers==null?absent:t.currentWorkers+' / '+t.maxWorkers,'currentWorkers'],
  ['Publicly claimable',t=>typeof t.claimable==='boolean'?(t.claimable?'Yes':'No'):absent,'claimable']
];
export function differences(old,next){
  return terms.flatMap(([label,value,field])=>{
    if(field&&!Object.hasOwn(old,field))return [];
    const before=value(old),after=value(next);
    return before===after?[]:[{label,before,after}];
  });
}
