'use strict';
const {createHash}=require('node:crypto');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function dimensions(b) {
  return b.weightOnly ? {} : Object.fromEntries(['length','width','height','count','unit']
    .filter(k=>b[k]!=null && b[k]!=='').map(k=>[k,k==='unit'?String(b[k]).slice(0,2):Number(b[k])]));
}
function snapshot(b,o,rt) {
  const cargo={from:b.from,to:b.to,weight:+b.weight,volume:+b.volume,places:+(b.count||b.places)||null,
    dimensions:dimensions(b),weightOnly:!!b.weightOnly,incoterms:String(b.incoterms||'').slice(0,10),
    scenario:b.scenario||'freight',equipment:String(b.equipment||'').slice(0,20),paired:[true,'1','on'].includes(b.paired)};
  const result={...cargo,kind:o.kind,mode:o.mode,price:o.price,maxPrice:o.maxPrice||o.price,
    currency:'USD',days:o.days,units:o.units||1,routeBasis:o.routeBasis,breakdown:o.breakdown,
    currencySnapshot:rt?.rates?.USD?{date:rt.date,rates:rt.rates,stale:!!rt.stale}:null};
  return {...result,version:hash(result),calculatedAt:new Date().toISOString()};
}
function changed(res,offer) {
  return res.status(409).json({ok:false,error:'Условия изменились. Сейчас '+offer.price+
    (offer.maxPrice>offer.price?'–'+offer.maxPrice:'')+' USD. Повторите расчёт и подтвердите новый вариант.'});
}
function contact(value) {
  const c=value.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) return {contactEmail:c};
  if (/^@[a-z0-9_]{3,32}$/i.test(c)||/^(?:https?:\/\/)?(?:t\.me|wa\.me|api\.whatsapp\.com)\/[a-z0-9_+?=&.-]+$/i.test(c))return {contactMessenger:c};
  if (/^\+?[\d\s().-]+$/.test(c) && /^\d{7,15}$/.test(c.replace(/\D/g,'')))return {contactPhone:c};
  return null;
}
module.exports={hash,dimensions,snapshot,changed,contact};
