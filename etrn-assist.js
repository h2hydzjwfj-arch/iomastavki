'use strict';
// IOMASTAVKA — «Помощник ЭТрН»: внутренний инструмент логиста (только администратор и сотрудники).
// Не интеграция с операторами ЭПД: ничего не отправляет и не подписывает, не выдаёт PDF за юридически значимый документ.
// Логист создаёт перевозку, загружает файлы → помощник читает их, достаёт сведения с указанием источника,
// определяет схему и роли (с основанием и уверенностью), строит индивидуальный план и ведёт по одному шагу, объясняя «почему, зачем, где найти».
// Нормативная опора — материалы, которые дал владелец: 140-ФЗ (ЭПД с 01.09.2026), Приказ Минтранса № 262 (8 бумажных исключений),
// инструкция «ЧЕК ЛИСТ ЭПД» и руководство Major Cargo Service. Это не юридическое заключение: неоднозначное помечаем «Требуется проверка».
const crypto = require('crypto');
const { pdfText } = require('./pdftext');
const docparse = require('./docparse');
const fs = require('fs');
let GUIDE = ''; try { GUIDE = fs.readFileSync(require('path').join(__dirname, 'etrn-guide.md'), 'utf8'); } catch {} // руководство по ЭПД от владельца (только на сервере)

// ---------- сведения, которые собираем ----------
const FACTS = {
  client_name: 'Клиент (заказчик)', client_inn: 'ИНН клиента',
  forwarder_name: 'Экспедитор (наша сторона)', forwarder_inn: 'ИНН экспедитора',
  teo_contract: 'Договор с клиентом: номер и дата',
  shipper_name: 'Грузоотправитель', shipper_inn: 'ИНН грузоотправителя', loading_address: 'Адрес погрузки', loading_date: 'Дата погрузки',
  consignee_name: 'Грузополучатель', consignee_inn: 'ИНН грузополучателя', unloading_address: 'Адрес выгрузки', unloading_date: 'Дата выгрузки',
  carrier_name: 'Перевозчик', carrier_inn: 'ИНН перевозчика', carrier_contract: 'Договор или заявка с перевозчиком: номер и дата',
  cargo_name: 'Наименование груза', cargo_places: 'Количество мест', cargo_packaging: 'Упаковка', gross_kg: 'Масса брутто, кг', net_kg: 'Масса нетто, кг', volume_m3: 'Объём, м³',
  cargo_value: 'Объявленная стоимость', hazard: 'Опасный груз (ДОПОГ)', temperature: 'Температурный режим',
  vehicle_plate: 'Госномер ТС', vehicle_model: 'Марка и модель ТС', trailer_plate: 'Госномер прицепа',
  driver_name: 'Водитель: ФИО', driver_phone: 'Телефон водителя', driver_license: 'Водительское удостоверение',
  cmr_number: 'Номер CMR',
  container_no: 'Номер контейнера', arrival_point: 'Станция или порт прибытия', eta: 'Ожидаемое прибытие',
  un_number: 'Номер ООН (UN)', hazard_class: 'Класс опасности и группа упаковки'
};
const DOC_TYPES = {
  teo: 'Договор транспортной экспедиции', carriage: 'Договор перевозки', request: 'Заявка на перевозку', epe: 'Поручение экспедитору',
  invoice: 'Инвойс', packing: 'Упаковочный лист', cmr: 'CMR', upd: 'УПД / ТОРГ-12 / накладная', specification: 'Спецификация',
  power: 'Доверенность', driver: 'Документы водителя / ТС', act: 'Акт',
  booking: 'Подтверждение бронирования', smgs: 'ЖД-накладная СМГС', bl: 'Коносамент', disloc: 'Дислокация контейнера', msds: 'Паспорт безопасности (MSDS)', other: 'Другой документ'
};
// вопросы, без ответа на которые роли и комплект не определить (не угадываем)
const QUESTIONS = {
  contract: { q: 'Какой договор у нас с клиентом?', opts: [['teo', 'Транспортной экспедиции (ТЭО)'], ['carriage', 'Перевозки — мы сами перевозчик'], ['agency', 'Агентский (организуем от имени клиента)'], ['none', 'Своя перевозка, без договора с клиентом']] },
  scheme: { q: 'Как устроена перевозка?', opts: [['domestic', 'Только по России'], ['intl_direct', 'Из-за границы прямо до склада получателя по CMR, без перегрузки'], ['intl_split', 'Международная часть до границы / СВХ / порта, дальше отдельная доставка по России'], ['container_lastmile', 'Контейнер по ЖД или морю до станции/порта в России, дальше наш вывоз автотранспортом']] },
  hazard: { q: 'Груз опасный (ДОПОГ)?', opts: [['yes', 'Да, опасный'], ['no', 'Нет']] },
  transport: { q: 'Кто везёт груз по России?', opts: [['hired', 'Нанятый перевозчик'], ['own', 'Наш собственный транспорт (или арендованный без экипажа)'], ['pickup', 'Клиент забирает сам (самовывоз)']] },
  possession: { q: 'Принимает ли наша компания груз во владение и выдаёт экспедиторскую расписку?', opts: [['yes', 'Да, принимаем груз во владение'], ['no', 'Нет, только организуем перевозку'], ['unknown', 'Пока не знаю']] },
  exception: { q: 'Есть ли основание для бумажной накладной по Приказу № 262?', opts: [['none', 'Нет, обычная коммерческая перевозка'], ['foreign', 'Иностранный ГО/ГП без аккредитации в реестре'], ['personal', 'Личные нужды физлица'], ['samelegal', 'ГО и ГП — одно юрлицо без экспедитора'], ['other', 'Другое исключение (военные, драгметаллы, сбой, нет интернета, каботаж ЕАЭС)']] }
};

