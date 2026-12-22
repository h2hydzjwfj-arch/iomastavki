'use strict';
const Memory = require('./assistant-memory');
const TEACH = /^\s*(запомни|запиши|сохрани|учти|учи|выучи|изучи|возьми на заметку|возьми это на заметку|добавь в память|отложи у себя|отложи|на заметку|новая формула|формула|дополни|заполни|допиши|имей в виду|к сведению|для опыта|новое правило|новая информация|важная информация|важно|полезно знать|(?:я\s+)?(?:сегодня\s+|только что\s+)?(?:узнал[аи]?|выяснил[аи]?|понял[аи]?)(?:\s+(?:сегодня|что|новое))*)(?![а-яёa-z])[\s:,—-]*/i;
const FORGET = /^\s*(забудь|удали из памяти|сотри из памяти)(?![а-яёa-z])[\s:,—-]*/i;
const LIST = /^\s*(что ты помнишь|что ты знаешь|покажи память|твоя память|список заметок)\??\s*$/i;
const PUBLIC = /^(для клиентов|клиентам можно|можно клиентам|публично)(?![а-яёa-z])[\s:,—-]*/i;
const words = s => String(s || '').toLowerCase().replace(/ё/g, 'е').match(/[a-zа-я0-9]{3,}/g) || [];
const stem = w => w.length > 5 ? w.slice(0, w.length - 2) : w;
function make(store) {
  const memory = Memory.make(store);
  const db = () => { const d = store.load(); d.settings = d.settings || {}; d.settings.aiNotes = Array.isArray(d.settings.aiNotes) ? d.settings.aiNotes : []; return d; };
  const actor = by => ({ role: 'admin', name: by || 'Администратор' });
  const migrate = () => memory.importLegacy(db().settings.aiNotes);
  const view = r => ({ id: r.id, text: r.content, content: r.content, title: r.title || '', pub: r.visibility === 'client',
    visibility: r.visibility, type: r.type, status: r.status, revision: r.revision, tags: r.tags || [],
    by: r.updatedBy || r.createdBy || 'Администратор', src: r.source || 'site', at: r.updatedAt || r.createdAt, history: r.history || [] });
  const records = () => { migrate(); return memory.list({ role: 'admin', includeDrafts: true, actor: actor() }).map(view); };
  function remember(text, by, src, opt = {}) {
    migrate(); let t = String(text || '').replace(TEACH, '').trim();
    let visibility = opt.visibility || (opt.pub ? 'client' : 'owner');
    if (PUBLIC.test(t)) { visibility = 'client'; t = t.replace(PUBLIC, '').trim(); }
    t = t.replace(/^(что|это|вот что|следующее)(?![а-яёa-z])[\s:,—-]*/i, '').trim();
    if (t.length < 2) return null;
    const title = String(opt.title || t.replace(/\s+/g, ' ').slice(0, 80));
    const r = memory.create({ type: opt.type || 'rule', title, content: t, visibility, tags: opt.tags, source: src || 'site' }, actor(by));
    return view(memory.approve(r.id, actor(by)) || r);
  }
  function suggest(text, by, src, opt = {}) {
    migrate(); const t = String(text || '').trim(); if (t.length < 2) return null;
    const title = String(opt.title || t.replace(/\s+/g, ' ').slice(0, 80));
    return view(memory.create({ type: opt.type || 'preference', title, content: t, visibility: opt.visibility || 'owner', tags: opt.tags, source: src || 'assistant-suggestion' }, actor(by)));
  }
  function forget(q) {
    migrate(); const s = String(q || '').replace(FORGET, '').trim().toLowerCase(); if (!s) return [];
    const active = memory.list({ role: 'admin' });
    const byNum = /^\d+$/.test(s) ? active[Number(s) - 1] : null;
    const hit = byNum ? [byNum] : active.filter(n => n.id === s || (s.length >= 4 && (n.content + ' ' + n.title).toLowerCase().includes(s)));
    return hit.map(n => memory.archive(n.id, actor())).filter(Boolean).map(view);
  }
  function list(opt = {}) { migrate(); return memory.list({ role: opt.admin ? 'admin' : 'client' }).map(view); }
  function listText(admin) {
    const all = list({ admin });
    if (!all.length) return 'Пока ничего не запомнил. Напишите «Запомни: …» — и я сохраню правило или шаблон.';
    return 'Что я помню (' + all.length + '):\n\n' + all.slice(0, 40).map((n, i) =>
      (i + 1) + '. ' + (n.title ? n.title + ' — ' : '') + n.text.replace(/\s+/g, ' ').slice(0, 220) + (n.pub ? ' · для клиентов' : '')
    ).join('\n') + '\n\nЗабыть: «Забудь 3» или «Забудь <слово>».';
  }
  function context(query, opt = {}) {
    const out = require('./handbook').context(opt.admin,query);
    // Commercial facts are versioned. Personal notes cannot override rates or rules.
    let personal = '';
    const role = opt.admin ? 'admin' : (opt.role === 'staff' ? 'staff' : (opt.role === 'client' ? 'client' : 'guest'));
    const learned = memory.context(query, { role, limit: 20, maxChars: opt.notesChars || 7000 })
      .split('\n').filter(line=>!/(?:ставк|тариф|фрахт|тамож|ндс|пошлин|коэффициент|город|маршрут|кг\/м|[0-9] *[%$₽])/i.test(line)).join('\n');
    if (learned) personal += '\n\n=== ВЫУЧЕНО ОТ АДМИНИСТРАТОРА (утверждённые знания; применяй) ===\n' + learned;
    const context=(out+personal).trim();
    return opt.admin || !require('./private-contacts').contains(context) ? context : '';
  }
  function approve(id, by) { migrate(); const r = memory.approve(id, actor(by)); return r ? view(r) : null; }
  function revise(id, patch, by) { migrate(); const r = memory.revise(id, patch, actor(by)); return r ? view(r) : null; }
  function archive(id, by) { migrate(); const r = memory.archive(id, actor(by)); return r ? view(r) : null; }
  function createDraft(input, by) { migrate(); return view(memory.create(input, actor(by))); }
  return { remember, suggest, forget, list, listText, context, records, approve, revise, archive, createDraft };
}
const intent = t => FORGET.test(t) ? 'forget' : LIST.test(t) ? 'list' : TEACH.test(t) ? 'teach' : '';
module.exports = { make, intent, TEACH, FORGET, LIST };
