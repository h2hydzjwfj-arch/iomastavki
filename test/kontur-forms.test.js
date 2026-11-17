// Печатные формы Контур.Логистики (Apache FOP). Все данные выдуманные: ААА, 9999.
const test = require('node:test');
const assert = require('node:assert');
const zlib = require('zlib');
const { pdfText } = require('../pdftext');
const A = require('../etrn-assist');

// мини-PDF как у FOP: косвенная /Length и каждая буква отдельным Tj со сдвигом Td
function fopPdf(text) {
  const chars = [...new Set(text)], code = c => (chars.indexOf(c) + 1).toString(16).padStart(4, '0').toUpperCase();
  let cs = 'BT\n1 0 0 -1 10 20 Tm /F1 14 Tf\n';
  for (const c of text) cs += '0 0 Td\n<' + code(c) + '> Tj\n7.4 0 Td\n';
  cs += 'ET\n';
  const content = zlib.deflateSync(Buffer.from(cs, 'latin1'));
  const cmapTxt = '/CIDInit /ProcSet findresource begin\nbegincmap\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n' + chars.length + ' beginbfchar\n'
    + chars.map(c => '<' + code(c) + '> <' + c.charCodeAt(0).toString(16).padStart(4, '0') + '>').join('\n') + '\nendbfchar\nendcmap\n';
  const cmap = zlib.deflateSync(Buffer.from(cmapTxt, 'latin1'));
  const parts = [];
  const obj = (n, body) => parts.push(Buffer.from(n + ' 0 obj\n' + body + '\nendobj\n', 'latin1'));
  const sobj = (n, lenRef, data) => { parts.push(Buffer.from(n + ' 0 obj\n<< /Length ' + lenRef + ' 0 R /Filter /FlateDecode >>\nstream\n', 'latin1'), data, Buffer.from('\nendstream\nendobj\n', 'latin1')); };
  parts.push(Buffer.from('%PDF-1.4\n', 'latin1'));
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>');
  sobj(4, 13, content); obj(13, String(content.length));
  obj(5, '<< /Type /Font /Subtype /Type0 /BaseFont /X /Encoding /Identity-H /ToUnicode 6 0 R >>');
  sobj(6, 16, cmap); obj(16, String(cmap.length));
  parts.push(Buffer.from('trailer << /Root 1 0 R >>\n%%EOF', 'latin1'));
  return Buffer.concat(parts);
}

test('pdftext читает FOP: косвенная длина потока и побуквенный вывод без лишних пробелов', () => {
  const t = pdfText(fopPdf('Заявка на перевозку'));
  assert.strictEqual(t.replace(/\s+/g, ' ').trim(), 'Заявка на перевозку');
});

const ETRN = `Страница 1 из 6
ТРАНСПОРТНАЯ НАКЛАДНАЯ (ФОРМА)
Транспортная накладная Заказ (заявка)
1. Грузоотправитель
является экспедитором
V
1a. Заказчик услуг по организации
перевозки груза (при наличии)
Общество с ограниченной ответственностью «ААА», ИНН
9999999999, КПП 999999999; Адрес: 999999, г. Ааа, ул. Ааа, д. 9
(реквизиты, позволяющие идентифицировать Грузоотправителя)
ООО «БББ», ИНН 8888888888, КПП 888888888; Адрес: 888888, г. Ббб
(реквизиты, позволяющие идентифицировать Заказчика услуг по органи-
зации перевозки груза)
Договор № 999999-9 от 01.11.2026(ИНН 9999999999, ИНН
8888888888)
(реквизиты договора на выполнение услуг по организации перевозки гру-
за)
2. Грузополучатель
ООО «ВВВ», ИНН 7777777777, КПП 777777777; Адрес: 777777, г. Ввв
(реквизиты, позволяющие идентифицировать Грузополучателя)
Ааа область (99), г. Ввв, ул. Ввв, д 9
(адрес места доставки груза)
3. Груз
Контейнер AAAU
AAAU1234565
(количество грузовых мест, маркировка, вид тары и способ упаковки)
999
(количество грузовых мест, маркировка, вид тары и способ упаковки)
12,345.600 / 13,000.000
(масса нетто (брутто) грузовых мест в килограммах, размеры (высота,
ширина, длина) в метрах, объем грузовых мест в кубических метрах)
6. Перевозчик
ООО «ГГГ», ИНН 6666666666; Адрес: г. Ггг
(реквизиты, позволяющие идентифицировать Перевозчика)
Иванов Иван Иванович, ВУ: 9999 999999 от 01.01.2020
(реквизиты, позволяющие идентифицировать водителя(-ей))
7. Транспортное средство
1) Седельный тягач, ААА, грузоподъемность: 20, вместимость:
(тип, марка, грузоподъемность (в тоннах), вместимость (в кубических
метрах)
1) А999АА999
2) АА999999
(регистрационный номер транспортного средства)
8. Прием груза
г. Ааа, ул. Ааа, д 1
(адрес места погрузки)
17 ноября 2026 10:00 (MSK +03:00)
(заявленные дата и время подачи транспортного средства под погрузку)`;

