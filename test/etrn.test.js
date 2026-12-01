'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const E = require('../etrn-assist');
const { pdfText } = require('../pdftext');

function harness(o = {}) {
  const routes = [], add = m => (p, ...h) => routes.push({ m, p, h });
  const app = { get: add('GET'), post: add('POST'), patch: add('PATCH'), put: add('PUT'), delete: add('DELETE') };
  const match = (pattern, url) => { const a = pattern.split('/'), b = url.split('/'); if (a.length !== b.length) return null; const p = {}; for (let i = 0; i < a.length; i++) { if (a[i].startsWith(':')) p[a[i].slice(1)] = decodeURIComponent(b[i]); else if (a[i] !== b[i]) return null; } return p; };
  let data = {}; const docs = new Map();
  const store = { load: () => data, save: d => { data = JSON.parse(JSON.stringify(d)); }, putDoc: async (a, b, buf) => docs.set(a + '/' + b, buf), getDoc: async (a, b) => docs.get(a + '/' + b) };
  const admin = (req, res, next) => (o.guest ? res.status(401).json({ ok: false }) : (req.who = { name: 'Роман' }, next()));
  const upload = { single: () => (req, res, next) => next() };
  E.setup(app, { store, admin, upload, ai: o.ai || null });
  const call = async (m, url, body, file) => {
    const r = routes.find(x => x.m === m && match(x.p, url.split('?')[0])); if (!r) throw new Error('no route ' + m + ' ' + url);
    const req = { body: body || {}, params: match(r.p, url.split('?')[0]), query: {}, file, headers: {} };
    const res = { code: 200, json(x) { this.out = x; return this; }, status(c) { this.code = c; return this; }, set() { return this; }, send(b) { this.body = b; return this; }, end() { return this; } };
    let i = 0; const next = async () => { const h = r.h[i++]; if (h) await h(req, res, next); }; await next(); return res;
  };
  return { call, data: () => data };
}
const file = (name, text) => ({ originalname: Buffer.from(name, 'utf8').toString('latin1'), mimetype: 'text/plain', buffer: Buffer.from(text, 'utf8') });

test('ЭТрН: гость не видит перевозки', async () => {
  const h = harness({ guest: true });
  assert.strictEqual((await h.call('GET', '/api/etrn/cases')).code, 401);
});

