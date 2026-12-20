'use strict';
const crypto = require('crypto');
const TYPES = new Set(['preference', 'rule', 'workflow', 'template', 'reference']);
const VISIBILITY = new Set(['owner', 'team', 'client']);
const MAX_RECORDS = 1500, MAX_TEXT = 12000, MAX_TITLE = 180;
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
const now = () => new Date().toISOString();
const actorName = a => clean(a && (a.name || a.id), 100) || 'Неизвестный автор';
const isAdmin = a => !!a && a.role === 'admin';
function words(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е').match(/[a-zа-я0-9]{2,}/g) || []; }
function score(query, record) {
  const q = new Set(words(query)); if (!q.size) return 0; let n = 0;
  for (const w of words(record.title)) if (q.has(w)) n += 4;
  for (const w of words((record.tags || []).join(' '))) if (q.has(w)) n += 3;
  for (const w of words(record.content)) if (q.has(w)) n += 1;
  return n;
}
function snapshot(r) {
  return { revision: r.revision, type: r.type, title: r.title, content: r.content, visibility: r.visibility, status: r.status, tags: r.tags.slice(), source: r.source, changedBy: r.updatedBy, changedAt: r.updatedAt };
}
function make(store) {
  if (!store || typeof store.load !== 'function' || typeof store.save !== 'function') throw new TypeError('assistant-memory: нужен store с load() и save()');
  function db() {
    const d = store.load(); d.settings = d.settings || {};
    d.settings.assistantMemory = Array.isArray(d.settings.assistantMemory) ? d.settings.assistantMemory : [];
    return d;
  }
  function persist(d) { d.settings.assistantMemory = d.settings.assistantMemory.slice(-MAX_RECORDS); store.save(d); }
  const find = (d, id) => d.settings.assistantMemory.find(x => x.id === String(id)) || null;
  function create(input = {}, actor = {}) {
    const type = TYPES.has(input.type) ? input.type : 'reference';
    const visibility = VISIBILITY.has(input.visibility) ? input.visibility : 'owner';
    const title = clean(input.title, MAX_TITLE), content = clean(input.content, MAX_TEXT);
    if (!title || !content) throw new Error('Укажите название и содержание знания');
    if (visibility === 'client' && !isAdmin(actor)) throw new Error('Публиковать знания клиентам может только администратор');
    const d = db(), stamp = now();
    const r = {
      id: crypto.randomBytes(8).toString('hex'), type, title, content, visibility, status: 'draft',
      tags: Array.isArray(input.tags) ? [...new Set(input.tags.map(x => clean(x, 32).toLowerCase()).filter(Boolean))].slice(0, 20) : [],
      source: clean(input.source || 'manual', 80), createdBy: actorName(actor), updatedBy: actorName(actor),
      createdAt: stamp, updatedAt: stamp, revision: 1, history: []
    };
    r.history.push(snapshot(r)); d.settings.assistantMemory.push(r); persist(d); return structuredClone(r);
  }
  function approve(id, actor = {}) {
    if (!isAdmin(actor)) throw new Error('Утверждать знания может только администратор');
    const d = db(), r = find(d, id); if (!r) return null;
    if (r.status === 'archived') throw new Error('Архивную запись нельзя утвердить');
    if (r.status === 'approved') return structuredClone(r);
    r.status = 'approved'; r.revision += 1; r.updatedAt = now(); r.updatedBy = actorName(actor);
    r.history = Array.isArray(r.history) ? r.history : []; r.history.push(snapshot(r)); persist(d); return structuredClone(r);
  }
  function revise(id, patch = {}, actor = {}) {
    if (!isAdmin(actor)) throw new Error('Изменять знания может только администратор');
    const d = db(), r = find(d, id); if (!r) return null;
    if (r.status === 'archived') throw new Error('Архивную запись нельзя редактировать');
    if (patch.title != null) r.title = clean(patch.title, MAX_TITLE);
    if (patch.content != null) r.content = clean(patch.content, MAX_TEXT);
    if (patch.type != null && TYPES.has(patch.type)) r.type = patch.type;
    if (patch.visibility != null && VISIBILITY.has(patch.visibility)) r.visibility = patch.visibility;
    if (patch.tags != null && Array.isArray(patch.tags)) r.tags = [...new Set(patch.tags.map(x => clean(x, 32).toLowerCase()).filter(Boolean))].slice(0, 20);
    if (!r.title || !r.content) throw new Error('Название и содержание не могут быть пустыми');
    r.status = 'draft'; r.revision += 1; r.updatedAt = now(); r.updatedBy = actorName(actor);
    r.history = Array.isArray(r.history) ? r.history : []; r.history.push(snapshot(r)); persist(d); return structuredClone(r);
  }
  function archive(id, actor = {}) {
    if (!isAdmin(actor)) throw new Error('Архивировать знания может только администратор');
    const d = db(), r = find(d, id); if (!r) return null;
    if (r.status === 'archived') return structuredClone(r);
    r.status = 'archived'; r.revision += 1; r.updatedAt = now(); r.updatedBy = actorName(actor);
    r.history = Array.isArray(r.history) ? r.history : []; r.history.push(snapshot(r)); persist(d); return structuredClone(r);
  }
  function importLegacy(notes = []) {
    const d = db(); if (Number(d.settings.assistantMemorySchema || 0) >= 1) return false;
    const existing = new Set(d.settings.assistantMemory.map(x => x.id));
    for (const note of Array.isArray(notes) ? notes.slice(0, MAX_RECORDS) : []) {
      const content = clean(note && note.text, MAX_TEXT); if (!content) continue;
      const id = clean(note.id, 40) || crypto.randomBytes(8).toString('hex'); if (existing.has(id)) continue;
      const stamp = clean(note.at, 40) || now();
      const r = {
        id, type: 'reference', title: clean(note.title, MAX_TITLE), content,
        visibility: note.pub ? 'client' : 'owner', status: 'approved', tags: [],
        source: clean(note.src || 'legacy', 80), createdBy: clean(note.by, 100) || 'Существующая память',
        updatedBy: clean(note.by, 100) || 'Существующая память', createdAt: stamp, updatedAt: stamp, revision: 1, history: []
      };
      r.history.push(snapshot(r)); d.settings.assistantMemory.push(r); existing.add(id);
    }
    d.settings.assistantMemorySchema = 1; persist(d); return true;
  }
  function list(opt = {}) {
    const d = db(), role = opt.role || 'guest';
    return d.settings.assistantMemory
      .filter(r => r.status === 'approved' || (!!opt.includeDrafts && isAdmin(opt.actor)))
      .filter(r => role === 'admin' || (role === 'staff' && r.visibility !== 'owner') || ((role === 'client' || role === 'guest') && r.visibility === 'client'))
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).map(r => structuredClone(r));
  }
  function context(query, opt = {}) {
    const role = opt.role || 'guest', limit = Math.max(0, Math.min(Number(opt.limit) || 8, 30));
    const charBudget = Math.max(0, Math.min(Number(opt.maxChars) || 7000, 20000));
    const found = list({ role }).map(r => ({ r, score: score(query, r) }))
      .filter(() => true) // Важные предпочтения действуют и на вопросах без совпадающих слов
      .sort((a, b) => b.score - a.score || String(b.r.updatedAt).localeCompare(String(a.r.updatedAt)));
    let out = '', count = 0;
    for (const x of found) {
      if (count >= limit) break;
      const r = x.r, part = '[' + r.type + '] ' + r.title + '\n' + r.content + '\n';
      if (out.length + part.length > charBudget) continue;
      out += part + '\n'; count++;
    }
    return out.trim();
  }
  function get(id, opt = {}) {
    const d = db(), r = find(d, id);
    if (!r || (r.status !== 'approved' && !isAdmin(opt.actor))) return null;
    if (opt.role && opt.role !== 'admin' && r.visibility === 'owner') return null;
    return structuredClone(r);
  }
  return { create, approve, revise, archive, importLegacy, list, context, get, TYPES: [...TYPES], VISIBILITY: [...VISIBILITY] };
}
module.exports = { make, TYPES: [...TYPES], VISIBILITY: [...VISIBILITY] };
