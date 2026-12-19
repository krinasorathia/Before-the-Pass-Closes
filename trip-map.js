// Playback uses distance along each road segment and pauses on its last coordinate.
const tripMap = (() => {
 let map, frame, truck, button, status, markers, legs, times, plan, road;
 let key='', leg=0, elapsed=0, phase='ready', running=false, lastTime;
 const drivingKph=25
 function unload(index){return 180000+15000*(plan?.rows.filter(r=>r.village===road.order[index]).reduce((n,r)=>n+r.packs,0)||0)}
 let speed=1,online=true,lastMinutes=-1;
 function legTime(index){return Math.max(times[index].at(-1)*3600/drivingKph,1000*(road.durations?.[index]||0))}
 function showEta(){
  let remaining=0;
  if(phase!=='complete'){
   remaining=unload(leg)+(phase==='delivery'?0:legTime(leg))-elapsed;
   for(let i=leg+1;i<legs.length;i++)remaining+=unload(leg)+legTime(i);
  }
  const minutes=Math.ceil(Math.max(0,remaining)/60000);
  if(minutes===lastMinutes)return;
  lastMinutes=minutes;
  const h=Math.floor(minutes/60),m=minutes%60;
  document.querySelector('#trip-eta').textContent='Estimated trip time remaining · '+(h?h+' h ':'')+m+' min';
 }
 const icon=(label,cls)=>L.divIcon({className:'trip-symbol '+cls,html:label,iconSize:[24,24],iconAnchor:[12,12]});
 const truckIcon=icon('🚚','truck-pin');
 function stop(){cancelAnimationFrame(frame);running=false;lastTime=null}
 function detach(){stop();if(map){map.remove();map=null}}
 function clear(){detach();key=''}
 function pointAt(line,lengths,fraction){
  const target=fraction*lengths.at(-1);
  let lo=1,hi=line.length-1;
  while(lo<hi){const mid=(lo+hi)>>1;if(lengths[mid]<target)lo=mid+1;else hi=mid}
  const a=line[lo-1],b=line[lo],t=(target-lengths[lo-1])/(lengths[lo]-lengths[lo-1]||1);
  return [a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
 }
 function travelTime(){return legTime(leg)}

 function position(){
  if(phase==='ready')return legs[0][0];
  if(phase==='complete')return legs.at(-1).at(-1);
  if(phase==='delivery')return legs[leg].at(-1);
  return pointAt(legs[leg],times[leg],Math.min(1,elapsed/travelTime()));
 }
 function update(){
  const name=road.stops?.[leg].name||road.order[leg],count=plan?.rows.filter(r=>r.village===road.order[leg]).reduce((s,r)=>s+r.packs,0);
  const message=phase==='ready'?'Ready at '+(road.depot?.name||'Manali')+' depot':phase==='complete'?'Trip complete · '+legs.length+' stops visited':
   phase==='delivery'?'Stopped at '+name+(plan?' · '+count+' planned packages':''):'Driving to '+name+' · stop '+(leg+1)+' of '+legs.length;
  status.textContent=(running||['ready','complete'].includes(phase)?'':'Paused · ')+message;
  button.textContent=running?'Pause':phase==='ready'?'Start truck':phase==='complete'?'Replay trip':'Resume';
  markers.forEach((m,i)=>m.getElement()?.classList.toggle('visited',phase==='complete'||i<leg));
 }
 function tick(now){
  if(!running)return;
  if(lastTime!==null)elapsed+=Math.max(0,now-lastTime)*speed;
  lastTime=now;
  while(running && elapsed >= (phase==='driving'?travelTime():unload(leg))){
   if(phase==='driving'){elapsed-=travelTime();phase='delivery'}
   else{elapsed-=unload(leg);if(leg===legs.length-1){phase='complete';stop()}else{phase='driving';leg++}}
   update();
  }
  showEta();
  truck.setLatLng(position());if(running)frame=requestAnimationFrame(tick);
 }
 function addLabels(node,map,road,hasStreetCoverage){
  const overlay=document.createElement('div');overlay.className='place-layer';overlay.setAttribute('aria-hidden','true');node.append(overlay);
  const measuring=document.createElement('canvas').getContext('2d');
  const stops=[[(road.depot?.name||'Manali')+' depot',...(road.depot?.point||road.legs[0][0]),'stop-name'],...road.legs.map((line,i)=>[road.stops?.[i].name||road.order[i],...(road.stops?.[i].point||line.at(-1)),'stop-name'])];
  const selected=new Set(['Manali',...road.order].map(n=>n.toLowerCase()));
  const priority={place:0,waterway:1,transportation_name:2,mountain_peak:3};
  const nearby=regionalLabels.filter(([n])=>!selected.has(n.toLowerCase())).sort((a,b)=>priority[a[3]]-priority[b[3]]);
  function draw(){
   overlay.replaceChildren();
   const zoom=map.getZoom(),bounds=map.getBounds(),street=hasStreetCoverage();
   const national=nationalAtlas.labels.filter(([,lat,lon,kind,min])=>(!street || (kind==='state' && zoom<7)) && zoom>=min && bounds.contains([lat,lon]));
   const candidates=zoom>=9?[...stops,...(street?[]:nearby),...national]:[...(road.depot?stops:[]),...national];
   const {x:w,y:h}=map.getSize(),used=[],names=new Set();
   const boxes=stops.map(([,lat,lon])=>map.latLngToContainerPoint([lat,lon])).map(p=>[p.x-10,p.y-10,p.x+10,p.y+10]);
   for(const [name,lat,lon,kind,type] of candidates){
    if(names.has(name)||Object.hasOwn(priority,kind) && zoom<(kind==='place'?(type==='town'?9:11):12))continue;
    const point=map.latLngToContainerPoint([lat,lon]);
    if(point.x<0||point.y<0||point.x>w||point.y>h)continue;
    measuring.font=(kind==='stop-name'?'750':'600')+' 12px system-ui';
    const width=Math.ceil(measuring.measureText(name).width)+8;
    const right=point.x+14,left=point.x-14-width;
    for(const [x,y] of [[right,point.y-8],[left,point.y-8],[right,point.y-23],[left,point.y+7],[point.x-width/2,point.y+15],[point.x-width/2,point.y-30]]){
     const rect=[x,y,x+width,y+17];
     if(x<2||y<2||rect[2]>w-2||rect[3]>h-2||[...used,...boxes].some(b=>x<b[2]+2&&rect[2]>b[0]-2&&y<b[3]+2&&rect[3]>b[1]-2))continue;
     const el=document.createElement('span');el.className='place-caption '+kind;el.textContent=name;el.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px)';overlay.append(el);used.push(rect);names.add(name);break;
    }
   }
  }
  map.on('move zoomend resize basemapchange',draw);draw();
 }
 function mount(node,selected,load,identity){
  detach();if(!node)return;
  if(key!==identity){key=identity;phase='ready';elapsed=0;leg=0}
  road=selected;plan=load;legs=road.legs;
  times=legs.map(line=>{let sum=0;return line.map((p,i)=>i?(sum+=L.latLng(line[i-1]).distanceTo(p)):0)});
  map=L.map(node,{scrollWheelZoom:true,minZoom:3,maxZoom:17,preferCanvas:true,zoomSnap:.25});
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution('<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> · <a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · Natural Earth · <a href="https://www.geonames.org/">GeoNames</a>');
  map.createPane('country').style.zIndex=250;
  L.geoJSON({type:'GeometryCollection',geometries:nationalAtlas.land},{pane:'country',interactive:false,style:{color:'#b6bbaa',weight:1,fillColor:'#e9e8dc',fillOpacity:1}}).addTo(map);
  L.geoJSON(indiaOutline,{pane:'country',interactive:false,style:{color:'#9eac9a',weight:1,fillColor:'#e7e6d7',fillOpacity:1}}).addTo(map);
  map.createPane('states').style.zIndex=270;
  L.geoJSON({type:'GeometryCollection',geometries:nationalAtlas.states},{pane:'states',interactive:false,style:{color:'#909d94',weight:1,fill:false}}).addTo(map);
  const base=L.layerGroup();
  map.createPane('regional-base').style.zIndex=320;
  const style={landcover:{fillColor:'#c2d8bd',fillOpacity:.8,stroke:false},transportation:{color:'#faf6de',weight:2},water:{color:'#70baca',weight:1,fillOpacity:.9},waterway:{color:'#78b6c8',weight:1.5}};
  for(const layer of ['landcover','water','waterway','transportation']){
   const features=localFeatures.filter(f=>f[0]===layer).map(([,type,coordinates])=>({type,coordinates}));
   L.geoJSON({type:'GeometryCollection',geometries:features},{pane:'regional-base',interactive:false,style:style[layer]}).addTo(base);
  }
  const bounds=L.latLngBounds(legs.flat());
  if(road.depot)bounds.extend(road.depot.point);
  for(const stop of road.stops||[])bounds.extend(stop.point);
  const fit=()=>map.fitBounds(bounds,{padding:[38,35],maxZoom:14,animate:false});
  const details=L.layerGroup();
  for(const other of Object.values(indiaRoads))if(other!==road)L.polyline(other.legs.flat(),{color:'#777b76',weight:2,opacity:.7,interactive:false}).addTo(details);
  L.polyline(legs.flat(),{color:'#5c3a1f',weight:6,interactive:false}).addTo(details);
  L.polyline(legs.flat(),{color:'#ffae48',weight:3.5,interactive:false}).addTo(details);
  L.marker(road.depot?.point||legs[0][0],{icon:icon('D','depot-pin'),title:(road.depot?.name||'Manali')+' depot'}).bindTooltip((road.depot?.name||'Manali')+' depot').addTo(details);
  markers=legs.map((line,i)=>L.marker(road.stops?.[i].point||line.at(-1),{icon:icon(i+1,'stop-pin'),title:road.stops?.[i].name||road.order[i]}).bindTooltip((i+1)+'. '+(road.stops?.[i].name||road.order[i])).addTo(details));
  truck=L.marker(position(),{icon:truckIcon,title:'Delivery truck',zIndexOffset:1000}).addTo(details);
  const locator=L.circleMarker(legs[0][0],{radius:6,color:'#542c16',fillColor:'#fdae4e',fillOpacity:1}).bindTooltip((road.depot?.name||'Manali · Himachal Pradesh'),{permanent:true,direction:'right'});
  function layers(){const local=map.getZoom()>=9;for(const group of [base]){if(local&&!map.hasLayer(group))group.addTo(map);if(!local&&map.hasLayer(group))map.removeLayer(group)}if(!map.hasLayer(details))details.addTo(map);if(local||road.depot)locator.remove();else if(!map.hasLayer(locator))locator.addTo(map)}
  map.on('zoomend',layers);fit();layers();
  document.querySelector('#fit-trip').onclick=fit;
  document.querySelector('#india-view').onclick=()=>map.fitBounds([[7.5,68],[35.5,97.5]],{padding:[6,6],animate:false});
  lastMinutes=-1;showEta();
  const speedControl=document.querySelector('#drive-speed');speedControl.value=String(speed);
  speedControl.onchange=()=>{speed=Number(speedControl.value);lastTime=null};
  const streets=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',{maxZoom:17,maxNativeZoom:19,attribution:'<a href="https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer">Esri World Topographic Map and contributors</a>'});
  map.createPane('street-tiles').style.zIndex=380;streets.options.pane='street-tiles';
  // Route strokes stay above the detailed basemap while offline features stay below.
  const streetButton=document.querySelector('#street-layer');
  const setStreet=()=>{
   streetButton.setAttribute('aria-pressed',String(online));
   streetButton.textContent=online?'Online street detail on':'Online street detail';
   if(online)streets.addTo(map);else streets.remove();map.fire('basemapchange');
  };
  streetButton.onclick=()=>{online=!online;setStreet()};
  let covered=false;
  streets.on('loading',()=>{covered=false;map.fire('basemapchange')});
  streets.on('load',()=>{
   const tiles=[...node.querySelectorAll('.leaflet-tile-pane img,.leaflet-street-tiles-pane img')];
   covered=tiles.length>0 && tiles.every(t=>t.complete&&t.naturalWidth>0);
   if(online)streetButton.textContent=covered?'Street map on':'Street map · offline detail';
   map.fire('basemapchange');
  });
  setStreet();
  addLabels(node,map,road,()=>online&&covered);
  button=document.querySelector('#drive');status=document.querySelector('#drive-status');
  button.onclick=()=>{
   if(running){stop();update();return}
   if(phase==='complete'||phase==='ready'){phase='driving';elapsed=0;leg=0;truck.setLatLng(position())}
   fit();running=true;lastTime=null;update();frame=requestAnimationFrame(tick);
  };update();
 }
 return {mount,detach,clear,focus(i){if(markers[i]){map.setView(markers[i].getLatLng(),14);markers[i].openTooltip()}}};
})();
