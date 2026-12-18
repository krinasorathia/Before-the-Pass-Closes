export function planTrip({days,capacity,cargoLitres=null,catalog,villages,manual={}}){
  function integer(n,min,max){
    return Number.isSafeInteger(n) && n>=min && n<=max;
  }
  if(!integer(days,1,30)||!integer(capacity,1,5000)) throw Error("Use 1–30 days and a payload of 1–5,000 kg.");
  if(!Array.isArray(catalog)||!catalog.length||!Array.isArray(villages)||!villages.length) throw Error("Supply catalogue or villages missing.");
  for(const list of [catalog,villages]){
    if(list.some(x=>typeof x.id!=="string"||!/^\w+$/.test(x.id))||new Set(list.map(x=>x.id)).size!==list.length) throw Error("Use unique IDs.");
  }
  if(cargoLitres!==null&&!integer(cargoLitres,1,100000)) throw Error("Enter a cargo volume of 1–100,000 litres.");
  const volumeLimit=cargoLitres??Infinity;
  const available={};
  for(const p of catalog){
    if(!integer(p.pack,1,10000)||!integer(p.kg,1,5000)||!integer(p.available,0,10000)) throw Error("Check package size, gross weight and depot inventory.");
    if(cargoLitres!==null&&!integer(p.litres,1,100000)) throw Error("Enter a packed volume for each item.");
    available[p.id]=p.available;
  }
  const rows=[];
  for(const v of villages) for(const p of catalog){
    const report=v.reports[p.id];
    if(!report||report.every(value=>value===null))continue;
    const [stock,use]=report;
    if(stock!==null&&!integer(stock,0,1000000)||use!==null&&!integer(use,1,1000000)) throw Error("Check reported stock and daily use.");
    rows.push({key:v.id+"-"+p.id,village:v.id,item:p.id,stock,use,unknown:stock===null||use===null,packs:0});
  }
  let weight=0,volume=0;
  const products=Object.fromEntries(catalog.map(p=>[p.id,p]));
  // Consumables depend on closure length. Reusable equipment uses a fixed village target.
  const demand=r=>products[r.item].mode==="target"?r.use:days*r.use;
  const coverage=r=>(r.stock+r.packs*products[r.item].pack)/demand(r);
  for(const [key,n] of Object.entries(manual)){
    const r=rows.find(x=>x.key===key);
    if(!r&&n===0)continue; // Older drafts can contain a zero override on an unrequested item.
    if(!r||!integer(n,0,10000)||r.unknown&&n>0||available[r.item]<n) throw Error("Manual load exceeds depot stock or lacks a report.");
    r.packs=n; available[r.item]-=n; weight+=n*products[r.item].kg; volume+=n*(products[r.item].litres??0);
  }
  if(weight>capacity) throw Error("Manual load exceeds truck payload.");
  if(volume>volumeLimit) throw Error("Manual load exceeds cargo space.");
  while(true){
    const choices=rows.filter(r=>!r.unknown && !Object.hasOwn(manual,r.key) && coverage(r)<1 && available[r.item]>0 && weight+products[r.item].kg<=capacity && volume+(products[r.item].litres??0)<=volumeLimit);
    if(!choices.length) break;
    choices.sort((a,b)=>coverage(a)-coverage(b)||a.key.localeCompare(b.key));
    const r=choices[0]; r.packs++; available[r.item]--; weight+=products[r.item].kg; volume+=products[r.item].litres??0;
  }
  for(const r of rows) r.gap=r.unknown?null:Math.max(0,demand(r)-r.stock-r.packs*products[r.item].pack);
  for(const r of rows){
    const p=products[r.item];
    if(r.unknown) r.reason="Report missing";
    else if(!r.gap) r.reason="Covered";
    else if(Object.hasOwn(manual,r.key)) r.reason="Dispatcher override";
    else if(available[r.item]===0) r.reason="Depot stock exhausted";
    else {
      const limits=[];
      if(weight+p.kg>capacity) limits.push("payload");
      if(volume+(p.litres??0)>volumeLimit) limits.push("cargo space");
      r.reason="Limited by "+limits.join(" and ");
    }
  }
  return {weight,capacity,volume,cargoLitres,days,rows};
}
export const handler=async event=>planTrip(event);
