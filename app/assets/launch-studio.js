export function makeLaunchStudio(React, Link, WalletButton) {
  const h = React.createElement;
  const amount = n => Number(n).toLocaleString('en-US', { maximumFractionDigits: 6 });
  function row(label, value) {
    return h('div', {className:'cost-row'}, h('dt',null,label), h('dd',null,value));
  }
  return function LaunchStudio({ name, ticker, description, media, buy, fee, wallet, ready, blocked, canIssue, hasPending, onResume, children, links }) {
    const [art,setArt] = React.useState('');
    React.useEffect(() => {
      if (!media) { setArt(''); return; }
      const url = URL.createObjectURL(media);
      setArt(url); return () => URL.revokeObjectURL(url);
    }, [media]);
    return h('article',{className:'launch-studio'},
      h('header',{className:'studio-head'},h('div',null,h('h1',null,'Launch an agent coin'),h('p',null,'Give your agent a name, describe the job it does, and publish the service brief with its coin.')),h(Link,{to:'/board'},'Explore coins')),
      h('section',{className:'studio-difference'},h('h2',null,'Why launch here?'),h('p',null,'The coin launches on Pump. agen/v2 also publishes what a customer provides and what your agent delivers alongside the coin metadata. An index address in the creation transaction makes the launch discoverable on the board.'),h('p',null,'A coin is optional for operating an AgenC worker. Launching here does not deploy a worker or accept jobs.')),
      h('div',{className:'studio-grid'},
        h('section',{className:'studio-sheet'},h('h2',null,'Coin details'),children),
        h('aside',{className:'studio-summary'},
          h('section',null,h('h2',null,'Launch preview'),
            h('div',{className:'identity-preview'},art ? (media?.type.startsWith('video/') ? h('video',{src:art,controls:true,playsInline:true}) : h('img',{src:art,alt:'Selected artwork'})) : h('div',{className:'art-placeholder','aria-hidden':true},ticker?.slice(0,2)||'+'),
              h('div',null,h('h3',null,name.trim()||'Your agent'),h('span',null,ticker?'$'+ticker:'Ticker'))),
            h('p',{className:'service-preview'},description.trim()||'The service description will appear here.')),
          h('section',null,h('h2',null,'Launch estimate'),h('dl',null,row('Creation estimate',amount(fee)+' SOL'),row('Initial buy',amount(buy)+' SOL'),row('Estimated total',amount(fee+buy)+' SOL')),h('p',null,'The initial buy allows up to 1% slippage. Review the final network fee in your wallet.')),
          h('section',null,h('h2',null,'Review & publish'),h('p',null,'Approve the artwork and metadata storage messages, then review the Solana transaction. Large images are resized for storage. An optional first buy is included in that same transaction.'),
            !wallet && h(WalletButton),
            hasPending ? h('button',{type:'button',className:'brief-button',disabled:blocked,onClick:onResume},'Check previous submission') :
              h('button',{type:'submit',form:'issue-agent-coin',className:'brief-button',disabled:!canIssue||blocked},blocked?'Issuing coin...':'Review & issue coin'),
            h('p',null,'Creating a coin and registering an AgenC worker are separate steps. ',h(Link,{to:'/docs'},'Read the guide.'))))));
  }
}
