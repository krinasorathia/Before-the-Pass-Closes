const previousTrip=new URLSearchParams(location.search).has('previous');
const originalVillages=seed.villages;
if(!previousTrip){
 const stops=[...new Set(Object.values(indiaRoads).flatMap(r=>r.order))];
 seed.villages=stops.map((name,i)=>({id:name,name,reports:JSON.parse(JSON.stringify(originalVillages[i%originalVillages.length].reports))}));
}
const initial=()=>({...JSON.parse(JSON.stringify(seed)),manual:{},manifest:null});
const storeKey=previousTrip?'north-pass-dispatch-v3':'manali-dispatch-v1';let state=initial(),tab='Mission overview',village='A',category='All';
const fullStack=location.protocol.startsWith('http')&&!previousTrip;
let revision=0,writing=false,usable=true;
if(!fullStack)try{state=JSON.parse(localStorage.getItem(storeKey))||state}catch{}
const root=document.querySelector('#screen'),msg=document.querySelector('#message');
const pages=['Mission overview','Load plan','Village reports','Depot inventory','Dispatch record'];
const symbols=Array(13).fill("");
const palette={'Food':'#bd8c4f','Water':'#3f87a4','Shelter':'#6b8a68','Hygiene':'#ac7188','First aid':'#c46e50','Power':'#9b8553','Communications':'#746a97','Snow clearance':'#566c7f','Heating':'#c28249','Infant care':'#bc8ba0','Livestock care':'#7c9862','Mobility support':'#8487ab','Water infrastructure':'#579699','Crew protection':'#c99854'};
const products=Object.fromEntries(seed.catalog.map(p=>[p.id,p])),names=Object.fromEntries(seed.villages.map(v=>[v.id,v.name]));
const num=(kind,id,val,label,min=0,max=1000000)=>'<input type="number" step="1" min="'+min+'" max="'+max+'" aria-label="'+label+'" data-kind="'+kind+'" data-id="'+id+'" value="'+(val??'')+'">';
const btn=(action,label,primary=false)=>'<button data-action="'+action+'" class="'+(primary?'primary':'compact')+'">'+label+'</button>';
const nav=document.querySelector('nav');
function save(){try{localStorage.setItem(storeKey,JSON.stringify(state))}catch{msg.textContent='Browser storage unavailable. Keep this tab open.'}}
function table(headers,rows){return '<div class="scroll"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'}
function panel(title,sub,body){return '<section class="panel"><h2>'+title+'</h2><p>'+sub+'</p>'+body+'</section>'}
function filters(byVillage){return '<div class="filters">'+(byVillage?'<div class="tabs">'+routeVillages().map(v=>'<button data-village="'+v.id+'" aria-current="'+(village===v.id)+'">'+v.name+'</button>').join('')+'</div>':'')+'<label>Supply category<select id="category">'+['All',...(byVillage?[...new Set((state.manifest?.plan||routePlan()).rows.filter(r=>r.village===village).map(r=>products[r.item].group))]:categoryList())].map(g=>'<option '+(g===category?'selected':'')+'>'+g+'</option>').join('')+'</select></label></div>'}
function settings(){return state.manifest?'':'<div class="settings"><label>Closure · days'+num('days','',state.days,'Closure days',1,30)+'</label><label>Truck payload · kg'+num('capacity','',state.capacity,'Payload kg',1,5000)+'</label><label>Cargo space · L'+num('cargoLitres','',state.cargoLitres,'Cargo volume litres',1,100000)+'</label></div>'}
function tile(label,value,note){return '<div class="tile"><span class="micro">'+label+'</span><strong>'+value+'</strong><small>'+note+'</small></div>'}
const stopsOnMap = {
 depot:[.055,.60], A:[.23,.53], B:[.55,.29], C:[.90,.38],
 D:[.43,.49], E:[.74,.47], F:[.19,.73], G:[.40,.80],
 H:[.60,.69], I:[.83,.81], J:[.21,.32], K:[.38,.18], L:[.78,.15]
};
const originalRoads = {
 pass:{name:'Pass road', km:42, order:['A','B','C'], path:['depot',[.16,.72],[.20,.55],[.29,.58],'A',[.39,.55],[.48,.46],[.52,.30],[.60,.37],'B',[.74,.41],[.82,.27],'C']},
 valley:{name:'Valley road', km:56, order:['A','C','B'], path:['depot',[.19,.84],[.32,.77],'A',[.43,.68],[.56,.78],[.75,.65],[.84,.49],'C',[.83,.15],[.75,.20],'B']},
 ridge:{name:'Ridge switchbacks', km:61, order:['B','A','C'], path:['depot',[.13,.43],[.24,.24],[.49,.16],[.44,.27],[.59,.21],'B',[.58,.42],[.45,.35],'A',[.46,.62],[.58,.55],[.73,.62],[.84,.44],'C']}
};
const demoRoads={
 pass:{name:'Pass road',image:'winter-run.jpg',km:42,order:['A','D','B','E','C'],path:['depot',[.12,.62],'A',[.31,.56],'D',[.48,.36],'B',[.66,.32],'E',[.84,.45],'C']},
 valley:{name:'Valley road',image:'valley-run.jpg',km:56,order:['F','G','H','I','C'],path:['depot',[.10,.70],'F',[.29,.71],'G',[.50,.83],'H',[.72,.72],'I',[.90,.65],[.86,.54],'C']},
 ridge:{name:'Ridge switchbacks',image:'ridge-run.jpg',km:61,order:['A','J','K','B','L'],path:['depot',[.12,.62],'A',[.30,.43],[.16,.43],'J',[.43,.28],[.29,.26],'K',[.49,.13],[.44,.22],'B',[.67,.24],[.58,.18],'L']}
};
const roads=previousTrip?demoRoads:optimizedDemos;
let previewRoad=null,previewRoute=null;
function originName(r){return r.depot?.name || (previousTrip?'North Pass':'Manali')}
function itineraryNames(r){return r.stops?.map(p=>p.name)||r.order.map(id=>names[id]||id)}