// ---------- извлечение: правила (работают без ИИ) ----------
const norm = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const numOf = s => { const m = String(s).replace(/ /g, ' ').match(/\d[\d\s]*(?:[.,]\d+)?/); return m ? Number(m[0].replace(/\s/g, '').replace(',', '.')) : null; };
function docType(name, text) {
  const t = (name + '\n' + text.slice(0, 4000)).toLowerCase();
  if (/транспортн\S* экспедиц|экспедиционн/.test(t) && /договор/.test(t)) return 'teo';
  if (/поручени\S* экспедитор/.test(t)) return 'epe';
  if (/договор\S*\s+(\S+\s+)?перевозк/.test(t)) return 'carriage';
  if (/заявк\S*.{0,40}перевозк|заказ[- ]заявк/.test(t)) return 'request';
  if (/паспорт\S* безопасност|safety data sheet|\bmsds\b|\bsds\b/.test(t)) return 'msds';
  if (/дислокац/.test(t)) return 'disloc';
  if (/смгс|smgs|накладн\S* (прямого )?международн\S* железнодорожн/.test(t)) return 'smgs';
  if (/коносамент|bill of lading|\bb\/l\b/.test(t)) return 'bl';
  if (/booking confirmation|подтвержден\S* брониров|букинг/.test(t)) return 'booking';
  if (/\bcmr\b|международн\S* товарно-транспортн/.test(t)) return 'cmr';
  if (/упаковочн|packing\s*list/.test(t)) return 'packing';
  if (/\binvoice\b|инвойс|счёт-фактур|commercial invoice/.test(t)) return 'invoice';
  if (/\bупд\b|универсальн\S* передаточн|торг-12|товарн\S* накладн/.test(t)) return 'upd';
  if (/спецификац|specification/.test(t)) return 'specification';
  if (/доверенност|мчд/.test(t)) return 'power';
  if (/водительск\S* удостоверени|свидетельств\S* о регистрации|стс|госномер/.test(t)) return 'driver';
  if (/\bакт\b/.test(t)) return 'act';
  return 'other';
}
function rx(text, re) { const m = text.match(re); return m ? norm(m[m.length - 1]) : null; }
function rulesExtract(type, text) {
  const f = {}, t = text.replace(/ /g, ' ');
  const set = (k, v) => { if (v != null && v !== '' && !f[k]) f[k] = { value: typeof v === 'number' ? v : norm(v).slice(0, 300) }; };
  const g = rx(t, /(?:масс\S*|вес)\s*брутто[^\d\n]{0,20}(\d[\d\s]*(?:[.,]\d+)?)/i) || rx(t, /gross\s*weight[^\d\n]{0,20}(\d[\d\s]*(?:[.,]\d+)?)/i); if (g) set('gross_kg', numOf(g));
  const n = rx(t, /нетто[^\d\n]{0,20}(\d[\d\s]*(?:[.,]\d+)?)/i) || rx(t, /net\s*weight[^\d\n]{0,20}(\d[\d\s]*(?:[.,]\d+)?)/i); if (n) set('net_kg', numOf(n));
  const v = rx(t, /(?:объ[её]м|volume|cbm)[^\d\n]{0,15}(\d+(?:[.,]\d+)?)\s*(?:м3|м³|cbm|m3)?/i); if (v) set('volume_m3', numOf(v));
  const p = rx(t, /(?:кол-?во\s*мест|количество\s*мест|мест[а]?)\s*[:—-]?\s*(\d+)/i) || rx(t, /(\d+)\s*(?:packages|ctns|cartons|pallets)\b/i); if (p) set('cargo_places', numOf(p));
  const pk = rx(t, /(?:упаковк\S*|вид упаковки|packing)\s*[:—-]\s*([^\n;,]{3,40})/i); if (pk) set('cargo_packaging', pk);
  const cargo = rx(t, /(?:наименование\s+груза|груз)\s*[:—-]\s*([^\n;]{3,120})/i); if (cargo) set('cargo_name', cargo);
  const plate = rx(t, /\b([АВЕКМНОРСТУХABEKMHOPCTYX]\s?\d{3}\s?[АВЕКМНОРСТУХABEKMHOPCTYX]{2}\s?\d{2,3})\b/); if (plate) set('vehicle_plate', plate.toUpperCase());
  const ld = rx(t, /(?:адрес\s+погрузки|место\s+погрузки|погрузк\S*\s*:)\s*[:—-]?\s*([^\n]{6,160})/i); if (ld) set('loading_address', ld);
  const ud = rx(t, /(?:адрес\s+выгрузки|место\s+выгрузки|адрес\s+доставки|выгрузк\S*\s*:)\s*[:—-]?\s*([^\n]{6,160})/i); if (ud) set('unloading_address', ud);
  const drv = rx(t, /водител\S*\s*[:—-]\s*([А-ЯЁ][а-яё]+\s+[А-ЯЁ][а-яё]+(?:\s+[А-ЯЁ][а-яё]+)?)/); if (drv) set('driver_name', drv);
  const ph = rx(t, /(?:тел\S*\s*водител\S*|водител\S*[^\n]{0,60}?тел\S*)\s*[:—-]?\s*(\+?[78][\d\s()-]{9,16})/i); if (ph) set('driver_phone', ph);
  const cmr = type === 'cmr' ? rx(t, /(?:cmr|№)\s*[:№]?\s*([A-ZА-Я0-9-]{4,20})/i) : null; if (cmr) set('cmr_number', cmr);
  const numFull = (t.match(/договор\S*[^\n№]{0,60}№\s*([^\s,]{1,30})(?:[^\n]{0,30}?от\s*(\d{1,2}[./]\d{1,2}[./]\d{2,4}|\d{1,2}\s+[а-я]+\s+\d{4}\s*г?))?/i) || []);
  if (numFull[1]) { const val = '№ ' + numFull[1] + (numFull[2] ? ' от ' + norm(numFull[2]) : ''); if (type === 'teo') set('teo_contract', val); if (type === 'carriage' || type === 'request') set('carrier_contract', val); }
  // организации с ИНН: «ООО «Х», ИНН 77…, именуемое Экспедитор/Клиент/Перевозчик…»
  const flat = t.replace(/\s*\n\s*/g, ' ');
  const orgs = [...flat.matchAll(/((?:ООО|АО|ПАО|ЗАО|ИП|Общество с ограниченной ответственностью)\s*[«"“]?[^»"”\n,]{2,60}[»"”]?)[^\n]{0,80}?ИНН\s*(\d{10,12})(?:[^\n]{0,140}?именуем\S*\s+(?:в\s+дальнейшем\s+)?[«"]?([А-ЯЁа-яё]+))?/g)];
  const roleOf = w => { w = String(w || '').toLowerCase(); return /экспедит/.test(w) ? 'forwarder' : /клиент|заказчик|принципал/.test(w) ? 'client' : /перевозч/.test(w) ? 'carrier' : /грузоотправ|отправит/.test(w) ? 'shipper' : /грузополуч|получател/.test(w) ? 'consignee' : null; };
  for (const o of orgs) { const r = roleOf(o[3]); if (r) { set(r + '_name', o[1]); set(r + '_inn', o[2]); } }
  for (const [label, key] of [[/грузоотправител\S*\s*[:—-]\s*([^\n]{3,120})/i, 'shipper_name'], [/грузополучател\S*\s*[:—-]\s*([^\n]{3,120})/i, 'consignee_name'], [/перевозчик\S*\s*[:—-]\s*([^\n]{3,120})/i, 'carrier_name'], [/(?:shipper|consignor)\s*[:—-]\s*([^\n]{3,120})/i, 'shipper_name'], [/consignee\s*[:—-]\s*([^\n]{3,120})/i, 'consignee_name']]) { const m = rx(t, label); if (m) set(key, m.replace(/,?\s*ИНН.*$/i, '')); }
  for (const k of ['shipper', 'consignee', 'carrier']) { const m = t.match(new RegExp((k === 'shipper' ? 'грузоотправител' : k === 'consignee' ? 'грузополучател' : 'перевозчик') + '[^\\n]{0,120}?ИНН\\s*(\\d{10,12})', 'i')); if (m) set(k + '_inn', m[1]); }
  return f;
}

// ---------- извлечение: нейросеть (если подключена) ----------
async function aiExtract(ai, name, text, mediaPart) {
  if (!ai || !ai.enabled()) return null;
  const keys = Object.keys(FACTS).map(k => k + ' — ' + FACTS[k]).join('\n');
  const sys = 'Ты извлекаешь сведения из транспортных и торговых документов для логиста. Верни ТОЛЬКО JSON без пояснений:\n'
    + '{"doc_type":"' + Object.keys(DOC_TYPES).join('|') + '","summary":"одна строка — что это за документ","facts":{"<ключ>":{"value":"…","page":номер или null,"quote":"короткая цитата из документа"}}}\n'
    + 'Ключи (бери только то, что прямо написано в документе; не угадывай и не дополняй):\n' + keys
    + '\nРоли сторон бери из текста договора («именуемое Экспедитор/Клиент/Перевозчик», графы «Грузоотправитель», «Грузополучатель»). Оплата или переписка роль не определяют. Числа — числами, без единиц.';
  const content = [{ type: 'input_text', text: 'Файл «' + name + '»' + (text ? ':\n' + text.slice(0, 24000) : '') }].concat(mediaPart || []);
  try {
    const out = String(await ai.run([{ role: 'system', content: sys }, { role: 'user', content }], { maxTokens: 2000, timeoutMs: 60000 }));
    const j = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
    const facts = {};
    for (const [k, v] of Object.entries(j.facts || {})) if (FACTS[k] && v && v.value != null && String(v.value).trim()) facts[k] = { value: typeof v.value === 'number' ? v.value : norm(v.value).slice(0, 300), page: Number(v.page) || null, quote: norm(v.quote).slice(0, 160) };
    return { type: DOC_TYPES[j.doc_type] ? j.doc_type : null, summary: norm(j.summary).slice(0, 200), facts };
  } catch (e) { return null; }
}

