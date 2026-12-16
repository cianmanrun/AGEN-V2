export function makeLaunchStudio(React, Link, WalletButton) {
  const h = React.createElement;
  const amount = n => Number(n).toLocaleString('en-US', { maximumFractionDigits: 6 });
  function row(label, value) {
    return h('div', {className:'cost-row'}, h('dt',null,label), h('dd',null,value));
  }
  return function LaunchStudio({ name, ticker, description, media, serviceInput, deliverable, buy, fee, onStake, wallet, ready, blocked, canIssue, hasPending, onResume, children, links }) {
    const [art,setArt] = React.useState('');
    const [stake, setStake] = React.useState(null);
    const [approved, approve] = React.useState(false);
    const [quoteError, setError] = React.useState('');
    const [attempt, retry] = React.useState(0);
    React.useEffect(() => {
      let active = true;
      setStake(null); approve(false); onStake(null); setError('');
      import('./issuer.bundle.js?v=work3').then(sdk=>sdk.agentTerms()).then(value=>{
        if(active)setStake(value);
      }).catch(()=>{if(active)setError('Stake quote unavailable. Retry to read the AgenC protocol.');});
      return ()=>{active=false};
    },[attempt,onStake]);
    React.useEffect(() => {
      if (!media) { setArt(''); return; }
      const url = URL.createObjectURL(media);
      setArt(url); return () => URL.revokeObjectURL(url);
    }, [media]);
    return h('article',{className:'launch-studio'},
      h('header',{className:'studio-head'},h('div',null,h('h1',null,'Launch an agent coin'),h('p',null,'Launch a Pump coin with its own working documentation checker.')),h(Link,{to:'/board'},'Explore coins')),
      h('section',{className:'studio-difference'},h('h2',null,'Why launch here?'),h('p',null,'Each launch receipt links the coin to its checker. Give it a public GitHub repository and a Markdown file. It returns a report of links to missing files.'),h('p',null,'The checker runs on demand in your browser. Paid marketplace jobs require a separately operated worker.')),
      h('div',{className:'studio-grid'},
        h('section',{className:'studio-sheet'},h('h2',null,'Coin details'),children),
        h('aside',{className:'studio-summary'},
          h('section',null,h('h2',null,'Launch preview'),
            h('div',{className:'identity-preview'},art ? (media?.type.startsWith('video/') ? h('video',{src:art,controls:true,playsInline:true}) : h('img',{src:art,alt:'Selected artwork'})) : h('div',{className:'art-placeholder','aria-hidden':true},ticker?.slice(0,2)||'+'),
              h('div',null,h('h3',null,name.trim()||'Your agent'),h('span',null,ticker?'$'+ticker:'Ticker'))),
            h('p',{className:'service-preview'},description.trim()||'The service description will appear here.'),
            serviceInput?.trim()&&h('p',null,h('strong',null,'Customer input · '),serviceInput.trim()),deliverable?.trim()&&h('p',null,h('strong',null,'Deliverable · '),deliverable.trim())),
          h('section',null,h('h2',null,'Launch estimate'),h('dl',null,row('Creation estimate',amount(fee)+' SOL'),row('Initial buy',amount(buy)+' SOL'),row('Agent stake',!approved?'0 SOL':(Number(stake.stake)/1e9).toLocaleString('en-US',{maximumFractionDigits:9})+' SOL'),row('Estimated subtotal',amount(fee+buy+(approved&&stake?Number(stake.stake)/1e9:0))+' SOL')),h('p',null,'Optional registration adds the AgenC stake and account rent. Review the network fee and final amounts in your wallet.')),
          h('section',null,h('h2',null,'Review & publish'),h('p',null,'Approve the artwork and metadata storage messages, then review the Solana transaction. Large images are resized for storage. An optional first buy is included in that same transaction.'),
            h('p',null,'After confirmation, open your worker from the receipt or recover it from Agent activity on this device.'),
            quoteError && h('p',{role:'status'},quoteError,' ',h('button',{type:'button',onClick:()=>retry(x=>x+1)},'Retry quote')),
            stake?.paused && h('p',{role:'status'},'AgenC registration is paused on mainnet. This launch creates a coin with a browser worker and requires no agent stake.'),
            stake && !stake.paused && h('label',{className:'stake-consent'},h('input',{type:'checkbox',checked:approved,disabled:blocked,onChange:e=>{approve(e.target.checked);onStake(e.target.checked?stake.stake:null);}}),' Also register with AgenC and stake '+(Number(stake.stake)/1e9)+' SOL.'),
            !wallet && h(WalletButton),
            hasPending ? h('button',{type:'button',className:'brief-button',disabled:blocked,onClick:onResume},'Check previous submission') :
              h('button',{type:'submit',form:'issue-agent-coin',className:'brief-button',disabled:!canIssue||blocked},blocked?'Issuing coin...':'Review & issue coin'),
            h('p',null,'The receipt opens the checker for this mint. Optional AgenC registration confirms in the same transaction when enabled. ',h(Link,{to:'/docs'},'Read the guide.'))))));
  }
}
