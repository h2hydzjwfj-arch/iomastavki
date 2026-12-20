/* The home hub uses the same calculator instance as /raschet. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const val=id=>$(id)?.value||'';
  const tabs=['shippingTab','invoiceTab','trackingTab'];
  const T=s=>window.IOMA_T?.(s)||s;
  function select(id){
    for(const key of tabs){const b=$(key),active=key===id;if(!b)continue;b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;const p=$(b.getAttribute('aria-controls'));if(p)p.hidden=!active;}
    $('calculatorView')?.setAttribute('aria-hidden',String(id!=='shippingTab'));
  }
  function openInfo(page,title){const d=$('frDialog');$('frHeading').textContent=T(title);$('frContent').hidden=true;$('rtAbout').hidden=false;d.dataset.page=page;if(!d.open)d.showModal();}
  window.IOMA_CALC_HUB={select};
  const popular={from:['Шанхай','Иу','Гуанчжоу','Нинбо','Циндао','Шэньчжэнь'],to:['Москва','Санкт-Петербург','Екатеринбург','Новосибирск','Краснодар']};
  let lead=null;
  function current(){return {from:val('fromCity'),to:val('toCity'),...window.IOMA_CATALOG?.formFields(),mode:document.querySelector('.v3c-chips .on')?.dataset.m||'auto',weight:val('weight'),volume:window.IOMA_CARGO_DIMENSIONS?.volume()||'',pieces:val('pieces'),length:val('length'),width:val('width'),height:val('height')}}
  function set(id,v){const el=$(id);if(!el||v==null)return;el.value=v;delete el.dataset.place;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}
  window.IOMA_PLANNER={popular,current,takeLead(){const v=lead;lead=null;return v;},update(patch,submit=false){
    window.__iomaOpenView?.('calculator');select('shippingTab');
    for(const [k,id] of Object.entries({from:'fromCity',to:'toCity',weight:'weight',pieces:'pieces',length:'length',width:'width',height:'height'}))if(k in patch)set(id,patch[k]);
    for(const k of ['from','to'])if(patch[k+'Id'])$(k+'City').dataset.place=patch[k+'Id'];
    if(patch.mode)window.__v3setMode?.(patch.mode==='road'?'auto':patch.mode,false);
    // A total volume does not determine package dimensions; never invent them.
    if(patch.volume!=null&&!patch.length){$('calcAdditional').open=true;}
    if(submit)$('calculate').click();
  }};
  // One small form for both a selected estimate and an uploaded invoice.
  window.IOMA_HUB_LEAD=function(option,file,onSuccess){
    const dialog=$('hubLead'),form=$('hubLeadForm'),status=$('hubLeadStatus'),summary=$('hubLeadSummary'),submit=form.querySelector('[type=submit]');
    const route=current(),packages=window.IOMA_CARGO_DIMENSIONS?.packages()||[],same=packages.every(d=>d.join()===packages[0]?.join()),dims=same?(packages[0]||[]).join(' × ')+' мм × '+packages.length:packages.map((d,i)=>(i+1)+': '+d.join(' × ')+' мм').join('; '),data=file?{}:{...window.IOMA_CATALOG.formFields(),from:route.from,to:route.to,weight:route.weight,volume:route.volume,mode:option?.mode||'',estimate:option?option.price+' USD':'',comment:'Инкотермс: '+val('incotermSelect')+'; мест: '+(route.pieces||1)+'; габариты: '+dims};
    status.textContent='';summary.textContent=file?file.name:[route.from+' → '+route.to,val('incotermSelect'),option?.displayName||'',route.weight+' кг',route.volume+' м³',data.estimate,data.comment].filter(Boolean).join(' · ');
    submit.hidden=false;submit.disabled=false;
    form.onsubmit=async e=>{
      e.preventDefault();if(submit.disabled)return;submit.disabled=true;status.textContent='Отправляем заявку…';
      try{
        const body={...data,name:form.elements.name.value.trim(),contact:form.elements.contact.value.trim(),consent:form.elements.consent.checked,website:form.elements.website.value};
        let payload=JSON.stringify(body),headers={'Content-Type':'application/json'};
        if(file){payload=new FormData();Object.entries(body).forEach(([k,v])=>payload.append(k,v));payload.append('files',file,file.name);headers={};}
        const r=await fetch(file?'/api/leads/docs':'/api/leads',{method:'POST',credentials:'same-origin',headers,body:payload});
        const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'Не удалось отправить заявку');
        status.textContent='Заявка отправлена. Логист свяжется с вами.';submit.hidden=true;form.reset();onSuccess?.();
      }catch(e){status.textContent=e.message||'Не удалось отправить заявку.';}finally{submit.disabled=false;}
    };
    if(!dialog.open)dialog.showModal();
  };
  function init(){
    tabs.forEach((id,i)=>{const b=$(id);b.onclick=()=>select(id);b.onkeydown=e=>{const n={ArrowRight:(i+1)%3,ArrowLeft:(i+2)%3,Home:0,End:2}[e.key];if(n!=null){e.preventDefault();$(tabs[n]).focus();select(tabs[n]);}}});
    $('rtContact').onclick=()=>openInfo('contact','Обсудить поставку');
    $('rtInfo').onclick=()=>openInfo('info','О доставке');
    $('rtChat').onclick=()=>window.IOMA_ROBOT?.toggle();
    $('hubLeadClose').onclick=()=>$('hubLead').close();
    $('hubLeadForm').elements.contact.addEventListener('input',function(){const v=this.value;if(!/^\+?7[\d ()-]*$|^8[\d ()-]*$/.test(v))return;const d=v.replace(/\D/g,'').slice(1,11);this.value='+7'+(d?' ('+d.slice(0,3)+(d.length>=3?') '+d.slice(3,6):'')+(d.length>6?'-'+d.slice(6,8):'')+(d.length>8?'-'+d.slice(8,10):''):'');});
    select(tabs.find(id=>$(id)?.getAttribute('aria-selected')==='true')||'shippingTab');
    let i=0,stopped=false;
    const examples=[['Шанхай','Москва'],['Иу','Санкт-Петербург'],['Гуанчжоу','Екатеринбург'],['Нинбо','Новосибирск']];
    for(const id of ['fromCity','toCity'])$(id).addEventListener('focus',()=>{stopped=true;});
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)setInterval(()=>{
      if(stopped||val('fromCity')||val('toCity')||document.hidden)return;
      i=(i+1)%examples.length;['fromCity','toCity'].forEach((id,j)=>{const e=$(id);e.placeholder=T(examples[i][j]);e.animate([{opacity:.65},{opacity:1}],{duration:260});});
    },4000);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
