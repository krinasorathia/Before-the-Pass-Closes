function planTrip({days,capacity,cargoLitres=null,catalog,villages,manual={}}){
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

const seed={"days": 3, "capacity": 850, "catalog": [{"id": "water", "name": "Drinking water", "unit": "L", "pack": 20, "kg": 21, "available": 25, "group": "Water", "mode": "daily", "litres": 24}, {"id": "flour", "name": "Flour", "unit": "kg", "pack": 25, "kg": 26, "available": 18, "group": "Food", "mode": "daily", "litres": 38}, {"id": "veg", "name": "Vegetables", "unit": "kg", "pack": 10, "kg": 12, "available": 24, "group": "Food", "mode": "daily", "litres": 45}, {"id": "fruit", "name": "Fruit", "unit": "kg", "pack": 8, "kg": 9, "available": 15, "group": "Food", "mode": "daily", "litres": 38}, {"id": "blankets", "name": "Thermal blankets", "group": "Shelter", "unit": "blankets", "pack": 5, "kg": 8, "available": 18, "mode": "target", "litres": 95}, {"id": "tarps", "name": "Shelter tarps", "group": "Shelter", "unit": "tarps", "pack": 2, "kg": 7, "available": 10, "mode": "target", "litres": 32}, {"id": "soap", "name": "Soap bars", "group": "Hygiene", "unit": "bars", "pack": 20, "kg": 3, "available": 9, "mode": "daily", "litres": 12}, {"id": "pads", "name": "Menstrual supplies", "group": "Hygiene", "unit": "kits", "pack": 8, "kg": 4, "available": 12, "mode": "daily", "litres": 19}, {"id": "dressings", "name": "Sealed dressing packs", "group": "First aid", "unit": "packs", "pack": 10, "kg": 3, "available": 7, "mode": "target", "litres": 12}, {"id": "lanterns", "name": "Rechargeable lanterns", "group": "Power", "unit": "lamps", "pack": 4, "kg": 6, "available": 6, "mode": "target", "litres": 24}, {"id": "cells", "name": "Radio batteries", "group": "Communications", "unit": "cells", "pack": 12, "kg": 2, "available": 10, "mode": "daily", "litres": 4}, {"id": "shovels", "name": "Snow shovels", "group": "Snow clearance", "unit": "shovels", "pack": 2, "kg": 6, "available": 7, "mode": "target", "litres": 40}, {"id": "pellets", "name": "Heating pellets", "group": "Heating", "unit": "kg", "pack": 15, "kg": 16, "litres": 26, "available": 20, "mode": "daily"}, {"id": "nappies", "name": "Infant nappies", "group": "Infant care", "unit": "packs", "pack": 6, "kg": 5, "litres": 58, "available": 12, "mode": "daily"}, {"id": "feed", "name": "Livestock feed", "group": "Livestock care", "unit": "kg", "pack": 20, "kg": 21, "litres": 44, "available": 12, "mode": "daily"}, {"id": "walkers", "name": "Folding walkers", "group": "Mobility support", "unit": "walkers", "pack": 1, "kg": 4, "litres": 80, "available": 5, "mode": "target"}, {"id": "gaskets", "name": "Pipe repair kits", "group": "Water infrastructure", "unit": "kits", "pack": 2, "kg": 5, "litres": 15, "available": 5, "mode": "target"}, {"id": "gloves", "name": "Insulated work gloves", "group": "Crew protection", "unit": "pairs", "pack": 6, "kg": 3, "litres": 16, "available": 8, "mode": "target"}], "villages": [{"id": "A", "name": "Pine Bend", "reports": {"water": [600, 100], "flour": [40, 30], "veg": [15, 15], "fruit": [20, 8], "blankets": [12, 24], "tarps": [4, 6], "soap": [24, 9], "pads": [12, 5], "dressings": [14, 20], "lanterns": [8, 12], "cells": [20, 6], "shovels": [3, 5], "pellets": [55, 20], "nappies": [14, 5], "feed": [60, 24], "walkers": [3, 4], "gaskets": [1, 3], "gloves": [5, 10]}}, {"id": "B", "name": "Upper Ridge", "reports": {"water": [70, 80], "flour": [100, 25], "veg": [30, 12], "fruit": [10, 6], "blankets": [20, 25], "tarps": [5, 5], "soap": [10, 8], "pads": [9, 4], "dressings": [4, 16], "lanterns": [5, 13], "cells": [14, 5], "shovels": [2, 6], "pellets": [30, 12], "nappies": [8, 4], "feed": [36, 12], "walkers": [5, 5], "gaskets": [3, 3], "gloves": [6, 10]}}, {"id": "C", "name": "Cedar Hollow", "reports": {"water": [120, 60], "flour": [20, 16], "veg": [22, 9], "fruit": [null, 5], "blankets": [6, 20], "tarps": [2, 6], "soap": [18, 6], "pads": [8, 4], "dressings": [8, 14], "lanterns": [4, 8], "cells": [9, 4], "shovels": [2, 4], "pellets": [18, 10], "nappies": [7, 3], "feed": [50, 18], "walkers": [1, 3], "gaskets": [1, 2], "gloves": [3, 8]}}, {"id": "D", "name": "Slate Crossing", "reports": {"water": [306, 55], "flour": [20, 16], "veg": [8, 8], "fruit": [10, 4], "blankets": [6, 13], "tarps": [2, 3], "soap": [12, 5], "pads": [6, 3], "dressings": [7, 11], "lanterns": [4, 7], "cells": [10, 3], "shovels": [2, 3], "pellets": [28, 11], "nappies": [7, 3], "feed": [31, 13], "walkers": [2, 2], "gaskets": [1, 2], "gloves": [3, 6]}}, {"id": "E", "name": "Juniper Saddle", "reports": {"water": [40, 48], "flour": [57, 15], "veg": [17, 7], "fruit": [6, 4], "blankets": [11, 15], "tarps": [3, 3], "soap": [6, 5], "pads": [5, 2], "dressings": [2, 10], "lanterns": [3, 8], "cells": [8, 3], "shovels": [1, 4], "pellets": [17, 7], "nappies": [5, 2], "feed": [20, 7], "walkers": [3, 3], "gaskets": [2, 2], "gloves": [3, 6]}}, {"id": "F", "name": "Willow Ford", "reports": {"water": [74, 39], "flour": [12, 10], "veg": [14, 6], "fruit": [null, 3], "blankets": [4, 13], "tarps": [1, 4], "soap": [11, 4], "pads": [5, 3], "dressings": [5, 9], "lanterns": [2, 5], "cells": [6, 3], "shovels": [1, 3], "pellets": [11, 6], "nappies": [4, 2], "feed": [31, 12], "walkers": [1, 2], "gaskets": [1, 1], "gloves": [2, 5]}}, {"id": "G", "name": "Millbank", "reports": {"water": [405, 69], "flour": [27, 21], "veg": [10, 10], "fruit": [14, 6], "blankets": [8, 17], "tarps": [3, 4], "soap": [16, 6], "pads": [8, 3], "dressings": [9, 14], "lanterns": [5, 8], "cells": [14, 4], "shovels": [2, 3], "pellets": [37, 14], "nappies": [9, 3], "feed": [40, 17], "walkers": [2, 3], "gaskets": [1, 2], "gloves": [3, 7]}}, {"id": "H", "name": "Alder Ferry", "reports": {"water": [51, 59], "flour": [73, 19], "veg": [22, 9], "fruit": [7, 4], "blankets": [15, 19], "tarps": [4, 4], "soap": [7, 6], "pads": [7, 3], "dressings": [3, 12], "lanterns": [4, 10], "cells": [10, 4], "shovels": [1, 4], "pellets": [22, 9], "nappies": [6, 3], "feed": [26, 9], "walkers": [4, 4], "gaskets": [2, 2], "gloves": [4, 7]}}, {"id": "I", "name": "Stonebridge", "reports": {"water": [94, 47], "flour": [16, 13], "veg": [17, 7], "fruit": [null, 4], "blankets": [5, 16], "tarps": [2, 5], "soap": [14, 5], "pads": [6, 3], "dressings": [6, 11], "lanterns": [3, 6], "cells": [7, 3], "shovels": [2, 3], "pellets": [14, 8], "nappies": [5, 2], "feed": [39, 14], "walkers": [1, 2], "gaskets": [1, 2], "gloves": [2, 6]}}, {"id": "J", "name": "Goat Meadow", "reports": {"water": [504, 84], "flour": [34, 25], "veg": [13, 13], "fruit": [17, 7], "blankets": [10, 20], "tarps": [3, 5], "soap": [20, 8], "pads": [10, 4], "dressings": [12, 17], "lanterns": [7, 10], "cells": [17, 5], "shovels": [3, 4], "pellets": [46, 17], "nappies": [12, 4], "feed": [50, 20], "walkers": [3, 3], "gaskets": [1, 3], "gloves": [4, 8]}}, {"id": "K", "name": "Eagle Terrace", "reports": {"water": [63, 71], "flour": [90, 22], "veg": [27, 11], "fruit": [9, 5], "blankets": [18, 22], "tarps": [4, 4], "soap": [9, 7], "pads": [8, 4], "dressings": [4, 14], "lanterns": [4, 12], "cells": [13, 4], "shovels": [2, 5], "pellets": [27, 11], "nappies": [7, 4], "feed": [32, 11], "walkers": [4, 4], "gaskets": [3, 3], "gloves": [5, 9]}}, {"id": "L", "name": "Summit Hamlet", "reports": {"water": [114, 56], "flour": [19, 15], "veg": [21, 8], "fruit": [null, 5], "blankets": [6, 19], "tarps": [2, 6], "soap": [17, 6], "pads": [8, 4], "dressings": [8, 13], "lanterns": [4, 7], "cells": [9, 4], "shovels": [2, 4], "pellets": [17, 9], "nappies": [7, 3], "feed": [48, 17], "walkers": [1, 3], "gaskets": [1, 2], "gloves": [3, 7]}}], "cargoLitres": 2300};

if(typeof module!=="undefined")module.exports={seed,planTrip};
