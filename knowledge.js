'use strict';
// Общая память помощников: бот на сайте и бот в Telegram знают одно и то же.
// Учить могут только администратор и сотрудники («запомни…», «учти…», «возьми на заметку…», файл с такой подписью).
// Клиенты и гости не учат: их сообщения в память не попадают никогда.
// Заметка по умолчанию служебная (видят только админ и сотрудники); «запомни для клиентов: …» — можно говорить клиентам.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let BRAIN = ''; try { BRAIN = fs.readFileSync(path.join(__dirname, 'ai-brain.md'), 'utf8'); } catch {}
try { BRAIN += '\n\n' + fs.readFileSync(path.join(__dirname, 'kontur-etrn.md'), 'utf8'); } catch {} // ЭЗЗ, ЭПЭ, ЭР, ЭТрН в Контур.Логистике — только для админа и сотрудников
// логика сайта по разделам — в ответ берём только нужные куски, чтобы не упираться в лимиты бесплатных нейросетей
const SECTIONS = BRAIN.split(/\n(?=\S[^\n]{2,90}\n)/).map(s => s.trim()).filter(s => s.length > 40);

const TEACH = /^\s*(запомни|запиши|сохрани|учти|учи|выучи|изучи|возьми на заметку|возьми это на заметку|добавь в память|отложи у себя|отложи|на заметку|новая формула|формула|дополни|заполни|допиши|имей в виду|к сведению|для опыта|новое правило|новая информация|важная информация|важно|полезно знать|(?:я\s+)?(?:сегодня\s+|только что\s+)?(?:узнал[аи]?|выяснил[аи]?|понял[аи]?)(?:\s+(?:сегодня|что|новое))*)(?![а-яёa-z])[\s:,—-]*/i;
const FORGET = /^\s*(забудь|удали из памяти|сотри из памяти)(?![а-яёa-z])[\s:,—-]*/i;
const LIST = /^\s*(что ты помнишь|что ты знаешь|покажи память|твоя память|список заметок)\??\s*$/i;
const PUBLIC = /^\s*(для клиентов|клиентам можно|можно клиентам|публично)(?![а-яёa-z])[\s:,—-]*/i;

const words = s => String(s || '').toLowerCase().replace(/ё/g, 'е').match(/[a-zа-я0-9]{3,}/g) || [];
const stem = w => w.length > 5 ? w.slice(0, w.length - 2) : w;

function make(store) {
  const db = () => { const d = store.load(); d.settings = d.settings || {}; d.settings.aiNotes = Array.isArray(d.settings.aiNotes) ? d.settings.aiNotes : []; return d; };
  const list = (opt = {}) => db().settings.aiNotes.filter(n => opt.admin || n.pub);
  function remember(text, by, src, opt = {}) {
    let t = String(text || '').replace(TEACH, '').replace(/^(что|это|вот что|следующее)(?![а-яёa-z])[\s:,—-]*/i, '').trim(), pub = !!opt.pub;
    if (PUBLIC.test(t)) { pub = true; t = t.replace(PUBLIC, '').trim(); }
    if (t.length < 2) return null;
    const d = db(), n = { id: crypto.randomBytes(3).toString('hex'), text: t.slice(0, 8000), title: String(opt.title || '').slice(0, 120), pub, by: by || 'Администратор', src: src || 'site', at: new Date().toISOString() };
    d.settings.aiNotes.unshift(n); d.settings.aiNotes = d.settings.aiNotes.slice(0, 500); store.save(d); return n;
  }
  function forget(q) {
    const d = db(), s = String(q || '').replace(FORGET, '').trim().toLowerCase(); if (!s) return [];
    const byNum = /^\d+$/.test(s) ? d.settings.aiNotes[Number(s) - 1] : null;
    const hit = byNum ? [byNum] : d.settings.aiNotes.filter(n => n.id === s || (s.length >= 4 && (n.text + ' ' + n.title).toLowerCase().includes(s)));
    if (!hit.length) return [];
    d.settings.aiNotes = d.settings.aiNotes.filter(n => !hit.includes(n)); store.save(d); return hit;
  }
  function listText(admin) {
    const l = list({ admin }); if (!l.length) return 'Пока ничего не запомнил. Напишите «Запомни: …» — и я буду это учитывать здесь и на сайте.';
    return 'Что я помню (' + l.length + '):\n\n' + l.slice(0, 40).map((n, i) => (i + 1) + '. ' + (n.title ? n.title + ' — ' : '') + n.text.replace(/\s+/g, ' ').slice(0, 220) + (n.pub ? ' · для клиентов' : '')).join('\n') + '\n\nЗабыть: «Забудь 3» или «Забудь <слово>».';
  }
  // контекст для ответа: подходящие куски логики сайта (только админу) + заметки
  function context(query, opt = {}) {
    const q = new Set(words(query).map(stem)), score = t => { let s = 0; for (const w of words(t)) if (q.has(stem(w))) s++; return s; };
    let out = '';
    if (opt.admin && SECTIONS.length) {
      const budget = opt.brainChars || 7000, top = SECTIONS.map((s, i) => [score(s) + (i < 2 ? 0.5 : 0), i, s]).sort((a, b) => b[0] - a[0]);
      let used = 0; const pick = [];
      for (const [, i, s] of top) { if (used + s.length > budget) continue; pick.push([i, s]); used += s.length; if (used > budget * 0.9) break; }
      out += '=== ЛОГИКА САЙТА (подходящие разделы) ===\n' + pick.sort((a, b) => a[0] - b[0]).map(x => x[1]).join('\n\n');
    }
    const notes = list({ admin: opt.admin }).map(n => [score(n.title + ' ' + n.text) + 0.1, n]).sort((a, b) => b[0] - a[0]);
    let nb = opt.notesChars || 5000, nt = '';
    for (const [, n] of notes) { const line = '• ' + (n.title ? n.title + ': ' : '') + n.text + '\n'; if (nt.length + line.length > nb) continue; nt += line; }
    if (nt) out += '\n\n=== ВЫУЧЕНО ОТ АДМИНИСТРАТОРА (главнее логики выше; применяй) ===\n' + nt;
    return out.trim();
  }
  return { remember, forget, list, listText, context };
}

const intent = t => FORGET.test(t) ? 'forget' : LIST.test(t) ? 'list' : TEACH.test(t) ? 'teach' : '';
module.exports = { make, intent, TEACH, FORGET, LIST };
