'use strict';

// Версионируемая база знаний IOMASTAVKA.
// Важно: создание записи не означает, что помощник уже обязан ей следовать.
// В контекст попадают только утверждённые записи с подходящей областью видимости.

const crypto = require('crypto');

const TYPES = new Set(['preference', 'rule', 'workflow', 'template', 'reference']);
const VISIBILITY = new Set(['owner', 'team', 'client']);
const STATUS = new Set(['draft', 'approved', 'archived']);
const MAX_RECORDS = 1500;
const MAX_TEXT = 12000;
const MAX_TITLE = 180;

const clean = (v, max) => String(v == null ? '' : v)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  .trim().slice(0, max);
const now = () => new Date().toISOString();
const actorName = a => clean(a && (a.name || a.id), 100) || 'Неизвестный автор';
const isAdmin = a => !!a && a.role === 'admin';

function words(s) {
  return String(s || '').toLowerCase().replace(/ё/g, 'е').match(/[a-zа-я0-9]{2,}/g) || [];
}
function score(query, record) {
  const q = new Set(words(query));
  if (!q.size) return 0;
  const title = words(record.title), tags = words((record.tags || []).join(' ')), body = words(record.content);
  let n = 0;
  for (const w of title) if (q.has(w)) n += 4;
  for (const w of tags) if (q.has(w)) n += 3;
  for (const w of body) if (q.has(w)) n += 1;
  return n;
}
function snapshot(r) {
  return {
    revision: r.revision, type: r.type, title: r.title, content: r.content,
    visibility: r.visibility, status: r.status, tags: r.tags.slice(),
    source: r.source, changedBy: r.updatedBy, changedAt: r.updatedAt
  };
}
function make(store) {
  if (!store || typeof store.load !== 'function' || typeof store.save !== 'function') {
    throw new TypeError('assistant-memory: нужен store с load() и save()');
  }
  function db() {
    const d = store.load();
    d.settings = d.settings || {};
    d.settings.assistantMemory = Array.isArray(d.settings.assistantMemory) ? d.settings.assistantMemory : [];
    return d;
  }
  function persist(d) {
    d.settings.assistantMemory = d.settings.assistantMemory.slice(-MAX_RECORDS);
    store.save(d);
  }
  function find(d, id) {
    return d.settings.assistantMemory.find(x => x.id === String(id)) || null;
  }
  function create(input = {}, actor = {}) {
    const type = TYPES.has(input.type) ? input.type : 'reference';
    const visibility = VISIBILITY.has(input.visibility) ? input.visibility : 'owner';
    const title = clean(input.title, MAX_TITLE);
    const content = clean(input.content, MAX_TEXT);
    if (!title || !content) throw new Error('Укажите название и содержание знания');
    if (visibility === 'client' && actor.role !== 'admin') throw new Error('Публиковать знания клиентам может только администратор');
    const d = db(), stamp = now();
    const r = {
      id: crypto.randomBytes(8).toString('hex'), type, title, content, visibility,
      status: 'draft',
      tags: Array.isArray(input.tags) ? [...new Set(input.tags.map(x => clean(x, 32).toLowerCase()).filter(Boolean))].slice(0, 20) : [],
      source: clean(input.source || 'manual', 80),
      createdBy: actorName(actor), updatedBy: actorName(actor),
      createdAt: stamp, updatedAt: stamp, revision: 1, history: []
    };
    r.history.push(snapshot(r));
    d.settings.assistantMemory.push(r);
    persist(d);
    return structuredClone(r);
  }
  function approve(id, actor = {}) {
    if (!isAdmin(actor)) throw new Error('Утверждать знания может только администратор');
    const d = db(), r = find(d, id);
    if (!r) return null;
    if (r.status === 'archived') throw new Error('Архивную запись нельзя утвердить');
    r.status = 'approved'; r.revision += 1; r.updatedAt = now(); r.updatedBy = actorName(actor);
    r.history = Array.isArray(r.history) ? r.history : [];
    r.history.push(snapshot(r)); persist(d);
    return structuredClone(r);
  }
  function revise(id, patch = {}, actor = {}) {
    if (!isAdmin(actor)) throw new Error('Изменять утверждённые знания может только администратор');
    const d = db(), r = find(d, id);
    if (!r) return null;
    if (r.status === 'archived') throw new Error('Архивную запись нельзя редактировать');
    if (patch.title != null) r.title = clean(patch.title, MAX_TITLE);
    if (patch.content != null) r.content = clean(patch.content, MAX_TEXT);
    if (patch.type != null && TYPES.has(patch.type)) r.type = patch.type;
    if (patch.visibility != null && VISIBILITY.has(patch.visibility)) r.visibility = patch.visibility;
    if (patch.tags != null && Array.isArray(patch.tags)) r.tags = [...new Set(patch.tags.map(x => clean(x, 32).toLowerCase()).filter(Boolean))].slice(0, 20);
    if (!r.title || !r.content) throw new Error('Название и содержание не могут быть пустыми');
    if (r.visibility === 'client' && !isAdmin(actor)) throw new Error('Публиковать знания клиентам может только администратор');
    r.status = 'draft'; // любое содержательное изменение требует повторного утверждения
    r.revision += 1; r.updatedAt = now(); r.updatedBy = actorName(actor);
    r.history = Array.isArray(r.history) ? r.history : [];
    r.history.push(snapshot(r)); persist(d);
    return structuredClone(r);
  }
  function archive(id, actor = {}) {
    if (!isAdmin(actor)) throw new Error('Архивировать знания может только администратор');
    const d = db(), r = find(d, id);
    if (!r) return null;
    r.status = 'archived'; r.revision += 1; r.updatedAt = now(); r.updatedBy = actorName(actor);
    r.history = Array.isArray(r.history) ? r.history : [];
    r.history.push(snapshot(r)); persist(d);
    return structuredClone(r);
  }
  function list(opt = {}) {
    const d = db(), role = opt.role || 'guest';
    return d.settings.assistantMemory
      .filter(r => opt.includeDrafts && isAdmin(opt.actor) || r.status === 'approved')
      .filter(r => role === 'admin' || (role === 'staff' && r.visibility !== 'owner') || (role === 'client' && r.visibility === 'client') || (role === 'guest' && r.visibility === 'client'))
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
      .map(r => structuredClone(r));
  }
  function context(query, opt = {}) {
    const role = opt.role || 'guest';
    const limit = Math.max(0, Math.min(Number(opt.limit) || 8, 30));
    const charBudget = Math.max(0, Math.min(Number(opt.maxChars) || 7000, 20000));
    const found = list({ role }).map(r => ({ r, score: score(query, r) }))
      .filter(x => x.score > 0 || !String(query || '').trim())
      .sort((a, b) => b.score - a.score || String(b.r.updatedAt).localeCompare(String(a.r.updatedAt)));
    let out = '', count = 0;
    for (const x of found) {
      if (count >= limit) break;
      const r = x.r;
      const part = '[' + r.type + '] ' + r.title + '\n' + r.content + '\n';
      if (out.length + part.length > charBudget) continue;
      out += part + '\n'; count++;
    }
    return out.trim();
  }
  function get(id, opt = {}) {
    const d = db(), r = find(d, id);
    if (!r) return null;
    if (r.status !== 'approved' && !isAdmin(opt.actor)) return null;
    if (opt.role && opt.role !== 'admin' && r.visibility === 'owner') return null;
    return structuredClone(r);
  }
  return { create, approve, revise, archive, list, context, get, TYPES: [...TYPES], VISIBILITY: [...VISIBILITY] };
}

module.exports = { make, TYPES: [...TYPES], VISIBILITY: [...VISIBILITY] };
