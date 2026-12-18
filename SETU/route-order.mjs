// Open path: start at index zero; every delivery and the final stop are free to move.
export function deliveryOrder(matrix){
 const n=matrix.length-1, original=Array.from({length:n},(_,i)=>i+1);
 const cost=(a,b)=>Number.isFinite(matrix[a][b])?matrix[a][b]:Infinity;
 const total=path=>path.reduce((s,b,i)=>s+cost(i?path[i-1]:0,b),0);
 if(n<=12){
  const memo=new Map();
  function best(a,mask){
   if(!mask)return {value:0};
   const key=mask*(n+1)+a;if(memo.has(key))return memo.get(key);
   let value=Infinity,next;
   for(const b of original){const bit=1<<(b-1);if(!(mask&bit))continue;
    const v=cost(a,b)+best(b,mask^bit).value;if(v<value){value=v;next=b}
   }
   const result={value,next};memo.set(key,result);return result;
  }
  let mask=(1<<n)-1,a=0;const path=[];
  if(!Number.isFinite(best(a,mask).value))throw Error('No connected driving itinerary visits every selected stop.');
  while(mask){a=best(a,mask).next;path.push(a);mask^=1<<(a-1)}return path;
 }
 const left=new Set(original),greedy=[];let last=0;
 while(left.size){let next;for(const b of left)if(next===undefined||cost(last,b)<cost(last,next))next=b;greedy.push(next);left.delete(next);last=next}
 let path=total(greedy)<total(original)?greedy:original;
 for(let round=0;round<3;round++){let improved=false;
  for(let i=0;i<n-1;i++){const a=i?path[i-1]:0,b=path[i],c=path[i+1],d=path[i+2];
   if(cost(a,c)+cost(c,b)+(d?cost(b,d):0)<cost(a,b)+cost(b,c)+(d?cost(c,d):0)){path[i]=c;path[i+1]=b;improved=true}}
  if(!improved)break;
 }
 if(!Number.isFinite(total(path)))throw Error('No connected itinerary found. Check the selected stops.');
 return path;
}
export async function roadMatrix(points,fetchJSON){
 const m=points.map(()=>Array(points.length));const coords=points.map(([lat,lon])=>lon+','+lat);
 for(let i=0;i<points.length;i+=40)for(let j=0;j<points.length;j+=40){
  const src=coords.slice(i,i+40),dst=coords.slice(j,j+40),same=i===j,all=same?src:src.concat(dst);
  const indexes=(arr,start)=>arr.map((_,k)=>k+start).join(';');
  const raw=await fetchJSON('https://router.project-osrm.org/table/v1/driving/'+all.join(';')+'?annotations=distance&sources='+indexes(src,0)+'&destinations='+indexes(dst,same?0:src.length)+'&radiuses='+all.map(()=>1000).join(';'));
  if(raw.code!=='Ok'||raw.distances?.length!==src.length||raw.distances.some(r=>r.length!==dst.length))throw Error('Driving distances are unavailable. Check the connection or move the pins closer to mapped roads.');
  raw.distances.forEach((row,k)=>row.forEach((v,l)=>m[i+k][j+l]=v));
 }return m;
}
