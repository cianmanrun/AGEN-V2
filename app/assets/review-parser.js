import {digest,evidenceHash} from './work-records.js';
export async function analyze(repo,file,sha,text,tree,snapshot){
  const paths=new Set(tree.tree.map(x=>x.path));
  const results=[];
  let fence='';
  for(const [index,line] of text.split(/\r?\n/).entries()){
    const marker=line.match(/^\s*(`{3,}|~{3,})/);
    if(marker){if(!fence)fence=marker[1];else if(marker[1][0]===fence[0]&&marker[1].length>=fence.length)fence='';continue;}
    if(fence)continue;
    for(const match of line.matchAll(/\[[^\]]*\]\(\s*(?:<([^>]+)>|([^\s)]+))(?:\s+["'][^)]*["'])?\s*\)/g)){
      const target=match[1]||match[2];
      if (/^(?:[\w+.-]+:|\/\/|#|\?)/.test(target))continue;
      let path;
      try { path=decodeURIComponent(new URL(target,'https://repo.invalid/'+file).pathname).replace(/^\/|\/$/g,''); }
      catch { results.push({line:index+1,target,status:'invalid'}); continue; }
      results.push({line:index+1,target,status:!path||paths.has(path)?'found':tree.truncated?'unverified':'missing'});
    }
  }
  const record={repo,file,sha,results,snapshot,sourceHash:await digest(text),execution:'Browser document checker',settlement:null};
  return {...record,evidenceVersion:1,evidenceHash:await evidenceHash(record)};
}
