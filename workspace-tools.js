let dismissConfirmation;
function askHere(anchor,message){
 dismissConfirmation?.();
 return new Promise(resolve=>{
  const box=document.createElement('div');box.className='inline-review';box.setAttribute('role','group');box.setAttribute('aria-label','Confirm change');
  const text=document.createElement('p');text.textContent=message;box.append(text);
  const cancel=document.createElement('button'),yes=document.createElement('button');cancel.type=yes.type='button';cancel.textContent='Cancel';yes.textContent='Confirm';yes.className='primary';box.append(cancel,yes);
  const close=value=>{observer.disconnect();box.remove();dismissConfirmation=null;resolve(value)};
  const observer=new MutationObserver(()=>{if(!box.isConnected)close(false)});
  dismissConfirmation=()=>close(false);cancel.onclick=()=>close(false);yes.onclick=()=>close(true);box.onkeydown=e=>{if(e.key==='Escape')close(false)};
  const cell=anchor.closest('td');if(cell)cell.append(box);else anchor.insertAdjacentElement('afterend',box);
  observer.observe(document.body,{subtree:true,childList:true});cancel.focus();
 });
}
function categoryList(){return state.categories||[...new Set(state.catalog.map(p=>p.group))]}
function categoryManager(){
 if(state.manifest)return '';
 const options=categoryList().map(n=>'<option>'+n+'</option>').join('');
 return '<details class="tool-panel"><summary>Manage categories</summary><form id="category-form"><label>Category name <input name="label" required maxlength="60"></label><select name="original"><option value="">Add new category</option>'+options+'</select><button>Save category</button></form><form id="assign-form"><label>Move supply <select name="item">'+state.catalog.map(p=>'<option value="'+p.id+'">'+p.name+'</option>').join('')+'</select></label><label>To category <select name="group">'+options+'</select></label><button>Move supply</button></form></details>';
}
function applyCustom(route){
 tab=pages[0];tripMap.clear();
 if(state.manifest){previewRoute=route;previewRoad='custom';render();return}
 act(()=>{state.customRoute=route;state.road='custom';state.routeChosen=true;
  for(const stop of route.stops)if(!state.villages.some(v=>v.id===stop.id))state.villages.push({id:stop.id,name:stop.name,reports:{}});
  village=route.order[0]});
}
async function routeRequest(path,opts){const r=await fetch(path,opts),value=await r.json();if(!r.ok)throw Error(value.error||'Route library unavailable.');return value}
async function showSaved(node){
 try{
  const rows=await routeRequest('/api/saved-routes');node.replaceChildren();
  if(!rows.length)node.textContent='No saved routes yet. Calculate a custom route, then save it by name.';
  for(const row of rows){const b=document.createElement('button');b.textContent=row.name+' · '+row.stops+' stops';node.append(b);b.onclick=async()=>{try{applyCustom(await routeRequest('/api/saved-routes/'+row.id))}catch(e){msg.textContent=e.message}}}
 }catch(e){node.textContent=e.message}
}
function bindWorkspaceTools(){
 bindCampRequirements();
 const details=document.querySelector('#saved-routes'),form=document.querySelector('#save-route');
 if(details)details.ontoggle=()=>{if(details.open)showSaved(details.querySelector('.saved-list'))};
 if(form)form.onsubmit=async e=>{e.preventDefault();const note=form.querySelector('output');try{
  const r=await routeRequest('/api/saved-routes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:form.elements.label.value.trim(),token:displayedRoad().token})});
  applyCustom(r);
 }catch(err){note.textContent=err.message}};
 const cats=document.querySelector('#category-form'),assign=document.querySelector('#assign-form');
 if(cats)cats.onsubmit=e=>{e.preventDefault();const from=cats.elements.original.value,to=cats.elements.label.value.trim();
 act(()=>{const all=categoryList();if(!/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .()_-]{0,59}$/u.test(to)||to.toLowerCase()==='all')throw Error('Enter a category name using letters, numbers or spaces.');
 if(all.some(n=>n!==from&&n.toLowerCase()===to.toLowerCase()))throw Error('This category already exists.');
 state.categories=from?all.map(n=>n===from?to:n):[...all,to];if(from)for(const p of state.catalog)if(p.group===from)p.group=to;category='All';})};
 if(assign)assign.onsubmit=e=>{e.preventDefault();act(()=>{state.catalog.find(p=>p.id===assign.elements.namedItem('item').value).group=assign.elements.group.value;category='All'})};
}

