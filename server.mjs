import {startAlerts} from "./emergency-sns.mjs";
import {setupRoles} from './roles.mjs';
import {cloud,touches} from './operations.mjs';
import {manifestDocument,makePDF} from './manifest.mjs';
import {verifyCloudPlan,uploadManifest} from './cloud-plan.mjs';
import {deliveryOrder,roadMatrix} from './route-order.mjs';
import demoBundle from './optimized-demos.js';
import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFile, mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import planner from './planner.js';
import presets from './map-routes.js';
import workflow from './workflow.js';

const root=path.dirname(fileURLToPath(import.meta.url));
const dir=process.env.PASS_DATA_DIR||path.join(root,'data',process.env.SETU_ADMIN_PASSWORD?'private':'.');
await mkdir(dir,{recursive:true});
const db=new DatabaseSync(path.join(dir,'dispatch.sqlite'));
db.exec('PRAGMA journal_mode=WAL;CREATE TABLE IF NOT EXISTS workspace(id INTEGER PRIMARY KEY, rev INTEGER, body TEXT);CREATE TABLE IF NOT EXISTS cache(key TEXT PRIMARY KEY, body TEXT);CREATE TABLE IF NOT EXISTS changes(id INTEGER PRIMARY KEY, time TEXT, action TEXT, manifest TEXT, detail TEXT)');
db.exec('CREATE TABLE IF NOT EXISTS trip_archive(id INTEGER PRIMARY KEY, title TEXT, html TEXT)');
db.exec('CREATE TABLE IF NOT EXISTS saved_routes(id INTEGER PRIMARY KEY,name TEXT COLLATE NOCASE UNIQUE,token TEXT,stops INTEGER)');
const {seed,planTrip}=planner,{indiaRoads}=presets;
function fresh(){
  const s=structuredClone(seed);
  s.villages=[...new Set(Object.values(indiaRoads).flatMap(r=>r.order))].map((name,i)=>({id:name,name,reports:structuredClone(seed.villages[i%seed.villages.length].reports)}));
  return {...s,road:'pass',manual:{},manifest:null};
}
db.prepare('INSERT OR IGNORE INTO workspace VALUES(1,0,?)').run(JSON.stringify(fresh()));
const readState=()=>{const r=db.prepare('SELECT rev,body FROM workspace WHERE id=1').get();return {revision:r.rev,state:JSON.parse(r.body)}};
const failure=(code,message)=>Object.assign(Error(message),{status:code});
const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value))};
const getCache=key=>{const r=db.prepare('SELECT body FROM cache WHERE key=?').get(key);return r?JSON.parse(r.body):null};
function cache(key,value){db.prepare('INSERT OR REPLACE INTO cache VALUES(?,?)').run(key,JSON.stringify(value));return value}
const safeName=s=>typeof s==='string' && s.length>0 && s.length<=160 && !/[<>&"\x00-\x1f]/.test(s);
const label=s=>String(s||'').replaceAll('&',' and ').replace(/[<>"\x00-\x1f]/g,'').trim().slice(0,160);
function coord(v){if(!Array.isArray(v)||v.length!==2||!v.every(Number.isFinite)||v[0]<6||v[0]>38||v[1]<67||v[1]>99)throw Error('Select a location in India.');return [...v]}
async function upstream(url){
 try{
  const r=await fetch(url,{headers:{'User-Agent':'BeforeThePassCloses/2.0 educational dispatch planner','Accept-Language':'en'},signal:AbortSignal.timeout(35000)});
  const result=await r.json();
  if(!r.ok && !['NoRoute','NoSegment'].includes(result?.code))throw Error(String(r.status));return result;
 }catch{throw failure(503,'The map service could not answer. Check the connection and retry. Your itinerary is still open.')}
}
let nextSearch=0;
async function waitForGeocoder(){
 const delay=Math.max(0,nextSearch-Date.now());nextSearch=Date.now()+delay+1100;
 await new Promise(resolve=>setTimeout(resolve,delay));
}
async function reversePlace(lat,lon){
 const point=coord([lat,lon]),key='reverse:'+point.join(','),hit=getCache(key);if(hit)return hit;
 await waitForGeocoder();
 const result=await upstream('https://nominatim.openstreetmap.org/reverse?'+new URLSearchParams({lat:point[0],lon:point[1],format:'jsonv2',zoom:'12','accept-language':'en'}));
 const a=result.address||{};
 if(a.country_code!=='in')return {name:''};
 return cache(key,{name:label(a.village||a.hamlet||a.town||a.suburb||a.city||result.name),detail:label(result.display_name)});
}
async function placeSearch(query){
 const q=query.trim().slice(0,150);if(q.length<2)return [];
 const key='place:'+q.toLowerCase(),hit=getCache(key);if(hit)return hit;
 await waitForGeocoder();
 const results=await upstream('https://nominatim.openstreetmap.org/search?'+new URLSearchParams({q,format:'jsonv2',countrycodes:'in',limit:'8','accept-language':'en'}));
 return cache(key,results.map(r=>({name:label(r.name||r.display_name.split(',')[0]),detail:label(r.display_name),point:[+r.lat,+r.lon]})));
}
const placesDb=new DatabaseSync(path.join(root,'gazetteer','india.sqlite3'),{readOnly:true});
const suggestions=placesDb.prepare(`
 SELECT p.name,p.area,p.state,p.lat,p.lon FROM names n JOIN places p ON p.id=n.id
 WHERE n.key>=? AND n.key<? AND (?='' OR p.state=?)
 GROUP BY p.id ORDER BY max(n.key=?) DESC,p.pop DESC,length(p.name),p.name,p.id LIMIT 12
`);
function suggestPlaces(query,state){
 const prefix=query.trim().slice(0,100).toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'');
 if(prefix.length<2)return [];
 return suggestions.all(prefix,prefix+String.fromCodePoint(0x10ffff),state,state,prefix).map(p=>({
  name:label(p.name),detail:[p.name,p.area,p.state].filter(Boolean).join(', '),point:[p.lat,p.lon]
 }));
}
function namedRoute(route,name){
 if(route.savedName===name)return route;
 const token=createHash('sha256').update(JSON.stringify([route.token,name])).digest('hex');
 return cache('route:'+token,{...route,token,name,savedName:name});
}
async function makeRoute(input){
 if(!Array.isArray(input.stops)||!input.stops.length)throw Error('Choose at least one delivery stop.');
 const points=[input.depot,...input.stops].map(p=>{if(!p||!safeName(p.name))throw Error('Give each point a place name.');return {name:p.name,point:coord(p.point)}});
 const ids=new Set();for(const p of points){const key=p.point.join(',');if(ids.has(key))throw Error('Each stop and the depot must be distinct.');ids.add(key)}
 const orderKey='open-road-order-v1:'+JSON.stringify(points.map(p=>p.point));
 const matrix=getCache(orderKey+':matrix')||cache(orderKey+':matrix',await roadMatrix(points.map(p=>p.point),upstream));
 const original=points.slice(1).reduce((sum,p,i)=>sum+(matrix[i][i+1]??Infinity),0)
 const priorities=points.map((_,i)=>Math.max(0,Math.min(100,Number(input.scores?.[i-1])||0)))
 const mode=input.mode||'distance'
 const order=deliveryOrder(matrix)
 if(mode==='priority')order.sort((a,b)=>priorities[b]-priorities[a])
 if(mode==='balanced'){
  const remaining=new Set(order);let last=0
  order.length=0
  while(remaining.size){
   const cost=i=>(matrix[last][i]??Infinity)/(1+priorities[i]/25)
   last=[...remaining].sort((a,b)=>cost(a)-cost(b))[0]
   order.push(last);remaining.delete(last)
  }
 }
 const block=input.block?coord(input.block):null
 const durations=[]
 const sorted=[points[0],...order.map(i=>points[i])];points.splice(0,points.length,...sorted);
 const legs=[];let distance=0;
 for(let i=1;i<points.length;i++){
  const from=points[i-1],to=points[i];
  const pair=[from,to].map(p=>[p.point[1],p.point[0]].join(',')).join(';');
  const key='leg:'+pair+(block?':avoid'+block.join(','):'');let leg=getCache(key);
  if(!leg?.seconds){
   const raw=await upstream('https://router.project-osrm.org/route/v1/driving/'+pair+'?alternatives=true&overview=full&geometries=geojson&radiuses=1000;1000');
   if(raw.code!=='Ok'||!raw.routes?.length)throw Error('No driving route found from '+from.name+' to '+to.name+'. Move the pin closer to a connected road.');
   const line=raw.routes.find(r=>!block||!touches(r.geometry.coordinates.map(([x,y])=>[y,x]),block,150))
   if(!line)throw Error('No verified detour to '+to.name+' outside the 150 m exclusion. Hold this leg and review access.');if(!line.distance||line.geometry.coordinates.length<2)throw Error('Two stops snap to the same road point. Move one of them.');
   leg=cache(key,{seconds:line.duration,metres:line.distance,line:line.geometry.coordinates.map(([lon,lat])=>[lat,lon])});
  }
  durations.push(leg.seconds);legs.push(leg.line);distance+=leg.metres;
 }
 const existing=new Map();
 for(const r of Object.values(indiaRoads))r.order.forEach((id,i)=>existing.set(r.legs[i].at(-1).join(','),id));
 const stops=points.slice(1).map(p=>({...p,id:existing.get(p.point.join(','))||'v'+createHash('sha256').update(p.point.join(',')).digest('hex').slice(0,16)}));
 const route={durations,mode,block,originalKm:Math.round(original/100)/10,orderingVersion:1,name:'Custom route',depot:points[0],stops,order:stops.map(s=>s.id),image:points[0].point[0]<28?'valley-run.jpg':'winter-run.jpg',km:Math.round(distance/100)/10,legs};
 route.token=createHash('sha256').update(JSON.stringify(route)).digest('hex');
 return cache('route:'+route.token,route);
}
function planned(s){
 const road=s.road==='custom'?s.customRoute:(s.optimizedDemo?demoBundle.optimizedDemos:indiaRoads)[s.road||'pass'];
 if(!road)throw Error('Choose a saved delivery route.');
 const ids=new Set(road.order),villages=road.order.map(id=>s.villages.find(v=>v.id===id));
 if(villages.some(v=>!v))throw Error('Missing stop report.');
 const input={days:s.days,capacity:s.capacity,cargoLitres:s.cargoLitres,catalog:s.catalog,villages,manual:Object.fromEntries(Object.entries(s.manual).filter(([k])=>ids.has(k.split('-')[0])))};
 return {order:road.order,input,plan:planTrip(input)};
}
function draft(old,body){
 if(old.manifest)throw Error('Reopen this dispatch before changing its load.');
 if(!body || !body.manual || Array.isArray(body.manual) || typeof body.manual!=='object')throw Error('Invalid workspace draft.');
 const s={...old};for(const key of ['days','capacity','cargoLitres','manual','road'])s[key]=body[key];
 s.optimizedDemo=Boolean(body.optimizedDemo);
 s.routeChosen=Boolean(body.routeChosen);
 const categories=body.categories||old.categories||[...new Set(old.catalog.map(p=>p.group))];
 if(!Array.isArray(categories)||categories.some(n=>typeof n!=='string'||!/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .()_-]{0,59}$/u.test(n)||n.toLowerCase()==='all')||new Set(categories.map(n=>n.toLowerCase())).size!==categories.length)throw Error('Invalid or duplicate category.');
 s.categories=categories;
 const oldIds=new Set(old.catalog.map(p=>p.id));
 if(!Array.isArray(body.catalog)||new Set(body.catalog.map(p=>p.id)).size!==body.catalog.length)throw Error('Invalid supply catalogue.');
 s.catalog=old.catalog.map(p=>({...p}));
 for(const entry of body.catalog.filter(p=>!oldIds.has(p.id))){
  if(!/^item[a-f0-9]{32}$/.test(entry.id)||![entry.name,entry.unit].every(v=>safeName(v)&&v.trim()===v&&v.length<=80)||!['daily','target'].includes(entry.mode))throw Error('Enter a valid supply name, unit and planning basis.');
  const {id,name,unit,pack,kg,litres,available,group,mode}=entry;
  s.catalog.push({id,name,unit,pack,kg,litres,available,group,mode});
 }
 for(const p of s.catalog){const entry=body.catalog.find(x=>x.id===p.id);if(!entry||!categories.includes(entry.group))throw Error('Choose a valid category.');p.group=entry.group;p.available=entry.available}
 if(body.customRoute){const route=getCache('route:'+body.customRoute.token);if(!route)throw Error('Recalculate the custom route first.');s.customRoute=route}
 const allowed=new Map(s.villages.map(v=>[v.id,v.name]));
 for(const v of s.customRoute?.stops||[])allowed.set(v.id,v.name);
 const inputs=new Map(body.villages.map(v=>[v.id,v]));
 if(inputs.size!==allowed.size || inputs.size!==body.villages.length)throw Error('Village reports are incomplete. Reload and retry.');
 const items=new Set(s.catalog.map(p=>p.id));
 for(const [k,n] of Object.entries(s.manual)){
  const [v,id]=k.split('-');
  if(!allowed.has(v)||!items.has(id)||!Number.isInteger(n)||n<0||n>10000)throw Error('Invalid manual load.');
 }
 s.villages=[...allowed].map(([id,name])=>{
  const v=inputs.get(id);if(!v)throw Error('Missing village report.');
  if(!v.reports||typeof v.reports!=='object'||Array.isArray(v.reports)||Object.keys(v.reports).some(key=>!items.has(key)))throw Error('Invalid camp requirements.');
  const reports=Object.fromEntries(s.catalog.filter(p=>Object.hasOwn(v.reports,p.id)).map(p=>{
   const entry=v.reports?.[p.id];
   if(!Array.isArray(entry)||entry.length!==2 || entry.some((n,i)=>n!==null&&(!Number.isSafeInteger(n)||n<i||n>1000000)))throw Error('Check stock and required quantities for '+name+'.');
   return [p.id,entry];
  }));
  return {id,name,reports};
 });
 planned(s);return s;
}
async function bodyOf(req){let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>48*1024*1024)throw failure(413,'Workspace request is too large.');chunks.push(c)}return JSON.parse(Buffer.concat(chunks).toString()||'{}')}
function commit(body){
 db.exec('BEGIN IMMEDIATE');
 try{
  let {revision,state}=readState();
  if(body.revision!==revision)throw failure(409,'Another tab updated this trip. The latest version has been loaded. Review and retry.');
  const action=body.action,previousId=state.manifest?.id||'';
  if(action==='draft')state=draft(state,body.state);
  else if(action==='reset'){
   if(db.prepare('SELECT id FROM activeTrips LIMIT 1').get())throw Error('Close outstanding trips before resetting the shared inventory.')
   db.exec("DELETE FROM cache WHERE key='draft-trip'");state=fresh()
  }
  else if(action==='archive'){
   const m=state.manifest;
   if(!m||m.plan.rows.some(r=>r.packs&&!Object.hasOwn(m.receipts,r.key)))throw Error('Record all delivery receipts before closing this trip.');
   const doc=documentFor(state);db.prepare('INSERT INTO trip_archive(title,html) VALUES(?,?)').run(doc.stem,doc.html);
   state.manifest=null;state.manual={};
  }
  else if(['village-receipt','receipt','undo-receipt','reopen','dispatch'].includes(action))workflow.deliveryAction(state,action,body,()=>planned(state));
  else throw Error('Unknown operation.');
  if(action==='dispatch'){
   const seq=db.prepare("SELECT COUNT(*) AS n FROM changes WHERE action='dispatch'").get().n+1;
   state.manifest.number='Dispatch '+String(seq).padStart(4,'0');
   state.manifest.planner=process.env.PASS_LAMBDA_NAME?'AWS Lambda verified':'Local planner';
  }
  if(previousId&&state.manifest){
   const track=JSON.parse(db.prepare('SELECT body FROM tracking WHERE id=?').get(previousId)?.body||'{}')
   if(track.queue){
    for(const key of Object.keys(state.manifest.receipts))delete track.queue[key]
    db.prepare('UPDATE tracking SET body=? WHERE id=?').run(JSON.stringify(track),previousId)
   }
  }
  db.prepare('UPDATE workspace SET rev=?,body=? WHERE id=1').run(++revision,JSON.stringify(state));
  if(action!=='draft')db.prepare('INSERT INTO changes(time,action,manifest,detail) VALUES(?,?,?,?)').run(new Date().toISOString(),action,previousId||state.manifest?.id||'',JSON.stringify({key:body.key,count:body.count,village:body.village,lines:body.lines}));
  db.exec('COMMIT');return {revision,state};
 }catch(e){db.exec('ROLLBACK');throw e}
}
function documentFor(state){
 if(!state.manifest)throw Error('Confirm the dispatch before exporting its manifest.');
 return manifestDocument(state,state.road==='custom'?state.customRoute:(state.optimizedDemo?demoBundle.optimizedDemos:indiaRoads)[state.road||'pass']);
}
const team=setupRoles(db,readState,indiaRoads,upstream,demoBundle.optimizedDemos);
const alerts=startAlerts(db,process.env.SETU_TOPIC,!process.env.SETU_ADMIN_PASSWORD);
const assets=new Set(['chat.js','import-report.js',...['tesseract.esm.min.js','worker.min.js','eng.traineddata.gz','tesseract-core-lstm.wasm.js','pdf.min.mjs','pdf.worker.min.mjs'].map(n=>'vendor/ocr/'+n),'portal.js','portal.css','session.js','mission.js','operations.js','operations.css','field.html','field.js','sw.js','qr.js','optimized-demos.js','workspace-tools.js','briefing.js','Dashboard.html','desk.css','field.css','planner.js','map-base.js','map-routes.js','map-india.js','map-labels.js','trip-map.js','custom-route.js','workflow.js','desk.js','setu-logo.png','terrain.jpg','winter-run.jpg','valley-run.jpg','ridge-run.jpg','vendor/leaflet/leaflet.js','vendor/leaflet/leaflet.css']);
const port=Number(process.env.PORT)||8080;
http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');
  if(!['localhost','127.0.0.1'].includes(new URL('http://'+req.headers.host).hostname))throw failure(403,'Use localhost to open the workspace.');
  if(url.pathname==="/login-mode")return json(res,200,{privateMode:!!process.env.SETU_ADMIN_PASSWORD})
  const role=url.pathname.startsWith('/api/')&&!['/api/login','/api/register','/api/password-reset'].includes(url.pathname)?team.authorize(req,url.pathname):null
  if(req.method==='POST'){
   if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)throw failure(403,'Open the local dashboard.');
   if(!req.headers['content-type']?.startsWith('application/json'))throw failure(415,'JSON is required.');
   const body=await bodyOf(req);
   if(url.pathname==='/api/workspace'&&role!=='admin'&&['receipt','undo-receipt','village-receipt','reset','reopen'].includes(body.action))throw failure(403,'Only Admin can override receipts or reset a dispatch.')
   if(['/api/password-reset','/api/register','/api/login','/api/logout','/api/team'].includes(url.pathname)){
     const result=team.handle(url.pathname,body,req,role);
     if(Array.isArray(result?.incidents))for(const report of result.incidents)report.alertState=alerts.status(report.id);
     return json(res,200,result);
   }
   if(url.pathname==='/api/operations'){
     if(!['brief','alert','sync'].includes(body.action)||typeof body.summary!=='string'||body.summary.length>4000)throw Error('Invalid mission summary.')
     return json(res,200,{message:await cloud(body.action,body.summary)})
    }
    if(url.pathname==='/api/saved-routes'){
    const name=String(body.name||'').trim(),route=getCache('route:'+body.token);
    if(!route||!safeName(name)||name.length>80)throw Error('Choose a calculated route and enter a name up to 80 characters.');
    if(db.prepare('SELECT id FROM saved_routes WHERE name=?').get(name))throw Error('That route name is already used. Choose another name.');
    const named=namedRoute(route,name);
    db.prepare('INSERT INTO saved_routes(name,token,stops) VALUES(?,?,?)').run(name,named.token,route.order.length);return json(res,201,named);
   }
   if(url.pathname==='/api/archive-upload'){
    if(!process.env.PASS_MANIFEST_BUCKET)throw Error('Set PASS_MANIFEST_BUCKET and restart the backend. See AWS-SETUP.md.');
    const doc=db.prepare('SELECT title,html FROM trip_archive WHERE id=?').get(body.id);
    if(!doc)throw failure(404,'Archived trip not found.');
    return json(res,200,await uploadManifest(await makePDF(doc.html),doc.title));
   }
   if(url.pathname==='/api/cloud-check'||(url.pathname==='/api/workspace'&&body.action==='dispatch'&&process.env.PASS_LAMBDA_NAME)){
    const snapshot=readState();if(snapshot.revision!==body.revision)throw failure(409,'Reload to use the latest workspace.');
    if(snapshot.state.manifest)throw Error('A dispatch has already been approved.');
    const {input,plan}=planned(snapshot.state);if(body.action==='dispatch'&&!plan.weight)throw Error('Assign at least one package before dispatch.');const verification=await verifyCloudPlan(input,plan);
    if(url.pathname==='/api/archive-upload'){
    if(!process.env.PASS_MANIFEST_BUCKET)throw Error('Set PASS_MANIFEST_BUCKET and restart the backend. See AWS-SETUP.md.');
    const doc=db.prepare('SELECT title,html FROM trip_archive WHERE id=?').get(body.id);
    if(!doc)throw failure(404,'Archived trip not found.');
    return json(res,200,await uploadManifest(await makePDF(doc.html),doc.title));
   }
   if(url.pathname==='/api/cloud-check')return json(res,200,{...verification,revision:snapshot.revision});
   }
   if(url.pathname==='/api/workspace')return json(res,200,commit(body));
   if(url.pathname==='/api/routes')return json(res,200,await makeRoute(body));
  }
  if(req.method==='GET'){
   if(url.pathname==='/api/saved-routes')return json(res,200,db.prepare('SELECT id,name,stops FROM saved_routes ORDER BY name').all());
   if(/^\/api\/saved-routes\/\d+$/.test(url.pathname)){const row=db.prepare('SELECT name,token FROM saved_routes WHERE id=?').get(url.pathname.split('/').pop());if(!row)throw failure(404,'Saved route not found.');const saved=getCache('route:'+row.token);
    if(!saved)throw failure(404,'Saved route data is missing.');
    if(saved.orderingVersion===1 && saved.savedName===row.name)return json(res,200,saved);
    const updated=namedRoute(saved.orderingVersion===1?saved:await makeRoute(saved),row.name);
    db.prepare('UPDATE saved_routes SET token=? WHERE id=? AND token=?').run(updated.token,url.pathname.split('/').pop(),row.token);
    return json(res,200,updated)}

   if(url.pathname==='/api/settings')return json(res,200,['PASS_LAMBDA_NAME','PASS_MANIFEST_BUCKET','SETU_TOPIC','SETU_MODEL','SETU_TABLE'].filter(k=>process.env[k]))
   if(url.pathname==='/api/workspace')return json(res,200,readState());
   if(url.pathname==='/api/place-at')return json(res,200,await reversePlace(Number(url.searchParams.get('lat')),Number(url.searchParams.get('lon'))));
   if(url.pathname==='/api/archive')return json(res,200,db.prepare('SELECT id,title FROM trip_archive ORDER BY id DESC').all());
   if(url.pathname==='/api/manifest.pdf'){
    const archived=url.searchParams.get('archive');
    const doc=archived?db.prepare('SELECT title AS stem,html FROM trip_archive WHERE id=?').get(archived):documentFor(readState().state);
    if(!doc)throw failure(404,'Archived manifest not found.');
    const bytes=await makePDF(doc.html);
    res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':"attachment; filename=Delivery-Manifest.pdf; filename*=UTF-8''"+encodeURIComponent(doc.stem+'.pdf'),'Cache-Control':'no-store'});return res.end(bytes);
   }
   if(url.pathname==='/api/place-suggestions')return json(res,200,suggestPlaces(url.searchParams.get('q')||'',url.searchParams.get('state')||''));
   if(url.pathname==='/api/places')return json(res,200,await placeSearch(url.searchParams.get('q')||''));
   const file=url.pathname==='/'?'Dashboard.html':url.pathname.slice(1);
   if(assets.has(file)){const mime={'.mjs':'text/javascript','.gz':'application/octet-stream','.html':'text/html','.js':'text/javascript','.css':'text/css','.jpg':'image/jpeg','.png':'image/png'};res.writeHead(200,{'Content-Type':mime[path.extname(file)],'Cache-Control':'no-cache'});return res.end(await readFile(path.join(root,file)))}
  }
  throw failure(404,'Not found.');
 }catch(e){json(res,e.status||400,{error:e.message})}
}).listen(port,'127.0.0.1',()=>console.log('SETU is running at http://127.0.0.1:'+port));
