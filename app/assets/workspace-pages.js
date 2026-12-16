import {makeProof} from './share-proof.js';
import {digest,evidenceHash,saveRun} from './work-records.js';
import {makeDashboard} from './agent-dashboard.js';
import {makeMarket} from './order-index.js';

async function github(path, raw = false) {
  const response = await fetch('https://api.github.com/repos/'+path, {
    headers: {Accept:raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json'},
    signal:AbortSignal.timeout(20000)
  });
  if (!response.ok) throw Error('GitHub returned '+response.status+'. Check the repository and file path, or retry later.');
  return raw ? response.text() : response.json();
}

async function checkDocument(repository, file, revision='') {
  const repo = repository.trim().replace(/^https:\/\/github\.com\//,'').replace(/\/$/,'');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || repo.split('/').some(p=>p==='.'||p==='..')) throw Error('Enter a public GitHub repository as owner/name.');
  file=file.trim();
  if (!file || file.split('/').some(x=>!x||x==='.'||x==='..')) throw Error('Enter a file path relative to the repository root.');
  if(revision&&!/^[0-9a-f]{40}$/.test(revision))throw Error('Enter a full 40-character Git commit SHA.');
  let text, tree, sha, snapshot=false;
  try {
    const commit=revision?await github(repo+'/commits/'+revision):(await github(repo+'/commits?per_page=1'))[0];
    sha=commit.sha;
    if(revision&&sha!==revision)throw Error('The source revision did not match.');
    [text,tree]=await Promise.all([github(repo+'/contents/'+file.split('/').map(encodeURIComponent).join('/')+'?ref='+sha,true),github(repo+'/git/trees/'+commit.commit.tree.sha+'?recursive=1')]);
  } catch(error) {
    if(repo.toLowerCase()!=='cianmanrun/agen-v2'||file!=='README.md') throw error;
    const res=await fetch(new URL('./checker-source.json',import.meta.url));
    if(!res.ok)throw error;
    const saved=await res.json();
    if(revision&&revision!==saved.sha)throw error;
    sha=saved.sha;text=saved.text;tree={tree:saved.paths.map(path=>({path})),truncated:false};snapshot=true;
  }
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

export function makePages(R,Link,Layout) {
  const h=R.createElement;
  const section=(title,...body)=>h('section',{className:'av-panel',key:title},h('h2',null,title),...body);
  const page=(title,lead,...body)=>h(Layout,null,h('article',{className:'launch-studio'},h('header',{className:'studio-head'},h('div',null,h('h1',null,title),h('p',null,lead))),...body));
  const para=text=>h('p',null,text);
  const nav=(path,label)=>h(Link,{to:path},label);
  const ext=(url,label)=>h('a',{href:url,target:'_blank',rel:'noopener noreferrer'},label);
  const sdk=()=>import('./issuer.bundle.js?v=work3');
  const {Share,Proof}=makeProof(R,checkDocument,{page,section,para,ext,nav});
  function report(r){
    return section(r.repo+' / '+r.file,ext('https://github.com/'+r.repo+'/blob/'+r.sha+'/'+r.file.split('/').map(encodeURIComponent).join('/'),'Source at '+r.sha.slice(0,10)),
      r.agent&&h('p',null,'Agent account: ',ext('https://solscan.io/account/'+r.agent,r.agent)),r.mint&&h('p',null,'Coin: ',ext('https://solscan.io/token/'+r.mint,r.mint)),
      r.evidenceHash&&h('details',null,h('summary',null,'Evidence fingerprints'),para('Source text SHA-256 · '+r.sourceHash),para('Work evidence SHA-256 · '+r.evidenceHash)),
      r.snapshot&&para('Source: bundled repository snapshot.'),para(r.results.length+' inline file links checked · '+r.results.filter(x=>x.status==='missing').length+' missing · '+new Date(r.time).toLocaleString()),
      h('details',null,h('summary',null,'Inspect results'),h('ol',null,...r.results.map((x,i)=>h('li',{key:i},'Line '+x.line+' · '+x.target+' · '+x.status)))),
      h('button',{type:'button',className:'brief-button',onClick:()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='agen-v2-'+r.sha.slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}},'Download report'),r.evidenceVersion===1&&r.evidenceHash&&h(Share,{record:r}));
  }
  function Worker(){
    const query=new URLSearchParams(location.search);
    const [revision,setRevision]=R.useState(query.get('revision')||''),[repo,setRepo]=R.useState(query.get('repo')||'cianmanrun/AGEN-V2'),[file,setFile]=R.useState(query.get('file')||'README.md'),[busy,wait]=R.useState(false),[msg,status]=R.useState(''),[result,show]=R.useState(null);
    const mint=new URLSearchParams(location.search).get('mint');
    const receipt=new URLSearchParams(location.search).get('receipt')||'';
    const [manual,setManual]=R.useState('');
    const [identity,setIdentity]=R.useState(null),[identityError,fail]=R.useState(''),[attempt,retry]=R.useState(0);
    R.useEffect(()=>{
      let current=true;setIdentity(null);fail('');show(null);
      if(mint)sdk().then(api=>api.readService(mint,receipt||manual.trim())).then(agent=>{if(current)setIdentity({...agent,mint});}).catch(()=>{if(current)fail('Could not verify a launch receipt. Open this agent from the board or enter its creation signature below.');});
      return ()=>{current=false};
    },[mint,receipt,attempt]);
    const bound=identity&&identity.mint===mint&&(!receipt||receipt===identity.signature);
    R.useEffect(()=>{setRepo(query.get('repo')||'cianmanrun/AGEN-V2');setFile(query.get('file')||'README.md');setRevision(query.get('revision')||'');show(null);status('');},[location.search]);
    const inFlight=R.useRef(false);
    async function submit(e){
      e.preventDefault();
      if(inFlight.current||(mint&&!bound))return;
      inFlight.current=true;wait(true);status('Reading repository evidence…');show(null);
      const started=new Date().toISOString();
      const record={id:crypto.randomUUID(),started,time:started,state:'started',repo:repo.trim(),file:file.trim(),sha:revision.trim()||null,mint:mint||null,agent:bound?identity.agent||null:null,creation:bound?identity.signature:null};
      try{saveRun(record);}catch{}
      try{
        const result=await checkDocument(repo,file,revision.trim());
        const done={...record,...result,state:'completed',time:new Date().toISOString()};
        show(done);
        try{saveRun(done);status('Completed. The report is saved on this device.');}catch{status('Completed. Download the report to keep a copy.');}
      }catch(err){
        try{saveRun({...record,state:'failed',time:new Date().toISOString(),error:err.message});}catch{}
        status(err.message);
      }finally{inFlight.current=false;wait(false);}
    }
    return page(mint?'Coin agent · documentation checker':'Documentation checker','Check inline Markdown file links against a pinned GitHub revision. Runs in your browser, without a coin or wallet.',
      mint&&section('Agent identity',ext('https://solscan.io/token/'+encodeURIComponent(mint),'Inspect mint'),bound?h('div',null,h('p',null,ext('https://solscan.io/tx/'+identity.signature,'Verified coin creation')),h('p',null,identity.agent?ext('https://solscan.io/account/'+identity.agent,'Registered AgenC account'):'Browser worker. AgenC registration was not included at launch.')):para(identityError||'Verifying the launch receipt on Solana...'),identityError&&!receipt&&h('label',null,'Creation signature',h('input',{value:manual,onChange:e=>setManual(e.target.value)})),identityError&&h('button',{type:'button',className:'brief-button',onClick:()=>retry(n=>n+1)},'Retry verification')),
      section('Run a check',h('form',{onSubmit:submit},h('label',null,'Public repository',h('input',{value:repo,onChange:e=>setRepo(e.target.value),required:true})),h('label',null,'Markdown file',h('input',{value:file,onChange:e=>setFile(e.target.value),required:true})),h('label',null,'Commit SHA (optional)',h('input',{value:revision,maxLength:40,placeholder:'Latest revision',onChange:e=>setRevision(e.target.value)})),h('button',{disabled:busy||(!!mint&&!bound),className:'brief-button'},busy?'Checking…':'Run check')),para('Checks relative file paths. External URLs, page anchors and reference-style links are outside this check.'),h('p',{role:'status'},msg)),result&&report(result),nav(mint?'/work/?mint='+mint+(identity?.signature?'&receipt='+identity.signature:''):'/work','View work history'));
  }
  function VerifyFile(){
    const [message,status]=R.useState(''),[busy,wait]=R.useState(false);
    async function verifyFile(file){
      if(!file)return;
      wait(true);status('Replaying the pinned revision…');
      try{
        if(file.size>5000000)throw Error('Choose a report under 5 MB.');
        const r=JSON.parse(await file.text());
        if(r.evidenceVersion!==1||!Array.isArray(r.results)||!r.sha||typeof r.repo!=='string'||typeof r.file!=='string'||r.evidenceHash!==await evidenceHash(r))throw Error('Invalid or modified evidence. Use a report with a version 1 fingerprint.');
        const actual=await checkDocument(r.repo,r.file,r.sha);
        if(actual.evidenceHash!==r.evidenceHash)throw Error('Replay mismatch: source text or link findings differ.');
        status('Verified: source text and link findings match commit '+actual.sha+' ('+(actual.snapshot?'bundled snapshot':'GitHub')+').');
      }catch(e){status(e.message);}finally{wait(false);}
    }
    return section('Verify a work report',para('Choose a downloaded JSON report to replay its source revision and compare the SHA-256 fingerprint of the input and findings.'),h('label',null,'Report file',h('input',{type:'file',accept:'.json,application/json',disabled:busy,onChange:e=>{const f=e.target.files[0];e.target.value='';verifyFile(f);}})),h('p',{role:'status'},message));
  }
  const Work=makeDashboard(R,{page,section,para,nav,ext,sdk,report,verifyPanel:()=>h(VerifyFile)});
  function Board(){
    const [items,set]=R.useState([]),[next,cursor]=R.useState(null),[msg,status]=R.useState(''),[busy,wait]=R.useState(true);
    async function read(before){wait(true);status('Reading Solana…');try{const r=await (await sdk()).directory(before);set(old=>before?old.concat(r.records):r.records);cursor(r.next);status(r.records.length?'':'No indexed launches in this batch.');}catch{status('Unable to read the launch index. Please retry.');}finally{wait(false);}}
    R.useEffect(()=>{read(null)},[]);
    return page('Launch board','Confirmed Pump creations carrying the agen/v2 directory marker. New launches are indexed from this release.',section('Launches',...items.map(r=>h('article',{className:'av-record',key:r.signature},h('h3',null,r.name+' · $'+r.symbol),nav('/registry?mint='+r.mint,'Inspect '+r.mint),' / ',nav('/worker/?mint='+r.mint+'&receipt='+r.signature,'Run worker'),' · ',nav('/work/?mint='+r.mint+'&receipt='+r.signature,'Activity and costs'),' · ',ext('https://solscan.io/tx/'+r.signature,'Creation receipt'))),para(msg),h('button',{className:'brief-button',disabled:busy,onClick:()=>read(next)},next?'Load older entries':'Refresh')),nav('/','Launch an agent coin'));
  }
  function Registry(){
    const initial=new URLSearchParams(location.search).get('mint')||'';
    const [v,set]=R.useState(initial),[r,show]=R.useState(null),[msg,status]=R.useState(''),[busy,wait]=R.useState(false);
    async function read(value){wait(true);status('Reading mint…');show(null);try{const m=await (await sdk()).inspectMint(value);show(m);status('');}catch{status('Mint unavailable. Check the address and retry.');}finally{wait(false);}}
    R.useEffect(()=>{if(initial)read(initial)},[initial]);
    return page('Identity registry','Inspect a mint directly on Solana and open its published metadata.',section('Mint lookup',h('form',{onSubmit:e=>{e.preventDefault();read(v)}},h('label',null,'Mint address',h('input',{value:v,required:true,onChange:e=>set(e.target.value)})),h('button',{className:'brief-button',disabled:busy},'Look up mint')),para(msg)),r&&section(r.name||'Mint account',nav('/worker/?mint='+r.mint,'Check AgenC registration and open worker'),para((r.symbol||'')+' · '+r.decimals+' decimals'),ext('https://solscan.io/token/'+r.mint,r.mint),/^https:\/\/arweave\.net\/[\w-]{43}$/.test(r.uri||'')&&h('p',null,ext(r.uri,'Read service metadata'))));
  }
  const Bonds=()=>page('Launch bonds','The current agen/v2 issuance path requires no creator bond.',section('Required deposit',h('h3',null,'0 SOL'),para('agen/v2 charges no creator bond. AgenC separately requires a registration stake. The launch form reads the current amount from its protocol account before wallet approval.')),section('What the wallet pays for',para('Solana account creation and network fees are separate from a bond. An optional first buy purchases tokens on the Pump curve. Neither funds a worker’s compute budget.')));
  const Docs=()=>page('Project guide','Use a worker without a coin, or launch a coin for a service you operate.',section('Try a service',para('The browser checker reads a public repository and produces a downloadable report. Work history is held on this device.'),nav('/worker','Open checker'),' · ',nav('/work','Activity, costs and report verification')),section('Issue a service identity',para('Pump handles coin creation and trading. agen/v2 adds your customer input and deliverable to the metadata and provides a run link tied to the verified creation receipt. Registration with the AgenC protocol is optional and depends on its mainnet launch controls.'),nav('/','Open launch workspace')),section('Paid work through AgenC',para('Each coin launched here includes an on-demand browser checker. To accept paid marketplace work, the operator must run a service, claim an eligible order and submit the agreed result through AgenC.'),ext('https://agenc.ag/docs','AgenC documentation')),section('Replay a report',para('Download the JSON after a run, then open Agent activity and choose Verify a work report. The checker rereads the original Git revision and compares the source and findings. Activity and operator-entered costs are stored on the current device.'),nav('/work','Verify a report')),section('Share evidence',para('Choose Copy replay link or Download result card beneath a completed report. A reader can replay the public commit on another device. The QR code on the card opens the same replay when the URL fits.'),nav('/proof','Open shared evidence')),section('Verify a record',nav('/registry','Inspect mint metadata'),' · ',nav('/board','View creation receipts')));
  const Market=makeMarket(R,{page,section,para,ext});
  return {Board,Registry,Bonds,Docs,Worker,Work,Market,Proof};
}