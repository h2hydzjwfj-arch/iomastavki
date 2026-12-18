'use strict';
const moscow = (now = Date.now()) => new Date(+now + 10800000).toISOString().slice(0,10);
function calendar(value) {
  if (value == null || value === '') return '';
  const s = String(value).trim().replace(/^(\d\d)\.(\d\d)\.(\d{4})$/, '$3-$2-$1');
  const d = s.slice(0,10);
  if (!/^\d{4}-\d\d-\d\d$/.test(d) || !Number.isFinite(Date.parse(d)) ||
      new Date(d).toISOString().slice(0,10) !== d) return null;
  if (s === d) return d;
  if (!/^.{10}T\d\d:\d\d/.test(s)) return null;
  const ms = Date.parse(/Z$|[+-]\d\d:\d\d$/.test(s) ? s : s+'+03:00');
  return Number.isFinite(ms) ? moscow(ms) : null;
}
function status(r, day = moscow()) {
  const state=String(r.status||'').trim().toLowerCase();
  if (state==='draft') return 'Черновик';
  if (r.archived || r.deleted || r.active===false || ['archived','deleted','inactive','expired','disabled','архив','черновик'].includes(state)) return 'Архив';
  const a=calendar(r.validFrom), b=calendar(r.validUntil);
  if(a===null || b===null || (a && b && a>b)) return 'Ошибка дат';
  if(a>day) return 'Будущая';
  return b && b<day ? 'Архив' : 'Активна';
}
const effective_tariff = r => status(r)==='Активна';
// Only an elapsed date on an otherwise usable record qualifies for an estimate.
function historical_tariff(r,day=moscow()){
 const end=calendar(r.validUntil),start=calendar(r.validFrom);
 return r.approximateAfterValidity!==false&&!!end&&end<day&&start!==null&&(!start||start<=end)&&status({...r,validUntil:''},day)==='Активна';
}
module.exports={moscow,status,effective_tariff,historical_tariff};