function campRequirements(){
 const camp=state.villages.find(v=>v.id===village);
 const requested=state.catalog.filter(p=>camp.reports[p.id]?.some(n=>n!==null));
 const missing=state.catalog.filter(p=>!requested.includes(p));
 const groups=[...new Set(requested.map(p=>p.group))];
 const choices=missing.map(p=>'<option value="'+p.id+'">'+p.group+' · '+p.name+'</option>').join('');
 return '<section class="panel camp-requests"><h2>Supplies for '+camp.name+'</h2>'+
 (!requested.length?'<p>No supplies requested yet. Add the first requirement for this stop.</p>':'')+
 '<form id="camp-add"><label>Supply <select name="item">'+choices+'<option value="">Create a new supply</option></select></label>'+
 '<fieldset class="new-supply"><legend>New depot supply</legend><label>Category <input name="group" maxlength="60" list="camp-categories" required></label><datalist id="camp-categories">'+categoryList().map(g=>'<option value="'+g+'"></option>').join('')+'</datalist>'+
 '<label>Supply name <input name="supply" maxlength="80" required></label><label>Unit <input name="unit" maxlength="80" placeholder="e.g. kits" required></label>'+
 '<label>Planning basis <select name="mode"><option value="daily">Daily use</option><option value="target">Fixed target</option></select></label>'+
 [['pack','Units per package',10000,1],['kg','Gross kg per package',5000,1],['litres','Litres per package',100000,1],['available','Packages at depot',10000,0]].map(([id,label,max,min])=>'<label>'+label+' <input name="'+id+'" type="number" min="'+min+'" max="'+max+'" required></label>').join('')+'</fieldset>'+
 '<label>On hand <input name="stock" type="number" min="0" max="1000000" placeholder="Unknown"></label><label><span class="basis"></span> <input name="need" type="number" min="1" max="1000000" required></label><button class="primary">Add requirement</button></form>'+
 (groups.length?'<details><summary>Remove a category from this stop</summary><form id="camp-remove"><select name="group" aria-label="Requested category">'+groups.map(g=>'<option>'+g+'</option>').join('')+'</select><button>Remove category</button></form></details>':'')+'</section>';
}
function bindCampRequirements(){
 const form=document.querySelector('#camp-add');
 if(!form)return;
 const fields=form.elements;
 function sync(){
  const item=state.catalog.find(p=>p.id===fields.namedItem('item').value),extra=form.querySelector('fieldset');
  extra.hidden=extra.disabled=Boolean(item);
  form.querySelector('.basis').textContent=(item?.mode||fields.mode.value)==='daily'?'Daily requirement':'Target quantity';
 }
 fields.namedItem('item').onchange=fields.mode.onchange=sync;sync();
 form.onsubmit=e=>{
  e.preventDefault();
  act(()=>{
   let id=fields.namedItem('item').value;
   if(!id){
    const suppliedGroup=fields.group.value.trim(),name=fields.supply.value.trim(),unit=fields.unit.value.trim();
    if(!/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .()_-]{0,59}$/u.test(suppliedGroup)||suppliedGroup.toLowerCase()==='all'||!name||!unit||/[<>&"\x00-\x1f]/.test(name+unit))throw Error('Enter a valid category, supply name and unit.');
    const categories=categoryList(),group=categories.find(g=>g.toLowerCase()===suppliedGroup.toLowerCase())||suppliedGroup;
    if(state.catalog.some(p=>p.group===group&&p.name.toLowerCase()===name.toLowerCase()))throw Error('This supply already exists in that category.');
    if(!categories.includes(group))state.categories=[...categories,group];
    id='item'+crypto.randomUUID().replaceAll('-','');
    state.catalog.push({id,name,unit,group,mode:fields.mode.value,...Object.fromEntries(['pack','kg','litres','available'].map(k=>[k,fields[k].valueAsNumber]))});
   }
   state.villages.find(v=>v.id===village).reports[id]=[fields.stock.value===''?null:fields.stock.valueAsNumber,fields.need.valueAsNumber];
   category='All';
  });
 };
 function remove(items){act(()=>{const camp=state.villages.find(v=>v.id===village);for(const p of items){delete camp.reports[p.id];delete state.manual[village+'-'+p.id]}category='All'})}
 for(const button of document.querySelectorAll('[data-remove-item]'))button.onclick=()=>remove(state.catalog.filter(p=>p.id===button.dataset.removeItem));
 const groupForm=document.querySelector('#camp-remove');
 if(groupForm)groupForm.onsubmit=async e=>{e.preventDefault();const group=groupForm.elements.group.value;
  if(await askHere(groupForm.querySelector('button'),'Remove '+group+' requirements from this stop?'))remove(state.catalog.filter(p=>p.group===group));
 };
}