test('ЭТрН: перевозка → документы → сведения с источником → решения с основанием → шаги по одному', async () => {
  const h = harness();
  const c = (await h.call('POST', '/api/etrn/cases', { title: 'Мешки Иу — Москва', from: 'Забайкальск', to: 'Москва', mode: 'auto', org: 'ООО «Иомаставка»', we: 'forwarder' })).out;
  assert.strictEqual(c.current, 'client_epe');
  const id = c.case.id;
  // До получения и проверки ПЭ нельзя перейти к следующему этапу.
  let blockedEpe = await h.call('POST', '/api/etrn/cases/' + id + '/steps/client_epe', { action: 'done' });
  assert.strictEqual(blockedEpe.code, 409);
  let epe = (await h.call('POST', '/api/etrn/cases/' + id + '/files', {}, file('Поручение экспедитору.txt', 'ПОРУЧЕНИЕ ЭКСПЕДИТОРУ\nКлиент поручает ООО «Иомаставка» организовать перевозку.'))).out;
  assert.strictEqual(epe.case.files[0].type, 'epe');
  await h.call('PATCH', '/api/etrn/cases/' + id + '/files/' + epe.case.files[0].id, { checked: true });
  let r = (await h.call('POST', '/api/etrn/cases/' + id + '/steps/client_epe', { action: 'done' })).out;
  assert.strictEqual(r.current, 'docs');
  // договор ТЭО
  r = (await h.call('POST', '/api/etrn/cases/' + id + '/files', {}, file('Договор ТЭО.txt', 'ДОГОВОР ТРАНСПОРТНОЙ ЭКСПЕДИЦИИ № 15/11-2026 от 10.11.2026\nООО «Клиент Трейд», ИНН 7709876543, именуемое в дальнейшем Клиент, и ООО «Иомаставка», ИНН 7701234567, именуемое Экспедитор.'))).out;
  assert.strictEqual(r.case.files.at(-1).type, 'teo');
  assert.strictEqual(r.case.facts.client_inn.value, '7709876543');
  assert.strictEqual(r.case.facts.client_inn.source.file, 'Договор ТЭО.txt');
  assert.strictEqual(r.case.facts.teo_contract.value, '№ 15/11-2026 от 10.11.2026');
  assert.match(r.case.chat.at(-1).text, /Нашёл/);
  // упаковочный
  r = (await h.call('POST', '/api/etrn/cases/' + id + '/files', {}, file('PL.txt', 'УПАКОВОЧНЫЙ ЛИСТ\nГруз: мешки полипропиленовые\nКоличество мест: 40\nУпаковка: паллеты\nМасса брутто: 11 000 кг\nНетто 10 600 кг\nОбъём 29 м3'))).out;
  assert.strictEqual(r.case.facts.gross_kg.value, 11000); assert.strictEqual(r.case.facts.cargo_places.value, 40);
  // ЭЭР не создаётся автоматически: без ответа про владение — «Требуется проверка»
  assert.ok(r.decisions.find(x => x.key === 'eer').review);
  // шаг «документы» — выполнено; договор определился из файла
  r = (await h.call('POST', '/api/etrn/cases/' + id + '/steps/docs', { action: 'done' })).out;
  assert.strictEqual(r.current, 'contract');
  // критический шаг без данных не закрыть, следующий заблокирован
  const s = await h.call('POST', '/api/etrn/cases/' + id + '/steps/roles', { action: 'done' });
  assert.strictEqual(s.code, 409);
  r = (await h.call('POST', '/api/etrn/cases/' + id + '/steps/contract', { action: 'done' })).out;
  assert.strictEqual(r.current, 'scheme');
  const blocked = await h.call('POST', '/api/etrn/cases/' + id + '/steps/scheme', { action: 'done' });
  assert.strictEqual(blocked.code, 409); assert.match(blocked.out.error, /не хватает/);
  r = (await h.call('PUT', '/api/etrn/cases/' + id + '/answers', { scheme: 'intl_split', transport: 'hired', hazard: 'no', exception: 'none', possession: 'yes' })).out;
  const etrn = r.decisions.find(x => x.key === 'etrn');
  assert.match(etrn.value, /^Да — на внутреннее плечо/); assert.match(etrn.basis, /самостоятельная ЭТрН/);
  assert.match(r.decisions.find(x => x.key === 'cmr').value, /^Да/);
  assert.match(r.decisions.find(x => x.key === 'shipper').value, /Иомаставка/);
  assert.ok(r.steps.some(x => x.id === 'carrier'), 'нанятый перевозчик → шаг «данные перевозчика»');
  r = (await h.call('POST', '/api/etrn/cases/' + id + '/steps/scheme', { action: 'done' })).out;
  r = (await h.call('POST', '/api/etrn/cases/' + id + '/steps/possession', { action: 'done' })).out;
  assert.strictEqual(r.current, 'roles');
  // новый документ меняет ранее найденное — показываем, что изменилось
  r = (await h.call('POST', '/api/etrn/cases/' + id + '/files', {}, file('PL2.txt', 'Packing list\nМасса брутто: 11 250 кг'))).out;
  assert.strictEqual(r.case.facts.gross_kg.value, 11250); assert.strictEqual(r.case.facts.gross_kg.prev.value, 11000);
  assert.match(r.case.chat.at(-1).text, /расхождения/);
  // подтверждённое логистом не перезаписывается
  await h.call('PUT', '/api/etrn/cases/' + id + '/facts', { key: 'gross_kg', confirm: true });
  r = (await h.call('POST', '/api/etrn/cases/' + id + '/files', {}, file('PL3.txt', 'Масса брутто: 9 999 кг'))).out;
  assert.strictEqual(r.case.facts.gross_kg.value, 11250);
  // прогресс сохраняется — открываем заново
  const again = (await h.call('GET', '/api/etrn/cases/' + id)).out;
  assert.strictEqual(again.current, 'roles'); assert.ok(again.progress.done >= 4);
  // своим транспортом ЭТрН не нужна
  r = (await h.call('PUT', '/api/etrn/cases/' + id + '/answers', { transport: 'own' })).out;
  assert.match(r.decisions.find(x => x.key === 'etrn').value, /^Нет/);
  // итог и выгрузка
  assert.ok(r.final.required.length && Array.isArray(r.final.missing));
  const x = await h.call('GET', '/api/etrn/cases/' + id + '/export.xlsx');
  assert.strictEqual(x.body.slice(0, 2).toString(), 'PK');
  const w = await h.call('GET', '/api/etrn/cases/' + id + '/export.docx');
  assert.strictEqual(w.body.slice(0, 2).toString(), 'PK'); fs.writeFileSync('/tmp/etrn-test.docx', w.body);
});

test('ЭТрН: «Нужна помощь» без ИИ — объяснение «почему сейчас / зачем / где найти»', async () => {
  const h = harness();
  const c = (await h.call('POST', '/api/etrn/cases', { title: 'Тест', mode: 'auto' })).out;
  const r = (await h.call('POST', '/api/etrn/cases/' + c.case.id + '/ask', {})).out;
  assert.match(r.answer, /Почему сейчас/); assert.match(r.answer, /Зачем/); assert.match(r.answer, /Где найти/);
});

