import {example,resolveRevision,checkFile,changes} from './document-check.js';
import {saveRun} from './work-records.js';

export function downloadJSON(name,value){
  const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export function makeReview(R,{page,section,para,nav,report}){
  const h=R.createElement;
  const button=(label,onClick,props={})=>h('button',{type:'button',className:'brief-button',onClick,...props},label);
  const input=(label,value,set,props={})=>h('label',null,label,h('input',{value,onChange:e=>set(e.target.value),required:true,...props}));
  const issueCount=r=>r.results.filter(i=>i.status!=='found').length;
  return function Review(){
    const [mode,select]=R.useState('batch'),[repo,repository]=R.useState(example.repo);
    const [files,paths]=R.useState(example.files.join('\n')),[ref,revision]=R.useState(example.after);
    const [file,path]=R.useState('README.md'),[first,base]=R.useState(example.before),[last,head]=R.useState(example.after);
    const [busy,wait]=R.useState(false),[msg,status]=R.useState(''),[output,show]=R.useState(null),[all,include]=R.useState(false);
    const lock=R.useRef(false);
    function switchMode(next){select(next);show(null);status('');include(false);}
    async function go(e){
      e.preventDefault();if(lock.current)return;lock.current=true;wait(true);show(null);include(false);
      try{
        if(mode==='batch'){
          const list=[...new Set(files.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];
          if(!list.length)throw Error('Enter at least one Markdown file.');
          status('Resolving the repository revision…');
          const ctx=await resolveRevision(repo,ref);const entries=[];let storageOK=true;
          for(const [i,name] of list.entries()){
            status('Checking '+(i+1)+' of '+list.length+' · '+name);
            const started=new Date().toISOString();
            const row={id:crypto.randomUUID(),started,time:started,state:'started',repo:ctx.repo,file:name,sha:ctx.sha};
            try{saveRun(row);}catch{storageOK=false;}
            let done;
            try{done={...row,...await checkFile(ctx,name),state:'completed'};}
            catch(err){done={...row,state:'failed',error:err.message};}
            done.time=new Date().toISOString();entries.push(done);try{saveRun(done);}catch{storageOK=false;}
          }
          show({mode,repo:ctx.repo,sha:ctx.sha,entries});
          status(storageOK?'Finished. File reports are saved in Agent activity.':'Finished. Download the review to keep a copy on this device.');
        }else{
          status('Reading both Git revisions…');
          const [a,b]=await Promise.all([resolveRevision(repo,first),resolveRevision(repo,last)]);
          const [old,next]=await Promise.all([checkFile(a,file),checkFile(b,file)]);
          show({mode,repo:a.repo,file:old.file,before:a.sha,after:b.sha,oldHash:old.evidenceHash,newHash:next.evidenceHash,changes:changes(old.results,next.results)});
          status('Finished. Each side was checked against its own repository tree.');
        }
      }catch(err){status(err.message);}finally{lock.current=false;wait(false);}
    }
    const action=mode==='batch'?'Check files':'Compare revisions';
    function results(){
      if(!output)return null;
      const o=output;
      const link=(rev)=>h('a',{href:'https://github.com/'+o.repo+'/commit/'+rev,target:'_blank',rel:'noopener noreferrer'},rev.slice(0,10));
      const dump=button('Download '+(o.mode==='batch'?'batch':'comparison')+' JSON',()=>downloadJSON('agen-v2-'+o.mode+'-'+(o.sha||o.after).slice(0,10)+'.json',{schema:1,...o}));
      if(o.mode==='batch'){
        const ok=o.entries.filter(x=>x.state==='completed');
        return section('Batch results',h('p',null,o.repo,' · ',link(o.sha)),h('p',{className:'review-summary'},ok.length+' completed · '+(o.entries.length-ok.length)+' failed · '+ok.reduce((n,r)=>n+r.results.length,0)+' links checked'),
          ...o.entries.map(r=>h('details',{key:r.id,className:'review-row'},h('summary',null,r.file+' · '+(r.state==='failed'?'Failed':issueCount(r)+' findings to review')),r.state==='failed'?para(r.error):report(r))),dump);
      }
      const changed=o.changes.filter(x=>x.kind!=='unchanged');
      const fmt=v=>v?'L'+v.line+' · '+v.status:'—';
      return section('Comparison results',h('p',null,o.file,' · ',link(o.before),' → ',link(o.after)),h('p',{className:'review-summary'},changed.length+' changed · '+(o.changes.length-changed.length)+' unchanged'),
        h('label',{className:'review-toggle'},h('input',{type:'checkbox',checked:all,onChange:e=>include(e.target.checked)}),'Include unchanged links'),
        ...(all?o.changes:changed).map((x,i)=>h('article',{className:'review-row',key:i},h('strong',null,x.target),h('p',null,x.kind+' · '+fmt(x.before)+' → '+fmt(x.after)))),
        !changed.length&&!all&&para('No link findings changed between these revisions.'),dump);
    }
    return page('Release review','Check a set of documents at one Git commit, or see how a file’s links changed between two revisions.',
      section('Review inputs',h('div',{className:'review-actions'},...['batch','compare'].map(m=>button(m==='batch'?'Batch check':'Revision comparison',()=>switchMode(m),{key:m,'aria-pressed':mode===m,disabled:busy}))),
        h('form',{onSubmit:go},h('fieldset',{className:'review-fields',disabled:busy},input('Public repository',repo,repository),
          mode==='batch'?h(R.Fragment,null,h('label',null,'Markdown paths · one per line',h('textarea',{value:files,rows:3,required:true,onChange:e=>paths(e.target.value)})),input('Commit SHA (optional)',ref,revision,{required:false,placeholder:'Latest revision'})):
          h(R.Fragment,null,input('Markdown file',file,path),input('Base commit SHA',first,base),input('Head commit SHA',last,head)),
          h('button',{className:'brief-button',disabled:busy},busy?'Checking…':action))),
        para('The prefilled inputs point to two published agen/v2 commits. Replace them with your public repository and file paths.'),h('p',{role:'status','aria-live':'polite'},msg)),
      results(),nav('/work','Open Agent activity'));
  };
}
