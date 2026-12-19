import path from 'node:path';
import os from 'node:os';
import {mkdtemp,rm,access,readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';



const logo=(await readFile(new URL('./setu-logo.png',import.meta.url))).toString('base64')
function branded(html){
 if(html.includes('alt="SETU"'))return html
 return html.replace('<header>', '<header><img alt="SETU" style="float:right;background:#10252e;border-radius:6px;padding:8px 12px;width:166px" src="data:image/png;base64,'+logo+'">')
}
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function manifestDocument(state,route){
 const m=state.manifest,p=m.plan,items=new Map(state.catalog.map(x=>[x.id,x])),villages=new Map(state.villages.map(x=>[x.id,x.name]));
 const date=new Date(m.time),day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
 const when=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'long',timeStyle:'short'}).format(date);
 const depot=route.depot?.name||'Manali',ids=m.stops||route.order,final=villages.get(ids.at(-1));
 const stem=['Delivery Manifest',depot+' to '+final,day,m.number].filter(Boolean).join(' - ').replace(/[<>:"/\\|?*\x00-\x1f]/g,'').slice(0,170);
 const rows=p.rows.filter(r=>r.packs),sent=rows.reduce((a,r)=>a+r.packs,0),received=Object.values(m.receipts).reduce((a,n)=>a+n,0);
 const confirmed=rows.filter(r=>Object.hasOwn(m.receipts,r.key)),short=confirmed.filter(r=>m.receipts[r.key]<r.packs).length;
 const status=confirmed.length===0?'Awaiting receipts':confirmed.length<rows.length?'Deliveries in progress':short?'Completed with shortages':'Delivered';
 const sheets=ids.map((id,i)=>{
  const lines=rows.filter(r=>r.village===id);
  return '<section><h2>Stop '+String(i+1).padStart(2,'0')+' &nbsp; '+escape(villages.get(id))+'</h2><table><thead><tr><th>Supply</th><th>Contents per package</th><th>Sent</th><th>Received</th><th>Receipt status</th></tr></thead><tbody>'+lines.map(r=>{
   const prod=items.get(r.item),done=Object.hasOwn(m.receipts,r.key),n=m.receipts[r.key];
   return '<tr><td>'+escape(prod.name)+'</td><td>'+prod.pack+' '+escape(prod.unit)+'</td><td>'+r.packs+'</td><td>'+(done?n:'—')+'</td><td>'+(done?(n===r.packs?'Delivered':'Short delivery'):'Awaiting receipt')+'</td></tr>';
  }).join('')+(lines.length?'':'<tr><td colspan="5">No packages assigned at this stop.</td></tr>')+'</tbody></table></section>';
 }).join('');
 const html='<!doctype html><html lang="en"><meta charset="utf-8"><title>'+escape(stem)+'</title><style>@page{size:A4;margin:16mm 14mm 17mm;@bottom-center{content:"SETU  ·  Page " counter(page) " of " counter(pages);font:9pt Arial;color:#48605d}}*{box-sizing:border-box}body{font:10pt/1.45 Arial,"Nirmala UI",sans-serif;color:#173336;margin:0}header{border-top:6px solid #245e52;border-bottom:1px solid #9aafa6;padding:12px 0}small{letter-spacing:1.5px;font-weight:bold}h1{font-size:28pt;line-height:1.1;margin:8px 0}header p{margin:4px 0}aside{padding:12px 0;border-bottom:1px solid #adc0b7}aside p{margin:4px 0}.total{font-weight:bold}h2{color:#245e52;font-size:14pt;margin:17px 0 5px;break-after:avoid}table{width:100%;border-collapse:collapse;font-size:9pt}thead{display:table-header-group}th,td{padding:6px 5px;border-bottom:1px solid #d0dad4;text-align:left}th{background:#eef3ed}th:nth-child(3),td:nth-child(3),th:nth-child(4),td:nth-child(4){text-align:right}tr{break-inside:avoid}footer{margin-top:25px;break-inside:avoid;border-top:1px solid #81978d;padding-top:12px}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style><header><small>SETU &nbsp; / &nbsp; INDIA DISPATCH</small><h1>Delivery manifest</h1><p>'+escape(depot)+' depot → '+escape(final)+'</p><p>'+escape(m.number||'Dispatch record')+' &nbsp; · &nbsp; '+escape(when)+' IST</p></header><aside><p><b>'+escape(status)+'</b> &nbsp; · &nbsp; '+escape(route.name)+' &nbsp; · &nbsp; '+route.km+' km</p><p>'+ids.map(id=>escape(villages.get(id))).join(' → ')+'</p><p class="total">'+sent+' packages sent &nbsp; · &nbsp; '+received+' received &nbsp; · &nbsp; '+p.weight+' kg &nbsp; · &nbsp; '+p.volume+' L</p></aside>'+sheets+'<footer>Dispatch officer ____________________ &nbsp;&nbsp; Driver ____________________<p>Received quantities are recorded in packages. A dash indicates a receipt is pending.</p></footer></html>';
 return {stem,html:branded(html)};
}
export async function makePDF(html){
 const binaries=[process.env.PASS_BROWSER,...['ProgramFiles','ProgramFiles(x86)','LOCALAPPDATA'].flatMap(k=>process.env[k]?[path.join(process.env[k],'Microsoft/Edge/Application/msedge.exe'),path.join(process.env[k],'Google/Chrome/Application/chrome.exe')]:[]),'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'].filter(Boolean);
 let browser;for(const file of binaries){try{await access(file);browser=file;break}catch{}}
 if(!browser)throw Error('Install Microsoft Edge or Chrome, or set PASS_BROWSER to its executable path.');
 const dir=await mkdtemp(path.join(os.tmpdir(),'pass-document-'));
 const child=spawn(browser,['--headless','--disable-gpu','--no-first-run','--remote-debugging-pipe','--user-data-dir='+dir,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
 const pending=new Map();let next=0,buffer='';
 const failure=()=>{for(const p of pending.values())p.reject(Error('PDF rendering stopped. Check the configured browser executable.'));pending.clear()};
 child.on('error',failure);child.on('exit',failure);child.stdio[3].on('error',failure);
 child.stdio[4].setEncoding('utf8');child.stdio[4].on('data',chunk=>{
  buffer+=chunk;let end;
  while((end=buffer.indexOf('\0'))>=0){
   const event=JSON.parse(buffer.slice(0,end));buffer=buffer.slice(end+1);
   const waiting=pending.get(event.id);if(!waiting)continue;pending.delete(event.id);
   if(event.error)waiting.reject(Error('The browser could not render the PDF.'));else waiting.resolve(event.result);
  }
 });
 function send(method,params={},sessionId){
  return new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});child.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0')});
 }
 const timer=setTimeout(()=>{failure();child.kill()},35000);
 try{
  const {targetId}=await send('Target.createTarget',{url:'about:blank'});
  const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
  const {frameTree}=await send('Page.getFrameTree',{},sessionId);
  await send('Page.setDocumentContent',{frameId:frameTree.frame.id,html:branded(html)},sessionId);
  await send('Runtime.evaluate',{expression:'Promise.all([document.fonts.ready,...Array.from(document.images,img=>img.decode())]).then(()=>true)',awaitPromise:true},sessionId);
  const pdf=await send('Page.printToPDF',{preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false},sessionId);
  return Buffer.from(pdf.data,'base64');
 }finally{clearTimeout(timer);const closed=new Promise(resolve=>{if(child.exitCode!==null||child.signalCode||!child.pid)resolve();else child.once('exit',resolve)});child.kill();await closed;await rm(dir,{recursive:true,force:true,maxRetries:3,retryDelay:150})}
}