// ---------- юридическая логика: решения с основанием и уверенностью ----------
const has = (c, k) => !!(c.facts[k] && String(c.facts[k].value).trim());
const val = (c, k) => c.facts[k] ? c.facts[k].value : '';
const ans = (c, k) => c.answers[k] || '';
const hasDoc = (c, t) => c.files.some(f => f.type === t);
function contractOf(c) { return ans(c, 'contract') || (hasDoc(c, 'teo') || hasDoc(c, 'epe') ? 'teo' : ''); }
function decide(c) {
  const D = [], add = (key, title, value, basis, confidence, review) => D.push({ key, title, value, basis, confidence, review: !!review });
  const contract = contractOf(c), scheme = ans(c, 'scheme'), transport = ans(c, 'transport'), poss = ans(c, 'possession'), exc = ans(c, 'exception');
  const mode = c.mode;
  // ЭТрН
  const lastmile = scheme === 'container_lastmile';
  if ((mode === 'rail' || mode === 'air') && !lastmile && scheme !== 'intl_split') add('etrn', 'Нужна ли ЭТрН', 'Нет — для ' + (mode === 'rail' ? 'ЖД' : 'авиа') + ' свои электронные накладные', 'ЭТрН — документ автомобильной перевозки; ЖД и авиа переходят на свои форматы ФНС (руководство по ЭПД, разд. 6)', 'высокая');
  else if (!scheme || !transport) add('etrn', 'Нужна ли ЭТрН', 'Требуется проверка', 'Сначала ответьте, как устроена перевозка и кто везёт груз по России', 'низкая', true);
  else if (scheme === 'intl_direct') add('etrn', 'Нужна ли ЭТрН', 'Нет — сквозная международная перевозка по CMR', 'Если груз идёт из-за границы до склада получателя по единой CMR без перегрузки, ЭТрН не оформляется (руководство по ЭПД, разд. 6)', 'высокая');
  else if (transport === 'own' || transport === 'pickup') add('etrn', 'Нужна ли ЭТрН', 'Нет — ' + (transport === 'own' ? 'своим транспортом' : 'самовывоз') + ', договора перевозки нет', 'Своим или арендованным без экипажа транспортом и при самовывозе — путевой лист и товарные документы (руководство по ЭПД, разд. 6; разд. 3.2)', 'высокая');
  else if (exc && exc !== 'none') add('etrn', 'Нужна ли ЭТрН', 'Возможна бумажная ТН — Требуется проверка', 'Закрытый перечень 8 исключений — Приказ Минтранса № 262. Подтвердите основание документами' + (exc === 'samelegal' && contract === 'teo' ? '; при работе через экспедитора ГО становится экспедитор, и это исключение не действует' : ''), 'средняя', true);
  else if (lastmile) add('etrn', 'Нужна ли ЭТрН', 'Да — на вывоз контейнера автотранспортом по России', 'ЖД или морская часть оформляется своими документами (СМГС, коносамент). Вывоз со станции или из порта — отдельная автоперевозка нанятым перевозчиком: на неё самостоятельная ЭТрН (руководство по ЭПД, разд. 6)', 'высокая');
  else if (mode === 'auto' || mode === 'multimodal' || mode === 'sea' || mode === 'rail' || mode === 'air' || !mode) add('etrn', 'Нужна ли ЭТрН', scheme === 'intl_split' ? 'Да — на внутреннее плечо по России' : 'Да', scheme === 'intl_split' ? 'Международная часть закончилась на границе/СВХ/в порту, дальше отдельный договор на доставку по РФ — на это плечо самостоятельная ЭТрН (руководство по ЭПД, разд. 6)' : 'Коммерческая автоперевозка по РФ нанятым перевозчиком: ЭТрН обязательна с 01.09.2026 (140-ФЗ), кроме исключений Приказа № 262', exc ? 'высокая' : 'средняя', !exc);
  // CMR
  if (scheme === 'intl_direct' || scheme === 'intl_split') add('cmr', 'Нужна ли CMR', 'Да — на международное автоплечо', 'Международная автоперевозка оформляется CMR; ЭТрН её не заменяет', mode === 'auto' || mode === 'multimodal' ? 'высокая' : 'средняя', mode !== 'auto' && mode !== 'multimodal');
  else if (scheme === 'domestic' || lastmile) add('cmr', 'Нужна ли CMR', lastmile ? 'Нет — автоплечо только по России' : 'Нет — перевозка только по России', 'CMR применяется к международным автоперевозкам', 'высокая');
  // опасный груз
  const hz = ans(c, 'hazard');
  if (hz === 'yes') add('adr', 'Опасный груз (ДОПОГ)', 'Да — особые требования к машине, водителю и документам', 'Перевозка опасного груза автотранспортом — по правилам ДОПОГ: у водителя свидетельство ДОПОГ, на машине таблички оранжевого цвета, письменные инструкции в кабине, в ЭТрН — номер ООН, наименование, класс и группа упаковки. Данные о классе опасности клиент обязан передать (руководство по ЭПД, разд. 3.1)', 'высокая');
  // экспедиторские
  if (contract === 'teo') {
    add('epe', 'Поручение экспедитору (ЭПЭ)', 'Да — подписывает клиент до подачи ТС', 'По договору ТЭО экспедиторские документы обязательны, в том числе для международных перевозок с участием резидентов РФ; ЭП клиента передавать экспедитору нельзя (руководство по ЭПД, разд. 2, 3.1)', 'высокая');
    if (poss === 'yes') add('eer', 'Экспедиторская расписка (ЭЭР)', 'Да — выпускаем при приёме груза во владение', 'ЭЭР подтверждает принятие груза во владение экспедитором (разд. 3.2)', 'высокая');
    else if (poss === 'no') add('eer', 'Экспедиторская расписка (ЭЭР)', 'Нет — груз во владение не принимаем', 'ЭЭР не создаётся автоматически при любом договоре ТЭО — только при фактическом приёме груза во владение', 'высокая');
    else add('eer', 'Экспедиторская расписка (ЭЭР)', 'Требуется проверка', 'Зависит от того, принимаем ли мы груз во владение', 'низкая', true);
  } else if (contract === 'agency') add('epe', 'Экспедиторские документы', 'Требуется проверка', 'При агентской схеме без приёма груза во владение компания не сторона перевозочных документов; если фактически организует перевозку от своего имени — это может быть экспедиция', 'низкая', true);
  // роли
  const etrnYes = /^Да/.test((D.find(x => x.key === 'etrn') || {}).value || '');
  if (contract === 'teo' && poss === 'yes') add('shipper', 'Грузоотправитель в ЭТрН', (val(c, 'forwarder_name') || 'Наша компания (экспедитор)'), 'Экспедитор, принявший груз во владение (ЭЭР) и заключивший договор с перевозчиком, указывается грузоотправителем и подписывает Т1 (разд. 3.2; инструкция ЭТрН)', 'высокая');
  else if (contract === 'teo' && poss === 'no') add('shipper', 'Грузоотправитель в ЭТрН', val(c, 'shipper_name') || 'Требуется проверка', 'Без приёма груза во владение экспедитор не указывается грузоотправителем — им будет сторона, заключившая договор/заявку с перевозчиком; экспедитор может быть наблюдателем', has(c, 'shipper_name') ? 'средняя' : 'низкая', true);
  else if (contract) add('shipper', 'Грузоотправитель в ЭТрН', val(c, 'shipper_name') || 'Требуется проверка', 'Грузоотправитель — сторона договора перевозки или заказ-заявки с перевозчиком; оплата роль не определяет', has(c, 'shipper_name') ? 'средняя' : 'низкая', !has(c, 'shipper_name'));
  if (etrnYes) {
    add('carrier', 'Перевозчик', val(c, 'carrier_name') || 'Требуется проверка', 'Перевозчик — организация, которая фактически везёт груз своим или арендованным без экипажа транспортом; аренда с экипажем сама по себе перевозчиком не делает', has(c, 'carrier_name') ? 'средняя' : 'низкая', !has(c, 'carrier_name'));
    add('consignee', 'Грузополучатель (Т3)', val(c, 'consignee_name') || 'Требуется проверка', 'Берётся из транспортных документов; экспедитор не может быть грузополучателем вместо реального клиента (разд. 3.4)', has(c, 'consignee_name') ? 'средняя' : 'низкая', !has(c, 'consignee_name'));
    if (transport === 'hired') add('ezz', 'Электронный заказ-заявка (ЭЗЗ)', 'Да — до выпуска ЭТрН, отдельно на каждую перевозку с каждым перевозчиком', 'ЭЗЗ: Т1 — заказчик/экспедитор, Т2 — перевозчик с данными водителя и ТС, строго до начала рейса; заказчик не заполняет Т2 за перевозчика (разд. 2, 3.3)', 'высокая');
  }
  return D;
}

