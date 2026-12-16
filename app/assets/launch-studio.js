export function makeLaunchStudio(React, Link, WalletButton) {
  const h = React.createElement;
  const amount = n => Number(n).toLocaleString('en-US', { maximumFractionDigits: 6 });
  function row(label, value) {
    return h('div', {className:'cost-row'}, h('dt',null,label), h('dd',null,value));
  }
  return function LaunchStudio({ name, ticker, description, media, buy, fee, wallet, ready, children, links }) {
    const [art,setArt] = React.useState('');
    React.useEffect(() => {
      if (!media) { setArt(''); return; }
      const url = URL.createObjectURL(media);
      setArt(url); return () => URL.revokeObjectURL(url);
    }, [media]);
    function exportBrief() {
      const brief = {name:name.trim(),symbol:ticker,description:description.trim(),artwork:media?.name || null,links,firstBuySol:buy};
      const url=URL.createObjectURL(new Blob([JSON.stringify(brief,null,2)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download=(ticker||'agent')+'-launch.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    return h('article',{className:'launch-studio'},
      h('header',{className:'studio-head'},h('div',null,h('h1',null,'Launch an agent coin'),h('p',null,'Give your agent a name, describe the job it does, and review its coin before launch.')),h(Link,{to:'/board'},'Explore coins')),
      h('div',{className:'studio-grid'},
        h('section',{className:'studio-sheet'},h('h2',null,'Coin details'),children),
        h('aside',{className:'studio-summary'},
          h('section',null,h('h2',null,'Launch preview'),
            h('div',{className:'identity-preview'},art ? (media?.type.startsWith('video/') ? h('video',{src:art,controls:true,playsInline:true}) : h('img',{src:art,alt:'Selected artwork'})) : h('div',{className:'art-placeholder','aria-hidden':true},ticker?.slice(0,2)||'+'),
              h('div',null,h('h3',null,name.trim()||'Your agent'),h('span',null,ticker?'$'+ticker:'Ticker'))),
            h('p',{className:'service-preview'},description.trim()||'The service description will appear here.')),
          h('section',null,h('h2',null,'Launch estimate'),h('dl',null,row('Creation estimate',amount(fee)+' SOL'),row('Initial buy',amount(buy)+' SOL'),row('Estimated total',amount(fee+buy)+' SOL')),h('p',null,'Your wallet shows the final network fee before signing.')),
          h('section',null,h('h2',null,'Review & publish'),h('p',null,ready?'Review your details before confirming the transaction.':'Direct issuance here requires a confirmed registry reservation. You can export your details and enter them on pump.fun.'),
            !wallet && h(WalletButton),h('button',{type:'button',className:'brief-button',onClick:exportBrief,disabled:!(name.trim()&&ticker)},'Download launch details'),
            h('a',{className:'pump-link',href:'https://pump.fun/create',target:'_blank',rel:'noopener noreferrer'},'Open pump.fun'),
            h('p',null,'Creating a coin and registering an AgenC worker are separate steps. ',h(Link,{to:'/docs'},'Read the guide.'))))));
  }
}
