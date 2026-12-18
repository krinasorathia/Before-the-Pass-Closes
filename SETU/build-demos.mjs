import fs from 'node:fs';import presets from './map-routes.js';import {roadMatrix,deliveryOrder} from './route-order.mjs';
async function fetchJSON(url){const r=await fetch(url,{signal:AbortSignal.timeout(60000)});return r.json()}
const result={};for(const [key,r] of Object.entries(presets.indiaRoads)){
 const points=[r.legs[0][0],...r.legs.map(l=>l.at(-1))],order=deliveryOrder(await roadMatrix(points,fetchJSON)),legs=[];let metres=0,last=0;
 for(const id of order){
  if(id===last+1){legs.push(r.legs[id-1]);metres+=r.legs[id-1].slice(1).reduce((sum,p,i)=>{const a=r.legs[id-1][i],rad=Math.PI/180;return sum+2*6371000*Math.asin(Math.sqrt(Math.sin((p[0]-a[0])*rad/2)**2+Math.cos(p[0]*rad)*Math.cos(a[0]*rad)*Math.sin((p[1]-a[1])*rad/2)**2))},0)}
  else{const raw=await fetchJSON('https://router.project-osrm.org/route/v1/driving/'+[points[last],points[id]].map(p=>[p[1],p[0]].join(',')).join(';')+'?overview=full&geometries=geojson');const leg=raw.routes[0];legs.push(leg.geometry.coordinates.map(([x,y])=>[y,x]));metres+=leg.distance}last=id;
 }
 result[key]={...r,order:order.map(i=>r.order[i-1]),legs,km:order.every((id,i)=>id===i+1)?r.km:Math.round(metres/100)/10};console.log(key,result[key].order,result[key].km);
}
fs.writeFileSync('optimized-demos.js','const optimizedDemos='+JSON.stringify(result)+';\nif(typeof module!=="undefined")module.exports={optimizedDemos};\n')
