export function makeProof(R,checkDocument,{page,section,para,ext,nav}){
  const h=R.createElement;
  function shareUrl(r){
    const url=new URL('../proof/',import.meta.url);
    url.hash=new URLSearchParams({v:'1',repo:r.repo,file:r.file,rev:r.sha,hash:r.evidenceHash}).toString();
    return url.href;
  }
  function Share({record}){
    const [manual,setManual]=R.useState(false),[msg,status]=R.useState(''),[busy,wait]=R.useState(false);
    const url=shareUrl(record);
    async function copy(){
      try{await navigator.clipboard.writeText(url);status('Replay link copied.');}
      catch{setManual(true);status('Select the replay link to copy it.');}
    }
    async function exportPng(){
      wait(true);status('');
      try{const mod=await import('./report-card.bundle.js');await mod.downloadCard(record,url);status('Result card downloaded.');}
      catch(e){status(e.message||'Export unavailable. Please retry.');}finally{wait(false);}
    }
    return h('div',{className:'proof-share'},h('div',{className:'av-controls'},
      h('a',{href:url},'Open replay'),h('button',{type:'button',onClick:copy},'Copy replay link'),
      h('button',{type:'button',onClick:exportPng,disabled:busy},busy?'Preparing PNG…':'Download result card')),
      manual&&h('input',{value:url,readOnly:true,'aria-label':'Replay link',onFocus:e=>e.target.select()}),h('p',{role:'status'},msg));
  }
  function Proof(){
    const [frag,setFrag]=R.useState(location.hash),[state,change]=R.useState(null);
    const seq=R.useRef(0);
    R.useEffect(()=>{
      const handle=()=>{seq.current++;setFrag(location.hash);change(null);};
      window.addEventListener('hashchange',handle);return ()=>{seq.current++;window.removeEventListener('hashchange',handle);};
    },[]);
    const q=new URLSearchParams(frag.slice(1)),repo=q.get('repo')||'',file=q.get('file')||'',rev=q.get('rev')||'',hash=q.get('hash')||'';
    const valid=q.get('v')==='1'&&/^[\w.-]+\/[\w.-]+$/.test(repo)&&repo.split('/').every(x=>x!=='.'&&x!=='..')&&file.trim()&&file.split('/').every(s=>s&&s!=='.'&&s!=='..')&&/^[0-9a-f]{40}$/.test(rev)&&/^[0-9a-f]{64}$/.test(hash);
    async function run(){
      const attempt=++seq.current;
      change({phase:'busy'});
      try{
        const r=await checkDocument(repo,file,rev);
        if(attempt===seq.current)change({phase:r.evidenceHash===hash?'match':'mismatch',r});
      }catch(e){if(attempt===seq.current)change({phase:'error',error:e.message});}
    }
    if(!valid)return page('Replay a work report',frag?'This link is incomplete or unsupported.':'Open a replay link from a completed documentation check.',section('Get a replay link',para('Run a check, then choose Copy replay link beneath the results.'),nav('/worker','Open the checker')));
    const source='https://github.com/'+repo+'/blob/'+rev+'/'+file.split('/').map(encodeURIComponent).join('/');
    return page('Replay a work report','Check the source and link findings at the exact Git commit shared with you.',
      section(repo,para(file),ext(source,'Inspect commit '+rev.slice(0,12)),h('details',null,h('summary',null,'Expected evidence fingerprint'),para(hash)),
        h('button',{type:'button',className:'brief-button',disabled:state?.phase==='busy',onClick:run},state?.phase==='busy'?'Checking revision…':'Verify shared report'),
        h('p',{role:'status'},state?.phase==='match'?'Verified match. The replay reproduced the shared fingerprint.':state?.phase==='mismatch'?'Mismatch. The new fingerprint differs from the shared value.':state?.error||'')),
      state?.r&&section('Replay results',para('Source · '+(state.r.snapshot?'Bundled repository snapshot':'GitHub')),para('Computed SHA-256 · '+state.r.evidenceHash),
        h('ol',null,...state.r.results.map((r,i)=>h('li',{key:i},'Line '+r.line+' · '+r.target+' · '+r.status))),!state.r.results.length&&para('No relative inline file links found.'),
        state.phase==='match'&&h(Share,{record:state.r})));
  }
  return {Share,Proof};
}
