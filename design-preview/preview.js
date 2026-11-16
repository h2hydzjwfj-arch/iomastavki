(function(){
  var mode='sea', toast=document.getElementById('cinePreviewToast'), toastTimer=0;
  function note(text){
    if(!toast)return;
    toast.textContent=text; toast.hidden=false;
    clearTimeout(toastTimer);
    toastTimer=setTimeout(function(){toast.hidden=true},2600);
  }
  function setMode(next){
    mode=next;
    document.querySelectorAll('[data-cine-mode]').forEach(function(b){
      var on=b.getAttribute('data-cine-mode')===mode;
      b.classList.toggle('is-active',on); b.setAttribute('aria-pressed',String(on));
    });
  }
  document.addEventListener('click',function(e){
    var t=e.target.closest('[data-cine-mode]');
    if(t){setMode(t.getAttribute('data-cine-mode'));return;}
    var service=e.target.closest('[data-cine-service]');
    if(service){setMode(service.getAttribute('data-cine-service'));note('Выбран способ доставки: '+service.querySelector('b').textContent);return;}
    var calc=e.target.closest('[data-cine-calc]');
    if(calc){document.querySelector('.cine-quick-calc')?.scrollIntoView({behavior:'smooth',block:'center'});note('Это визуальный предпросмотр. В рабочем сайте откроется полный калькулятор.');return;}
    var anchor=e.target.closest('[data-cine-anchor]');
    if(anchor){var el=document.getElementById(anchor.getAttribute('data-cine-anchor'));if(el){e.preventDefault();el.scrollIntoView({behavior:'smooth',block:'start'});}return;}
    if(e.target.closest('[data-open-view]')){note('В полной версии откроется соответствующий раздел сайта.');return;}
    if(e.target.closest('.cine-mobile-toggle')){
      var b=e.target.closest('.cine-mobile-toggle'),menu=document.getElementById('cineMobileMenu'),open=b.getAttribute('aria-expanded')!=='true';
      b.setAttribute('aria-expanded',String(open));menu.hidden=!open;
    }
  });
  var b=document.querySelector('.cine-mobile-toggle'),menu=document.getElementById('cineMobileMenu');
  document.addEventListener('click',function(e){if(!menu||!b)return;if(e.target.closest('.cine-mobile-toggle'))return;if(e.target.closest('#cineMobileMenu button')){b.setAttribute('aria-expanded','false');menu.hidden=true;return;}if(!menu.contains(e.target)){b.setAttribute('aria-expanded','false');menu.hidden=true;}},true);
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&menu&&b){menu.hidden=true;b.setAttribute('aria-expanded','false');}});
  setMode(mode);
})();