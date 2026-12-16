import qrCode from 'qrcode-generator';

export async function downloadCard(report,link){
  const canvas=document.createElement('canvas');
  canvas.width=1600; canvas.height=900;
  const ctx=canvas.getContext('2d');
  const ink='#f4f0e8',muted='#bcb7af',accent='#cb91fa';
  function label(value,x,y,size,color=ink,family='Georgia',width=1420){
    ctx.font=size+'px '+family;
    ctx.fillStyle=color;
    let text=String(value);
    while(text.length>1 && ctx.measureText(text).width>width)text=text.slice(0,-2)+'…';
    ctx.fillText(text,x,y);
  }
  function rule(y){ctx.fillStyle='#413c45';ctx.fillRect(78,y,1444,2);}
  ctx.fillStyle='#000';ctx.fillRect(0,0,1600,900);
  const mark=new Image();mark.src=new URL('../../agen-v2.png',import.meta.url);
  await mark.decode();
  ctx.drawImage(mark,68,32,110,110);
  label('agen/v2',193,108,60);label('DOCUMENT CHECK',1190,92,25,muted,'monospace');
  rule(154);
  label(report.repo,78,268,76,ink,'Georgia',1410);
  label(report.file,78,336,32,muted,'monospace');
  const counts={found:0,missing:0,invalid:0,unverified:0};
  for(const r of report.results)counts[r.status]++;
  for(const [i,key] of Object.keys(counts).entries()){
    const x=78+i*245;
    label(counts[key],x,492,86);
    label(key,x,548,30,muted,'monospace');
  }
  let matrix;
  if(link.length<=1600){
    try{matrix=qrCode(0,'M');matrix.addData(link);matrix.make();}catch{matrix=null;}
  }
  if(matrix){
    const cells=matrix.getModuleCount(),size=Math.floor(350/(cells+8)),box=(cells+8)*size;
    const left=1522-box,top=375;
    ctx.fillStyle='#fff';ctx.fillRect(left,top,box,box);ctx.fillStyle='#000';
    for(let y=0;y<cells;y++)for(let x=0;x<cells;x++)if(matrix.isDark(y,x))ctx.fillRect(left+(x+4)*size,top+(y+4)*size,size,size);
    label('Scan to replay',left,top+box+40,25,muted,'monospace');
  }
  label('GIT COMMIT',78,662,23,accent,'monospace');
  label(report.sha,78,708,30,ink,'monospace',1040);
  rule(789);
  label('SHA-256  '+report.evidenceHash,78,849,25,muted,'monospace');
  const blob=await new Promise(res=>canvas.toBlob(res,'image/png'));
  if(!blob)throw Error('Could not export the PNG. Please retry.');
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='agen-v2-'+report.sha.slice(0,10)+'-result.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
