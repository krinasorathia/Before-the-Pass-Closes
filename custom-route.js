function editCustomRoute(saved,preview,onApply){
 if(location.protocol==='file:'){document.querySelector('#message').textContent=('Start the full project with START-WINDOWS.bat or npm start, then open http://127.0.0.1:8080 to build India-wide routes.');return}
 let depot=saved?.depot||null,stops=[...(saved?.stops||[])],candidate=null,busy=false,searchSequence=0;
 const dialog=document.createElement('dialog');dialog.className='custom-editor';dialog.setAttribute('aria-labelledby','editor-title');
 dialog.innerHTML='<div class="editor-heading"><h2 id="editor-title">Build an India delivery route</h2><button class="dismiss">Close</button></div><p>Choose a depot, then add delivery stops in any order. The planner chooses their driving sequence. Find a place by name, enter camp coordinates, or click the map.</p><div class="editor-layout"><section><label>State or union territory <select class="region"><option>All India</option></select></label><form class="place-search"><input aria-label="Search places in India" placeholder="Village, town or city" autocomplete="off" maxlength="100" required><button>Search online</button></form><div class="results" aria-label="Matching places"></div><details class="camp-entry"><summary>Enter exact camp coordinates</summary><form><label>Latitude (°N)<input name="lat" type="number" min="6" max="38" step="any" required></label><label>Longitude (°E)<input name="lon" type="number" min="67" max="99" step="any" required></label><button>Place pin</button></form><small>The truck follows mapped roads to the nearest routable point.</small></details><div id="village-picker" aria-label="Choose a depot and stops anywhere in India"></div></section><section class="itinerary"><h3>Itinerary</h3><div class="candidate" hidden><label>Selected place name<input class="point-name" maxlength="100"></label><small class="coords"></small><div><button class="set-depot">Set as depot</button> <button class="add-stop">Add stop</button></div></div><strong class="origin"></strong><ol></ol></section></div><div class="editor-footer"><span role="status"></span><button class="primary apply-route"></button></div>';
 document.body.append(dialog);dialog.showModal();
 const $=s=>dialog.querySelector(s),status=$('[role=status]'),apply=$('.apply-route'),region=$('.region');
 apply.textContent=preview?'Optimize preview':'Optimize and use route';
 const map=L.map($('#village-picker'),{minZoom:3,maxZoom:18,preferCanvas:true,zoomSnap:.25});
 map.fitBounds([[7,68],[36,97]]);map.attributionControl.setPrefix(false);
 L.geoJSON({type:'GeometryCollection',geometries:nationalAtlas.states},{interactive:false,style:{color:'#91a296',weight:1,fillColor:'#e7e8db',fillOpacity:.8}}).addTo(map);
 map.createPane('street').style.zIndex=420;
 L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',{pane:'street',attribution:'Esri World Topographic Map and contributors · Natural Earth · GeoNames · © OpenStreetMap contributors'}).addTo(map);
 const pins=L.layerGroup().addTo(map),places=L.layerGroup().addTo(map);let cursor;
 const states=nationalAtlas.labels.filter(p=>p[3]==='state').sort((a,b)=>a[0].localeCompare(b[0]));
 for(const s of states)region.add(new Option(s[0],s[0]));
 region.onchange=()=>{const s=states.find(s=>s[0]===region.value);if(s)map.setView([s[1],s[2]],7);else map.fitBounds([[7,68],[36,97]]);liveSearch()};
 const known=[];
 for(const road of Object.values(indiaRoads))road.order.forEach((name,i)=>{if(!known.some(p=>p.name===name))known.push({name,point:road.legs[i].at(-1)})});
 const atlas=[...known,...nationalAtlas.labels.filter(r=>r[3]==='city').map(([name,lat,lon])=>({name,point:[lat,lon]}))];
 const inBounds=([y,x])=>y>=6&&y<=38&&x>=67&&x<=99;
 const clean=s=>s.replaceAll('&',' and ').replace(/[<>"\x00-\x1f]/g,'').trim().slice(0,100);
 function choose(p){
  if(busy)return;if(!inBounds(p.point)){status.textContent='Choose a point in India.';return}
  candidate={name:clean(p.name),point:[...p.point]};
  $('.candidate').hidden=false;$('.point-name').value=candidate.name;
  $('.coords').textContent=candidate.point.join(', ');
  cursor?.remove();cursor=L.circleMarker(candidate.point,{pane:'markerPane',radius:9,color:'#b36421',fillOpacity:.3,interactive:false}).addTo(map);
 }
 map.on('click',async e=>{
  if(busy||!inBounds([e.latlng.lat,e.latlng.lng]))return;
  choose({name:'',point:[e.latlng.lat,e.latlng.lng]});const picked=candidate;
  status.textContent='Looking up this pin. You can also type its name.';
  try{
   const r=await fetch('/api/place-at?'+new URLSearchParams({lat:picked.point[0],lon:picked.point[1]}));const result=await r.json();
   if(r.ok&&dialog.open&&candidate===picked&&!$('.point-name').value){$('.point-name').value=result.name;status.textContent='Check the place name, then add the pin to your itinerary.'}
  }catch{if(dialog.open&&candidate===picked)status.textContent='Enter a place name for this pin.'}
 });
 function visiblePlaces(){
  places.clearLayers();if(map.getZoom()<8)return;
  const bounds=map.getBounds();
  for(const p of atlas.filter(p=>bounds.contains(p.point)).slice(0,100)){
   const marker=L.circleMarker(p.point,{pane:'markerPane',radius:5,color:'#386352',weight:2,fillColor:'#fff',fillOpacity:1,bubblingMouseEvents:false}).addTo(places);
   const title=document.createElement('span');title.textContent=p.name;marker.bindTooltip(title);
   marker.on('click',()=>choose(p));
  }
 }map.on('moveend',visiblePlaces);
 const selectResult=p=>{searchSequence++;clearTimeout(searchTimer);showResults([]);$('.place-search input').value=p.name;map.setView(p.point,13);choose(p);status.textContent='Add this place as a stop or depot.'};
 function showResults(items){
  const root=$('.results');root.replaceChildren();
  for(const p of items.slice(0,12)){const b=document.createElement('button');b.type='button';b.textContent=p.detail||p.name+' · '+p.point.join(', ');b.onclick=()=>selectResult(p);root.append(b)}
 }
 const searchInput=$('.place-search input');
 let searchTimer;
 function liveSearch(){
  const seq=++searchSequence,query=searchInput.value.trim();
  clearTimeout(searchTimer);showResults([]);
  if(query.length<2)return;
  searchTimer=setTimeout(async()=>{
   try{
    const params=new URLSearchParams({q:query,state:region.selectedIndex?region.value:''});
    const response=await fetch('/api/place-suggestions?'+params);
    if(!response.ok)throw Error();
    const items=await response.json();
    if(!dialog.open||seq!==searchSequence)return;
    showResults(items);
    status.textContent=items.length?'Choose a matching place.':'No local match. Try Search online or enter coordinates.';
   }catch{if(dialog.open&&seq===searchSequence)status.textContent='Place suggestions unavailable. Try Search online.'}
  },180);
 }
 searchInput.oninput=liveSearch;
 $('.camp-entry form').onsubmit=e=>{
  e.preventDefault();
  const fields=e.currentTarget.elements;
  const point=[fields.lat.valueAsNumber,fields.lon.valueAsNumber];
  choose({name:'',point});map.setView(point,16);
  $('.point-name').focus();status.textContent='Name this camp, then select Add stop or Set as depot.';
 };
 $('.place-search').onsubmit=async e=>{
  e.preventDefault();const query=$('.place-search input').value.trim();if(query.length<2)return;
  const seq=++searchSequence,local=atlas.filter(p=>inBounds(p.point)&&p.name.toLowerCase().includes(query.toLowerCase()));showResults(local);
  status.textContent='Searching Indian places…';
  try{
   const q=query+(region.selectedIndex?', '+region.value:'');
   const r=await fetch('/api/places?q='+encodeURIComponent(q));const data=await r.json();if(!r.ok)throw Error(data.error);
   if(!dialog.open||seq!==searchSequence)return;
   showResults([...data,...local]);status.textContent=data.length||local.length?'Choose a search result.':'No match. Zoom in and click the map to place a named pin.';
  }catch(e){if(dialog.open&&seq===searchSequence)status.textContent='Online search unavailable. Use a local result or drop a named pin.'}
 };
 function refresh(){
  pins.clearLayers();$('.origin').textContent=depot?'Depot · '+depot.name:'Select your departure depot';const list=$('ol');list.replaceChildren();
  for(const [i,p] of [depot,...stops].entries())if(p){
   const icon=L.divIcon({className:'pick-pin picked',html:i?String(i):'D',iconSize:[23,23],iconAnchor:[12,12]});
   L.marker(p.point,{icon,title:p.name}).addTo(pins).on('click',()=>choose(p));
  }
  stops.forEach((p,i)=>{
   const li=document.createElement('li'),name=document.createElement('span');name.textContent=(i+1)+'. '+p.name;li.append(name);
   for(const [label,txt,disabled] of [['Move up','↑',i===0],['Move down','↓',i===stops.length-1],['Remove','×',false]]){
    const b=document.createElement('button');b.textContent=txt;b.disabled=disabled;b.setAttribute('aria-label',label+' '+p.name);
    b.onclick=()=>{if(label==='Remove')stops.splice(i,1);else{const j=i+(label==='Move up'?-1:1);[stops[i],stops[j]]=[stops[j],stops[i]]}refresh()};li.append(b);
   }list.append(li);
  });apply.disabled=!depot||!stops.length||busy;status.textContent=stops.length+' delivery '+(stops.length===1?'stop':'stops');
 }
 function add(isDepot){
  if(!candidate)return;const name=clean($('.point-name').value);
  if(!name){$('.point-name').focus();status.textContent='Give this map pin a place name.';return}
  const p={name,point:candidate.point};const key=p.point.join(',');
  if((!isDepot&&depot?.point.join(',')===key)||stops.some(s=>s.point.join(',')===key)){status.textContent='This location is already in your itinerary.';return}
  if(isDepot)depot=p;else stops.push(p);candidate=null;cursor?.remove();$('.candidate').hidden=true;refresh();
 }
 $('.set-depot').onclick=()=>add(true);$('.add-stop').onclick=()=>add(false);
 apply.onclick=async()=>{
  if(busy)return;busy=true;dialog.querySelector('.editor-layout').inert=true;apply.disabled=true;status.textContent='Comparing road distances and building the optimized itinerary…';
  try{
   const r=await fetch('/api/routes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({depot,stops})});
   const data=await r.json();if(!r.ok)throw Error(data.error||'Route calculation failed.');
   if(dialog.open){dialog.close();onApply(data)}
  }catch(e){if(dialog.open)status.textContent=e.message}finally{busy=false;dialog.querySelector('.editor-layout').inert=false;apply.disabled=false}
 };
 $('.dismiss').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{clearTimeout(searchTimer);map.remove();dialog.remove()},{once:true});
 if(depot){const points=[depot,...stops].map(p=>p.point);map.fitBounds(L.latLngBounds(points),{maxZoom:14,padding:[25,25]})}
 refresh();visiblePlaces();
}
