import {terms,differences,readTask,snapshot} from './task-terms.js';
import {downloadJSON} from './release-review.js';

export function makeShortlistReview(R){
  const h=R.createElement;
  const act=(name,fn,props={})=>h('button',{type:'button',className:'desk-button',onClick:fn,...props},name);
  function Compare({rows,latest}){
    const [selected,select]=R.useState([]),[only,setOnly]=R.useState(false);
    const chosen=rows.filter(r=>selected.includes(r.pda));
    if(rows.length<2)return null;
    const columns=chosen.map(r=>latest[r.pda]?.value||r);
    const fields=terms.filter(([,get])=>!only||new Set(columns.map(get)).size>1);
    return h('section',{className:'av-panel'},h('h2',null,'Compare tasks'),
      h('p',null,'Choose jobs to compare. Each column shows when its terms were read.'),
      h('div',{className:'compare-picks'},...rows.map(r=>h('label',{className:'desk-check',key:r.pda},h('input',{type:'checkbox',checked:selected.includes(r.pda),onChange:e=>select(prev=>e.target.checked?[...prev,r.pda]:prev.filter(x=>x!==r.pda))}),r.title,' · '+r.pda.slice(0,7)))),
      chosen.length<2?h('p',null,'Select at least two tasks.'):h(R.Fragment,null,
        h('label',{className:'desk-check'},h('input',{type:'checkbox',checked:only,onChange:e=>setOnly(e.target.checked)}),'Only show differences'),
        h('div',{className:'comparison-scroll',tabIndex:0,role:'region','aria-label':'Task comparison'},h('table',null,
          h('thead',null,h('tr',null,h('th',{scope:'col'},'Terms'),...columns.map(c=>h('th',{key:c.pda,scope:'col'},c.title,h('small',null,c.pda.slice(0,7)+' · '+(latest[c.pda]?.value?'Checked':'Saved')+' '+new Date(c.checkedAt).toLocaleString()))))),
          h('tbody',null,...fields.map(([label,get])=>h('tr',{key:label},h('th',{scope:'row'},label),...columns.map(c=>h('td',{key:c.pda},get(c)))))))),
        !fields.length&&h('p',null,'All displayed terms match.'),
        act('Export comparison',()=>downloadJSON('agenc-task-comparison.json',{exportedAt:new Date().toISOString(),tasks:columns.map(c=>({pda:c.pda,title:c.title,readAt:c.checkedAt,source:latest[c.pda]?.value?'index read':'saved snapshot',terms:Object.fromEntries(fields.map(([k,v])=>[k,v(c)]))}))}))));
  }
  return function ShortlistReview({rows,change}){
    const [latest,set]=R.useState({}),[busy,wait]=R.useState(false),[progress,update]=R.useState(''),[onlyChanges,filter]=R.useState(false);
    const active=R.useRef(null);
    R.useEffect(()=>()=>active.current?.abort(),[]);
    async function refresh(targets){
      if(active.current||!targets.length)return;
      const ctrl=new AbortController();active.current=ctrl;wait(true);
      const queue=targets.slice();let done=0;
      set(prev=>Object.fromEntries(Object.entries(prev).filter(([id])=>!targets.some(t=>t.pda===id))));
      update('Reading 0 of '+targets.length+' tasks…');
      async function worker(){
        while(queue.length&&!ctrl.signal.aborted){
          const r=queue.shift();let result;
          try{result={value:snapshot(await readTask(r.pda,ctrl.signal),r)};}
          catch(e){result={error:e.message};}
          if(ctrl.signal.aborted)return;
          set(prev=>({...prev,[r.pda]:result}));update('Checked '+(++done)+' of '+targets.length+' tasks.');
        }
      }
      try{await Promise.all(Array.from({length:Math.min(queue.length,3)},worker));}
      finally{if(!ctrl.signal.aborted){wait(false);active.current=null;}}
    }
    if(!rows.length)return null;
    const checked=rows.filter(r=>latest[r.pda]);
    const problems=checked.filter(r=>latest[r.pda].error);
    return h(R.Fragment,null,h('section',{className:'av-panel'},h('h2',null,'Check for changes'),
      h('p',null,'Compare the latest public terms with the snapshot you saved. Use a new snapshot when you want to move the baseline.'),
      h('div',{className:'desk-actions'},act('Check saved tasks',()=>refresh(rows),{disabled:busy}),problems.length>0&&act('Retry failed reads',()=>refresh(problems),{disabled:busy})),
      h('p',{role:'status'},progress),checked.length>0&&h('label',{className:'desk-check'},h('input',{type:'checkbox',checked:onlyChanges,onChange:e=>filter(e.target.checked)}),'Hide unchanged tasks'),
      ...checked.map(row=>{
        const item=latest[row.pda];const diff=item.value?differences(row,item.value):[];
        if(onlyChanges&&!item.error&&!diff.length)return null;
        const legacy=!Object.hasOwn(row,'claimable');
        return h('article',{className:'av-record',key:row.pda},h('h3',null,row.title),
          item.error?h('p',null,'Read unavailable · '+item.error):h(R.Fragment,null,
          h('p',null,(diff.length?diff.length+' changed '+(diff.length===1?'term':'terms'):'No changes in comparable terms')+' · '+new Date(item.value.checkedAt).toLocaleTimeString()),
          legacy&&h('p',null,'The older snapshot did not record worker capacity, reputation or public eligibility.'),
          diff.length>0&&h('ul',null,...diff.map(d=>h('li',{key:d.label},d.label+' · '+d.before+' → '+d.after))),
          (diff.length>0||legacy)&&act('Use latest snapshot',()=>change(row.pda,prev=>prev.checkedAt>item.value.checkedAt?prev:{...item.value,savedAt:prev.savedAt,note:prev.note}))));
      })),h(Compare,{rows,latest}));
  };
}
