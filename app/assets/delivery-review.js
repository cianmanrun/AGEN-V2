import {downloadJSON} from './release-review.js';
import {hashFile} from './delivery-hash.bundle.js';

const reportType='agen-v2.delivery-review.v1';
const hex=/^[0-9a-f]{64}$/;
const count=n=>n.toLocaleString('en-US');

function fileOutputs(payload){
  const plan=payload.execution;
  if(plan?.planVersion!==1||!Array.isArray(plan.outputs)||!Array.isArray(plan.artifactPolicy))return [];
  const counts=new Map();
  for(const o of plan.outputs)counts.set(o?.id,(counts.get(o?.id)||0)+1);
  return plan.outputs.flatMap(output=>{
    if(output?.kind!=='artifact'||typeof output.id!=='string'||!output.id||counts.get(output.id)!==1)return [];
    const policy=plan.artifactPolicy.find(p=>p?.id===output.artifactPolicyRef);
    if(!Array.isArray(policy?.allowedKinds)||!policy.allowedKinds.includes('file'))return [];
    if(policy.maxBytes!=null&&(!Number.isSafeInteger(policy.maxBytes)||policy.maxBytes<0))return [];
    return [{id:output.id,required:output.required===true,limit:policy.maxBytes??null,
      commitment:output.resultData?.mode==='artifact_sha256_commitment'&&output.resultData?.prefix==='artifact:sha256:'}];
  });
}
function expectedFiles(data,task,hash,outputs){
  if(data?.schema!==reportType||data.taskPda!==task||data.specHash!==hash)
    throw Error('This report belongs to a different task, specification or report format.');
  if(!Array.isArray(data.files)||!data.files.length)throw Error('This report contains no file fingerprints.');
  const files=new Map();
  for(const f of data.files){
    if(!outputs.some(o=>o.id===f?.output)||files.has(f.output)||typeof f.sha256!=='string'||!hex.test(f.sha256)||
       !Number.isSafeInteger(f.bytes)||f.bytes<0)throw Error('The report contains an invalid file record.');
    files.set(f.output,f);
  }
  return files;
}
export function makeFilePicker(R){
  const h=R.createElement;
  return function Picker({label,accept,onSelect}){
    const ref=R.useRef(null);
    return h('span',null,h('input',{hidden:true,ref,type:'file',accept,'aria-label':label,onChange:e=>{
      const file=e.target.files?.[0];e.target.value='';if(file)onSelect(file);
    }}),h('button',{type:'button',className:'desk-button',onClick:()=>ref.current.click()},label));
  };
}
export function makeDeliveryReview(R,Picker){
  const h=R.createElement;
  function Output({output,expected,onChange}){
    const [state,set]=R.useState({}),reader=R.useRef(null);
    R.useEffect(()=>()=>reader.current?.abort(),[]);
    async function select(file){
      reader.current?.abort();
      const ctrl=new AbortController();reader.current=ctrl;onChange(output.id,'busy');
      try{
        if(output.limit!==null&&file.size>output.limit)throw Error('File exceeds the specification’s '+count(output.limit)+'-byte limit.');
        set({progress:true,name:file.name});
        const checksum=await hashFile(file,ctrl.signal);
        if(ctrl.signal.aborted)return;
        const record={output:output.id,name:file.name,bytes:file.size,sha256:checksum};
        set({record});onChange(output.id,record);
      }catch(e){if(!ctrl.signal.aborted){set({error:e.message});onChange(output.id,null);}}
    }
    const file=state.record;
    const reference=expected&&file?(expected.sha256===file.sha256&&expected.bytes===file.bytes?'Matches the imported report.':'File differs from the imported report.'):null;
    return h('div',{className:'av-record'},h('h4',null,output.id+' · '+(output.required?'Required output':'Optional output')),
      h('p',null,output.limit===null?'Local file accepted.':'Maximum file size · '+count(output.limit)+' bytes'),
      h(Picker,{label:'Choose file for '+output.id,onSelect:select}),
      h('p',{role:'status'},state.error||(state.progress?'Hashing '+state.name+'…':reference||(expected?'Select a file to compare with the report.':''))),
      file&&h('div',null,h('p',null,file.name+' · '+count(file.bytes)+' bytes'),h('code',{style:{overflowWrap:'anywhere'}},(output.commitment?'artifact:sha256:':'SHA-256 · ')+file.sha256)));
  }
  return function Delivery({task,verified}){
    const outputs=R.useMemo(()=>fileOutputs(verified.payload),[verified]);
    const criteria=Array.isArray(verified.payload.acceptanceCriteria)?verified.payload.acceptanceCriteria.filter(c=>typeof c==='string'&&c.trim()):[];
    const [records,setRecords]=R.useState(new Map()),[marked,setMarked]=R.useState(new Set());
    const [reference,setReference]=R.useState(null),[message,notify]=R.useState(''),serial=R.useRef(0);
    R.useEffect(()=>()=>{serial.current++;},[]);
    function update(id,value){setRecords(prev=>{const next=new Map(prev);if(value)next.set(id,value);else next.delete(id);return next;});}
    async function importReport(file){
      const n=++serial.current;setReference(null);notify('Reading report…');
      try{
        if(file.size>1024*1024)throw Error('Report exceeds 1 MiB.');
        const map=expectedFiles(JSON.parse(await file.text()),task.pda,verified.hash,outputs);
        if(n===serial.current){setReference(map);notify('Loaded '+map.size+' file fingerprint'+(map.size===1?'':'s')+' for this task and specification.');}
      }catch(e){if(n===serial.current)notify(e instanceof SyntaxError?'Select a delivery report in JSON format.':e.message);}
    }
    const files=outputs.map(o=>records.get(o.id)).filter(f=>f&&f!=='busy');
    const required=outputs.filter(o=>o.required);
    const checked=required.filter(o=>files.some(f=>f.output===o.id)).length;
    function save(){
      downloadJSON('agen-v2-delivery-'+task.pda+'.json',{schema:reportType,taskPda:task.pda,specHash:verified.hash,
        reviewedAt:new Date().toISOString(),files,missingRequiredFileOutputs:outputs.filter(o=>o.required&&!records.get(o.id)).map(o=>o.id),
        criteria:criteria.map((text,i)=>({text,reviewedByUser:marked.has(i)}))});
    }
    if(!outputs.length&&!criteria.length)return null;
    return h('details',{className:'av-record'},h('summary',null,'Check delivery files and criteria'),
      h('p',null,'Review the files on this device. The report contains filenames, sizes and fingerprints. File contents stay in your browser.'),
      required.length>0&&h('p',{'aria-live':'polite'},checked+' of '+required.length+' required file outputs checked.'),
      !outputs.length&&h('p',null,'This specification has no supported local-file output policy.'),
      ...outputs.map(o=>h(Output,{key:o.id,output:o,expected:reference?.get(o.id),onChange:update})),
      criteria.length>0&&h('fieldset',null,h('legend',null,'Your acceptance checklist'),
        ...criteria.map((text,i)=>h('label',{key:i,className:'desk-check'},h('input',{type:'checkbox',checked:marked.has(i),onChange:e=>{
          const checked=e.target.checked;setMarked(prev=>{const next=new Set(prev);if(checked)next.add(i);else next.delete(i);return next;});
        }}),text)),h('p',null,marked.size+' of '+criteria.length+' reviewed by you.')),
      outputs.length>0&&h('div',{className:'desk-actions'},h(Picker,{label:'Compare with a delivery report',accept:'.json,application/json',onSelect:importReport}),
        h('button',{type:'button',className:'desk-button',disabled:!files.length||[...records.values()].includes('busy'),onClick:save},'Download delivery report')),
      h('p',{role:'status'},message),h('p',null,'Task submission and buyer acceptance take place on AgenC.'));
  };
}