function displayedRoad(){return state.manifest && previewRoad && !previousTrip ? (previewRoad==='custom'?previewRoute:roads[previewRoad]) : currentRoad()}
function currentRoad(){
 const id=state.manifest?.road || state.road || 'pass';
 if(!previousTrip && id==='custom')return state.customRoute;
 const source=!previousTrip&&!state.optimizedDemo?indiaRoads:roads;const road=source[id]||source.pass;
 if(previousTrip && state.manifest && !state.manifest.networkVersion)return {...originalRoads[id]||originalRoads.pass,image:road.image};
 return road;
}
function isRoutePreview(){return Boolean(state.manifest && previewRoad && (previewRoad!==state.manifest.road || (previewRoad==='custom' && previewRoute?.token!==currentRoad().token)))}
function routeVillages(){return currentRoad().order.map(id=>state.villages.find(v=>v.id===id))}
function routePlan(){
 const villages=routeVillages(), ids=new Set(villages.map(v=>v.id));
 const manual=Object.fromEntries(Object.entries(state.manual).filter(([key])=>ids.has(key.split('-')[0])));
 return planTrip({...state,villages,manual});
}
for(const v of seed.villages)if(!state.villages.some(saved=>saved.id===v.id))state.villages.push(JSON.parse(JSON.stringify(v)));
function roadSelector(){
 const road=displayedRoad();
 let cards=Object.entries(roads).map(([id,r])=>{
  const selected=r.name===road.name;
  return '<button type="button" data-road="'+id+'" aria-pressed="'+selected+'" '+(previousTrip&&state.manifest?'disabled':'')+'><img src="'+r.image+'" alt=""><span><strong>'+r.name+'</strong><small>'+names[r.order.at(-1)]+' · '+r.km+' km</small></span><i aria-hidden="true">'+(selected?'✓':'')+'</i></button>';
 }).join('');
 const library=fullStack?'<details id="saved-routes"><summary>Saved routes</summary><div class="saved-list"></div></details>':'';
 const saveForm=fullStack&&road.token&&!road.savedName?'<form id="save-route"><label>Route name <input name="label" maxlength="80" required></label><button>Save route</button><output role="status"></output></form>':'';
 return '<section class="route-tools"><button class="primary" data-edit-route>Build or edit custom route</button>'+library+'<details><summary>Demo routes</summary><div class="road-cards">'+cards+'</div></details>'+saveForm+'</section>';

}
function drawMap(){
 if(!previousTrip)return;
 const canvas=document.querySelector('canvas');if(!canvas)return;const box=canvas.getBoundingClientRect(),d=window.devicePixelRatio||1;canvas.width=box.width*d;canvas.height=box.height*d;
 const c=canvas.getContext('2d');c.scale(d,d);const w=box.width,h=box.height;
 const road=currentRoad();
 for(const other of Object.values(roads)){
  c.beginPath();other.path.forEach((point,i)=>{const [x,y]=typeof point==='string'?stopsOnMap[point]:point;if(i)c.lineTo(x*w,y*h);else c.moveTo(x*w,y*h)});
  c.strokeStyle='rgba(220,231,231,.50)';c.lineWidth=1.5;c.stroke();
 }
 for(const [id,[x,y]] of Object.entries(stopsOnMap)){
  if(id==='depot'||road.order.includes(id))continue;
  c.beginPath();c.arc(x*w,y*h,3,0,Math.PI*2);c.fillStyle='#b6cbd0';c.fill();
 }
 c.beginPath();road.path.forEach((point,i)=>{const [x,y]=typeof point==='string'?stopsOnMap[point]:point;if(i)c.lineTo(x*w,y*h);else c.moveTo(x*w,y*h)});
 c.lineJoin='round';c.strokeStyle='#183139';c.lineWidth=6;c.stroke();c.strokeStyle='#f5c477';c.lineWidth=3;c.stroke();
 for(const [index,id] of ['depot',...road.order].entries()){const i=index,label=index?index+' · '+names[id]:'DEPOT';let [x,y]=stopsOnMap[id];x*=w;y*=h;c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fillStyle=i?'#e8f5eb':'#f0ac52';c.fill();c.strokeStyle='#102e35';c.lineWidth=2;c.stroke();c.font='600 12px sans-serif';c.textAlign=x>w*.76?'right':i===0?'left':'center';c.lineWidth=4;c.strokeText(label,x,y+(index%2?-12:18));c.fillStyle='white';c.fillText(label,x,y+(index%2?-12:18))}
}
function tripPanel(){
 return panel('Delivery trip',originName(displayedRoad())+' depot · India. Zoom in to explore roadside delivery stops.',
 '<div class="map-actions"><button id="drive" class="primary">Start truck</button><label>Playback speed <select id="drive-speed"><option value="1">1× · Real time</option><option value="10">10×</option><option value="60">60×</option></select></label><button id="street-layer" aria-pressed="false">Online street detail</button><button data-edit-route>Choose village stops</button><button id="fit-trip">Fit route</button><button id="india-view">View India</button><span role="status" id="drive-status"></span><span id="trip-eta"></span></div><div id="india-map" aria-label="Interactive road map"></div><small>Simulation · 25 km/h cap · 3 min per stop plus 15 seconds per package. Actual receipts are recorded in Dispatch record.</small>');
}
function previewOverview(road){
 return roadSelector()+'<section class="scene preview-scene" style="--road-photo:url('+road.image+')"><div class="scene-copy"><div class="scene-label">ROUTE PREVIEW</div><h1>'+road.name+'</h1><p>'+originName(road)+' → '+itineraryNames(road).join(' → ')+'</p></div></section>'+tripPanel();
}
function overview(plan){
 const gaps=plan.rows.filter(r=>r.gap>0),unknown=plan.rows.filter(r=>r.unknown);
 const issues=[...unknown,...gaps],weights={};
 for(const r of plan.rows){const p=products[r.item];weights[p.group]=(weights[p.group]||0)+r.packs*p.kg}
 const gauge=(label,current,max,unit)=>'<section class="meter"><div><span>'+label+'</span><strong>'+Number((current/max*100).toFixed(1))+'%</strong></div><progress max="'+max+'" value="'+current+'"></progress><small>'+current.toLocaleString()+' / '+max.toLocaleString()+' '+unit+'</small></section>';
 const trip='<section class="scene" style="--road-photo:url('+currentRoad().image+')"><div class="scene-copy"><div class="scene-label">'+(previousTrip?'NORTH PASS':originName(currentRoad()).toUpperCase()+', INDIA')+' &nbsp; / &nbsp; WINTER DISPATCH</div><h1>'+(currentRoad().savedName||'SETU<span>.</span>')+'</h1><p>'+(currentRoad().savedName?'Delivery route':currentRoad().name)+' · '+originName(currentRoad())+' depot → '+names[currentRoad().order.at(-1)]+'</p><div class="scene-actions">'+btn('plan',state.manifest?'View approved load ↗':'Review load plan ↗',true)+(!state.manifest&&currentRoad().depot?btn('reports','Enter village reports'):state.manifest?'':btn('scenario','Forecast: '+plan.days+' days ⇄'))+'</div></div></section>';
 const truck='<section class="truck"><div class=" micro">VEHICLE CAPACITY</div><h2>Truck loading</h2>'+gauge('Payload',plan.weight,plan.capacity,'kg')+gauge('Cargo space',plan.volume,plan.cargoLitres,'L')+'<div class="truck-bottom"><strong>'+plan.rows.reduce((sum,r)=>sum+r.packs,0)+'</strong><span>packages assigned</span></div></section>';
 const stops=currentRoad().order.map((id,i)=>{const v=state.villages.find(v=>v.id===id);const rs=plan.rows.filter(r=>r.village===v.id),open=rs.filter(r=>r.gap>0).length,missing=rs.filter(r=>r.unknown).length;
 return '<button class="stop" data-stop="'+v.id+'"><div class="stophead"><span class="stopcode">STOP 0'+(i+1)+'</span><span aria-hidden="true">↗</span></div><h3>'+v.name+'</h3><div class="stopmeta"><span class="'+(open?'hot':'calm')+'">'+(open?open+(open===1?' shortage':' shortages'):missing?'Reports needed':rs.length?'Needs covered':'No supplies requested')+'</span>'+(missing?'<span class="pending">'+missing+' unreported</span>':'')+'</div></button>';
 }).join('');
 const exceptions=issues.map(r=>'<div class="exception"><div><b>'+products[r.item].name+'</b><small>'+names[r.village]+' · '+r.reason+'</small></div><button data-jump="'+r.key+'">'+(r.unknown?'Check report':r.gap+' '+products[r.item].unit+' short')+' ↗</button></div>').join('')||'<p>All known requirements are covered.</p>';
 const ordered=Object.entries(weights).sort((a,b)=>b[1]-a[1]);
 const composition=ordered.map(([g,n])=>'<div class="group-line"><span>'+g+'</span><i><em style="width:'+n/(ordered[0][1]||1)*100+'%;background:'+(palette[g]||'#54796d')+'"></em></i><b>'+n+' kg</b></div>').join('');
 return roadSelector()+'<div class="mast">'+trip+truck+'</div>'+ (previousTrip?'':overviewTools(currentRoad(),plan))+'<div class="sectiontitle"><h2>Village readiness</h2><span>Outbound delivery order</span></div><div class="stops">'+stops+'</div>'+
 '<div class="operations"><section class="panel"><div class="panelhead"><h2>Dispatch exceptions</h2><b>'+issues.length+'</b></div><div class="feed">'+exceptions+'</div></section><section class="panel"><h2>Payload breakdown</h2><div class="breakdown">'+composition+'</div></section></div>'+
 (previousTrip?panel('Route & trip settings','Schematic route. Gold marks the selected delivery road. Grey roads and dots show the surrounding village network.','<div class="route"><canvas role="img" aria-label="'+currentRoad().name+' from depot via '+currentRoad().order.map(id=>names[id]).join(', ')+'"></canvas></div>'+settings()):settings());
}
function manifestSummary(manifest,plan){
 const sent=plan.rows.filter(r=>r.packs);
 const confirmed=sent.filter(r=>Object.hasOwn(manifest.receipts,r.key));
 const short=confirmed.filter(r=>manifest.receipts[r.key]<r.packs).length;
 const status=confirmed.length===0?'Awaiting receipts':confirmed.length<sent.length?'Deliveries in progress':short?'Completed with shortages':'Delivered';
 return '<p class="manifest-status"><strong>Dispatch status · '+status+'</strong><br>'+confirmed.length+' of '+sent.length+' supply lines confirmed · '+short+' short deliveries</p>';
}
function render(){
 if(!sessionStorage.getItem('brief-start')){const now=Date.now()-new Date().getTimezoneOffset()*60000;sessionStorage.setItem('brief-start',new Date(now).toISOString().slice(0,16));sessionStorage.setItem('brief-deadline',new Date(now+7200000).toISOString().slice(0,16))}
 clearInterval(window.closureTimer);
 for(const v of state.villages)names[v.id]=v.name;for(const p of state.catalog)products[p.id]=p;
 if(!currentRoad().order.includes(village))village=currentRoad().order[0];
 const m=state.manifest,plan=m?.plan||routePlan(),rows=plan.rows.filter(r=>r.village===village&&(category==='All'||products[r.item].group===category));
 nav.innerHTML=(fullStack?[...pages,'Trips','Emergencies',...operationsTabs]:pages).map((t,i)=>'<button data-tab="'+t+'" aria-current="'+(tab===t)+'"><span>'+symbols[i]+'</span>'+t+'</button>').join('');
 document.querySelector('#crumb').textContent=tab;
 const title='<div class="intro"><span class="kicker">SETU</span><h1>'+tab+'</h1></div>';
 let body=tab==='Trips'?'<div id="board"></div>':operationsTabs.includes(tab)?missionPage(currentRoad(),plan):'';
 const landing=!previousTrip && !state.routeChosen && !state.manifest && state.road!=='custom' && (!state.road||state.road==='pass');
 if(tab==='Mission overview'&&landing)body='<section class="scene" style="--road-photo:url(winter-run.jpg)"><div class="scene-copy"><h1>SETU</h1><p>Choose a depot and delivery stops to plan your trip.</p></div></section>'+roadSelector();
 if(tab==='Mission overview'&&!landing)body=isRoutePreview()?previewOverview(displayedRoad()):overview(plan);
 const loadingRows=rows.filter(r=>r.packs||r.gap||r.unknown||Object.hasOwn(state.manual,r.key));
 if(tab==='Load plan')body=settings()+filters(true)+panel(names[village]+' loading sheet','A blank package field uses the recommendation. Enter a number to lock that quantity; other rows recalculate.',(loadingRows.length?'':'<p>No packages or outstanding requirements for this selection.</p>')+table(['Supply','Loading unit','Packages','Quantity sent','Outstanding'],loadingRows.map(r=>{const p=products[r.item];return [p.name+'<small>'+p.group+'</small>',p.pack+' '+p.unit+' / '+p.kg+' kg',m||r.unknown?r.packs:num('manual',r.key,state.manual[r.key]??null,'Lock packages '+r.key,0,10000).replace('value=','placeholder="'+r.packs+'" value='),r.packs*p.pack+' '+p.unit,r.unknown?'<span class="warn">Report needed</span>':r.gap?'<span class="warn">'+r.gap+' '+p.unit+'</span><small>'+r.reason+'</small>':'<span class="good">Covered</span>']}))+'<div class="actions"><b>Entire truck · '+plan.weight+' / '+plan.capacity+' kg</b>'+btn(m?'record':plan.weight?'dispatch':'empty-load',m?'View dispatch record':plan.weight?'Confirm dispatch':'Review empty load',true)+'</div>');
 if(tab==='Village reports')body=filters(true)+(m?'':profileEditor()+campRequirements())+panel(names[village]+' stock report','Consumables use a daily rate. Equipment uses a fixed target for the whole village. Leave stock blank for an unknown quantity.',table(['Supply','Unit','On hand','Planning basis','Requirement',...(m?[]:[''])],rows.map(r=>{const p=products[r.item],a=state.villages.find(v=>v.id===village).reports[r.item];return [p.name,p.unit,m?(a[0]??'Unknown'):num('stock',r.key,a[0],'Stock '+r.key),p.mode==='target'?'Village target':'Daily use',m?a[1]:num('use',r.key,a[1],'Requirement '+r.key,1),...(m?[]:['<button data-remove-item="'+p.id+'">Remove</button>'])]})));
 if(tab==='Depot inventory')body=categoryManager()+filters(false)+'<div class="groups">'+state.catalog.filter(p=>category==='All'||category===p.group).map(p=>'<section class="card" style="--c:'+(palette[p.group]||'#54796d')+'"><span class="micro">'+p.group+'</span><h3>'+p.name+'</h3><small>'+p.pack+' '+p.unit+' per package · '+p.kg+' kg gross · '+p.litres+' L packed</small><div class="line"><label for="inv-'+p.id+'">Depot packages</label>'+(m?p.available:num('depot',p.id,p.available,'Depot '+p.id,0,10000).replace('<input','<input id="inv-'+p.id+'"'))+'</div></section>').join('')+'</div>';
 if(tab==='Dispatch record')body=m?panel((m.number||'Delivery manifest'),'Dispatched '+new Date(m.time).toLocaleString()+' · '+plan.weight+' kg · '+plan.days+'-day closure · '+currentRoad().name+' · '+currentRoad().km+' km · '+originName(currentRoad())+' depot → '+itineraryNames(currentRoad()).join(' → '),manifestSummary(m,plan)+(fullStack?'<a class="pdf-download" href="/api/manifest.pdf">Download manifest PDF</a>':btn('print','Print manifest'))+(account.role==='admin'?btn('reopen','Reopen dispatch'):'')+(fullStack&&plan.rows.filter(r=>r.packs).every(r=>Object.hasOwn(m.receipts,r.key))?btn('archive','Close trip and archive manifest'): '')+receiptGroups(m)):panel('Awaiting dispatch','Confirm the load for the selected road to create a manifest and start recording deliveries.',btn('plan','Open loading sheet →',true));
 if(fullStack&&tab==='Dispatch record')body+=panel('Completed trips','Download the signed-off delivery record for a previous trip.','<div id="trip-history"></div>');
 if(fullStack&&tab===pages[0]&&!state.manifest)body=body.replace('<div class="sectiontitle">',briefingMarkup()+'<div class="sectiontitle">');
 tripMap.detach();
 root.innerHTML=(tab==="Mission overview"?"":roadSelector()+title)+body;drawMap();bindWorkspaceTools();if(fullStack)bindPortal();if(fullStack)bindOperations();
 if(document.querySelector('#trip-history'))loadTripHistory();
 if(document.querySelector('#brief-deadline'))mountBriefing(state,currentRoad(),routePlan(),revision);
 if(!previousTrip && tab===pages[0]&&!landing)tripMap.mount(document.querySelector("#india-map"),displayedRoad(),isRoutePreview()?null:plan,(state.manifest?.id||"preview")+"-"+displayedRoad().name);
}
window.addEventListener('resize',drawMap);
async function apiChange(action,data={}){
 const response=await fetch('/api/workspace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...data,revision})});
 const result=await response.json();if(!response.ok)throw Error(result.error||'Save failed.');
 state=result.state;revision=result.revision;
}
async function loadWorkspace(){
 const response=await fetch('/api/workspace',{cache:'no-store'});if(!response.ok)throw Error('Cannot open dispatch database.');
 const result=await response.json();state=result.state;revision=result.revision;usable=true;
}
async function act(fn,action='draft',data={}){
 if(writing||!usable)return;
 writing=true;document.querySelector('main').inert=true;nav.inert=true;
 msg.textContent='';const prev=structuredClone(state),oldTab=tab;
 try{
  fn();
  if(action==='draft' && !state.manifest)routePlan();
  if(fullStack)await apiChange(action,action==='draft'?{state:{...state,customRoute:state.customRoute?{token:state.customRoute.token}:null}}:data);
  else {
   if(!['reset','draft'].includes(action))deliveryAction(state,action,data,()=>({plan:routePlan(),order:currentRoad().order}));
   save();
  }
 }catch(e){
  state=prev;tab=oldTab;
  if(fullStack)try{await loadWorkspace()}catch{usable=false}
  msg.textContent=e.message+(usable?'':' Reload after the server is reachable.');
 }finally{writing=false;document.querySelector('main').inert=false;nav.inert=false;render()}
}
document.querySelector('nav').onclick=async e=>{
 const target=e.target.closest('[data-tab]')
 if(!target||writing)return
 tab=target.dataset.tab;category='All'
 if(fullStack){
  try{await loadWorkspace();account=await teamCall()}catch(err){msg.textContent=err.message;return}
 }
 render()
};
root.onchange=e=>{if(e.target.id==="category"){category=e.target.value;render();return;}const {kind,id}=e.target.dataset;if(!kind||kind==='received')return;act(()=>{const n=e.target.value===''?null:Number(e.target.value);if(['days','capacity','cargoLitres'].includes(kind))state[kind]=n;
else if(kind==='manual'){if(n===null)delete state.manual[id];else state.manual[id]=n}
else if(kind==='depot')state.catalog.find(x=>x.id===id).available=n;
else {const [v,p]=id.split('-');state.villages.find(x=>x.id===v).reports[p][kind==='stock'?0:1]=n;if(kind==='use'&&n===null)throw Error('Enter daily use.')}})};
root.onclick=async e=>{const {action,receipt,jump}=e.target.dataset;if(e.target.closest('[data-edit-route]')){
 const saved=previewRoad==='custom'?previewRoute:state.customRoute;
 editCustomRoute(saved,Boolean(state.manifest),applyCustom);
 return;
}
const roadButton=e.target.closest('[data-road]');
if(roadButton){const id=roadButton.dataset.road;if(!Object.hasOwn(roads,id))return;tab=pages[0];tripMap.clear();if(state.manifest){previewRoad=id;render()}else act(()=>{state.road=id;state.optimizedDemo=true;state.routeChosen=true});document.querySelector('[data-road="'+id+'"]')?.focus({preventScroll:true});return}
const stop=e.target.closest('[data-stop]');if(stop){village=stop.dataset.stop;category='All';tab='Load plan';render();return}
if(e.target.dataset.village){village=e.target.dataset.village;category='All';render();return}
if(jump){const [v,id]=jump.split('-');village=v;category=products[id].group;tab=(state.manifest?.plan||routePlan()).rows.find(r=>r.key===jump).unknown?'Village reports':'Load plan';render();return}
if(action==='archive'&&await askHere(e.target.closest('button')||e.target,'Close this trip and save a final manifest? Inventory and village stock carry forward. The archived receipt record is final.')){act(()=>{tab='Dispatch record';previewRoad=null},'archive');return}
if(action==='print'){window.print();return}
if(action==='scenario'&&!state.manifest){act(()=>{state.days=state.days===5?3:5});return}
if(action==='reports'){tab='Village reports';category='All';render();return}
if(action==='record'||action==='plan'){tab=action==='record'?'Dispatch record':'Load plan';render()}
if((action==='empty-load'||action==='dispatch')&&!state.manifest&&!routePlan().weight){
 const anchor=e.target.closest('button');
 if(anchor.parentNode.querySelector('.empty-notice'))return;
 const box=document.createElement('div');box.className='inline-review empty-notice';box.setAttribute('role','alert');
 box.innerHTML='<p>The truck has no packages assigned. Check the camp requirements, depot stock and truck capacity before dispatch.</p><button data-action="reports">Open village reports</button> <button type="button">Dismiss</button>';
 anchor.after(box);box.lastElementChild.onclick=()=>{box.remove();anchor.focus()};box.lastElementChild.focus();return;
}
if(action==='dispatch'&&!state.manifest){
 if(await askHere(e.target.closest('button')||e.target,'Approve this load and deduct its packages from depot inventory?'))act(()=>{tab='Dispatch record'},'dispatch');
 return;
}
if(action==='reopen'&&state.manifest){
 if(await askHere(e.target.closest('button')||e.target,'Reopen this dispatch? All receipts for this trip will be reversed, village stock adjusted, and the loaded packages returned to the depot.'))act(()=>{previewRoad=null;previewRoute=null;tab='Load plan'},'reopen');
 return;
}
if(e.target.dataset.batch){
 await reviewVillage(e.target);
 return;
}
const undo=e.target.dataset.undo;
if(undo||receipt){
 const key=undo||receipt,m=state.manifest,r=m?.plan.rows.find(r=>r.key===key);if(!r)return;
 const detail=products[r.item].name+' at '+names[r.village];
 if(undo){
  if(await askHere(e.target.closest('button')||e.target,'Undo receipt of '+m.receipts[key]+' packages of '+detail+'? The line will return to Awaiting receipt and village stock will be corrected.'))act(()=>{},'undo-receipt',{key});
 }else{
  const n=root.querySelector('[data-kind="received"][data-id="'+key+'"]').valueAsNumber;
  if(!Number.isInteger(n)||n<0||n>r.packs){msg.textContent='Enter a received count from zero to '+r.packs+'.';return}
  if(await askHere(e.target.closest('button')||e.target,'Confirm '+n+' of '+r.packs+' packages of '+detail+' as received? This updates village stock.'))act(()=>{},'receipt',{key,count:n});
 }
}};
document.querySelector('#reset').onclick=async e=>{if(await askHere(e.target.closest('button')||e.target,'Discard this workspace trip and restore the sample reports?'))act(()=>{tripMap.clear();previewRoad=null;previewRoute=null;state=initial();village='A';category='All';tab=pages[0]},'reset')};
async function startWorkspace(){
 if(fullStack){
  try{await loadWorkspace();document.querySelector('.local').innerHTML='<i></i> Local workspace'}
  catch{usable=false;root.textContent='Unable to open the backend. Run npm start in the project folder and open http://127.0.0.1:8080.';return}
 }render();
}

document.querySelector('#home').onclick=e=>{e.preventDefault();tab='Mission overview';render()};
const footer=document.querySelector('footer');
if(previousTrip)footer.insertAdjacentHTML('beforeend',' · <a href="Dashboard.html">Open Manali dispatch</a>');
else try{if(localStorage.getItem('north-pass-dispatch-v3'))footer.insertAdjacentHTML('beforeend',' · <a href="?previous=1">Open previous simulated trip</a>')}catch{}

function receiptGroups(manifest, fieldOnly=false){
 if(account.role==='dispatcher'){
 return '<p>Village representatives confirm deliveries. This record updates automatically.</p>'+manifest.stops.map(id=>{
 const rows=manifest.plan.rows.filter(r=>r.village===id&&r.packs)
 if(!rows.length)return ''
 return '<section class="village-receipt"><h3 class="receipt-heading">'+names[id]+'</h3>'+table(['Supply','Sent','Received','Status'],rows.map(r=>{
 const count=manifest.receipts[r.key]
 return [products[r.item].name,r.packs,count??'—',count===undefined?'Awaiting village':count===r.packs?'Delivered':'Short delivery']
 }))+'</section>'
 }).join('')
 }
 const queue=localRead('queue:'+manifest.id,{})
 const groups=[]
 for(const id of manifest.stops||currentRoad().order){
  const rows=manifest.plan.rows.filter(r=>r.village===id&&r.packs>0)
  const done=r=>Object.hasOwn(manifest.receipts,r.key)
  const visible=fieldOnly?rows.filter(r=>!done(r)&&queue[r.key]):rows
  if(!visible.length)continue
  const pending=visible.filter(r=>!done(r))
  const short=visible.filter(r=>done(r)&&manifest.receipts[r.key]<r.packs)
  const summary=pending.length+' pending · '+short.length+' short'
  const action=pending.length?'<button class="primary" data-batch="'+id+'">Confirm village receipt</button>':''
  const body=table(['Supply','Sent','Received','Status'],visible.map(r=>{
   if(done(r))return [products[r.item].name,r.packs,manifest.receipts[r.key],(manifest.receipts[r.key]===r.packs?'Delivered':'Short delivery')+' <button data-undo="'+r.key+'">Undo receipt</button>']
   const q=queue[r.key]
   const input=num('received',r.key,q?.count??r.packs,'Received '+r.key,0,r.packs)
   return [products[r.item].name+(q?'<small>Field report · '+escapeText(q.time)+'</small>':''),r.packs,input,'<label><input type="checkbox" data-defer="'+r.key+'"> Still pending</label>']
  }))
  groups.push('<section class="village-receipt"><div class="receipt-heading"><h3>'+names[id]+'</h3><span>'+summary+'</span>'+action+'</div>'+body+'</section>')
 }
 return groups.length?'<p>Received defaults to sent unless a field report is queued. Reduce a count for a short delivery. Tick Still pending to leave an item open for later. Zero records a confirmed shortage.</p>'+groups.join(''):''
}
async function reviewVillage(button){
 const m=state.manifest,id=button.dataset.batch,group=button.closest('.village-receipt')
 const lines=[],exceptions=[]
 let total=0
 for(const input of group.querySelectorAll('[data-kind="received"]')){
  const key=input.dataset.id,row=m.plan.rows.find(r=>r.key===key)
  const name=products[row.item].name
  if(group.querySelector('[data-defer="'+key+'"]').checked){
   exceptions.push(name+' pending');continue
  }
  input.required=true
  if(!input.reportValidity())return
  const count=input.valueAsNumber
  if(count<row.packs)exceptions.push(name+' '+count+'/'+row.packs)
  total+=count
  lines.push({key,count})
 }
 if(!lines.length){msg.textContent='All items are still pending. No quantities were recorded.';button.textContent='All pending · select an item';return}
 const prompt='Confirm '+total+' packages across '+lines.length+' items for '+names[id]+'? '+exceptions.join(' · ')
 const controls=group.querySelector('.scroll')
 controls.inert=true
 const accepted=await askHere(button,prompt)
 controls.inert=false
 if(!accepted)return
 const drafts=new Map()
 for(const input of root.querySelectorAll('[data-kind="received"]'))drafts.set(input.dataset.id,input.value)
 const deferred=new Set([...root.querySelectorAll('[data-defer]:checked')].map(c=>c.dataset.defer))
 await act(()=>{},'village-receipt',{manifestId:m.id,village:id,lines})
 if(state.manifest?.id!==m.id)return
 const queueKey='queue:'+m.id,queue=localRead(queueKey,{})
 for(const line of lines)if(Object.hasOwn(state.manifest.receipts,line.key))delete queue[line.key]
 localSave(queueKey,queue)
 for(const input of root.querySelectorAll('[data-kind="received"]'))if(drafts.has(input.dataset.id))input.value=drafts.get(input.dataset.id)
 for(const check of root.querySelectorAll('[data-defer]'))check.checked=deferred.has(check.dataset.defer)
}
