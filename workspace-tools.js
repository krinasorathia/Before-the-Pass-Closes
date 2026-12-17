let dismissConfirmation;
function askHere(anchor,message){
 dismissConfirmation?.();
 return new Promise(resolve=>{
  const box=document.createElement('div');box.className='inline-review';box.setAttribute('role','group');box.setAttribute('aria-label','Confirm change');
  const text=document.createElement('p');text.textContent=message;box.append(text);
  const cancel=document.createElement('button'),yes=document.createElement('button');cancel.textContent='Cancel';yes.textContent='Confirm';yes.className='primary';box.append(cancel,yes);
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
  for(const stop of route.stops)if(!state.villages.some(v=>v.id===stop.id))state.villages.push({id:stop.id,name:stop.name,reports:Object.fromEntries(state.catalog.map(p=>[p.id,[null,null]]))});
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
 const details=document.querySelector('#saved-routes'),form=document.querySelector('#save-route');
 if(details)details.ontoggle=()=>{if(details.open)showSaved(details.querySelector('.saved-list'))};
 if(form)form.onsubmit=async e=>{e.preventDefault();const note=form.querySelector('output');try{
  const r=await routeRequest('/api/saved-routes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:form.elements.label.value.trim(),token:displayedRoad().token})});
  note.textContent='Saved '+r.name;details.open=true;showSaved(details.querySelector('.saved-list'));
 }catch(err){note.textContent=err.message}};
 const cats=document.querySelector('#category-form'),assign=document.querySelector('#assign-form');
 if(cats)cats.onsubmit=e=>{e.preventDefault();const from=cats.elements.original.value,to=cats.elements.label.value.trim();
 act(()=>{const all=categoryList();if(!/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .()_-]{0,59}$/u.test(to)||to.toLowerCase()==='all')throw Error('Enter a category name using letters, numbers or spaces.');
 if(all.some(n=>n!==from&&n.toLowerCase()===to.toLowerCase()))throw Error('This category already exists.');
 state.categories=from?all.map(n=>n===from?to:n):[...all,to];if(from)for(const p of state.catalog)if(p.group===from)p.group=to;category='All';})};
 if(assign)assign.onsubmit=e=>{e.preventDefault();act(()=>{state.catalog.find(p=>p.id===assign.elements.namedItem('item').value).group=assign.elements.group.value;category='All'})};
}
