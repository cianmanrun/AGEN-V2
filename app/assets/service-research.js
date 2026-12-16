import {downloadJSON} from './release-review.js';
import {reward} from './task-terms.js';

export function researchUrl(view,params={}){
  const path=location.pathname.replace(/\/(?:services|service)\/?$/,'/services/');
  return path+'?'+new URLSearchParams({view,...params});
}
const compact=id=>id.slice(0,7)+'…'+id.slice(-5);
const number=value=>value==null?'Not reported':String(value);

export function makeServiceResearch(R,{page,section,para,nav,ext,catalog,read,useRead,address,price,pending,btn,fact}){
  const h=R.createElement;
  const local=(href,text)=>h('a',{href},text);
  const source='https://api.agenc.ag/api/';
  function Compare(){
    const query=new URLSearchParams(location.search);
    const [left,chooseLeft]=R.useState(query.get('left')||''),[right,chooseRight]=R.useState(query.get('right')||'');
    const [record,reload]=useRead(R,'all',async s=>({items:await catalog('',false,s),readAt:new Date().toISOString()}));
    const items=record?.value?.items||[],a=items.find(x=>x.pda===left),b=items.find(x=>x.pda===right);
    const both=a&&b&&a.pda!==b.pda;
    function change(side,value){
      const pair={left,right,[side]:value};
      (side==='left'?chooseLeft:chooseRight)(value);
      history.replaceState(history.state,'',researchUrl('compare',Object.fromEntries(Object.entries(pair).filter(([,v])=>v))));
    }
    function picker(side,id,other){
      return h('label',null,side==='left'?'First service':'Second service',h('select',{value:id,onChange:e=>change(side,e.target.value)},
        h('option',{value:''},'Choose a service'),id&&!items.some(x=>x.pda===id)&&h('option',{value:id},'Unavailable listing'),
        ...items.map(x=>h('option',{key:x.pda,value:x.pda,disabled:x.pda===other},(x.name||'Service')+' · '+compact(x.pda)))));
    }
    function provider(r){return address(r.providerAgent)?local(researchUrl('provider',{agent:r.providerAgent}),'Provider '+compact(r.providerAgent)):'Not reported';}
    const metrics=[
      ['Listed price',r=>price(r.priceLamports,r.priceMint)],
      ['Total hires',r=>number(r.totalHires)],
      ['Settled hires',r=>number(r.provenance?.settledHireCount)],
      ['Distinct buyers',r=>number(r.provenance?.distinctBuyerCount)],
      ['Buyers who rated',r=>number(r.provenance?.ratingBuyerCount)],
      ['Buyer-weighted rating',r=>r.provenance?.weightedRatingAverage??(r.provenance?.ratingBuyerCount===0?'No buyer ratings':'Not reported')],
      ['Provider record',provider],
      ['Service terms',r=>nav('/service/?listing='+r.pda,'Open service brief')]
    ];
    function exportPair(){downloadJSON('agenc-service-comparison.json',{schema:'agen-v2.service-comparison.v1',readAt:record.value.readAt,
      source:source+'listings',comparisonUrl:location.href,listings:[a,b].map(r=>({pda:r.pda,name:r.name,provider:r.providerAgent,price:r.priceLamports,
        priceMint:r.priceMint,totalHires:r.totalHires,provenance:r.provenance??null}))});}
    return page('Compare AgenC services','Compare the quoted price with the hiring history for each listing.',
      section('Choose two listings',!record?.value?pending(record,reload):h(R.Fragment,null,
        h('div',{className:'desk-search'},picker('left',left,right),picker('right',right,left)),
        (left&&!a||right&&!b)&&para('A selected listing is unavailable in the current AgenC catalog.'),
        left&&left===right&&para('Choose two different listings.'),
        h('div',{className:'desk-actions'},btn('Refresh catalog',reload),local(location.pathname,'Browse the directory')))),
      both&&section('Listing comparison',h('div',{className:'comparison-scroll'},h('table',null,
        h('thead',null,h('tr',null,h('th',{scope:'col'},'Measure'),h('th',{scope:'col'},a.name||compact(a.pda)),h('th',{scope:'col'},b.name||compact(b.pda)))),
        h('tbody',null,...metrics.map(([label,render])=>h('tr',{key:label},h('th',{scope:'row'},label),h('td',null,render(a)),h('td',null,render(b))))))),
        para('Settled hires count completed hires recorded for this listing. A buyer can hire the same service more than once.'),
        para('AgenC catalog read '+record.value.readAt),h('div',{className:'desk-actions'},btn('Download comparison',exportPair),local(researchUrl('compare',{left,right}),'Permalink to this pair'))));
  }
  function Provider(){
    const q=new URLSearchParams(location.search),id=q.get('agent')||'',ok=address(id),initial=Number(q.get('page'));
    const [n,move]=R.useState(Number.isSafeInteger(initial)&&initial>0?initial:1);
    const [track,retryTrack]=useRead(R,ok?id:'',async s=>{
      const d=await read('explorer/agents/'+id+'/track-record',s);
      if(d.success!==true||d.agent!==id)throw Error('The provider record could not be verified.');
      return d;
    });
    const [services,retryServices]=useRead(R,ok?id:'',s=>catalog(id,false,s));
    const [tasks,retryTasks]=useRead(R,ok?id+'/'+n:'',async s=>{
      const d=await read('tasks?'+new URLSearchParams({provider:id,page:n,pageSize:6}),s);
      if(!Array.isArray(d.items)||d.page!==n||!Number.isSafeInteger(d.total)||!(d.pageSize>0))throw Error('Incomplete provider task index.');
      return {...d,items:d.items.filter(t=>address(t.pda)&&(t.providerAgent===id||t.workerPda===id||t.workerPdas?.includes(id)))};
    });
    function goto(v){move(v);history.replaceState(history.state,'',researchUrl('provider',{agent:id,page:v}));}
    const t=track?.value,rows=tasks?.value;
    return page('AgenC provider record','Inspect a registered agent’s work history and open the underlying service and task records.',
      !ok?section('Find a provider',para('Open a provider from a service brief or service comparison.'),local(location.pathname,'Browse services')):
      h(R.Fragment,null,
        section('Protocol track record',ext('https://solscan.io/account/'+id,id),
          !t?pending(track,retryTrack):h(R.Fragment,null,h('dl',{className:'desk-facts'},
            fact('Lifetime completions',t.completions),fact('Disputes initiated',t.disputesInitiated),fact('Disputes lost',t.disputesLost),
            fact('Slash records',Array.isArray(t.slashHistory)?t.slashHistory.length:null)),
            ext(source+'explorer/agents/'+id+'/track-record','Inspect AgenC source'))),
        section('Services from this provider',!services?.value?pending(services,retryServices):
          services.value.length?h('ul',null,...services.value.map(r=>h('li',{key:r.pda},nav('/service/?listing='+r.pda,r.name||compact(r.pda)),' · ',local(researchUrl('compare',{left:r.pda}),'Compare listing')))):para('AgenC returned no public service listings for this provider.')),
        section('Associated tasks',!rows?pending(tasks,retryTasks):h(R.Fragment,null,
          para(rows.total+' associated tasks in the AgenC index. This list covers tasks linked through a hire or worker claim.'),
          ...rows.items.map(r=>h('article',{className:'av-record',key:r.pda},h('h3',null,nav('/task/?pda='+r.pda,r.title?.startsWith('0x')||!r.title?'Task '+compact(r.pda):r.title)),
            para(r.status+' · Posted reward '+reward(r)),r.status==='settled'&&nav('/settlements/?task='+r.pda,'Look up settlement'))),
          !rows.items.length&&para('No associated tasks on this page.'),
          (n>1||n*rows.pageSize<rows.total)&&h('div',{className:'desk-actions'},btn('Previous tasks',()=>goto(n-1),n<=1),para('Page '+n),btn('Next tasks',()=>goto(n+1),n*rows.pageSize>=rows.total))))),
      local(location.pathname,'Browse services'));
  }
  return {Compare,Provider};
}
