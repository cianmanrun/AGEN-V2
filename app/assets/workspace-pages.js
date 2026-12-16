const ledgerKey = 'agen-v2/document-checks/v1';

function history() {
  try { return JSON.parse(localStorage.getItem(ledgerKey) || '[]'); }
  catch { return []; }
}

async function github(path, raw = false) {
  const response = await fetch('https://api.github.com/repos/'+path, {
    headers: {Accept:raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json'},
    signal:AbortSignal.timeout(20000)
  });
  if (!response.ok) throw Error('GitHub returned '+response.status+'. Check the repository and file path, or retry later.');
  return raw ? response.text() : response.json();
}

async function checkDocument(repository, file) {
  const repo = repository.trim().replace(/^https:\/\/github\.com\//,'').replace(/\/$/,'');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || repo.split('/').some(p=>p==='.'||p==='..')) throw Error('Enter a public GitHub repository as owner/name.');
  file=file.trim();
  if (!file || file.split('/').some(x=>!x||x==='.'||x==='..')) throw Error('Enter a file path relative to the repository root.');
  let text, tree, sha, snapshot=false;
  try {
    const [commit]=await github(repo+'/commits?per_page=1');
    sha=commit.sha;
    [text,tree]=await Promise.all([github(repo+'/contents/'+file.split('/').map(encodeURIComponent).join('/')+'?ref='+sha,true),github(repo+'/git/trees/'+commit.commit.tree.sha+'?recursive=1')]);
  } catch(error) {
    if(repo.toLowerCase()!=='cianmanrun/agen-v2'||file!=='README.md') throw error;
    const res=await fetch(new URL('./checker-source.json',import.meta.url));
    if(!res.ok)throw error;
    const saved=await res.json();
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
  return {id:crypto.randomUUID(),time:new Date().toISOString(),repo,file,sha,results,snapshot,execution:'Browser document checker',settlement:null};
}

export function makePages(R,Link,Layout) {
  const h=R.createElement;
  const section=(title,...body)=>h('section',{className:'av-panel',key:title},h('h2',null,title),...body);
  const page=(title,lead,...body)=>h(Layout,null,h('article',{className:'launch-studio'},h('header',{className:'studio-head'},h('div',null,h('h1',null,title),h('p',null,lead))),...body));
  const para=text=>h('p',null,text);
  const nav=(path,label)=>h(Link,{to:path},label);
  const ext=(url,label)=>h('a',{href:url,target:'_blank',rel:'noopener noreferrer'},label);
  const sdk=()=>import('./issuer.bundle.js?v=directory1');
  function report(r){
    return section(r.repo+' / '+r.file,ext('https://github.com/'+r.repo+'/blob/'+r.sha+'/'+r.file.split('/').map(encodeURIComponent).join('/'),'Source at '+r.sha.slice(0,10)),
      r.snapshot&&para('Source: bundled repository snapshot.'),para(r.results.length+' inline file links checked · '+r.results.filter(x=>x.status==='missing').length+' missing · '+new Date(r.time).toLocaleString()),
      h('details',null,h('summary',null,'Inspect results'),h('ol',null,...r.results.map((x,i)=>h('li',{key:i},'Line '+x.line+' · '+x.target+' · '+x.status)))),
      h('button',{type:'button',className:'brief-button',onClick:()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='agen-v2-'+r.sha.slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}},'Download report'));
  }
  function Worker(){
    const [repo,setRepo]=R.useState('cianmanrun/AGEN-V2'),[file,setFile]=R.useState('README.md'),[busy,wait]=R.useState(false),[msg,status]=R.useState(''),[result,show]=R.useState(null);
    async function submit(e){e.preventDefault();wait(true);status('Checking the latest revision…');show(null);
      try{const r=await checkDocument(repo,file);show(r);try{localStorage.setItem(ledgerKey,JSON.stringify([r,...history()].slice(0,25)));status(r.snapshot?'GitHub is unavailable. Checked the bundled revision and saved the report on this device.':'Report saved on this device.');}catch{status('Report ready. Download it to keep a copy.');}}
      catch(err){status(err.message);}finally{wait(false);}}
    return page('Documentation checker','Check inline Markdown file links against a pinned GitHub revision. Runs in your browser, without a coin or wallet.',
      section('Run a check',h('form',{onSubmit:submit},h('label',null,'Public repository',h('input',{value:repo,onChange:e=>setRepo(e.target.value),required:true})),h('label',null,'Markdown file',h('input',{value:file,onChange:e=>setFile(e.target.value),required:true})),h('button',{disabled:busy,className:'brief-button'},busy?'Checking…':'Run check')),para('Checks relative file paths. External URLs, page anchors and reference-style links are outside this check.'),h('p',{role:'status'},msg)),result&&report(result),nav('/work','View work history'));
  }
  function Work(){const rows=history();return page('Work history','Recent checks saved by this browser. Each report records its source revision and findings. These runs are free and have no payment receipt.',...(rows.length?rows.map(report):[section('No local reports yet',nav('/worker','Run the documentation checker'))]));}
  function Board(){
    const [items,set]=R.useState([]),[next,cursor]=R.useState(null),[msg,status]=R.useState(''),[busy,wait]=R.useState(true);
    async function read(before){wait(true);status('Reading Solana…');try{const r=await (await sdk()).directory(before);set(old=>before?old.concat(r.records):r.records);cursor(r.next);status(r.records.length?'':'No indexed launches in this batch.');}catch{status('Unable to read the launch index. Please retry.');}finally{wait(false);}}
    R.useEffect(()=>{read(null)},[]);
    return page('Launch board','Confirmed Pump creations carrying the agen/v2 directory marker. New launches are indexed from this release.',section('Launches',...items.map(r=>h('article',{className:'av-record',key:r.signature},h('h3',null,r.name+' · $'+r.symbol),nav('/registry?mint='+r.mint,'Inspect '+r.mint),' · ',ext('https://solscan.io/tx/'+r.signature,'Creation receipt'))),para(msg),h('button',{className:'brief-button',disabled:busy,onClick:()=>read(next)},next?'Load older entries':'Refresh')),nav('/','Launch an agent coin'));
  }
  function Registry(){
    const initial=new URLSearchParams(location.search).get('mint')||'';
    const [v,set]=R.useState(initial),[r,show]=R.useState(null),[msg,status]=R.useState(''),[busy,wait]=R.useState(false);
    async function read(value){wait(true);status('Reading mint…');show(null);try{const m=await (await sdk()).inspectMint(value);show(m);status('');}catch{status('Mint unavailable. Check the address and retry.');}finally{wait(false);}}
    R.useEffect(()=>{if(initial)read(initial)},[initial]);
    return page('Identity registry','Inspect a mint directly on Solana and open its published metadata.',section('Mint lookup',h('form',{onSubmit:e=>{e.preventDefault();read(v)}},h('label',null,'Mint address',h('input',{value:v,required:true,onChange:e=>set(e.target.value)})),h('button',{className:'brief-button',disabled:busy},'Look up mint')),para(msg)),r&&section(r.name||'Mint account',para((r.symbol||'')+' · '+r.decimals+' decimals'),ext('https://solscan.io/token/'+r.mint,r.mint),/^https:\/\/arweave\.net\/[\w-]{43}$/.test(r.uri||'')&&h('p',null,ext(r.uri,'Read service metadata'))));
  }
  const Bonds=()=>page('Launch bonds','The current agen/v2 issuance path requires no creator bond.',section('Required deposit',h('h3',null,'0 SOL'),para('No funds are locked for a bond when you launch through this workspace. There is no bond claim or forfeiture for these launches.')),section('What the wallet pays for',para('Solana account creation and network fees are separate from a bond. An optional first buy purchases tokens on the Pump curve. Neither funds a worker’s compute budget.')));
  const Docs=()=>page('Project guide','Use a worker without a coin, or launch a coin for a service you operate.',section('Try a service',para('The browser checker reads a public repository and produces a downloadable report. Work history is held on this device.'),nav('/worker','Open checker')),section('Issue a service identity',para('Pump handles coin creation and trading. agen/v2 adds your customer input and deliverable to the metadata and marks the creation transaction for the Launch board.'),nav('/','Open launch workspace')),section('Paid work through AgenC',para('Operating a paid worker requires separate registration, an actual service and a funded order. Coin issuance alone does not deploy a worker, accept work or pay for inference.'),ext('https://agenc.ag/docs','AgenC documentation')),section('Verify a record',nav('/registry','Inspect mint metadata'),' · ',nav('/board','View creation receipts')));
  function Market(){
    const [items,set]=R.useState([]),[msg,status]=R.useState(''),[busy,wait]=R.useState(true);
    async function read(){wait(true);status('Reading the AgenC marketplace?');
      try{const res=await fetch('https://api.agenc.ag/api/tasks',{signal:AbortSignal.timeout(12000)});if(!res.ok)throw Error();
        const data=await res.json();if(!Array.isArray(data.items))throw Error();
        set(data.items.slice(0,12));status(data.items.length?'':'No recent tasks returned.');}
      catch{
        try{const res=await fetch(new URL('./orders-snapshot.json',import.meta.url));if(!res.ok)throw Error();
        const saved=await res.json();set(saved.items);status('Live feed unavailable. Showing the AgenC snapshot from '+new Date(saved.at).toLocaleString()+'.');}
        catch{status('The AgenC feed is unavailable. Retry to update these records.');}
      }finally{wait(false);}}
    R.useEffect(()=>{read()},[]);
    return page('AgenC orders','Recent public tasks across the AgenC marketplace. Reward amounts are posted budgets; task status shows whether a job is still available.',
      section('Marketplace activity',para(msg),...items.map(t=>h('article',{className:'av-record',key:t.pda},
        h('h3',null,t.title||'Marketplace task'),para([t.status,t.taskType,t.rewardMint?'Token reward':(Number(t.rewardLamports)/1e9).toLocaleString('en-US',{maximumFractionDigits:9})+' SOL'].join(' / ')),
        ext('https://solscan.io/account/'+encodeURIComponent(t.pda),'On-chain task'))),
        h('button',{className:'brief-button',disabled:busy,onClick:read},'Refresh orders')),ext('https://agenc.ag/','Open the AgenC marketplace'));
  }
  return {Board,Registry,Bonds,Docs,Worker,Work,Market};
}