/* IOMASTAVKA — единые элементы интерфейса поверх старых модулей.
   1) Выпадающие списки в стиле сайта вместо системных: любой <select> получает свою кнопку и список;
      сам select остаётся (скрыт) — значение, события change/input и формы работают как раньше.
   2) «Вы вышли из аккаунта» — понятное окно со входом, когда сессия закончилась.
   Подключается последним. */
(function () {
  'use strict';
  var doc = document, OPEN = null;
  var $ = function (s, r) { return (r || doc).querySelector(s); };

  var CHEV = '<svg class="ui-sel-chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5L6 7.5l3-3"/></svg>';
  var TICK = '<svg class="ui-opt-tick" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>';

  /* ---------- значение select, выставленное кодом, тоже обновляет подпись ---------- */
  function label(sel) { var o = sel.options[sel.selectedIndex]; return o ? (o.label || o.textContent) : ''; }
  function enhance(sel) {
    if (sel.__ui || sel.multiple || sel.hasAttribute('data-native') || sel.closest('[data-native]')) return;
    var r = sel.getBoundingClientRect(), parent = sel.parentNode, pw = parent && parent.getBoundingClientRect ? parent.getBoundingClientRect().width : 0;
    var btn = doc.createElement('button'); btn.type = 'button';
    btn.className = 'ui-sel ' + (sel.className || '').replace(/\bui-sel\b/g, '');
    btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
    var al = sel.getAttribute('aria-label') || (sel.labels?.[0]?.querySelector('span')?.textContent||sel.labels?.[0]?.firstChild?.textContent||'');
    if (al) btn.setAttribute('aria-label', al.trim());
    if (sel.style.width) btn.style.width = sel.style.width;
    else if (r.width && pw && Math.abs(r.width - pw) < 3) btn.style.width = '100%';

    if (sel.title) btn.title = sel.title;
    btn.innerHTML = '<span class="ui-sel-v"></span>' + CHEV;
    sel.classList.add('ui-native'); sel.setAttribute('tabindex', '-1'); sel.setAttribute('aria-hidden', 'true');
    sel.insertAdjacentElement('afterend', btn);
    var api = {
      btn: btn,
      sync: function () {
        var t = label(sel); $('.ui-sel-v', btn).textContent = t || '—';
        if(al)btn.setAttribute('aria-label',al.trim()+' · '+t);btn.disabled = !!sel.disabled; btn.hidden = !!sel.hidden || sel.style.display === 'none';
        btn.classList.toggle('ui-ph', !sel.value && sel.selectedIndex <= 0 && sel.options.length > 0 && sel.options[0].value === '');
      }
    };
  ['value', 'selectedIndex'].forEach(function (prop) {
    var d = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, prop);
    if (!d || !d.set) return;
    Object.defineProperty(sel, prop, { configurable: true, enumerable: d.enumerable, get: d.get,
      set: function (v) { d.set.call(this, v); if (this.__ui) this.__ui.sync(); } });
  });

    sel.__ui = api; api.sync();
    sel.addEventListener('change', api.sync);
    new MutationObserver(api.sync).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'style','selected','label'] });
    btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); OPEN && OPEN.sel === sel ? closeList() : openList(sel); });
    btn.addEventListener('keydown', function (e) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].indexOf(e.key) >= 0) { e.preventDefault(); if (OPEN?.btn!==btn) openList(sel); }
    });
  }

  // All transient lists share one owner. A popover inside a modal stays in its focus scope.
  const locale=()=>doc.documentElement.lang||'ru';
  const t=s=>window.IOMA_T?.(s)||s;
  function position(box,button,{width=260,height=340,align='left',minimum=90}={}){
    const v=window.visualViewport,r=button.getBoundingClientRect();
    const l=(v?.offsetLeft||0)+8,top=(v?.offsetTop||0)+8;
    const right=l+(v?.width||innerWidth)-16,bottom=top+(v?.height||innerHeight)-16;
    if(!r.width||r.bottom<top||r.top>bottom)return false;
    const w=Math.min(width,right-l);
    const x=align==='right'?r.right-w:align==='center'?r.left+(r.width-w)/2:r.left;
    const above=r.top-top-8,below=bottom-r.bottom-8;
    box.style.width=w+'px';
    const up=below<Math.min(height,box.scrollHeight+2)&&above>below;
    box.style.maxHeight=Math.min(height,Math.max(minimum,up?above:below),bottom-top)+'px';
    box.style.left=Math.max(l,Math.min(right-w,x))+'px';
    box.style.top=Math.max(top,Math.min(bottom-box.offsetHeight,up?r.top-8-box.offsetHeight:r.bottom+8))+'px';
    box.dataset.side=up?'top':'bottom';
    return true;
  }
  function place(){
    if(OPEN&&!position(OPEN.list,OPEN.btn,OPEN.config))closeList();
  }
  function showList(btn,list,config,extra={}){
    closeList();
    const host=btn.closest('dialog[open]')||doc.body;
    list.dataset.seSkip='1';
    list.id='uiFloating';list.tabIndex=-1;
    if(list.showPopover)list.setAttribute('popover','manual');
    host.append(list);
    OPEN={btn,list,config,...extra};
    btn.setAttribute('aria-controls',list.id);
    btn.setAttribute('aria-expanded','true');btn.classList.add('open');
    list.showPopover?.();place();
  }
  function closeList(focus=false){
    if(!OPEN)return;
    const {btn,list}=OPEN;OPEN=null;
    btn.classList.remove('open');btn.removeAttribute('aria-controls');btn.removeAttribute('aria-activedescendant');
    btn.setAttribute('aria-expanded','false');list.remove();
    if(focus&&btn.isConnected)btn.focus({preventScroll:true});
  }
  function update(field){
    field.dispatchEvent(new Event('input',{bubbles:true}));
    field.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function openList(sel){
    const btn=sel.__ui.btn,list=doc.createElement('div');
    list.className='ui-list';list.setAttribute('role','listbox');
    list.setAttribute('aria-label',btn.getAttribute('aria-label')||btn.textContent);
    let prev=null;
    for(const o of sel.options){
      const group=o.closest('optgroup');
      if(o.hidden||group?.hidden)continue;
      if(group&&prev!==group){
        const label=doc.createElement('div');label.className='ui-grp';label.textContent=group.label;list.append(label);
      }
      prev=group;
      const row=doc.createElement('div');
      const disabled=o.disabled||group?.disabled===true;
      row.className='ui-opt'+(o.selected?' on':'')+(disabled?' off':'');
      row.id='uiOption-'+o.index;row.dataset.i=o.index;
      row.setAttribute('aria-selected',o.selected);row.setAttribute('aria-disabled',disabled);
      row.setAttribute('role','option');row.innerHTML=TICK+'<span></span>';
      row.lastChild.textContent=o.label||o.textContent;list.append(row);
    }
    if(!list.children.length)list.textContent=t('Нет вариантов');
    const rows=Array.from(list.querySelectorAll('.ui-opt:not(.off)'));
    showList(btn,list,{width:Math.min(400,Math.max(204,btn.offsetWidth))},{sel,rows});
    if(!OPEN)return;
    btn.focus({preventScroll:true});
    mark(rows.find(o=>+o.dataset.i===sel.selectedIndex)||rows[0]);
    list.onmousedown=e=>e.preventDefault();
    list.onclick=e=>pick(e.target.closest('.ui-opt'));
    list.onpointermove=e=>mark(e.target.closest('.ui-opt:not(.off)'),false);
  }
  function mark(row,scroll=true){
    if(!row||!OPEN?.sel)return;
    OPEN.act?.classList.remove('act');OPEN.act=row;
    row.classList.add('act');OPEN.btn.setAttribute('aria-activedescendant',row.id);
    if(scroll)row.scrollIntoView({block:'nearest'});
  }
  function pick(row){
    if(!row||!OPEN?.rows?.includes(row))return;
    const {sel}=OPEN;
    const i=+row.dataset.i;
    closeList(true);
    if(!sel.disabled&&sel.selectedIndex!==i&&sel.options[i]&&!sel.options[i].matches(':disabled')){
      sel.selectedIndex=i;update(sel);
    }
  }
  const iso=d=>[String(d.getFullYear()).padStart(4,'0'),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const parse=s=>new Date(s+'T12:00:00');
  function enhanceDate(field){
    if(field.__ui||field.closest('[data-native]'))return;
    const btn=doc.createElement('button');btn.type='button';btn.className='ui-sel ui-date';
    const title=field.getAttribute('aria-label')||field.labels?.[0]?.querySelector('span')?.textContent||t('Дата');
    btn.setAttribute('aria-haspopup','dialog');btn.setAttribute('aria-expanded','false');
    btn.innerHTML='<span class="ui-sel-v"></span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 2v6m10-6v6M3 11h18"/></svg>';
    const sync=()=>{
      btn.disabled=field.disabled||field.readOnly;btn.hidden=field.hidden||field.style.display==='none';
      const text=field.value?parse(field.value).toLocaleDateString(locale(),{day:'2-digit',month:'2-digit',year:'numeric'}):t('Выбрать дату');
      btn.firstChild.textContent=text;btn.setAttribute('aria-label',title+' · '+text);
    };
    field.__ui={btn,sync};field.classList.add('ui-native');field.tabIndex=-1;field.setAttribute('aria-hidden','true');
    field.insertAdjacentElement('afterend',btn);
    const proto=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
    Object.defineProperty(field,'value',{configurable:true,get:proto.get,set(v){proto.set.call(this,v);sync()}});
    sync();field.addEventListener('input',sync);
    new MutationObserver(sync).observe(field,{attributes:true,attributeFilter:['disabled','readonly','hidden','style','value']});
    btn.onclick=e=>{e.preventDefault();if(OPEN?.btn===btn)closeList(true);else calendar(field,btn,title)};
    btn.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();calendar(field,btn,title)}};
  }
  function calendar(field,btn,title){
    const box=doc.createElement('div');box.className='ui-list ui-calendar';box.setAttribute('role','dialog');box.setAttribute('aria-label',title);
    const today=iso(new Date()), min=field.min||'0001-01-01',max=field.max||'9999-12-31';
    const clamp=s=>s<min?min:s>max?max:s;
    let day=parse(clamp(field.value||today));
    const control=(parent,text,action,name)=>{
      const b=doc.createElement('button');b.type='button';b.textContent=text;b.onclick=action;
      if(name)b.setAttribute('aria-label',t(name));
      parent.append(b);return b;
    };
    const part=tag=>{const n=doc.createElement(tag);box.append(n);return n};
    const head=part('div'),grid=part('div'),foot=part('div');
    grid.className='ui-days';head.className='ui-month';foot.className='ui-date-actions';
    const step=Number(field.step)||1,origin=parse(field.min||field.defaultValue||'1970-01-01');
    const allowed=s=>clamp(s)===s&&Math.round((parse(s)-origin)/86400000)%step===0;
    function select(value){
      if(value&&!allowed(value))return;
      closeList(true);
      if(value!==field.value){field.value=value;update(field)}
    }
    function move(m){
      const d=day.getDate();day.setDate(1);day.setMonth(day.getMonth()+m);
      if(day.getFullYear()<1)day=parse(min);
      else if(day.getFullYear()>9999)day=parse(max);
      else {day.setDate(Math.min(d,new Date(day.getFullYear(),day.getMonth()+1,0).getDate()));day=parse(clamp(iso(day)))}
      draw();
    }
    control(head,'‹',()=>move(-1),'Предыдущий месяц');
    const month=doc.createElement('b');month.setAttribute('aria-live','polite');head.append(month);
    const year=doc.createElement('input');year.type='number';year.min=1;year.max=9999;year.setAttribute('aria-label',t('Год'));head.append(year);
    year.onchange=()=>move(((Number(year.value)||day.getFullYear())-day.getFullYear())*12);
    year.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();year.onchange();grid.querySelector('[tabindex="0"]')?.focus()}};
    control(head,'›',()=>move(1),'Следующий месяц');
    control(foot,t('Сегодня'),()=>select(today)).disabled=!allowed(today);
    if(!field.required)control(foot,t('Очистить'),()=>select(''));
    function draw(focus=false){
      const first=new Date(day);first.setDate(1);
      month.textContent=day.toLocaleDateString(locale(),{month:'long'});year.value=day.getFullYear();
      grid.replaceChildren();
      for(let i=0;i<7;i++){
        const n=doc.createElement('small');n.textContent=new Date(2024,0,i+1).toLocaleDateString(locale(),{weekday:'short'});grid.append(n);
      }
      for(let d=first;d.getMonth()===day.getMonth();d.setDate(d.getDate()+1)){
        const s=iso(d),b=control(grid,d.getDate(),()=>select(s),d.toLocaleDateString(locale(),{dateStyle:'long'}));
        if(d.getDate()===1)b.style.gridColumn=(d.getDay()+6)%7+1;
        b.dataset.date=s;b.setAttribute('aria-pressed',s===field.value);b.tabIndex=s===iso(day)?0:-1;
        if(s===today)b.setAttribute('aria-current','date');
        if(!allowed(s))b.setAttribute('aria-disabled','true');
      }
      if(OPEN?.list===box)place();
      if(focus)grid.querySelector('[tabindex="0"]')?.focus();
    }
    grid.onkeydown=e=>{
      const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7,Home:-(day.getDay()+6)%7,End:6-(day.getDay()+6)%7}[e.key];
      if(delta!=null){day.setDate(day.getDate()+delta);day=parse(clamp(iso(day)))}
      else if(['PageUp','PageDown'].includes(e.key))move((e.key==='PageUp'?-1:1)*(e.shiftKey?12:1));
      else return;
      e.preventDefault();draw(true);
    };
    draw();showList(btn,box,{width:316,height:420,minimum:210});grid.querySelector('[tabindex="0"]')?.focus({preventScroll:true});
  }
  window.addEventListener('keydown',e=>{
    if(!OPEN)return;
    if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();return closeList(true)}
    const {rows,act,sel,list}=OPEN;
    if(e.key==='Tab'){
      if(list.classList.contains('ui-theme'))return;
      if(!sel){
        const stops=[...list.querySelectorAll('input,button:not(:disabled):not([tabindex="-1"])')];
        if(e.target!==(e.shiftKey?stops[0]:stops.at(-1)))return;
        closeList(true);
      }else closeList();
      return;
    }
    if(!sel||e.ctrlKey||e.altKey||e.metaKey)return;
    const i=rows.indexOf(act);
    if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopImmediatePropagation();return pick(act)}
    const index={ArrowDown:Math.min(rows.length-1,i+1),ArrowUp:Math.max(0,i-1),Home:0,End:rows.length-1}[e.key];
    if(index!=null){e.preventDefault();e.stopImmediatePropagation();mark(rows[index])}
    else if(e.key.length===1){
      const now=performance.now();OPEN.query=(now-OPEN.last<700?OPEN.query:'')+e.key.toLowerCase();OPEN.last=now;
      mark(rows.find(row=>row.textContent.trim().toLowerCase().startsWith(OPEN.query)));
    }
  },true);
  function outside(e){if(OPEN&&!OPEN.list.contains(e.target)&&!OPEN.btn.contains(e.target))closeList()}
  window.addEventListener('pointerdown',outside,true);
  window.addEventListener('focusin',outside,true);
  window.addEventListener('resize',place);
  window.visualViewport?.addEventListener('resize',place);
  window.visualViewport?.addEventListener('scroll',place);
  window.addEventListener('scroll',e=>{if(OPEN&&!OPEN.list.contains(e.target))place()},true);
  doc.addEventListener('reset',e=>queueMicrotask(()=>{for(const field of e.target.elements||[])field.__ui?.sync()}));
  doc.addEventListener('invalid',e=>{if(e.target.__ui)e.target.__ui.btn.setAttribute('aria-invalid','true')},true);
  doc.addEventListener('change',e=>e.target.__ui?.btn.removeAttribute('aria-invalid'));
  doc.addEventListener('close',e=>{if(OPEN&&e.target.contains(OPEN.btn))closeList()},true);
  const targets='select:not(.ui-native),input[type=date]:not(.ui-native)';
  function scan(root=doc){
    const apply=node=>node.tagName==='SELECT'?enhance(node):enhanceDate(node);
    if(root.matches?.(targets))apply(root);
    root.querySelectorAll(targets).forEach(apply);
  }
  function start(){
    scan();
    new MutationObserver(records=>{
      if(OPEN&&!OPEN.btn.isConnected)closeList();
      for(const r of records)for(const node of r.addedNodes)if(node.nodeType===1&&node.isConnected)scan(node);
    }).observe(doc.body,{childList:true,subtree:true});
  }
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',start,{once:true});else start();

  // Single click still toggles immediately. ArrowDown and the context menu expose both choices.
  const themeButton=doc.getElementById('v3theme');
  function themeList(e){
    e.preventDefault();clearTip();
    if(OPEN?.btn===themeButton)return closeList(true);
    const list=doc.createElement('div');
    list.className='ui-list ui-theme';list.setAttribute('role','menu');list.setAttribute('aria-label',t('Оформление'));
    for(const key of ['light','dark']){
      const b=doc.createElement('button');b.type='button';b.dataset.theme=key;
      b.setAttribute('role','menuitemradio');b.setAttribute('aria-checked',window.IOMA_THEME.current()===key);
      b.textContent=t(key==='light'?'Светлая тема':'Тёмная тема');
      b.onclick=()=>{window.IOMA_THEME.set(key);closeList(true)};
      list.append(b);
    }
    list.onkeydown=e=>{
      if(e.key==='Tab')closeList(true);
      if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
        e.preventDefault();
        const first=e.key==='Home'||(e.key!=='End'&&e.target===list.lastChild);
        (first?list.firstChild:list.lastChild).focus();
      }
    };
    showList(themeButton,list,{width:204,align:'right'});
    list.querySelector('[aria-checked=true]').focus({preventScroll:true});
  }
  themeButton.setAttribute('aria-keyshortcuts','ArrowDown');
  themeButton.oncontextmenu=themeList;
  themeButton.addEventListener('keydown',e=>{if(e.key==='ArrowDown')themeList(e)});
  themeButton.addEventListener('click',()=>closeList());
  let tip,timer;
  function clearTip(){
    clearTimeout(timer);
    if(!tip)return;
    tip.button.removeAttribute('aria-describedby');tip.node.remove();tip=null;
  }
  function tooltip(e){
    const button=e.target.closest?.('#v3theme,#rtMode,.lx-btn');
    if(!button||e.pointerType==='touch'||button.contains(e.relatedTarget))return;
    clearTip();
    timer=setTimeout(()=>{
      if(OPEN||!button.matches(':hover,:focus-visible')||button.getAttribute('aria-expanded')==='true')return;
      const node=doc.createElement('div');node.id='uiHint';node.setAttribute('role','tooltip');
      node.textContent=button===themeButton?button.getAttribute('aria-label')+' · ↓ '+t('Оформление'):button.getAttribute('aria-label');
      doc.body.append(node);tip={node,button};
      button.setAttribute('aria-describedby',node.id);
      if(!position(node,button,{width:Math.min(250,node.offsetWidth),align:'center'}))clearTip();
    },500);
  }
  doc.addEventListener('pointerover',tooltip);
  doc.addEventListener('focusin',tooltip);
  for(const type of ['focusout','pointerout','pointerdown','keydown'])doc.addEventListener(type,clearTip,true);
  window.addEventListener('scroll',clearTip,true);


  /* ---------- сессия закончилась ---------- */
  var shown = false;
  window.addEventListener('ioma:signed-out', function () {
    if (shown) return; shown = true;
    var ov = doc.createElement('div'); ov.className = 'ui-gate';
    ov.innerHTML = '<div class="ui-gate-c" role="dialog" aria-modal="true" aria-labelledby="uiGateT"><b id="uiGateT">Вы вышли из аккаунта</b><p>Так бывает после обновления сайта или долгого перерыва. Войдите снова — всё сохранено.</p><div><a class="ui-gate-go" href="/vhod">Войти</a><button type="button" class="ui-gate-x">Закрыть</button></div></div>';
    doc.body.appendChild(ov); requestAnimationFrame(function () { ov.classList.add('on'); });
    ov.querySelector('.ui-gate-x').addEventListener('click', function () { ov.remove(); shown = false; });
  });

  window.IOMA_UI = { enhance: enhance, scan: scan, close: closeList, position, calendar };
})();
