(() => {
  const panel=document.getElementById('recent-settlements');
  if(!panel)return;
  const body=panel.querySelector('tbody'),status=panel.querySelector('[role=status]'),refresh=panel.querySelector('button');
  let pending=false,readAt=null;
  const utc=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',month:'short',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  function amount(item){
    const n=BigInt(item.lamports);
    if(item.rewardMint)return n.toString()+' base units';
    return String(n/1000000000n)+('.'+String(n%1000000000n).padStart(9,'0')).replace(/0+$/,'').replace(/\.$/,'')+' SOL';
  }
  async function read(){
    if(pending)return;pending=true;refresh.disabled=true;
    if(!readAt)status.textContent='Reading AgenC…';
    try{
      const response=await fetch('https://api.agenc.ag/api/settlements?limit=4',{cache:'no-store',signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw Error();
      const {items}=await response.json();if(!Array.isArray(items))throw Error();
      const rows=items.map(i=>{
        if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(i.pda)||!/^\d+$/.test(String(i.lamports)))throw Error();
        const tr=document.createElement('tr'),a=document.createElement('a');
        const signed=/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(i.settleSignature||'');
        a.href=new URL('./app/settlements/?'+new URLSearchParams(signed?{signature:i.settleSignature,task:i.pda}:{task:i.pda}),document.baseURI);a.textContent=i.pda.slice(0,6)+'…'+i.pda.slice(-4);a.setAttribute('aria-label',(signed?'View receipt for ':'Find settlements for ')+i.pda);
        tr.insertCell().append(a);const cell=tr.insertCell();cell.textContent=amount(i);
        if(i.rewardMint){const mint=document.createElement('small');mint.textContent=i.rewardMint;cell.append(mint);}
        tr.insertCell().textContent=i.settledAtUnix>0?utc.format(i.settledAtUnix*1000):'Unknown';return tr;
      });
      body.replaceChildren(...rows);readAt=new Date();
      status.textContent=(rows.length?'Updated ':'No settlements returned · ')+utc.format(readAt)+' UTC';
    }catch{status.textContent=readAt?'Refresh unavailable · displaying '+utc.format(readAt)+' UTC':'AgenC index unavailable. Retry or open the settlement explorer.';}
    finally{refresh.disabled=false;pending=false;}
  }
  refresh.onclick=read;read();setInterval(()=>{if(!document.hidden)read();},60000);
})();
