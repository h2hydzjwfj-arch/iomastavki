'use strict';
// Одинаковые проверки при подборе, расчёте и повторном расчёте КП.
(function(root) {
  const doors = { '20DC': 2280, '40HC': 2585 };
  function capacity([x,y,z], [l,w,h], door) {
    if (![x,y,z,l,w,h,door].every(v => Number.isFinite(v) && v>0)) return 0;
    return Math.max(...[[x,y,z],[y,x,z],[z,x,y],[x,z,y],[y,z,x],[z,y,x]].map(([a,b,c]) =>
      b<=2343 && c<=door ? Math.floor(l/a)*Math.floor(w/b)*Math.floor(h/c) : 0));
  }
  function check(b,t) {
    const type=b.equipment, pair=[true,'1','on'].includes(b.paired);
    if (type==='FR') return b.transport==='rail' ? 'Flat Rack не отправляется по Ж/Д' : 'Для Flat Rack требуется специальная ставка.';
    if (type==='20DC' && b.transport==='rail' && !pair) return 'Одиночный 20DC отправляется морем либо в паре на Ж/Д';
    const mm=['length','width','height'].map(k=>Number(b[k])*({m:1000,cm:10,mm:1}[b.unit]));
    const count=Number(b.count || b.places || 1);
    const c=type==='20DC'?t.dc20:t.fcl_rail;
    const known=mm.every(x=>x>0);
    if (type==='truck' || b.transport==='auto') {
      const [short,middle,long]=mm.slice().sort((a,b)=>a-b);
      if (b.weight/count>t.ftl_auto.capKg || (known && (long>13600||middle>3000||short>2500))) return 'Нужна проверка кузова и веса одного места.';
      if (type==='truck') return '';
    }
    if (known) {
      const n=capacity(mm,[c.lengthMm,c.widthMm,c.heightMm],type==='20DC'?doors['20DC']:doors['40HC']);
      if (!n || b.weight/count>c.capKg) return 'Габариты или вес места требуют согласования с логистом.';
      if (type==='40HC' && n*Math.max(Math.ceil(b.weight/c.capKg),Math.ceil(b.volume/c.capM3))<count)
        return 'Количество контейнеров нужно уточнить по схеме укладки.';
    }
    if (type==='20DC') return pair ? 'Пара 20DC · ставку на два контейнера подтвердит логист.' : '20DC · морскую ставку подтвердит логист.';
    return '';
  }
  const api={capacity,check,doors};
  if (typeof module!=='undefined') module.exports=api;
  else root.iomaCapacity=api;
})(globalThis);
