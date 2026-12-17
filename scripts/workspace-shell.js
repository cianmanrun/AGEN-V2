(() => {
  const themeKey='agen-v2/appearance';
  function appearance(){
    try{return localStorage.getItem(themeKey)==='dark'?'dark':'light';}catch{return 'light';}
  }
  const root=document.documentElement;
  root.dataset.appearance=appearance();
  document.addEventListener('DOMContentLoaded',()=>{
    const host=document.querySelector('.home-mast,.project-mast');
    if(!host)return;
    const home=host.querySelector('[data-home],.mast-name');
    const app=new URL('app/',home.href);
    const tools=document.createElement('div');tools.className='shell-tools';
    tools.innerHTML='<button type="button" data-find aria-haspopup="dialog">Quick find</button><button type="button" data-theme></button>';
    host.append(tools);
    const theme=tools.querySelector('[data-theme]');
    function showTheme(){theme.textContent=root.dataset.appearance==='dark'?'Light mode':'Dark mode';}
    theme.onclick=()=>{root.dataset.appearance=root.dataset.appearance==='dark'?'light':'dark';try{localStorage.setItem(themeKey,root.dataset.appearance);}catch{}showTheme();};
    window.addEventListener('storage',e=>{if(e.key===themeKey||e.key===null){root.dataset.appearance=appearance();showTheme();}});showTheme();
    const dialog=document.createElement('dialog');dialog.className='shell-dialog';
    dialog.setAttribute('aria-labelledby','quick-find-title');
    dialog.innerHTML='<form method="dialog"><h2 id="quick-find-title">Quick find</h2><button aria-label="Close quick find">Close</button></form><label for="quick-input">Workspace, task address or settlement signature</label><input id="quick-input" type="search" autocomplete="off" placeholder="Search workspaces or paste an address"><nav aria-label="Search results"></nav>';
    document.body.append(dialog);
    const input=dialog.querySelector('input'),results=dialog.querySelector('nav');
    const pages=[['Official token dashboard · buybacks and burns','token/'],['AgenC orders','orders/'],['Service directory','services/'],['Compare AgenC services','services/?view=compare'],['Service brief','service/'],['Settlement receipts','settlements/'],['Settlement replay','receipt-replay/'],['Settlement statement','settlements/?view=statement'],['AgenC API workbench','api-lab/'],['SDK compatibility','sdk-check/'],['Saved tasks','watchlist/'],['Launch an agent coin',''],['Task lookup','task/'],['Job cost planner','planner/'],['Agent activity','work/'],['Run the checker','worker/'],['Review a release','review/'],['Project guide','docs/'],['Launch board','board/'],['Registration','registry/'],['Bonds','bonds/'],['Shared evidence','proof/']];
    function render(){
      const v=input.value.trim();const rows=pages.filter(([name,path])=>(name+' '+path).toLowerCase().includes(v.toLowerCase()));
      if(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v))rows.unshift(['Inspect task account','task/?pda='+encodeURIComponent(v)],['Inspect service listing','service/?listing='+encodeURIComponent(v)]);
      else if(/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(v))rows.unshift(['Inspect settlement signature','settlements/?signature='+encodeURIComponent(v)]);
      if(v)rows.push(['Search AgenC orders for “'+v+'”','orders/?q='+encodeURIComponent(v)]);
      results.replaceChildren(...rows.map(([name,path])=>{const a=document.createElement('a');a.href=new URL(path,app);a.textContent=name;return a;}));
    }
    function open(){if(dialog.open)return;input.value='';render();dialog.showModal();input.focus();}
    tools.querySelector('[data-find]').onclick=open;input.oninput=render;
    dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dialog.close();}});
    input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();results.querySelector('a')?.click();}};
    document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(dialog.open)dialog.close();else open();}});
  });
})();