// ---------- план шагов: индивидуально под перевозку ----------
function plan(c, D) {
  const d = k => D.find(x => x.key === k) || {};
  const etrnYes = /^Да/.test(d('etrn').value || ''), contract = contractOf(c), S = [];
  const add = (id, o) => S.push(Object.assign({ id, critical: true, need: [], answers: [], docs: [], where: [] }, o));
  const lm = ans(c, 'scheme') === 'container_lastmile', hz = ans(c, 'hazard') === 'yes';
  add('docs', { title: 'Загрузить документы по перевозке', why: 'Всё дальнейшее — роли, комплект документов, данные для ЭТрН — берётся из договоров и товарных документов. Чем больше загрузите сразу, тем меньше полей придётся заполнять руками.', docs: lm ? ['Договор с клиентом и его заявка', 'Подтверждение бронирования', 'ЖД-накладная СМГС или коносамент', 'Дислокация контейнера', 'Заявка с перевозчиком на вывоз'].concat(hz ? ['Паспорт безопасности (MSDS)'] : []) : ['Договор с клиентом (ТЭО или перевозки)', 'Заявка или договор с перевозчиком', 'Инвойс и упаковочный лист', 'CMR (если международная часть)', 'Данные водителя и ТС'], where: lm ? ['Почта и мессенджеры с клиентом', 'Агент: бронирование, СМГС, дислокация', 'Клиент или поставщик: MSDS'] : ['Почта и мессенджеры с клиентом', 'Папка сделки в CRM', 'Агент или поставщик'], check: c => c.files.length ? '' : 'Нет ни одного файла' });
  add('contract', { title: 'Определить договор с клиентом', why: 'Тип договора решает, нужны ли экспедиторские документы (ЭПЭ, ЭЭР) и кто будет грузоотправителем. Ошибка здесь тянет за собой неверные роли во всех титулах.', need: ['client_name', 'teo_contract'], answers: ['contract'], docs: ['Договор с клиентом'], where: ['Подписанный договор с клиентом', 'Карточка клиента в CRM'], check: c => contractOf(c) ? '' : 'Не определён тип договора' });
  add('scheme', { title: 'Определить схему перевозки', why: 'От схемы зависит набор документов: сквозная CMR, CMR плюс отдельная ЭТрН на внутреннее плечо или только ЭТрН. Своим транспортом и при самовывозе ЭТрН не нужна вовсе.', answers: ['scheme', 'transport', 'hazard', 'exception'], where: ['Заявка клиента и маршрут', 'Подтверждение агента: где заканчивается международная часть', 'Договорённость о доставке по РФ'] });
  if (contract === 'teo') add('possession', { title: 'Принимаем ли груз во владение', why: 'Только приняв груз во владение и выпустив экспедиторскую расписку (ЭЭР), экспедитор становится грузоотправителем в ЭТрН. Без этого ЭЭР не выпускается, а грузоотправитель — другая сторона.', answers: ['possession'], where: ['Условия договора ТЭО', 'Фактический процесс: кто принимает груз на складе/при погрузке'] });
  add('roles', { title: 'Проверить роли участников', why: 'В ЭТрН каждая роль подписывает свой титул: Т1 — грузоотправитель, Т2 — перевозчик при приёме, Т3 — грузополучатель, Т4 — перевозчик после выдачи. Роль определяется договором и фактическими действиями, а не оплатой или перепиской.', need: ['shipper_name', 'consignee_name'], docs: ['Договор перевозки или заявка', 'Инвойс / CMR (грузоотправитель и получатель)'], where: ['Графы «Грузоотправитель» и «Грузополучатель» в документах', 'Договорная цепочка: клиент → мы → перевозчик'], check: c => decide(c).some(x => ['shipper', 'consignee'].includes(x.key) && x.review) ? 'Есть роли с пометкой «Требуется проверка»' : '' });
  if (etrnYes && ans(c, 'transport') === 'hired') add('carrier', { title: 'Получить данные перевозчика', why: 'Для ЭЗЗ и ЭТрН нужен договорной перевозчик — компания, которая непосредственно везёт груз, — и его реквизиты. Не путайте с диспетчером или посредником: они стороной перевозочных документов не являются.', need: ['carrier_name', 'carrier_inn', 'carrier_contract'], docs: ['Договор с транспортной компанией', 'Заявка на перевозку', 'Подтверждение от агента или логиста'], where: ['Договор с транспортной компанией', 'Заявка на перевозку', 'Подтверждение от твоего логиста или агента'] });
  if (lm) add('arrival', { title: 'Прибытие контейнера и вывоз', critical: false, why: 'Агент присылает дислокацию. Когда контейнер на подходе, клиента предупреждают о сроках, чтобы он успел растаможить, а перевозчика — чтобы подал машину' + (hz ? ' с допуском ДОПОГ' : '') + '. Если опоздать, контейнер простаивает на станции, а хранение и сверхнормативное пользование платит клиент.', need: ['container_no', 'arrival_point', 'eta'], docs: ['Дислокация', 'СМГС или коносамент'], where: ['Агент: дислокация и станция прибытия', 'Номер контейнера — в бронировании и СМГС'], template: c => 'Добрый день!\n\nКонтейнер ' + (val(c, 'container_no') || '№ …') + ' подходит на ' + (val(c, 'arrival_point') || 'станцию …') + ' ориентировочно ' + (val(c, 'eta') || '…') + '. Просим запланировать таможенное оформление, чтобы контейнер не простаивал.\n' + (hz ? '\nГруз опасный' + (val(c, 'un_number') ? ' (UN ' + val(c, 'un_number') + (val(c, 'hazard_class') ? ', класс ' + val(c, 'hazard_class') : '') + ')' : '') + ': на вывоз подадим машину с допуском ДОПОГ. Подтвердите, пожалуйста, что склад готов принять опасный груз.\n' : '') + '\nДля электронной транспортной накладной (ЭТрН) нужны: адрес выгрузки, контакт на складе и подтверждение, что получатель подключён к ЭПД и сможет подписать титул 3.\n\nСпасибо!' });
  if (hz) add('hazard', { title: 'Сведения об опасном грузе', why: 'Без номера ООН, класса и группы упаковки опасный груз не примут к перевозке, а перевозчик не подберёт машину и водителя с допуском ДОПОГ. Эти сведения переносятся в ЭТрН.', need: ['un_number', 'hazard_class'], docs: ['Паспорт безопасности (MSDS)', 'ЖД-накладная СМГС — там указан класс'], where: ['MSDS от поставщика через клиента', 'СМГС от агента', 'Раздел 14 MSDS: номер ООН, класс, группа упаковки'] });
  add('cargo', { title: 'Проверить сведения о грузе', why: 'Сведения о грузе из поручения переносятся в ЭТрН, исправить подписанное нельзя. Клиент обязан дать точные данные (ст. 5 ФЗ № 87-ФЗ), а на погрузке водитель сверяет их с фактом.', need: ['cargo_name', 'cargo_places', 'cargo_packaging', 'gross_kg'], docs: lm ? ['Заявка клиента', 'ЖД-накладная СМГС или коносамент'] : ['Упаковочный лист', 'Инвойс', 'Спецификация'], where: lm ? ['СМГС или коносамент: наименование, места, брутто', 'Заявка клиента при бронировании', 'Клиент — если чего-то нет'] : ['Упаковочный лист: места, брутто, нетто, объём', 'Инвойс: наименование', 'Поставщик — если чего-то нет в документах'] });
  add('route', { title: 'Адреса и даты погрузки и выгрузки', why: 'Точные адреса и даты обязательны для ЭЗЗ и ЭТрН. Если адресов выгрузки несколько, на каждый оформляется отдельный комплект ЭПД.', need: ['loading_address', 'unloading_address', 'loading_date'], docs: ['Заявка на перевозку'], where: lm ? ['Станция или порт прибытия — адрес погрузки', 'Склад клиента — адрес выгрузки и часы приёмки', 'Дата — после выпуска таможней'] : ['Заявка клиента', 'Склад или СВХ, откуда забираем', 'Получатель: адрес склада и часы приёмки'] });
  if (etrnYes) add('vehicle', { title: 'Транспорт и водитель', why: 'Эти данные вносит перевозчик в ЭЗЗ Т2 до начала рейса — заказчик не может заполнить их за него. Нам нужно их получить и сверить, иначе ЭТрН не сформировать.', need: ['vehicle_plate', 'vehicle_model', 'driver_name', 'driver_phone', 'driver_license'], docs: ['ЭЗЗ Т2 от перевозчика', 'Данные водителя и ТС от перевозчика'], where: ['Перевозчик (ЭЗЗ Т2)', 'Диспетчер перевозчика'] });
  if (contract === 'teo') add('fwd', { title: 'Экспедиторские документы', why: 'По договору ТЭО клиент лично подписывает ЭПЭ до подачи ТС, а мы выпускаем ЭЭР при приёме груза во владение. Закрытые ЭПЭ и ЭЭР нужны клиенту для учёта расходов.', critical: false, docs: ['ЭПЭ (файл клиента и наш)', 'ЭЭР — если принимаем во владение'], where: ['Контур.Логистика — готовим черновик ЭПЭ', 'Клиент в СБИС получает черновик через роуминг и подписывает своей подписью'] });
  if (d('ezz').value) add('ezz', { title: 'Электронный заказ-заявка (ЭЗЗ)', why: 'ЭЗЗ оформляется на каждую перевозку с каждым перевозчиком до выпуска ЭТрН: Т1 — от нас, Т2 — перевозчик с водителем и ТС. При смене водителя или машины до рейса выпускается новая ЭЗЗ.', critical: false, where: ['Контур.Логистика — Т1 от нас', 'Перевозчик в другом сервисе (например, СБИС) получит ЭЗЗ через роуминг и заполнит Т2 у себя'] });
  if (etrnYes) add('etrn', { title: 'ЭТрН: порядок титулов', why: 'Т1 подписывает грузоотправитель, Т2 — перевозчик на погрузке (водитель ПЭП, затем перевозчик УКЭП), Т3 — грузополучатель при приёмке, Т4 — перевозчик после выдачи. Первые четыре — строго по порядку. Не подписывайте Т2 до фактической погрузки и проверки груза.', critical: false, where: ['Кабинет оператора ЭПД'] });
  if (d('cmr').value && /^Да/.test(d('cmr').value)) add('cmr', { title: 'CMR на международное плечо', why: 'CMR — накладная международной автоперевозки. При сквозной перевозке до склада получателя она основной перевозочный документ, ЭТрН не оформляется.', critical: false, need: ['cmr_number'], docs: ['CMR'], where: ['Агент или перевозчик международного плеча'] });
  if (etrnYes) add('receiver', { title: 'Готовность грузополучателя подписать Т3', why: 'Главная проблема первых месяцев — получатель не подписывает Т3, ЭТрН зависает «в пути», а водитель и машина блокируются для новых рейсов. Заранее проверьте, что получатель подключён к ЭПД.', critical: false, where: ['Клиент: ответственный на складе приёмки', 'Если получатель в СБИС — ЭТрН дойдёт через роуминг Контур ↔ Тензор: выбирайте его ящик с оператором «Тензор» по ИНН и КПП', 'Перед первой перевозкой отправьте тестовый документ и убедитесь, что получатель его видит'] });
  add('final', { title: 'Итоговая проверка комплекта', why: 'Сверяем, какие документы нужны, какие получены и проверены, каких сведений не хватает и какие вопросы остались для юриста.', check: c => { const open = S.filter(s => s.id !== 'final' && s.critical && !['done', 'skipped'].includes((c.steps[s.id] || {}).status)); return open.length ? 'Не закрыты обязательные шаги: ' + open.map(s => s.title).join(', ') : ''; } });
  return S;
}

