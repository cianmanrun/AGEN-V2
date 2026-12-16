export function makeTraceView({units,stamp,link}){
  const select=document.getElementById('trace-choice'),panel=document.getElementById('trace-body');
  const share=document.getElementById('share-trace'),download=document.getElementById('export-trace');
  const requested=()=>new URL(location.href).searchParams.get('trace');
  const accountUrl='https://solscan.io/account/',txUrl='https://solscan.io/tx/';
  let pairs=new Map(),current=null;
  function show(id){
    current=pairs.get(id);panel.replaceChildren();share.hidden=download.hidden=!current;
    if(!current){panel.textContent=id?'This burn has no verified purchase link in the current archive.':'No linked receipts in this archive yet.';return;}
    const {burn,buy,trace,mint,treasury}=current;
    const steps=[
      ['1. Treasury purchase',units(buy.cost,9)+' SOL spent · '+units(buy.amount,6)+' AGEN/V2 received',stamp(buy.time)+' UTC',txUrl+buy.signature,'Buy receipt'],
      ['2. Token account',units(burn.amount,6)+' AGEN/V2 held between receipts','No intervening successful account transaction',accountUrl+trace.account,'Token account'],
      ['3. Finalized burn',units(burn.amount,6)+' AGEN/V2 burned · 0 remaining',stamp(burn.time)+' UTC',txUrl+burn.signature,'Burn receipt']
    ];
    for(const [title,value,detail,url,label] of steps){
      const card=document.createElement('div'),heading=document.createElement('h3'),amount=document.createElement('p'),note=document.createElement('small');
      heading.textContent=title;amount.textContent=value;note.textContent=detail;
      card.append(heading,amount,note,link(url,label));panel.append(card);
    }
    const url=new URL(location.href);url.searchParams.set('trace',burn.id);url.hash='burn-trace';share.href=url.href;
    download.onclick=()=>{
      const proof={schema:'agen-v2.buy-burn-trace.v1',mint,treasury,account:trace.account,tokenDecimals:6,
        purchase:{signature:buy.signature,slot:buy.slot,spentLamports:buy.cost,balanceBefore:'0',balanceAfter:buy.amount},
        burn:{signature:burn.signature,instruction:burn.id,slot:burn.slot,balanceBefore:burn.amount,balanceAfter:'0'},
        previousSuccessfulAccountTransaction:buy.signature,archiveTimeUtc:new Date(current.updated*1000).toISOString()};
      const blob=URL.createObjectURL(new Blob([JSON.stringify(proof,null,2)],{type:'application/json'}));
      const a=document.createElement('a');a.href=blob;a.download='agen-v2-burn-'+burn.signature+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(blob),2000);
    };
  }
  function selectTrace(id){
    const url=new URL(location.href);url.searchParams.set('trace',id);url.hash='burn-trace';history.replaceState(null,'',url);
    select.value=id;show(id);
  }
  select.onchange=()=>selectTrace(select.value);
  return {
    update(ledger){
      const records=new Map(ledger.buys.map(b=>[b.signature,b]));
      const previous=select.value;select.replaceChildren();pairs=new Map();
      for(const burn of ledger.burns){
        const trace=ledger.traces?.[burn.id],buy=records.get(trace?.buy);
        if(!buy||burn.amount!==trace.quantity||buy.amount!==burn.amount||buy.cost!==trace.cost)continue;
        pairs.set(burn.id,{burn,buy,trace,mint:ledger.mint,treasury:ledger.wallet,updated:ledger.updated});
        const option=document.createElement('option');option.value=burn.id;option.textContent=stamp(burn.time)+' UTC · '+units(burn.amount,6)+' AGEN/V2';select.append(option);
      }
      const id=requested()||(pairs.has(previous)?previous:select.value);
      select.value=id||'';select.disabled=!pairs.size;show(id);
      document.getElementById('trace-count').textContent=pairs.size+' verified purchase–burn pairs';
    },
    button(id){
      if(!pairs.has(id))return null;
      const a=link('?trace='+encodeURIComponent(id)+'#burn-trace','Trace purchase');
      a.removeAttribute('target');a.onclick=e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();selectTrace(id);document.getElementById('burn-trace').scrollIntoView();};return a;
    }
  };
}
