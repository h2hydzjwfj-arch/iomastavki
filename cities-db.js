// Client index of the same published places used by the server.
(() => {
 const rows=window.IOMA_PLACES;
 const norm=x=>String(x||'').toLowerCase().replace(/ё/g,'е').replace(/[\s’'-]/g,'');
 const byId=new Map(rows.map(p=>[p.id,p]));
 const index=rows.map(p=>[p,[p.name,p.en,...p.aliases].map(norm),norm(p.region)]);
 function search(q,side,limit=40,strict=false){
   const cc=side==='from'?'cn':'ru',key=norm(q),matches=[];
   for(const [p,names,region] of index){
     if(strict&&p.cc!==cc)continue;
     const score=!key?0:names.includes(key)?0:names.some(n=>n.startsWith(key))?1:names.some(n=>n.includes(key))?2:region.includes(key)?3:4;
     if(score<4)matches.push([p,score*1000+(p.cc===cc?0:100)+(p.rank||20)-p.priority]);
   }
   return matches.sort((a,b)=>a[1]-b[1]).slice(0,limit).map(([p])=>p);
 }
 function exact(name,side,id){
   const row=byId.get(id);
   if(row&&[row.name,row.en,...row.aliases].some(n=>norm(n)===norm(name)))return row;
   const choices=search(name,side,4).filter(p=>[p.name,p.en].some(n=>norm(n)===norm(name)));
   return choices.length===1?choices[0]:null;
 }
 function fields(side,p){
   return p?{[side+'Id']:p.id,[side+'Country']:p.cc,[side+'Region']:p.region}:{};
 }
 function formFields(form){
   const data={};
   for(const side of ['from','to']){
     const el=form?form.elements[side]:document.getElementById(side+'City');
     Object.assign(data,fields(side,exact(el.value,side,el.dataset.place)));
   }
   return data;
 }
 function tuple(p){return [p.name,p.en,p.aliases.find(a=>/[\u3400-\u9fff]/.test(a))||p.name,p.region,p.country,p.cc,p.lat,p.lon,{id:p.id,address:label(p)}]}
 function label(p){return [p.region,p.cc.toUpperCase(),p.kind,p.lat!=null?Number(p.lat).toFixed(2)+'°, '+Number(p.lon).toFixed(2)+'°':''].filter(Boolean).join(' · ')}
 const base=rows.filter(r=>!r.custom);
 function sync(extra,full=false){
   rows.splice(0,rows.length,...(full?extra:[...base,...extra]));
   byId.clear();index.length=0;window.IOMA_CITIES.length=0;
   for(const p of rows){
     byId.set(p.id,p);index.push([p,[p.name,p.en,...p.aliases].map(norm),norm(p.region)]);
     window.IOMA_CITIES.push(tuple(p));
   }
   window.dispatchEvent(new Event('places-changed'));
 }
 window.IOMA_CATALOG={sync,search,fields,formFields,exact,byId,tuple,label};
 window.IOMA_CITIES=rows.map(tuple);
 document.addEventListener('DOMContentLoaded',()=>{
   for(const side of ['from','to']){
     const input=document.querySelector('#v3leadForm [name='+side+']');
     if(!input)continue;
     const list=document.createElement('div');list.className='suggestions geo-lead';
     input.parentElement.append(list);input.autocomplete='off';
     function close(){list.replaceChildren();list.classList.remove('open')}
     function render(){
       close();
       for(const p of search(input.value,side)){
         const b=document.createElement('button');b.type='button';b.textContent=p.name;
         const small=document.createElement('small');small.textContent=label(p);b.append(small);
         b.onclick=e=>{e.preventDefault();input.value=p.name;input.dataset.place=p.id;input.focus();close()};
         list.append(b);
       }
       list.classList.toggle('open',!!list.childElementCount);
     }
     input.oninput=()=>{delete input.dataset.place;render()};input.onfocus=render;
     input.parentElement.addEventListener('focusout',e=>{if(!input.parentElement.contains(e.relatedTarget))close()});
     input.parentElement.addEventListener('keydown',e=>{
       if(e.key==='Escape'&&list.childElementCount){e.preventDefault();e.stopPropagation();input.focus();close()}
       if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();(e.target===input?list.firstChild:e.key==='ArrowDown'?e.target.nextSibling:e.target.previousSibling||input)?.focus()}
     });
   }
 });
})();