// ---------- состояние шагов ----------
function missingFor(c, s) {
  const m = [];
  for (const k of s.need) if (!has(c, k)) m.push({ kind: 'fact', key: k, label: FACTS[k] });
  for (const q of s.answers) if (!ans(c, q) || (q === 'possession' && ans(c, q) === 'unknown')) m.push({ kind: 'answer', key: q, label: QUESTIONS[q].q });
  if (s.check) { const w = s.check(c); if (w) m.push({ kind: 'check', label: w }); }
  return m;
}
function view(c) {
  const D = decide(c), S = plan(c, D);
  let currentFound = false, blocked = false;
  const steps = S.map(s => {
    const st = c.steps[s.id] || {}, missing = missingFor(c, s);
    let status = st.status || 'todo';
    if (status === 'done' && missing.length && s.critical) status = 'fix';
    const found = s.need.filter(k => has(c, k)).map(k => ({ key: k, label: FACTS[k], value: c.facts[k].value, source: c.facts[k].source, status: c.facts[k].status }));
    const out = { id: s.id, title: s.title, template: s.template ? s.template(c) : '', why: s.why, critical: s.critical, docs: s.docs, where: s.where, need: s.need.map(k => ({ key: k, label: FACTS[k] })), answers: s.answers.map(q => ({ key: q, q: QUESTIONS[q].q, opts: QUESTIONS[q].opts, value: ans(c, q) })), found, missing, status, reason: st.reason || '', doneAt: st.at || '', by: st.by || '', locked: blocked };
    if (!['done', 'skipped'].includes(status) && !currentFound) { currentFound = true; out.current = true; }
    if (s.critical && !['done', 'skipped'].includes(status)) blocked = true;
    return out;
  });
  const cur = steps.find(s => s.current) || null;
  return { case: pub(c), decisions: D, steps, current: cur ? cur.id : null, intro: introFor(c, D, cur), final: finalReport(c, D, steps), progress: { done: steps.filter(s => ['done', 'skipped'].includes(s.status)).length, total: steps.length } };
}
// «Почему сейчас» — что уже есть и что мы из этого поняли
function introFor(c, D, cur) {
  const got = c.files.map(f => DOC_TYPES[f.type] || 'документ').filter((v, i, a) => a.indexOf(v) === i);
  const known = [];
  const fw = val(c, 'forwarder_name'), cl = val(c, 'client_name'), cargo = val(c, 'cargo_name'), g = val(c, 'gross_kg');
  if (contractOf(c)) known.push('договор с клиентом — ' + ({ teo: 'транспортной экспедиции', carriage: 'перевозки', agency: 'агентский', none: 'нет (своя перевозка)' })[contractOf(c)]);
  if (fw) known.push('экспедитор — ' + fw); if (cl) known.push('клиент — ' + cl);
  if (cargo || g) known.push('груз — ' + [cargo, g ? g + ' кг брутто' : ''].filter(Boolean).join(', '));
  const e = D.find(x => x.key === 'etrn'); if (e && !e.review) known.push('ЭТрН: ' + e.value.charAt(0).toLowerCase() + e.value.slice(1));
  return { got, known, next: cur ? cur.title : '' };
}
function finalReport(c, D, steps) {
  const need = [];
  for (const x of D) if (/^Да/.test(x.value)) need.push(x.title.replace(/^Нужна ли /, '') + (x.title.startsWith('Нужна') ? '' : ''));
  const req = [];
  if (D.some(x => x.key === 'etrn' && /^Да/.test(x.value))) req.push('ЭТрН (титулы 1–4)');
  if (D.some(x => x.key === 'ezz' && /^Да/.test(x.value))) req.push('ЭЗЗ с перевозчиком');
  if (D.some(x => x.key === 'cmr' && /^Да/.test(x.value))) req.push('CMR');
  if (D.some(x => x.key === 'epe' && /^Да/.test(x.value))) req.push('Поручение экспедитору (ЭПЭ)');
  if (D.some(x => x.key === 'eer' && /^Да/.test(x.value))) req.push('Экспедиторская расписка (ЭЭР)');
  req.push('Договор с клиентом'); if (D.some(x => x.key === 'carrier')) req.push('Договор или заявка с перевозчиком');
  const received = c.files.map(f => ({ name: f.name, type: DOC_TYPES[f.type] || 'Документ', checked: !!f.checked }));
  const confirmed = Object.entries(c.facts).filter(([, v]) => v.status === 'confirmed' || v.status === 'edited').map(([k, v]) => ({ label: FACTS[k], value: v.value }));
  const missing = []; for (const s of steps) for (const m of s.missing) if (m.kind === 'fact' && !missing.some(x => x.key === m.key)) missing.push(m);
  return { required: req, received, confirmed, missing, legal: D.filter(x => x.review).map(x => ({ title: x.title, basis: x.basis })), open: steps.filter(s => !['done', 'skipped'].includes(s.status)).map(s => s.title), conflicts: Object.entries(c.facts).filter(([, v]) => v.conflicts && v.conflicts.length).map(([k, v]) => ({ label: FACTS[k], value: v.value, others: v.conflicts })) };
}
const pub = c => ({ id: c.id, number: c.number, title: c.title, from: c.from, to: c.to, mode: c.mode, org: c.org, dealId: c.dealId || '', status: c.status, createdAt: c.createdAt, updatedAt: c.updatedAt, by: c.by,
  files: c.files.map(f => ({ id: f.id, name: f.name, size: f.size, type: f.type, typeLabel: DOC_TYPES[f.type] || 'Документ', summary: f.summary || '', at: f.at, checked: !!f.checked, chars: f.chars || 0, via: f.via })),
  facts: Object.fromEntries(Object.entries(c.facts).map(([k, v]) => [k, Object.assign({ label: FACTS[k] }, v)])), answers: c.answers, history: c.history.slice(-80), chat: (c.chat || []).slice(-40) });

// из руководства берём только подходящие разделы — чтобы бесплатные нейросети не упирались в лимит
function guidePart(query, budget) {
  budget = budget || 7000; if (!GUIDE) return '';
  const parts = GUIDE.split(/\n(?=\d+(?:\.\d+)?\.\s|•\s)/).map(x => x.trim()).filter(Boolean);
  const W = s => String(s).toLowerCase().replace(/ё/g, 'е').match(/[a-zа-я0-9]{4,}/g) || [];
  const q = new Set(W(query).map(w => w.slice(0, 6)));
  const scored = parts.map((p, i) => [W(p).reduce((n, w) => n + (q.has(w.slice(0, 6)) ? 1 : 0), 0) / Math.sqrt(p.length / 200 + 1), i, p]).sort((a, b) => b[0] - a[0]);
  let used = 0; const pick = [];
  for (const [, i, p] of scored) { if (used + p.length > budget) continue; pick.push([i, p]); used += p.length; }
  return pick.sort((a, b) => a[0] - b[0]).map(x => x[1]).join('\n');
}

