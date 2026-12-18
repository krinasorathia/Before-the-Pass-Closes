function briefingMarkup(){
 return '<section class="panel briefing"><h2>Closure planning</h2><p>Compare supply shortages and check which stops the truck can finish before the pass closes.</p><div class="brief-fields"><label>Departure <input type="datetime-local" id="brief-start"></label><label>Pass closes <input type="datetime-local" id="brief-deadline"></label></div><div id="brief-timing"></div><h3>Closure scenarios</h3><div id="brief-scenarios"></div><p>Optional AWS check: sends the selected villages, supply reports and truck limits to your configured Lambda and compares its package allocation with the local result. Route ordering is calculated separately.</p><button id="cloud-check">Verify current load with AWS Lambda</button><span id="cloud-result" role="status"></span></section>';
}
function mountBriefing(state,road,plan,revision){
 const start=document.querySelector('#brief-start'),deadline=document.querySelector('#brief-deadline');
 const localInput=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
 const now=new Date();
 for(const [field,value] of [[start,now],[deadline,new Date(now.getTime()+2*3600000)]]){
  try{field.value=sessionStorage.getItem(field.id)||localInput(value)}catch{field.value=localInput(value)}
 }
 function timeline(){
  const cutoff=new Date(deadline.value).getTime();let finish=new Date(start.value).getTime();
  if(!Number.isFinite(cutoff+finish)){document.querySelector('#brief-timing').textContent='Enter both times.';return}
  const visits=road.legs.map((line,i)=>{
   let metres=0;for(let j=1;j<line.length;j++)metres+=L.latLng(line[j-1]).distanceTo(line[j]);
   finish+=metres/25000*3600000+180000;
   const margin=Math.floor((cutoff-finish)/60000);
   return [itineraryNames(road)[i],new Date(finish).toLocaleString([], {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}),margin<0?Math.abs(margin)+' min late':margin+' min to spare'];
  });
  document.querySelector('#brief-timing').innerHTML=table(['Delivery stop','Estimated finish','Closure margin'],visits)+'<small>Local time · illustrative 25 km/h and three minutes per stop. Enter the cutoff supplied by your dispatcher.</small>';
 }
 for(const field of [start,deadline])field.onchange=()=>{try{sessionStorage.setItem(field.id,field.value)}catch{}timeline()};timeline();
 const villages=road.order.map(id=>state.villages.find(v=>v.id===id)),ids=new Set(road.order);
 const manual=Object.fromEntries(Object.entries(state.manual).filter(([key])=>ids.has(key.split('-')[0])));
 const days=[...new Set([state.days,Math.min(30,state.days+2),Math.min(30,state.days+4)])];
 const scenarios=days.map(d=>{
  const p=d===state.days?plan:planTrip({...state,villages,manual,days:d});
  return [d+' days',p.weight+' kg',p.volume+' L',p.rows.filter(r=>r.gap>0).length,p.rows.filter(r=>r.unknown).length];
 });
 document.querySelector('#brief-scenarios').innerHTML=table(['Forecast','Payload','Cargo','Unmet supply lines','Missing reports'],scenarios);
 const button=document.querySelector('#cloud-check'),result=document.querySelector('#cloud-result');
 button.onclick=async()=>{button.disabled=true;result.textContent=' Checking current load…';try{
  const r=await fetch('/api/cloud-check',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision})});const data=await r.json();if(!r.ok)throw Error(data.error);
  result.textContent=' Verified by '+data.functionName+' · '+data.packages+' packages · '+data.weight+' kg';
 }catch(e){result.textContent=' '+e.message}finally{button.disabled=false}};
}
async function loadTripHistory(){
 const node=document.querySelector('#trip-history');
 try{
  const r=await fetch('/api/archive');if(!r.ok)throw Error();const rows=await r.json();
  if(!rows.length)node.textContent='No completed trips yet.';
  for(const row of rows){const link=document.createElement('a');link.className='pdf-download';link.href='/api/manifest.pdf?archive='+row.id;link.textContent=row.title;const group=document.createElement('div'),upload=document.createElement('button'),status=document.createElement('span');upload.textContent='Copy PDF to S3';status.setAttribute('role','status');group.append(link,upload,status);node.append(group);
   upload.onclick=async()=>{if(!await askHere(upload,'Upload this final manifest to your configured AWS S3 bucket?'))return;upload.disabled=true;try{
    const res=await fetch('/api/archive-upload',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:row.id})});const data=await res.json();if(!res.ok)throw Error(data.error);status.textContent=' Saved to '+data.location;
   }catch(e){status.textContent=' '+e.message}finally{upload.disabled=false}}}
 }catch{node.textContent='Trip history could not be loaded.'}
}
