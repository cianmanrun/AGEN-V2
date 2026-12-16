import {analyze} from './review-parser.js';

const own='cianmanrun/agen-v2';
export const example={repo:'cianmanrun/AGEN-V2',before:'09e0925731207bddba78aa60032420c45a2903d7',after:'947ac41ffbd2bb8e969de12695a3c26fa13b9f89',files:['README.md','docs/document-review.md']};
let snapshots;
async function bundled(){
  if(!snapshots)snapshots=Promise.all(['review-revisions.json','checker-source.json'].map(async name=>{
    const response=await fetch(new URL(name,import.meta.url));
    if(!response.ok)throw Error('The packaged source could not be read.');
    return response.json();
  })).then(([recent,old])=>[...recent,{sha:old.sha,paths:old.paths,files:{'README.md':old.text}}]).catch(e=>{snapshots=null;throw e;});
  return snapshots;
}
async function github(path,raw=false){
  const response=await fetch('https://api.github.com/repos/'+path,{headers:{Accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json'},signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('GitHub returned '+response.status+'. Check the inputs or retry later.');
  return raw?response.text():response.json();
}
function cachedContext(repo,s){
  return {repo,sha:s.sha,tree:{tree:s.paths.map(path=>({path})),truncated:false},files:s.files,snapshot:true};
}
export async function resolveRevision(input,revision='',allowFallback=false){
  const repo=input.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'');
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo)||repo.split('/').some(p=>p==='.'||p==='..'))throw Error('Enter a public GitHub repository as owner/name.');
  const ref=revision.trim().toLowerCase();
  if(ref&&!/^[a-f0-9]{40}$/.test(ref))throw Error('Enter a full 40-character Git commit SHA.');
  const local=repo.toLowerCase()===own?await bundled():[];
  const pinned=local.find(s=>s.sha===ref);
  if(pinned)return cachedContext(repo,pinned);
  try{
    const commit=ref?await github(repo+'/commits/'+ref):(await github(repo+'/commits?per_page=1'))[0];
    if(!commit?.sha||(ref&&commit.sha!==ref))throw Error('GitHub could not resolve the requested revision.');
    const tree=await github(repo+'/git/trees/'+commit.commit.tree.sha+'?recursive=1');
    if(!Array.isArray(tree.tree))throw Error('The repository tree is unavailable.');
    return {repo,sha:commit.sha,tree,snapshot:false};
  }catch(error){
    if(!ref&&allowFallback&&local.length)return cachedContext(repo,local[0]);
    throw error;
  }
}
export async function checkFile(ctx,input){
  const file=input.trim();
  if(!file||file.split('/').some(v=>!v||v==='.'||v==='..'))throw Error('Enter a file path relative to the repository root.');
  if(!ctx.tree.truncated&&!ctx.tree.tree.some(e=>e.path===file))throw Error('File absent at the selected revision.');
  const saved=Object.hasOwn(ctx.files||{},file);
  const text=saved?ctx.files[file]:await github(ctx.repo+'/contents/'+file.split('/').map(encodeURIComponent).join('/')+'?ref='+ctx.sha,true);
  return analyze(ctx.repo,file,ctx.sha,text,ctx.tree,saved);
}
export async function checkDocument(repo,file,revision=''){
  return checkFile(await resolveRevision(repo,revision,true),file);
}

// Pair repeated targets by status first, then by occurrence in the document.
export function changes(before,after){
  const groups=new Map();
  for(const [side,rows] of [['before',before],['after',after]])for(const item of rows){
    if(!groups.has(item.target))groups.set(item.target,{before:[],after:[]});
    groups.get(item.target)[side].push(item);
  }
  const out=[];
  for(const [target,group] of groups){
    const rest=group.after.slice(),unmatched=[];
    for(const a of group.before){
      const i=rest.findIndex(b=>b.status===a.status);
      if(i<0){unmatched.push(a);continue;}
      const b=rest.splice(i,1)[0];
      out.push({target,kind:a.line===b.line?'unchanged':'moved',before:a,after:b});
    }
    for(const a of unmatched){
      const b=rest.shift();
      out.push({target,kind:b?'status changed':'removed',before:a,after:b||null});
    }
    for(const b of rest)out.push({target,kind:'added',before:null,after:b});
  }
  return out;
}
