'use strict';
// Выгрузка ставок из CRM (скрипт «ставки-фрахта-ДАТА.json»: rows[] — город, раздел, откуда, колонка, ставка, валюта, предложений)
// → записи базы ставок IOMASTAVKA. Одна запись на «откуда → куда → вид → контейнер/вес → валюта»: ставка = лучшая (минимальная),
// в примечании — все цены и сколько агентов их дали. Данные в репозиторий не попадают — только в базу ставок сайта.

const SECTION = [
  [/^Море — сквозная/i, { mode: 'sea', basis: 'container', note: 'море, сквозная ставка до города' }],
  [/^Море до порта/i, { mode: 'sea', basis: 'container', note: 'море до порта' }],
  [/^ЖД прямое/i, { mode: 'rail', basis: 'container', note: 'ЖД прямое' }],
  [/^ЖД сборный/i, { mode: 'rail', basis: 'm3', note: 'ЖД сборный груз', lcl: true }],
  [/^ЖД-доплата/i, { mode: 'rail_port', basis: 'container', note: 'ЖД-доплата от порта до города (складывать с морем)', cur: 'RUB' }],
  [/^Авто, фура целиком/i, { mode: 'auto', basis: 'container', note: 'авто, фура целиком (FTL)', container: 'FTL' }],
  [/^Авто, сборный/i, { mode: 'auto', basis: 'm3', note: 'авто, сборный груз (LTL)', lcl: true }],
  [/^Авто, тип не указан/i, { mode: 'auto', basis: 'shipment', note: 'авто, тип не указан (фура или часть машины)' }],
  [/^Авиа/i, { mode: 'air', basis: 'kg', note: 'авиа' }],
  [/^Мультимодальная/i, { mode: 'multimodal', basis: 'container', note: 'мультимодальная перевозка' }],
];
const container = col => {
  const c = String(col || '');
  if (/40'?\s*HC|40\s*HQ/i.test(c)) return '40HC';
  if (/^40'?$/.test(c.trim())) return '40DC';
  if (/20'?\s*≤\s*24/.test(c)) return '20DC ≤24т';
  if (/20'?\s*>\s*24/.test(c)) return '20DC >24т';
  if (/^20'?$/.test(c.trim())) return '20DC';
  if (/^фура$/i.test(c.trim())) return 'FTL';
  if (/^конт/i.test(c.trim())) return 'контейнер (тип не указан)';
  return '';
};
const cityName = s => { const t = String(s || '').replace(/^🆕\s*/, '').trim(); const m = t.match(/^([^()]+?)\s*\(([^)]+)\)/); return m ? m[1].trim() : t; };
const fmt = n => Number(n).toLocaleString('ru-RU', { maximumFractionDigits: 2 });

// имя агента в строке выгрузки: поле с «agent / агент / company / компания / forwarder / экспедитор / sender / от кого» или массив агентов
const AGENT_KEY = /agent|агент|compan|компан|forward|экспедит|sender|отправ|кто|supplier|vendor|перевозчик|carrier/i;
function agentOf(r) {
  for (const k of Object.keys(r || {})) { if (!AGENT_KEY.test(k)) continue; const v = r[k];
    if (typeof v === 'string' && v.trim()) return v.trim().slice(0, 120);
    if (Array.isArray(v) && v.length) return v.map(x => typeof x === 'string' ? x : (x && (x.name || x.agent || x.company)) || '').filter(Boolean).join(', ').slice(0, 160);
    if (v && typeof v === 'object' && (v.name || v.company)) return String(v.name || v.company).slice(0, 120); }
  return '';
}
function convert(pack, opt = {}) {
  const rows = Array.isArray(pack && pack.rows) ? pack.rows : [];
  const day = String((pack && pack.exportedAt) || new Date().toISOString()).slice(0, 10);
  const src = 'CRM WA & GW, выгрузка ' + day.split('-').reverse().join('.');
  const groups = new Map();
  for (const r of rows) {
    const price = Number(r && r.price); if (!(price > 0)) continue;
    const sec = SECTION.find(([re]) => re.test(String(r.section || ''))); if (!sec) continue;
    const S = sec[1], col = String(r.column || '');
    let cur = String(r.currency || '').toUpperCase() || S.cur || 'USD';
    let weightKg = null, basis = S.basis, cont = S.container || container(col);
    if (S.mode === 'air') {
      const w = col.match(/\+?\s*(\d+)\s*кг/i); weightKg = w ? +w[1] : null;
      if (price < 1 || price > 100) continue; // в авиа-ячейках бывают сборы и минимумы — в базу идут только ставки за кг
      cont = '';
    }
    if (S.lcl) basis = /кг/i.test(col) ? 'kg' : 'm3';
    const from = cityName(r.origin), to = String(r.city || '').trim();
    if (!from || !to) continue;
    const key = [from, to, S.mode, cont, weightKg || '', basis, cur, S.note].join('|');
    const g = groups.get(key) || { from, to, mode: S.mode, container: cont, weightKg, basis, currency: cur, note: S.note, col, prices: [] };
    g.prices.push({ price, offers: Number(r.offers) || 1, agent: agentOf(r) });
    groups.set(key, g);
  }
  const records = [];
  for (const g of groups.values()) {
    const best = g.prices.reduce((a, b) => (b.price < a.price ? b : a));
    const offers = g.prices.reduce((s, p) => s + p.offers, 0);
    const list = g.prices.slice().sort((a, b) => a.price - b.price).map(p => fmt(p.price) + (p.offers > 1 ? ' ×' + p.offers : '')).join(', ');
    records.push({
      company: 'Сводка агентов (CRM)', kind: g.note[0].toUpperCase() + g.note.slice(1), from: g.from, to: g.to, mode: g.mode, container: g.container || undefined, weightKg: g.weightKg || undefined,
      rate: best.price, currency: g.currency, basis: g.basis, validFrom: day, source: src, sourceType: 'crm_export', approximateAfterValidity: true,
      offers, byAgent: g.prices.some(p => p.agent) ? g.prices.map(p => ({ agent: p.agent || 'агент не указан', price: p.price, offers: p.offers })) : undefined, notes: `${g.note[0].toUpperCase() + g.note.slice(1)}${g.col ? ', ' + g.col : ''}: лучшая ${fmt(best.price)} ${g.currency}; все предложения: ${list} ${g.currency}. ${src}.`,
    });
  }
  return { records, stats: { fields: rows[0] ? Object.keys(rows[0]).slice(0, 30) : [], named: records.filter(r => r.byAgent).length, rows: rows.length, records: records.length, routes: new Set(records.map(r => r.from + '→' + r.to)).size, destinations: new Set(records.map(r => r.to)).size } };
}
const looksLikeExport = j => !!(j && Array.isArray(j.rows) && j.rows.length && j.rows[0] && 'section' in j.rows[0] && 'origin' in j.rows[0] && 'column' in j.rows[0]);
module.exports = { convert, looksLikeExport, cityName, container };