test('PDF: текст с кириллицей (шрифты с ToUnicode, ASCII85)', () => {
  const dir = path.join(__dirname, 'fixtures');
  for (const f of ['teo.pdf', 'packing.pdf']) {
    const p = path.join(dir, f); if (!fs.existsSync(p)) continue;
    const t = pdfText(fs.readFileSync(p));
    assert.match(t, /ДОГОВОР ТРАНСПОРТНОЙ ЭКСПЕДИЦИИ|УПАКОВОЧНЫЙ ЛИСТ/);
    assert.match(t, /11 000 кг/);
  }
});

test('ЭТрН: ЖД-контейнер до Питера, вывоз нанятой машиной, опасный груз — ЭТрН на вывоз, ДОПОГ, письмо клиенту', () => {
  const { decide, plan, docType } = require('../etrn-assist');
  const c = { mode: 'rail', files: [], steps: {}, answers: { we: 'forwarder', contract: 'teo', scheme: 'container_lastmile', transport: 'hired', hazard: 'yes', exception: 'none', possession: 'yes' },
    facts: { container_no: { value: 'TGHU1234567' }, arrival_point: { value: 'ст. Шушары' }, eta: { value: '23–25 ноября' }, un_number: { value: '1263' }, hazard_class: { value: '3, II' } } };
  const D = decide(c);
  assert.match(D.find(x => x.key === 'etrn').value, /^Да — на вывоз/);
  assert.match(D.find(x => x.key === 'cmr').value, /^Нет/);
  assert.ok(D.find(x => x.key === 'adr'));
  assert.ok(D.find(x => x.key === 'ezz'));
  const S = plan(c, D), arr = S.find(s => s.id === 'arrival');
  assert.ok(arr && S.find(s => s.id === 'hazard'));
  const t = arr.template(c); assert.match(t, /TGHU1234567/); assert.match(t, /Шушары/); assert.match(t, /ДОПОГ/); assert.match(t, /UN 1263/);
  assert.ok(!S.find(s => s.id === 'docs').docs.some(d => /Инвойс/.test(d)));
  assert.strictEqual(docType('dislocation.pdf', 'Дислокация контейнеров на 17.11'), 'disloc');
  assert.strictEqual(docType('smgs.pdf', 'Накладная СМГС'), 'smgs');
  assert.strictEqual(docType('sds.pdf', 'Safety Data Sheet'), 'msds');
});

test('ЭТрН: «кто мы» — заказчик экспедитора (как с ГТБ): мы создаём поручение, ЭЗЗ и ЭТрН не наши; роль в Контуре — Отправитель', () => {
  const { decide, plan, view } = require('../etrn-assist');
  const c = { id: 'x', number: 'ЭТ-1', title: 't', org: 'ООО «Азия Импорт»', files: [], steps: {}, history: [], chat: [], answers: { we: 'client' },
    facts: { client_name: { value: 'ООО «Азия Импорт»', source: { file: 'наша компания' } }, forwarder_name: { value: 'ООО «ГТБ»' } } };
  const v = view(c);
  assert.strictEqual(v.who.role, 'Отправитель');
  const epe = v.who.flows.find(f => f.doc === 'Поручение экспедитору'); assert.ok(epe.mine); assert.strictEqual(epe.to, 'ООО «ГТБ»');
  assert.ok(!v.who.flows.find(f => f.doc === 'Заказ-заявка').mine);
  assert.ok(v.steps.some(s => s.id === 'epesend')); assert.ok(!v.steps.some(s => s.id === 'vehicle'));
  // экспедитор с приёмом груза во владение и нанятым ИП: ЭЗЗ и ЭТрН — наши, получатель — клиент
  const c2 = { id: 'y', number: 'ЭТ-2', title: 't', org: 'ООО «Азия Импорт»', files: [], steps: {}, history: [], chat: [], answers: { we: 'forwarder', contract: 'teo', possession: 'yes', transport: 'hired', scheme: 'container_lastmile' },
    facts: { client_name: { value: 'ООО «Клиент»' }, carrier_name: { value: 'ИП Деньгин' } } };
  const w = view(c2).who;
  assert.strictEqual(w.role, 'Отправитель');
  assert.ok(w.flows.find(f => f.doc === 'Заказ-заявка').mine);
  assert.strictEqual(w.flows.find(f => f.doc === 'Накладная (ЭТрН)').to, 'ООО «Клиент»');
  // без ответа «кто мы» — первый шаг именно этот
  assert.strictEqual(plan({ files: [], steps: {}, answers: {}, facts: {} }, [])[0].id, 'we');
});

test('ЭТрН: база знаний по Контур.Логистике подключена к помощнику', () => {
  const { guidePart } = require('../etrn-assist');
  assert.match(guidePart('как создать поручение экспедитору в контуре', 6000), /За свою организацию/);
  assert.match(guidePart('исправление титула отправителя что нельзя исправить', 6000), /Создать исправление титула отправителя/);
  assert.match(guidePart('экспедиторская расписка создать', 6000), /Создать экспедиторскую расписку/);
});
