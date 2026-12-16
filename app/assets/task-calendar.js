function escapeText(s){
  return String(s).replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'');
}
const stamp=d=>d.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
function fold(line){
  const encode=new TextEncoder();let out='',bytes=0;
  for(const ch of line){const size=encode.encode(ch).length;
    if(bytes+size>75){out+='\r\n ';bytes=1;}
    out+=ch;bytes+=size;
  }
  return out;
}
export function exportDeadline(task){
  const url='https://agenc.ag/tasks/'+task.pda;
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//agen-v2//Task deadlines//EN','BEGIN:VEVENT','UID:'+task.pda+'@agenv2.fun','DTSTAMP:'+stamp(new Date()),'DTSTART:'+stamp(new Date(task.deadlineUnix*1000)),'SUMMARY:'+escapeText('AgenC deadline · '+(task.title||task.pda)),'URL:'+url,'DESCRIPTION:'+escapeText('Deadline at export time. Open the task to confirm its latest terms.'),'END:VEVENT','END:VCALENDAR'];
  const blob=new Blob([lines.map(fold).join('\r\n')+'\r\n'],{type:'text/calendar;charset=utf-8'});
  const href=URL.createObjectURL(blob),a=document.createElement('a');a.href=href;a.download='agenc-deadline-'+task.pda+'.ics';a.click();setTimeout(()=>URL.revokeObjectURL(href),2000);
}
