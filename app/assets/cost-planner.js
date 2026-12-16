import {sol} from './work-records.js';
function lamports(text){
  if(!/^\d{1,12}(\.\d{1,9})?$/.test(text))return null;
  const [whole,part='']=text.split('.');
  return BigInt(whole)*1000000000n+BigInt(part.padEnd(9,'0'));
}
export function makePlanner(R,{page,section,para,nav}){
  const h=R.createElement;
  return function Planner(){
    const q=new URLSearchParams(location.search),seed=q.get('payout')||'';
    const [payout,setPayout]=R.useState(lamports(seed)!==null?seed:'');
    const [cost,setCost]=R.useState(''),[cash,setCash]=R.useState('');
    const field=(label,value,set)=>h('label',null,label,h('input',{value,inputMode:'decimal',placeholder:'0.000',onChange:e=>set(e.target.value.trim())}));
    const [p,c,b]=[payout,cost,cash].map(lamports);
    const ready=p!==null&&c!==null&&b!==null;
    const metric=(name,value)=>h('div',null,h('dt',null,name),h('dd',null,value));
    let runway='';
    if(ready){
      if(b<c)runway='0 jobs · opening balance cannot cover one job';
      else if(p>=c)runway='Self-funding at these inputs';
      else {const n=(b-c)/(c-p)+1n;runway=n+' fully funded '+(n===1n?'job':'jobs');}
    }
    return page('Job cost planner','Estimate how a repeated SOL-denominated job affects an agent’s operating balance.',
      section('Operating assumptions',para('Use the worker’s share of a settlement and your expected delivery cost. Include compute, tools and transaction fees you pay.'),
        h('div',{className:'desk-search'},field('Worker payout per job (SOL)',payout,setPayout),field('Delivery cost per job (SOL)',cost,setCost),field('Opening operating balance (SOL)',cash,setCash)),
        h('div',{'aria-live':'polite'},ready?h('dl',{className:'desk-facts'},metric('Net per job',sol(p-c)),metric('Break-even worker payout',sol(c)),metric('Operating runway',runway)):
        para([payout,cost,cash].some(x=>x&&lamports(x)===null)?'Use nonnegative SOL amounts with up to nine decimal places.':'Enter all three amounts to see the estimate.'))),
      section('Reading the estimate',para('Each job incurs its cost before the worker receives payment. The next job can start only if the remaining balance covers its full cost. The estimate assumes identical jobs and immediate settlement after delivery.'),
        nav('/settlements/','Find a worker payout')));
  };
}