test('ЭТрН Контура: тип, стороны по подписям, экспедитор = грузоотправитель, ТС, вес', () => {
  assert.strictEqual(A.docType('x.pdf', ETRN), 'etrn');
  const f = A.rulesExtract('etrn', ETRN), v = k => f[k] && f[k].value;
  assert.strictEqual(v('shipper_inn'), '9999999999');
  assert.match(v('shipper_name'), /ААА/);
  assert.strictEqual(v('forwarder_inn'), '9999999999');
  assert.strictEqual(v('client_inn'), '8888888888');
  assert.strictEqual(v('consignee_inn'), '7777777777');
  assert.strictEqual(v('carrier_inn'), '6666666666');
  assert.strictEqual(v('teo_contract'), '№ 999999-9 от 01.11.2026');
  assert.strictEqual(v('container_no'), 'AAAU1234565');
  assert.strictEqual(v('net_kg'), 12345.6);
  assert.strictEqual(v('gross_kg'), 13000);
  assert.strictEqual(v('driver_name'), 'Иванов Иван Иванович');
  assert.strictEqual(v('vehicle_plate'), 'А999АА999');
  assert.strictEqual(v('trailer_plate'), 'АА999999');
  assert.match(v('unloading_address'), /Ввв/);
  assert.match(v('loading_address'), /^г\. Ааа/);
  assert.match(v('loading_date'), /^17 ноября 2026/);
});

const EPE = `Электронное  поручение  экспедитору
01.11.2026
AAAU1234565,  BBBU7654323
Договор транспортной экспедиции ТЭО  № 999999-9  от 01.11.2026
Клиент Экспедитор
Общество  с  ограниченной  ответственностью  «ААА»,  ИНН:  9999999999,
КПП:  999999999,  адрес:  г.  Ааа
ООО  «БББ»,  ИНН:  8888888888,  КПП:  888888888,  адрес:  г.  Ббб
Сведения  о  грузе,  готовом  к  отправке
Грузоотправитель Грузополучатель Общество  с  ограниченной  ответственностью  «ААА»,  ИНН:  9999999999,
ООО  «ВВВ»,  ИНН:  7777777777,  адрес:  г.  Ввв
Готовность груза к отгрузке: 10.11.2026  - 20.11.2026
Адрес приема груза от клиента (грузоотправителя)
идентификатор  ФИАС:  00000000-0000-0000-0000-000000000000,  999999,  г.  Ааа
Адрес пункта назначения
999999,  г.  Ввв
Уведомления сторон
Грузовых  мест  партии  груза:
999
Вес  нетто:  12 345,6  кг;  вес  брутто:  13 000  кг
в составе груза отсутствует опасный груз`;

test('Поручение экспедитору Контура: клиент и экспедитор по порядку, адреса без ФИАС', () => {
  assert.strictEqual(A.docType('x.pdf', EPE), 'epe');
  const f = A.rulesExtract('epe', EPE), v = k => f[k] && f[k].value;
  assert.strictEqual(v('client_inn'), '9999999999');
  assert.strictEqual(v('forwarder_inn'), '8888888888');
  assert.strictEqual(v('shipper_inn'), '9999999999');
  assert.strictEqual(v('consignee_inn'), '7777777777');
  assert.strictEqual(v('container_no'), 'AAAU1234565, BBBU7654323');
  assert.strictEqual(v('teo_contract'), '№ 999999-9 от 01.11.2026');
  assert.strictEqual(v('loading_address'), '999999, г. Ааа');
  assert.strictEqual(v('unloading_address'), '999999, г. Ввв');
  assert.strictEqual(v('loading_date'), '10.11.2026');
  assert.strictEqual(v('cargo_places'), 999);
  assert.strictEqual(v('gross_kg'), 13000);
  assert.strictEqual(v('hazard'), 'нет');
});

const ZZ = `Заявка на перевозку грузов автомобильным транспортом
01.11.2026
AAAU1234565
Договор об организации перевозки груза
ТЭО 999999-9 от 01.11.2026. Наименования сторон
Грузоотправитель
Общество с ограниченной ответственностью «ААА», ИНН 9999999999
Адрес: 999999, г. Ааа
Перевозчик
ООО «БББ», ИНН 8888888888, КПП: 888888888
М аршрут перевозки
Подача транспортного средства
999999, г. Ааа, 10.11.2026
Погрузка/выгрузка
1 Погрузка 999999, г. Ааа,
ул. Ааа, д 9
Наименование организации-владельца объекта инфраструктуры
2 Выгрузка 999999, г. Ввв
3
Груз
Да Брутто: 13 000 × ×
количество грузовых
мест: 999`;

test('Заявка на перевозку Контура: грузоотправитель, перевозчик, адреса, вес', () => {
  assert.strictEqual(A.docType('x.pdf', ZZ), 'request');
  const f = A.rulesExtract('request', ZZ), v = k => f[k] && f[k].value;
  assert.strictEqual(v('shipper_inn'), '9999999999');
  assert.strictEqual(v('carrier_inn'), '8888888888');
  assert.strictEqual(v('carrier_contract'), '№ ТЭО 999999-9 от 01.11.2026');
  assert.strictEqual(v('loading_address'), '999999, г. Ааа, ул. Ааа, д 9');
  assert.strictEqual(v('unloading_address'), '999999, г. Ввв');
  assert.strictEqual(v('loading_date'), '10.11.2026');
  assert.strictEqual(v('gross_kg'), 13000);
  assert.strictEqual(v('cargo_places'), 999);
});

test('печатные формы с номером контейнера не считаются дислокацией', () => {
  const R = require('../robot');
  const r = R.rules('разбери документ', { text: ETRN + '\nприбыл на станцию' });
  assert.ok(!(Array.isArray(r) && r.some(x => x.kind === 'disloc')));
});
