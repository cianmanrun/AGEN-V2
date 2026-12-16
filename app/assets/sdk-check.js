import {$,readAPI,classifyVersion,download,table} from './integration-data.js';
let matrix,file,audit,active,fileSequence=0,issue='';
function render(){
  audit=null;$('results').hidden=true;$('download').disabled=true;
  if(issue){$('state').textContent=issue;return;}
  if(!matrix)return;
  if(!file){$('state').textContent='Official matrix loaded. Choose a lockfile to check installed versions.';return;}
  const packages=new Map(matrix.data.packages.map(row=>[row.package,row])),results=[];
  for(const [path,entry] of Object.entries(file.packages)){
    if(!path||!entry||typeof entry!=='object')continue;
    const at=path.lastIndexOf('node_modules/');if(at<0)continue;
    const resolved=entry.link?file.packages[entry.resolved]:entry;
    const name=typeof resolved?.name==='string'?resolved.name:path.slice(at+'node_modules/'.length),record=packages.get(name);
    if(!record&&!name.startsWith('@tetsuo-ai/'))continue;
    const version=resolved?.version??null,supported=record?.supported??null;
    results.push({name,path,version,supported,status:record?classifyVersion(version,supported):'Unlisted in matrix'});
  }
  results.sort((a,b)=>a.name.localeCompare(b.name)||a.path.localeCompare(b.path));
  audit={checkedAt:new Date().toISOString(),matrixSource:matrix.source,matrixReadAt:matrix.readAt,registryCheckedAt:matrix.data.releaseGate?.registryCheckedAt??null,lockfileVersion:file.lockfileVersion,results};
  const inside=results.filter(r=>r.status==='In range').length,outside=results.filter(r=>r.status==='Outside range').length;
  $('summary').textContent=results.length?inside+' in range · '+outside+' outside range · '+(results.length-inside-outside)+' need review. Each installed copy is checked separately.':'No AgenC packages from the matrix or the @tetsuo-ai scope were found in this lockfile.';
  $('findings').replaceChildren();
  if(results.length)$('findings').append(table(['Package and location','Installed','Supported','Result'],results.map(r=>[r.path+(r.path.endsWith(r.name)?'':' ('+r.name+')'),r.version??'Unknown',r.supported??'Not listed',r.status])));
  $('results').hidden=false;$('download').disabled=false;$('state').textContent='Local check complete.';
}
async function refresh(){
  active?.abort();const c=new AbortController();active=c;matrix=null;audit=null;
  $('refresh').disabled=true;$('results').hidden=true;$('matrix').replaceChildren();$('gate').textContent='';$('state').textContent='Reading the official release matrix…';
  try{
    const response=await readAPI('/api/versions',c.signal);
    if(response.data?.schema!=='agenc.versions.v1'||!Array.isArray(response.data.packages)||!response.data.packages.every(p=>p&&typeof p.package==='string'&&typeof p.supported==='string'))throw Error('AgenC returned an unrecognized matrix format.');
    matrix=response;const g=matrix.data.releaseGate??{};
    $('gate').textContent='Target protocol revision '+(g.targetSurfaceRevision??'unknown')+' · registry checked '+(g.registryCheckedAt??'date unavailable')+'. '+(g.allTargetsPublished===true?'All publication targets are listed as published.':g.allTargetsPublished===false?'Some publication targets are still pending.':'Publication status unavailable.')+' On-chain activation is a separate check.';
    $('matrix').append(table(['Package','Current','Supported','Target','Publication'],matrix.data.packages.map(p=>[p.package,p.current,p.supported,p.target,p.targetPublished===true?'Published':p.targetPublished===false?'Pending':'Unknown'])));
    render();
  }catch(error){if(!c.signal.aborted)$('state').textContent=error.message;}
  finally{if(!c.signal.aborted)$('refresh').disabled=false;}
}
$('lockfile').onchange=async event=>{
  const seq=++fileSequence;file=null;issue='';audit=null;$('results').hidden=true;
  try{const input=event.target.files[0];if(!input){render();return;}if(input.size>20*1024*1024)throw Error('Choose a lockfile under 20 MiB.');
    const parsed=JSON.parse(await input.text());if(seq!==fileSequence)return;
    if(![2,3].includes(parsed?.lockfileVersion)||!parsed.packages||typeof parsed.packages!=='object'||Array.isArray(parsed.packages))throw Error('Choose an npm package-lock.json with lockfileVersion 2 or 3.');
    file=parsed;
  }catch(error){if(seq!==fileSequence)return;issue=error instanceof SyntaxError?'The selected file is not valid JSON.':error.message;}
  render();
};
$('download').onclick=()=>audit&&download('agenc-sdk-compatibility.json',audit);
$('lockfile').disabled=false;$('refresh').onclick=refresh;refresh();