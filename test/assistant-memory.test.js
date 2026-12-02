'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Memory = require('../assistant-memory');
function fixture() {
  const data = { settings: {} }, store = { load: () => data, save: d => Object.assign(data, d) };
  return { data, memory: Memory.make(store) };
}
const admin = { role: 'admin', name: 'Владелец' }, staff = { role: 'staff', name: 'Сотрудник' };
test('новое знание создаётся черновиком и не попадает в контекст до утверждения', () => {
  const { memory } = fixture();
  const r = memory.create({ type: 'template', title: 'Ответ о ставке', content: 'Запросить маршрут и параметры груза', visibility: 'team' }, admin);
  assert.equal(r.status, 'draft'); assert.equal(memory.context('ставке', { role: 'admin' }), '');
  assert.equal(memory.list({ role: 'admin', includeDrafts: true, actor: admin }).length, 1);
});
test('утверждённое командное знание доступно сотруднику, но не клиенту', () => {
  const { memory } = fixture();
  const r = memory.create({ type: 'workflow', title: 'Входящая заявка', content: 'Сначала проверить маршрут и параметры груза', visibility: 'team' }, admin);
  memory.approve(r.id, admin);
  assert.match(memory.context('маршрут', { role: 'admin' }), /Входящая заявка/);
  assert.match(memory.context('маршрут', { role: 'staff' }), /Входящая заявка/);
  assert.equal(memory.context('маршрут', { role: 'client' }), '');
});
test('клиентское знание нельзя создать сотруднику', () => {
  const { memory } = fixture();
  assert.throws(() => memory.create({ title: 'Публичное', content: 'Текст', visibility: 'client' }, staff), /только администратор/i);
});
test('изменение утверждённого знания возвращает его в черновики и хранит историю версий', () => {
  const { memory } = fixture();
  const r = memory.create({ type: 'rule', title: 'Условия', content: 'Не обещать неподтверждённый срок', visibility: 'team' }, admin);
  memory.approve(r.id, admin);
  const edited = memory.revise(r.id, { content: 'Срок называть только после подтверждения перевозчиком' }, admin);
  assert.equal(edited.status, 'draft'); assert.equal(edited.revision, 3); assert.equal(edited.history.length, 3);
  assert.equal(memory.context('перевозчиком', { role: 'staff' }), '');
  memory.approve(r.id, admin);
  assert.match(memory.context('перевозчиком', { role: 'staff' }), /подтверждения перевозчиком/);
});
test('архивную запись нельзя применить и нельзя редактировать', () => {
  const { memory } = fixture();
  const r = memory.create({ title: 'Старое правило', content: 'Старое содержание', visibility: 'team' }, admin);
  memory.approve(r.id, admin); memory.archive(r.id, admin);
  assert.equal(memory.context('старое', { role: 'admin' }), '');
  assert.throws(() => memory.revise(r.id, { content: 'Новое' }, admin), /архивную запись/i);
});
test('пустые записи и неавторизованное утверждение отклоняются', () => {
  const { memory } = fixture();
  assert.throws(() => memory.create({ title: '', content: '' }, admin), /название и содержание/i);
  const r = memory.create({ title: 'Правило', content: 'Текст', visibility: 'team' }, admin);
  assert.throws(() => memory.approve(r.id, staff), /только администратор/i);
});
test('старые заметки мигрируют без потери текста и области доступа', () => {
  const { memory, data } = fixture();
  memory.importLegacy([{ id: 'private-1', text: 'Скрытое внутреннее правило', pub: false }, { id: 'public-1', text: 'Публичный текст', pub: true }]);
  assert.match(memory.context('внутреннее', { role: 'admin' }), /Скрытое внутреннее правило/);
  assert.ok(!memory.context('внутреннее', { role: 'client' }).includes('Скрытое внутреннее правило'));
  assert.match(memory.context('публичный', { role: 'client' }), /Публичный текст/);
  assert.equal(data.settings.assistantMemorySchema, 1);
});