// ---------- сервер ----------
function setup(app, o) {
  const { store, admin, upload, ai } = o;
  const who = req => (req.who && req.who.name) || 'Администратор';
  const now = () => new Date().toISOString();
  const id = n => crypto.randomBytes(n || 5).toString('hex');
  const db = () => { const d = store.load(); d.etrnCases = Array.isArray(d.etrnCases) ? d.etrnCases : []; return d; };
  const find = (d, cid) => d.etrnCases.find(x => x.id === cid && !x.deletedAt);
  const log = (c, by, text) => { c.history.push({ at: now(), by, text }); c.updatedAt = now(); };
  const say = (c, text) => { c.chat = c.chat || []; c.chat.push({ at: now(), from: 'bot', text }); };
  const MODES = ['auto', 'rail', 'sea', 'air', 'multimodal', ''];

  app.get('/api/etrn/cases', admin, (req, res) => {
    const l = db().etrnCases.filter(x => !x.deletedAt).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    res.json({ ok: true, items: l.map(c => { const v = view(c); return Object.assign(pub(c), { progress: v.progress, next: v.current ? (v.steps.find(s => s.id === v.current) || {}).title : '' }); }) });
  });
  app.post('/api/etrn/cases', admin, (req, res) => {
    const b = req.body || {}, d = db(), t = new Date(), seq = d.etrnCases.length + 1;
    const c = { id: id(), number: 'ЭТ-' + String(t.getDate()).padStart(2, '0') + String(t.getMonth() + 1).padStart(2, '0') + String(t.getFullYear()).slice(2) + '-' + seq, title: norm(b.title).slice(0, 140) || 'Перевозка ' + seq,
      from: norm(b.from).slice(0, 140), to: norm(b.to).slice(0, 140), mode: MODES.includes(b.mode) ? b.mode : '', org: norm(b.org).slice(0, 140), dealId: norm(b.dealId).slice(0, 40),
      status: 'active', files: [], facts: {}, answers: {}, steps: {}, history: [], chat: [], createdAt: now(), updatedAt: now(), by: who(req) };
    if (b.contract && QUESTIONS.contract.opts.some(x => x[0] === b.contract)) c.answers.contract = b.contract;
    if (c.org) c.facts.forwarder_name = { value: c.org, source: { file: 'введено вручную' }, status: 'confirmed' };
    log(c, who(req), 'Создана перевозка');
    say(c, 'Начнём. Загрузите всё, что есть по этой перевозке: договор с клиентом, заявку или договор с перевозчиком, инвойс, упаковочный лист, CMR. Я прочитаю документы, достану сведения и скажу, что делать дальше.');
    d.etrnCases.push(c); store.save(d); res.json(Object.assign({ ok: true }, view(c)));
  });
  app.get('/api/etrn/cases/:id', admin, (req, res) => { const c = find(db(), req.params.id); if (!c) return res.status(404).json({ ok: false, error: 'Не найдено' }); res.json(Object.assign({ ok: true }, view(c))); });
  app.patch('/api/etrn/cases/:id', admin, (req, res) => {
    const d = db(), c = find(d, req.params.id); if (!c) return res.status(404).json({ ok: false, error: 'Не найдено' });
    const b = req.body || {};
    for (const k of ['title', 'from', 'to', 'org']) if (b[k] != null) c[k] = norm(b[k]).slice(0, 140);
    if (b.mode != null && MODES.includes(b.mode)) c.mode = b.mode;
    if (b.status === 'done' || b.status === 'active') { c.status = b.status; log(c, who(req), b.status === 'done' ? 'Оформление завершено' : 'Оформление снова открыто'); }
    if (b.delete) { c.deletedAt = now(); }
    c.updatedAt = now(); store.save(d); res.json(Object.assign({ ok: true }, view(c)));
  });

  // файл: сохраняем, читаем, извлекаем сведения, сверяем с тем, что уже знаем
  if (upload) app.post('/api/etrn/cases/:id/files', admin, upload.single('file'), async (req, res) => {
    const f = req.file; if (!f) return res.status(400).json({ ok: false, error: 'Выберите файл' });
    const name = Buffer.from(f.originalname || 'файл', 'latin1').toString('utf8').slice(0, 160), kind = docparse.kindOf(name, f.mimetype);
    let text = '';
    try { if (kind === 'pdf') text = pdfText(f.buffer); else if (kind === 'xlsx') text = docparse.xlsxText(f.buffer); else if (kind === 'docx') text = docparse.docxText(f.buffer); else if (kind === 'text') text = f.buffer.toString('utf8'); } catch {}
    text = String(text || '').slice(0, 60000);
    const media = !text.replace(/\s/g, '') ? (kind === 'image' ? [{ type: 'input_image', image_url: 'data:' + (f.mimetype || 'image/jpeg') + ';base64,' + f.buffer.toString('base64') }] : kind === 'pdf' ? [{ type: 'input_file', filename: name, file_data: 'data:application/pdf;base64,' + f.buffer.toString('base64') }] : null) : null;
    const viaAi = await aiExtract(ai, name, text, media);
    const ruleType = docType(name, text), rules = text ? rulesExtract(viaAi && viaAi.type || ruleType, text) : {};
    const d = db(), c = find(d, req.params.id); if (!c) return res.status(404).json({ ok: false, error: 'Не найдено' });
    const fid = id(6);
    try { await store.putDoc('etrn-' + c.id, fid, f.buffer, f.mimetype); } catch { return res.status(502).json({ ok: false, error: 'Файл не сохранился — попробуйте ещё раз' }); }
    const type = (viaAi && viaAi.type && viaAi.type !== 'other') ? viaAi.type : ruleType;
    const file = { id: fid, name, size: f.buffer.length, mime: f.mimetype || '', type, summary: viaAi ? viaAi.summary : '', at: now(), chars: text.length, via: viaAi ? 'ai' : (text ? 'rules' : 'none') };
    c.files.push(file);
    // слияние: ИИ главнее правил; подтверждённое логистом не трогаем, а расхождение показываем
    const found = Object.assign({}, rules, viaAi ? viaAi.facts : {}), changes = [], added = [];
    for (const [k, v] of Object.entries(found)) {
      const src = { file: name, fileId: fid, page: v.page || null, quote: v.quote || '' };
      const cur = c.facts[k];
      if (!cur) { c.facts[k] = { value: v.value, source: src, status: 'auto' }; added.push(k); continue; }
      if (norm(cur.value).toLowerCase() === norm(v.value).toLowerCase()) continue;
      cur.conflicts = (cur.conflicts || []).filter(x => x.file !== name).concat([{ value: v.value, file: name, page: src.page }]);
      if (cur.status === 'auto') { changes.push({ key: k, from: cur.value, to: v.value, prevFile: cur.source && cur.source.file }); c.facts[k] = Object.assign({}, cur, { value: v.value, source: src, prev: { value: cur.value, source: cur.source } }); }
      else changes.push({ key: k, from: cur.value, to: v.value, kept: true });
    }
    if (type === 'teo' && !c.answers.contract) c.answers.contract = 'teo';
    if (type === 'cmr' && !c.answers.scheme) { /* CMR говорит о международной части, но схему решает логист */ }
    // шаги, на которые повлиял документ: если закрыты, а данные поменялись — на проверку
    const S = plan(c, decide(c));
    for (const s of S) { const st = c.steps[s.id]; if (st && st.status === 'done' && changes.some(ch => s.need.includes(ch.key) && !ch.kept)) { st.status = 'review'; st.note = 'Новый документ «' + name + '» изменил данные этого шага'; } }
    log(c, who(req), 'Загружен файл «' + name + '» — ' + (DOC_TYPES[type] || 'документ') + (added.length ? '; найдено: ' + added.map(k => FACTS[k]).join(', ') : '') + (changes.length ? '; изменения: ' + changes.map(ch => FACTS[ch.key] + ' «' + ch.from + '» → «' + ch.to + '»' + (ch.kept ? ' (оставлено подтверждённое)' : '')).join('; ') : ''));
    let msg = 'Документ получил: «' + name + '» — ' + (DOC_TYPES[type] || 'документ').toLowerCase() + '. ';
    if (!text && !viaAi) msg += 'Прочитать его текст не получилось' + (kind === 'image' || kind === 'pdf' ? ' — похоже на скан; нейросеть, которая читает картинки, сейчас недоступна. Введите важное вручную или пришлите файл с текстом.' : '.');
    else if (added.length) msg += 'Нашёл: ' + added.slice(0, 8).map(k => FACTS[k].toLowerCase() + ' — ' + c.facts[k].value).join('; ') + '. Проверьте, правильно ли я прочитал.';
    else msg += 'Новых сведений в нём не нашёл.';
    if (changes.length) msg += ' Внимание, расхождения с другими документами: ' + changes.map(ch => FACTS[ch.key] + ': было «' + ch.from + '», в этом файле «' + ch.to + '»' + (ch.kept ? ' — оставил подтверждённое вами' : ' — заменил, проверьте')).join('; ') + '.';
    say(c, msg);
    c.updatedAt = now(); store.save(d); res.json(Object.assign({ ok: true, file: pub(c).files.find(x => x.id === fid) }, view(c)));
  });
  app.get('/api/etrn/cases/:id/files/:fid', admin, async (req, res) => {
    const c = find(db(), req.params.id), f = c && c.files.find(x => x.id === req.params.fid); if (!f) return res.status(404).json({ ok: false, error: 'Файл не найден' });
    let buf = null; try { buf = await store.getDoc('etrn-' + c.id, f.id); } catch {}
    if (!buf) return res.status(404).json({ ok: false, error: 'Файл не найден в хранилище' });
    res.set('Content-Type', f.mime || 'application/octet-stream'); res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    res.set('X-Content-Type-Options', 'nosniff'); res.set('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox"); res.send(buf);
  });
  app.patch('/api/etrn/cases/:id/files/:fid', admin, (req, res) => {
    const d = db(), c = find(d, req.params.id), f = c && c.files.find(x => x.id === req.params.fid); if (!f) return res.status(404).json({ ok: false, error: 'Файл не найден' });
    const b = req.body || {};
    if (b.type && DOC_TYPES[b.type]) { f.type = b.type; log(c, who(req), 'Тип файла «' + f.name + '» указан вручную: ' + DOC_TYPES[b.type]); if (b.type === 'teo' && !c.answers.contract) c.answers.contract = 'teo'; }
    if (b.checked != null) { f.checked = !!b.checked; log(c, who(req), (f.checked ? 'Проверен' : 'Снята отметка проверки') + ': «' + f.name + '»'); }
    store.save(d); res.json(Object.assign({ ok: true }, view(c)));
  });

  // сведения: подтвердить, исправить, ввести вручную
  app.put('/api/etrn/cases/:id/facts', admin, (req, res) => {
    const d = db(), c = find(d, req.params.id); if (!c) return res.status(404).json({ ok: false, error: 'Не найдено' });
    const b = req.body || {}, list = Array.isArray(b.items) ? b.items : [b];
    for (const it of list) {
      const k = String(it.key || ''); if (!FACTS[k]) continue;
      const cur = c.facts[k];
      if (it.confirm && cur) { cur.status = 'confirmed'; cur.conflicts = []; log(c, who(req), 'Подтверждено: ' + FACTS[k] + ' — ' + cur.value); continue; }
      if (it.value != null) {
        const v = norm(it.value).slice(0, 300);
        if (!v) { if (cur) { delete c.facts[k]; log(c, who(req), 'Удалено: ' + FACTS[k]); } continue; }
        c.facts[k] = { value: v, source: cur && cur.source && cur.value === v ? cur.source : { file: 'введено вручную' }, status: cur ? 'edited' : 'confirmed', prev: cur ? { value: cur.value, source: cur.source } : undefined };
        log(c, who(req), (cur ? 'Исправлено: ' + FACTS[k] + ' «' + cur.value + '» → «' + v + '»' : 'Введено: ' + FACTS[k] + ' — ' + v));
      }
    }
    c.updatedAt = now(); store.save(d); res.json(Object.assign({ ok: true }, view(c)));
  });
  app.put('/api/etrn/cases/:id/answers', admin, (req, res) => {
    const d = db(), c = find(d, req.params.id); if (!c) return res.status(404).json({ ok: false, error: 'Не найдено' });
    const b = req.body || {};
    for (const [k, v] of Object.entries(b)) { const q = QUESTIONS[k]; if (!q || !q.opts.some(x => x[0] === v)) continue; const before = c.answers[k]; c.answers[k] = v; log(c, who(req), q.q + ' — ' + q.opts.find(x => x[0] === v)[1] + (before && before !== v ? ' (было: ' + (q.opts.find(x => x[0] === before) || [0, before])[1] + ')' : '')); }
    c.updatedAt = now(); store.save(d); res.json(Object.assign({ ok: true }, view(c)));
  });

  // шаг: «Выполнено» (с проверкой), пропуск с причиной, вернуть в работу
  app.post('/api/etrn/cases/:id/steps/:sid', admin, (req, res) => {
    const d = db(), c = find(d, req.params.id); if (!c) return res.status(404).json({ ok: false, error: 'Не найдено' });
    const v0 = view(c), s = v0.steps.find(x => x.id === req.params.sid); if (!s) return res.status(404).json({ ok: false, error: 'Шаг не найден' });
    const b = req.body || {}, act = b.action;
    if (s.locked && act !== 'reopen') return res.status(409).json({ ok: false, error: 'Сначала закройте предыдущие обязательные шаги' });
    if (act === 'done') {
      if (s.missing.length && s.critical) return res.status(409).json({ ok: false, error: 'Шаг нельзя закрыть: не хватает — ' + s.missing.map(m => m.label).join('; '), missing: s.missing });
      if (s.missing.length && !b.force) return res.status(409).json({ ok: false, warn: true, error: 'Не хватает: ' + s.missing.map(m => m.label).join('; ') + '. Закрыть всё равно?', missing: s.missing });
      c.steps[s.id] = { status: 'done', at: now(), by: who(req) }; log(c, who(req), 'Шаг выполнен: ' + s.title + (s.missing.length ? ' (с предупреждением: ' + s.missing.map(m => m.label).join('; ') + ')' : ''));
    } else if (act === 'skip') {
      const reason = norm(b.reason).slice(0, 300); if (!reason) return res.status(400).json({ ok: false, error: 'Укажите причину пропуска' });
      if (s.critical) return res.status(409).json({ ok: false, error: 'Это обязательный шаг — пропустить нельзя' });
      c.steps[s.id] = { status: 'skipped', at: now(), by: who(req), reason }; log(c, who(req), 'Шаг пропущен: ' + s.title + ' — ' + reason);
    } else if (act === 'progress') { c.steps[s.id] = Object.assign({}, c.steps[s.id], { status: 'progress' }); }
    else if (act === 'reopen') { delete c.steps[s.id]; log(c, who(req), 'Шаг снова в работе: ' + s.title); }
    else return res.status(400).json({ ok: false, error: 'Неизвестное действие' });
    const v = view(c), next = v.steps.find(x => x.id === v.current);
    if (act === 'done') say(c, next ? 'Готово. Следующий шаг — «' + next.title.toLowerCase() + '». ' + (next.missing.filter(m => m.kind === 'fact').length ? 'Не хватает: ' + next.missing.filter(m => m.kind === 'fact').map(m => m.label.toLowerCase()).join(', ') + '.' : '') : 'Все шаги закрыты. Посмотрите итоговую проверку комплекта.');
    c.updatedAt = now(); store.save(d); res.json(Object.assign({ ok: true }, view(c)));
  });

  // «Нужна помощь» и вопросы: обучаем на этой перевозке
  app.post('/api/etrn/cases/:id/ask', admin, async (req, res) => {
    const d0 = db(), c0 = find(d0, req.params.id); if (!c0) return res.status(404).json({ ok: false, error: 'Не найдено' });
    const b = req.body || {}, v = view(c0), step = v.steps.find(x => x.id === (b.step || v.current));
    const q = norm(b.q).slice(0, 2000) || (step ? 'Объясни мне этот шаг на примере нашей перевозки: «' + step.title + '». Почему он нужен именно сейчас, что я уже дал, чего не хватает и где это взять.' : 'Что делать дальше?');
    let answer = '';
    if (ai && ai.enabled()) {
      const ctx = { перевозка: { номер: c0.number, маршрут: (c0.from || '…') + ' → ' + (c0.to || '…'), вид: c0.mode }, документы: c0.files.map(f => (DOC_TYPES[f.type] || 'документ') + ': ' + f.name), сведения: Object.fromEntries(Object.entries(c0.facts).map(([k, x]) => [FACTS[k], x.value + ' (' + (x.status === 'auto' ? 'найдено автоматически' : 'подтверждено') + ', ' + ((x.source || {}).file || '') + ')'])), ответы: Object.fromEntries(Object.entries(c0.answers).map(([k, x]) => [QUESTIONS[k].q, (QUESTIONS[k].opts.find(o => o[0] === x) || [0, x])[1]])), решения: v.decisions.map(x => x.title + ': ' + x.value + ' — ' + x.basis + ' (уверенность ' + x.confidence + (x.review ? ', требуется проверка' : '') + ')'), текущий_шаг: step ? { название: step.title, зачем: step.why, не_хватает: step.missing.map(m => m.label), где_найти: step.where } : null };
      const sys = 'Ты — опытный специалист по транспортному документообороту (ЭПД, ЭТрН, ЭЗЗ, ЭПЭ, ЭЭР, CMR) и наставник логиста-новичка. Объясняй на примере ЭТОЙ перевозки, по-русски, просто и коротко, обычным текстом без markdown.\n'
        + 'Структура ответа, когда объясняешь шаг: «Почему сейчас» — что логист уже дал и что мы из этого поняли; «Зачем» — для чего это в оформлении; «Где найти» — 2–4 конкретных места; «Что сделать» — одно действие.\n'
        + 'Опора: 140-ФЗ (ЭПД с 01.09.2026), Приказ Минтранса № 262 (8 бумажных исключений), инструкция «ЧЕК ЛИСТ ЭПД» и руководство Major Cargo Service. Не выдумывай нормы и даты. Роли не определяются оплатой или перепиской. Если данных не хватает — задай уточняющий вопрос, а не угадывай. Не утверждай, что документы отправлены или подписаны: этот инструмент ничего не отправляет. Ссылайся на раздел руководства, когда опираешься на него.\n\n=== РУКОВОДСТВО ПО ЭПД (от владельца) ===\n' + guidePart(q + ' ' + (step ? step.title + ' ' + step.why : '')) + '\n\nДанные перевозки:\n' + JSON.stringify(ctx).slice(0, 12000);
      const hist = (c0.chat || []).slice(-6).map(m => ({ role: m.from === 'bot' ? 'assistant' : 'user', content: m.text }));
      try { answer = String(await ai.run([{ role: 'system', content: sys }].concat(hist, [{ role: 'user', content: q }]), { maxTokens: 1300, timeoutMs: 45000 })).replace(/\*\*/g, '').replace(/^#+\s*/gm, '').trim(); } catch {}
    }
    if (!answer && step) answer = 'Почему сейчас: ' + (v.intro.known.length ? 'мы уже знаем — ' + v.intro.known.join('; ') + '.' : 'по перевозке пока мало сведений.') + '\nЗачем: ' + step.why + '\nГде найти: ' + (step.where.join('; ') || '—') + '.' + (step.missing.length ? '\nЧто сделать: ' + step.missing.map(m => m.label).join('; ') + '.' : '\nЧто сделать: проверьте данные и нажмите «Выполнено».');
    if (!answer) answer = 'Нейросеть сейчас не ответила — попробуйте через минуту.';
    const d = db(), c = find(d, req.params.id); c.chat = c.chat || [];
    if (b.q) c.chat.push({ at: now(), from: 'me', text: q, by: who(req) });
    c.chat.push({ at: now(), from: 'bot', text: answer }); c.chat = c.chat.slice(-60);
    store.save(d); res.json(Object.assign({ ok: true, answer }, view(c)));
  });

  // итог в Word
  app.get('/api/etrn/cases/:id/export.docx', admin, (req, res) => {
    const c = find(db(), req.params.id); if (!c) return res.status(404).end();
    res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(c.number + '.docx')}`);
    res.send(docx(c, view(c)));
  });
  // итог в Excel (XLSX собираем сами, без библиотек)
  app.get('/api/etrn/cases/:id/export.xlsx', admin, (req, res) => {
    const c = find(db(), req.params.id); if (!c) return res.status(404).end();
    const v = view(c), R = [['Перевозка', c.number + ' · ' + c.title], ['Маршрут', (c.from || '') + ' → ' + (c.to || '')], [''], ['Решения', 'Значение', 'Основание', 'Уверенность']];
    for (const x of v.decisions) R.push([x.title, x.value, x.basis, x.confidence + (x.review ? ' · требуется проверка' : '')]);
    R.push([''], ['Сведение', 'Значение', 'Источник', 'Статус']);
    for (const [k, x] of Object.entries(c.facts)) R.push([FACTS[k], String(x.value), ((x.source || {}).file || '') + ((x.source || {}).page ? ', стр. ' + x.source.page : ''), x.status === 'auto' ? 'найдено, не проверено' : 'подтверждено']);
    R.push([''], ['Шаг', 'Статус', 'Не хватает']);
    for (const s of v.steps) R.push([s.title, { todo: 'не начат', progress: 'в процессе', review: 'ожидает проверки', done: 'выполнен', skipped: 'пропущен: ' + s.reason, fix: 'требуется исправление' }[s.status] || s.status, s.missing.map(m => m.label).join('; ')]);
    R.push([''], ['Документы получены', 'Тип', 'Проверен']); for (const f of c.files) R.push([f.name, DOC_TYPES[f.type] || '', f.checked ? 'да' : 'нет']);
    res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(c.number + '.xlsx')}`);
    res.send(xlsx(R));
  });
}

// Word: итог оформления — заголовок, решения, сведения, шаги, документы (таблицы), без библиотек
function docx(c, v) {
  const { zipStore } = require('./crm');
  const e = s => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const run = (t, o = {}) => '<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>' + (o.b ? '<w:b/>' : '') + (o.color ? '<w:color w:val="' + o.color + '"/>' : '') + '<w:sz w:val="' + (o.sz || 20) + '"/></w:rPr><w:t xml:space="preserve">' + e(t) + '</w:t></w:r>';
  const p = (t, o = {}) => '<w:p><w:pPr><w:spacing w:before="' + (o.before || 0) + '" w:after="' + (o.after == null ? 80 : o.after) + '"/></w:pPr>' + run(t, o) + '</w:p>';
  const h = t => p(t, { b: true, sz: 26, before: 240, after: 100 });
  const W = [3000, 3400, 2600, 1640];
  const cell = (t, w, head) => '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/>' + (head ? '<w:shd w:val="clear" w:color="auto" w:fill="F3F0EA"/>' : '') + '<w:tcMar><w:top w:w="60" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tcMar></w:tcPr>' + p(t, { b: head, sz: 18, after: 0 }) + '</w:tc>';
  const table = (head, rows) => { const n = head.length, ws = n === 4 ? W : n === 3 ? [3600, 3000, 4040] : [5320, 5320];
    return '<w:tbl><w:tblPr><w:tblW w:w="10640" w:type="dxa"/><w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(b => '<w:' + b + ' w:val="single" w:sz="4" w:space="0" w:color="D9D2C5"/>').join('') + '</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>' + ws.map(w => '<w:gridCol w:w="' + w + '"/>').join('') + '</w:tblGrid>'
      + '<w:tr><w:trPr><w:tblHeader/></w:trPr>' + head.map((t, i) => cell(t, ws[i], true)).join('') + '</w:tr>' + rows.map(r => '<w:tr>' + r.map((t, i) => cell(t, ws[i])).join('') + '</w:tr>').join('') + '</w:tbl>'; };
  const ST = { todo: 'не начат', progress: 'в процессе', review: 'ожидает проверки', done: 'выполнен', skipped: 'пропущен', fix: 'требуется исправление' };
  const f = v.final, li = (a, fn) => a.length ? a.map(x => p('— ' + fn(x), { sz: 20 })).join('') : p('—', { color: '888888' });
  const body = p('IOMASTAVKA · Помощник ЭТрН', { color: 'C96442', sz: 18, after: 40 })
    + p(c.number + ' · ' + c.title, { b: true, sz: 34, after: 60 })
    + p([(c.from || '') + (c.to ? ' → ' + c.to : ''), new Date().toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' })].filter(Boolean).join(' · '), { color: '666666' })
    + h('Решения') + table(['Вопрос', 'Решение', 'Основание', 'Уверенность'], v.decisions.map(x => [x.title, x.value, x.basis, x.review ? 'требуется проверка' : x.confidence]))
    + h('Сведения из документов') + table(['Сведение', 'Значение', 'Источник', 'Статус'], Object.entries(c.facts).map(([k, x]) => [FACTS[k], String(x.value), ((x.source || {}).file || '') + ((x.source || {}).page ? ', стр. ' + x.source.page : ''), x.status === 'auto' ? 'не проверено' : 'подтверждено']))
    + h('Шаги') + table(['Шаг', 'Статус', 'Не хватает'], v.steps.map(s => [s.title, (ST[s.status] || s.status) + (s.reason ? ': ' + s.reason : ''), s.missing.map(m => m.label).join('; ')]))
    + h('Документы') + table(['Файл', 'Тип', 'Проверен'], c.files.map(x => [x.name, DOC_TYPES[x.type] || '', x.checked ? 'да' : 'нет']))
    + h('Нужны') + li(f.required, x => x) + h('Не хватает') + li(f.missing, x => x.label) + h('Юридические вопросы на проверку') + li(f.legal, x => x.title + ' — ' + x.basis) + h('Не выполнено') + li(f.open, x => x)
    + p('Рабочий чек-лист для подготовки. Не является электронным перевозочным документом: ЭТрН, ЭЗЗ, ЭПЭ и ЭЭР оформляются и подписываются у оператора ЭПД.', { color: '888888', sz: 16, before: 240 });
  const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="633" w:bottom="1000" w:left="633" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>';
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml': doc
  };
  return zipStore(Object.entries(files).map(([name, data]) => ({ name, buf: Buffer.from(data, 'utf8') })));
}

// минимальный XLSX: один лист, строки как inline-строки
function xlsx(rows) {
  const { zipStore } = require('./crm');
  const e = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const col = i => String.fromCharCode(65 + i);
  const sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="42" customWidth="1"/><col min="2" max="2" width="48" customWidth="1"/><col min="3" max="3" width="60" customWidth="1"/><col min="4" max="4" width="26" customWidth="1"/></cols><sheetData>'
    + rows.map((r, i) => '<row r="' + (i + 1) + '">' + r.map((v, j) => '<c r="' + col(j) + (i + 1) + '" t="inlineStr"><is><t xml:space="preserve">' + e(v) + '</t></is></c>').join('') + '</row>').join('') + '</sheetData></worksheet>';
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Итог" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': sheet
  };
  return zipStore(Object.entries(files).map(([name, data]) => ({ name, buf: Buffer.from(data, 'utf8') })));
}

module.exports = { setup, decide, plan, view, docType, rulesExtract, FACTS, DOC_TYPES, QUESTIONS };
