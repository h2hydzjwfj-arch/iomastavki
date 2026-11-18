/* IOMASTAVKA — рабочее оформление перевозки, привязанное к сделке CRM. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
  var api = function (url, opt) {
    opt = opt || {}; var cfg = { method: opt.method || 'GET', credentials: 'same-origin', headers: {} };
    if (opt.body) { cfg.headers['Content-Type'] = 'application/json'; cfg.body = JSON.stringify(opt.body); }
    return fetch(url, cfg).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || d.ok === false) throw new Error(d.error || ('Ошибка ' + r.status)); return d; }); });
  };
  var steps = [
    ['parties', 'Стороны сделки'], ['cargo', 'Груз и маршрут'], ['roles', 'Роли и ответственность'],
    ['documents', 'Документы'], ['kontur', 'Контур: ЭТрН, заявка, ПЭ'], ['videos', 'Видеоинструкции'], ['finish', 'Проверка перед рейсом']
  ];
  var videos = [
    ['Как начать работать в ЭДО и ЭПД', 'https://disk.yandex.ru/i/xmrNwgWnJ4kdfg'],
    ['Обзор на Рутокен', 'https://disk.yandex.ru/i/UNhClG6UrqtBUw'],
    ['Обзор Диадок ЭДО и Диадок Логистика', 'https://disk.yandex.ru/i/U8U_g2j6k0mWww'],
    ['Кому нужны мобильные приложения', 'https://disk.yandex.ru/i/anKyQT3yDM8IjQ'],
    ['Как водитель подписывает ЭТрН', 'https://disk.yandex.ru/i/WciYXRRIZmnZsQ'],
    ['Работа перевозчика с ЭПД в мобильном приложении', 'https://disk.yandex.ru/i/iIT9FFZOa5SrgQ'],
    ['Разбор электронной заявки на перевозку', 'https://disk.yandex.ru/i/WSPq8RdkHO5BQQ'],
    ['Как перевозчику или водителю подписать ЭТрН', 'https://disk.yandex.ru/i/CYPFkQ5imUUUAg'],
    ['Основные пункты ЭТрН для перевозчика', 'https://disk.yandex.ru/i/13mrkqNTwi7evw'],
    ['Как оформить ЭТрН', 'https://disk.yandex.ru/i/WQdstTpawGSkKw']
  ];
  var docDefs = [
    ['client_contract', 'contract-client', 'Контракт клиента с китайским поставщиком', 'Клиент', 'Подтверждает, кто покупает товар и на кого оформляется импорт.'],
    ['our_contract', 'contract-supplier', 'Контракт нашей компании с китайским поставщиком', 'Наша компания', 'Нужен в сценарии, когда товар закупает ваша компания.'],
    ['both', 'invoice', 'Инвойс', 'Поставщик / покупатель', 'Содержит сведения о товаре, стоимости, валюте и сторонах сделки.'],
    ['both', 'packing', 'Упаковочный лист', 'Поставщик', 'Количество мест, вес, размеры и упаковка.'],
    ['both', 'transport-order', 'Заказ-заявка перевозчику', 'Сторона, заключающая договор с перевозчиком', 'Согласованные условия конкретного рейса. Формат и подписи зависят от вида перевозки и применимых требований.'],
    ['both', 'forwarding-order', 'Поручение экспедитору', 'Клиент экспедитору', 'Используется, если оформлены отношения транспортной экспедиции.'],
    ['both', 'forwarding-receipt', 'Экспедиторская расписка', 'Экспедитор', 'Подтверждает принятие груза экспедитором во владение; не нужна автоматически в каждой схеме.'],
    ['both', 'warehouse-receipt', 'Складская расписка', 'Экспедитор / склад', 'Применяется при соответствующей складской операции.'],
    ['both', 'international-waybill', 'Международная транспортная накладная', 'Участники международного участка', 'CMR, коносамент или железнодорожная/авиационная накладная — в зависимости от транспорта.'],
    ['both', 'customs-declaration', 'Декларация на товары и документы таможни', 'Импортёр / таможенный представитель', 'В сценарии клиента импортёром остаётся клиент; в нашем контракте — ваша компания, если так оформлена сделка.'],
    ['both', 'etrn', 'Электронная транспортная накладная (ЭТрН)', 'Участник, определяемый договором и фактической схемой', 'Проверить применимость к конкретному внутреннему автомобильному плечу. Не заменяет автоматически CMR и другие международные накладные.'],
    ['our_contract', 'sale-contract', 'Договор продажи российскому клиенту', 'Наша компания и конечный клиент', 'Подтверждает последующую реализацию товара.'],
    ['our_contract', 'upd', 'УПД / закрывающие документы продажи', 'Наша компания', 'Оформляются при реализации клиенту по применимым правилам.']
  ];
  var state = { dealId: '', step: 'parties', deals: [], dirty: false, saving: false, model: emptyModel() };
  function emptyModel() {
    return {
      scenario: 'client_contract', agreementType: 'forwarding', ownCompany: '', parties: { client:'', supplier:'', carrier:'', carrierContractParty:'', customsBroker:'', shipper:'', consignee:'', buyer:'', importer:'', warehouse:'', contact:'', phone:'' },
      cargo: { description:'', hsCode:'', weightKg:'', volumeM3:'', packages:'', dangerous:false, temperature:'', marks:'' },
      route: { mode:'multimodal', internationalMode:'road', origin:'', destination:'', internationalCarrier:'', russianRoad:true, russianFrom:'', russianTo:'', russianCarrier:'', internationalStatus:'planned', russianStatus:'planned' },
      custody: { ourCompanyTakesCargo:false, expeditorReceiptIssued:false, ourCompanyContractsCarrier:false },
      epd: { operator:'', companyUKEP:false, employeeMCHD:false, driverAppReady:false },
      kontur: {}, documents: {}, notes:'', updatedAt:''
    };
  }
  function mergeModel(src) {
    var m = emptyModel(); src = src || {};
    Object.keys(m).forEach(function (k) {
      if (k === 'parties' || k === 'cargo' || k === 'route' || k === 'custody' || k === 'epd' || k === 'documents' || k === 'kontur') m[k] = Object.assign({}, m[k], src[k] || {});
      else if (src[k] != null) m[k] = src[k];
    });
    return m;
  }
  function ownName() { return state.model.ownCompany === 'asia_import' ? 'ООО «Азия Импорт»' : state.model.ownCompany === 'araliu_track' ? 'ООО «Аралия Трек»' : 'Ваша компания'; }
  function ownTax() { return state.model.ownCompany === 'asia_import' ? 'УСН' : state.model.ownCompany === 'araliu_track' ? 'ОСНО' : 'Налоговый режим не выбран'; }
  function markDirty() { state.dirty = true; var b = $('#ewSave'); if (b) { b.disabled = false; b.textContent = 'Сохранить изменения'; } }
  function dealTitle(d) { return [d.number ? ('№' + d.number) : '', d.title || d.cargo || 'Сделка', d.funnel].filter(Boolean).join(' · '); }
  function loadDeals() {
    return api('/api/etrn-workflow/deals').then(function (r) {
      state.deals = r.items || [];
      var s = $('#ewDeal'); if (!s) return;
      s.innerHTML = '<option value="">Выберите сделку CRM</option>' + state.deals.map(function (d) { return '<option value="' + esc(d.id) + '">' + esc(dealTitle(d)) + '</option>'; }).join('');
      if (state.dealId) s.value = state.dealId;
    });
  }
  function loadDeal(id) {
    if (!id) { state.dealId = ''; state.model = emptyModel(); state.dirty = false; draw(); return Promise.resolve(); }
    return api('/api/etrn-workflow/' + encodeURIComponent(id)).then(function (r) {
      state.dealId = id; state.model = mergeModel(r.item); state.dirty = false; draw();
    });
  }
  function field(label, key, value, help, opts) {
    opts = opts || {}; var type = opts.type || 'text';
    if (type === 'select') return '<label class="ew-field"><span>' + esc(label) + '</span><select data-field="' + esc(key) + '">' + opts.options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(value) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select><small>' + esc(help || '') + '</small></label>';
    if (type === 'checkbox') return '<label class="ew-check"><input type="checkbox" data-field="' + esc(key) + '"' + (value ? ' checked' : '') + '><span>' + esc(label) + '</span><small>' + esc(help || '') + '</small></label>';
    if (type === 'textarea') return '<label class="ew-field ew-wide"><span>' + esc(label) + '</span><textarea rows="3" data-field="' + esc(key) + '">' + esc(value) + '</textarea><small>' + esc(help || '') + '</small></label>';
    return '<label class="ew-field"><span>' + esc(label) + '</span><input type="' + esc(type) + '" data-field="' + esc(key) + '" value="' + esc(value) + '" placeholder="' + esc(opts.placeholder || '') + '"><small>' + esc(help || '') + '</small></label>';
  }
  function getPath(obj, path) { return path.split('.').reduce(function (v, k) { return v && v[k]; }, obj); }
  function setPath(obj, path, value) { var a = path.split('.'), last = a.pop(), p = obj; a.forEach(function (k) { p[k] = p[k] || {}; p = p[k]; }); p[last] = value; }
  function roleSummary() {
    var m = state.model, p = m.parties, ours = ownName(), client = p.client || 'Компания клиента';
    var buyer = p.buyer || (m.scenario === 'our_contract' ? ours : client);
    var importer = p.importer || (m.scenario === 'our_contract' ? ours : client);
    var lines = [
      ['Покупатель товара', buyer, m.scenario === 'our_contract' ? 'Ваша компания закупает товар у поставщика.' : 'Клиент сам заключает контракт и выкупает товар.'],
      ['Импортёр / декларант сделки', importer, m.scenario === 'our_contract' ? 'Уточнить по контракту, декларации и фактическому оформлению.' : 'Таможенное оформление проводится на компанию клиента, как ты описал.'],
      ['Организатор доставки', m.scenario === 'our_contract' ? ours : ours, 'Роль вашей компании по доставке определяется договором и фактическими обязательствами.'],
      ['Сторона, нанимающая перевозчика', p.carrierContractParty || (m.custody.ourCompanyContractsCarrier ? ours : 'Уточнить'), 'Это сторона договора перевозки или заказ-заявки с фактическим перевозчиком.'],
      ['Фактический перевозчик', p.carrier || m.route.russianCarrier || m.route.internationalCarrier || 'Не указан', 'Компания, которая непосредственно выполняет конкретное плечо перевозки.'],
      ['Грузоотправитель', p.shipper || 'Определить по договору и фактической передаче груза', 'Не назначается автоматически по признаку продавца, плательщика или экспедитора.'],
      ['Грузополучатель', p.consignee || 'Указать получателя по транспортным документам', 'Может отличаться от покупателя или плательщика.']
    ];
    if (m.custody.ourCompanyTakesCargo || m.custody.expeditorReceiptIssued) lines.push(['Принятие груза экспедитором', ours, 'Отметь фактическое принятие груза и проверь оформление экспедиторской расписки. Это влияет на возможную роль в ЭТрН, но само по себе не заменяет проверку договора.']);
    return lines;
  }
  function renderParties() {
    var m = state.model, p = m.parties;
    return '<div class="ew-intro">Сначала выбери, кто покупает товар и на кого оформляется импорт. От этого зависит договорная цепочка и набор документов.</div>'
      + '<div class="ew-choice"><label><input type="radio" name="ewScenario" data-field="scenario" value="our_contract"' + (m.scenario === 'our_contract' ? ' checked' : '') + (m.ownCompany === 'asia_import' ? ' disabled' : '') + '><span><b>Договор поставки · только Аралия Трек</b><small>Товар выкупает ООО «Аралия Трек», импорт оформляется на неё, затем товар продаётся российскому клиенту.</small></span></label>'
      + '<label><input type="radio" name="ewScenario" data-field="scenario" value="client_contract"' + (m.scenario === 'client_contract' ? ' checked' : '') + '><span><b>Договор транспортной экспедиции (ТЭО)</b><small>Товар выкупает клиент. ООО «Аралия Трек» или ООО «Азия Импорт» организует доставку и при необходимости помогает с таможенным оформлением.</small></span></label></div>'
      + '<div class="ew-grid">'
      + field('Наша компания', 'ownCompany', m.ownCompany, 'Постоянный справочник. Реквизиты добавим после проверки карточек компаний.', {type:'select',options:[['','Выбрать компанию'],['asia_import','ООО «Азия Импорт» · УСН'],['araliu_track','ООО «Аралия Трек» · ОСНО']]})
      + '<div class="ew-company-note"><b>' + esc(ownName()) + '</b><span>' + esc(ownTax()) + '</span><small>Компания выбирается для этой сделки. Налоговый режим не определяет автоматически её роль в перевозке.</small></div>'
      + field('Клиент / заказчик', 'parties.client', p.client, 'Кто заказал услугу. Это не обязательно грузоотправитель или импортёр.')
      + field('Китайский поставщик', 'parties.supplier', p.supplier, 'Кто продаёт товар по внешнеторговому контракту.')
      + field('Покупатель товара', 'parties.buyer', p.buyer || (m.scenario === 'our_contract' ? ownName() : p.client), 'Кто указан покупателем в контракте и инвойсе.')
      + field('Импортёр в РФ', 'parties.importer', p.importer || (m.scenario === 'our_contract' ? ownName() : p.client), 'На какую компанию оформляется декларация на товары.')
      + field('Таможенный представитель / брокер', 'parties.customsBroker', p.customsBroker, 'Кто подаёт декларацию или помогает с таможенным оформлением. Не подменяет импортёра.')
      + field('Контакт клиента', 'parties.contact', p.contact, 'Кто согласует документы и оперативные вопросы.')
      + field('Телефон / Telegram', 'parties.phone', p.phone, 'Контакт для связи по конкретной перевозке.')
      + '</div><div class="ew-note"><b>Контроль сценария</b><p>' + (m.scenario === 'our_contract' ? 'Покупатель и импортёр по умолчанию — выбранная ваша компания. Проверь, что это совпадает с контрактом, инвойсом и декларацией.' : 'Покупатель и импортёр по умолчанию — клиент. Ваша компания не становится импортёром только потому, что помогает с доставкой или таможней.') + '</p></div>';
  }
  function renderCargo() {
    var m = state.model, c = m.cargo, r = m.route;
    return '<div class="ew-grid">'
      + field('Наименование груза', 'cargo.description', c.description, 'Кто предоставляет: клиент или поставщик. Нужно для заявки, перевозки и таможенных документов.', {type:'textarea'})
      + field('Код ТН ВЭД', 'cargo.hsCode', c.hsCode, 'Кто предоставляет: импортёр / декларант или брокер. Проверить по товару и документам.')
      + field('Вес брутто, кг', 'cargo.weightKg', c.weightKg, 'Кто предоставляет: поставщик из упаковочного листа; сверить с фактическим взвешиванием.', {type:'number'})
      + field('Объём, м³', 'cargo.volumeM3', c.volumeM3, 'Кто предоставляет: поставщик из packing list или замеров.', {type:'number'})
      + field('Количество мест', 'cargo.packages', c.packages, 'Кто предоставляет: поставщик; сверить маркировку и упаковку.', {type:'number'})
      + field('Температурный режим', 'cargo.temperature', c.temperature, 'Если применимо: клиент / отправитель сообщает требования.')
      + field('Опасный груз / специальные условия', 'cargo.dangerous', c.dangerous, 'Отметь, если есть опасный груз, ограничения или требуется SDS/MSDS.', {type:'checkbox'})
      + field('Маркировка и особые условия', 'cargo.marks', c.marks, 'Например, хрупкий груз, штабелирование, Честный знак, требования к креплению.', {type:'textarea'})
      + field('Маршрут / общий вид перевозки', 'route.mode', r.mode, 'Можно выбрать мультимодальную схему, если есть несколько плеч.', {type:'select',options:[['road','Авто'],['rail','ЖД'],['sea','Море'],['air','Авиа'],['multimodal','Мультимодальная']]})
      + field('Международный участок', 'route.internationalMode', r.internationalMode, 'Выбери транспорт международного плеча Китай → РФ.', {type:'select',options:[['road','Авто · CMR'],['rail','ЖД'],['sea','Море'],['air','Авиа'],['multimodal','Несколько видов транспорта']]})
      + field('Город / адрес отправления', 'route.origin', r.origin, 'Кто предоставляет: поставщик или клиент. Уточни точный адрес забора.')
      + field('Пункт прибытия в РФ', 'route.destination', r.destination, 'Порт, станция, терминал или склад прибытия.')
      + field('Перевозчик международного участка', 'route.internationalCarrier', r.internationalCarrier, 'Фактический исполнитель международного плеча, если уже известен.')
      + field('Международный участок', 'route.internationalStatus', r.internationalStatus, 'Статус участка.', {type:'select',options:[['planned','Запланирован'],['in_progress','В пути'],['done','Завершён'],['not_applicable','Не применяется']]})
      + field('В РФ есть отдельное автомобильное плечо', 'route.russianRoad', r.russianRoad, 'Включи, если после границы / порта / станции груз отдельно везут автотранспортом по России.', {type:'checkbox'})
      + (r.russianRoad ? field('Откуда → куда по РФ', 'route.russianFrom', r.russianFrom, 'Точный адрес погрузки и выгрузки внутреннего автоплеча.') + field('Перевозчик по РФ', 'route.russianCarrier', r.russianCarrier, 'Фактическая транспортная компания на российском участке.') + field('Статус автоплеча по РФ', 'route.russianStatus', r.russianStatus, 'Статус внутренней перевозки.', {type:'select',options:[['planned','Запланировано'],['in_progress','В пути'],['done','Завершено'],['not_applicable','Не применяется']]}) : '')
      + '</div>';
  }
  function renderRoles() {
    var m = state.model, p = m.parties;
    return '<div class="ew-note"><b>Важно</b><p>Роли в ЭТрН нельзя определять только по тому, кто оплатил перевозку или продал товар. Нужно сверить договор перевозки, заказ-заявку, фактическое принятие груза и полномочия подписантов.</p></div>'
      + '<div class="ew-grid">'
      + field('Кто заключает договор / заказ-заявку с перевозчиком', 'parties.carrierContractParty', p.carrierContractParty || (m.custody.ourCompanyContractsCarrier ? ownName() : ''), 'Кто является стороной договора с фактическим перевозчиком.')
      + field('Фактическая транспортная компания', 'parties.carrier', p.carrier || m.route.russianCarrier, 'Кто реально выполняет выбранное плечо.')
      + field('Грузоотправитель в транспортных документах', 'parties.shipper', p.shipper, 'Указать после проверки договора и фактической схемы передачи груза.')
      + field('Грузополучатель в транспортных документах', 'parties.consignee', p.consignee, 'Кто физически принимает груз и подписывает соответствующий титул.')
      + field('Склад / место приёмки груза', 'parties.warehouse', p.warehouse, 'СВХ, склад поставщика, терминал или склад получателя.')
      + '</div><div class="ew-check-grid">'
      + field('Наша компания фактически принимает груз во владение', 'custody.ourCompanyTakesCargo', m.custody.ourCompanyTakesCargo, 'Отметь только если это реально происходит и подтверждается документами.', {type:'checkbox'})
      + field('Наша компания выдаёт экспедиторскую расписку', 'custody.expeditorReceiptIssued', m.custody.expeditorReceiptIssued, 'Не включать автоматически: зависит от фактической модели и применимых требований.', {type:'checkbox'})
      + field('Наша компания заключает договор с фактическим перевозчиком', 'custody.ourCompanyContractsCarrier', m.custody.ourCompanyContractsCarrier, 'Если договор / заказ-заявку подписывает другая сторона, отметку не ставь.', {type:'checkbox'})
      + '</div><h3 class="ew-subtitle">Предварительная карта ролей</h3><div class="ew-role-list">'
      + roleSummary().map(function (x) { return '<div class="ew-role"><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></div>'; }).join('')
      + '</div><h3 class="ew-subtitle">Готовность к ЭДО / ЭПД</h3><div class="ew-grid">'
      + field('Оператор ИС ЭПД', 'epd.operator', m.epd.operator, 'Укажи фактически подключённого оператора. Контур.Диадок — пример из присланной инструкции, подключение не предполагается автоматически.', {type:'select',options:[['','Не выбран'],['kontur','Контур.Диадок'],['other','Другой оператор'],['none','Подключения пока нет']]})
      + field('У организации есть действующая УКЭП', 'epd.companyUKEP', m.epd.companyUKEP, 'Проверь срок действия сертификата и полномочия владельца.', {type:'checkbox'})
      + field('Сотруднику оформлена МЧД', 'epd.employeeMCHD', m.epd.employeeMCHD, 'Отметь, если сотрудник будет подписывать от имени организации и полномочия оформлены.', {type:'checkbox'})
      + field('Водитель готов к работе в приложении оператора', 'epd.driverAppReady', m.epd.driverAppReady, 'Проверь приложение, вход и способ подтверждения приёма / сдачи груза.', {type:'checkbox'})
      + '</div><div class="ew-note"><b>Подписи и полномочия</b><p>Перед отправкой проверьте УКЭП организации, КЭП физлица и МЧД сотрудника, если он подписывает от имени организации. Водительский порядок подписания зависит от оператора и используемого приложения. Этот модуль не выпускает подписи и не отправляет документы в ГИС ЭПД.</p></div>';
  }
  function visibleDocs() {
    var s = state.model.scenario;
    return docDefs.filter(function (d) { return d[0] === 'both' || d[0] === s; });
  }
  function renderDocuments() {
    var m = state.model;
    return '<div class="ew-intro">Статусы документов сохраняются в карточке сделки. «Не требуется» можно выбрать только после проверки, что документ действительно не нужен в этой схеме.</div><div class="ew-docs">'
      + visibleDocs().map(function (d) {
        var v = m.documents[d[1]] || {}, status = v.status || 'not_requested';
        return '<article class="ew-doc"><div><b>' + esc(d[2]) + '</b><small>Кто предоставляет: ' + esc(d[3]) + '</small><p>' + esc(d[4]) + '</p></div><label><span>Статус</span><select data-doc-status="' + esc(d[1]) + '"><option value="not_requested"' + (status==='not_requested'?' selected':'') + '>Не запрошен</option><option value="requested"' + (status==='requested'?' selected':'') + '>Запрошен</option><option value="received"' + (status==='received'?' selected':'') + '>Получен</option><option value="checked"' + (status==='checked'?' selected':'') + '>Проверен</option><option value="not_required"' + (status==='not_required'?' selected':'') + '>Не требуется</option></select></label><input class="ew-doc-note" data-doc-note="' + esc(d[1]) + '" value="' + esc(v.note || '') + '" placeholder="Номер, дата, замечание"></article>';
      }).join('') + '</div><div class="ew-note"><b>ЭТрН и международный участок</b><p>Если Китай → РФ идёт по CMR, коносаменту, железнодорожной или авианакладной, не подменяй их ЭТрН. Отдельно проверь, есть ли самостоятельная автомобильная перевозка внутри России и кто является сторонами именно этого договора.</p></div>';
  }
  function renderVideos() {
    return '<div class="ew-video-intro">Видео из твоего чек-листа. Открываются в Яндекс Диске; после просмотра можно отметить тему как изученную в своей работе.</div><div class="ew-videos">'
      + videos.map(function (v, i) { return '<a class="ew-video" href="' + esc(v[1]) + '" target="_blank" rel="noopener noreferrer"><span class="ew-video-no">' + String(i+1).padStart(2,'0') + '</span><span><b>' + esc(v[0]) + '</b><small>Открыть видеоинструкцию</small></span><span class="ew-video-arrow">↗</span></a>'; }).join('')
      + '</div>';
  }
  function renderFinish() {
    var m = state.model, docs = visibleDocs(), done = docs.filter(function (d) { var s=(m.documents[d[1]]||{}).status; return s==='checked'||s==='not_required'; }).length;
    var checks = [
      ['Выбран сценарий сделки', !!m.scenario],
      ['Выбрана наша компания', !!m.ownCompany],
      ['Указан клиент', !!m.parties.client],
      ['Указан фактический перевозчик', !!m.parties.carrier || !!m.route.russianCarrier || !!m.route.internationalCarrier],
      ['Заполнены данные о грузе', !!m.cargo.description],
      ['Определён покупатель и импортёр', !!(m.parties.buyer || (m.scenario==='our_contract' && m.ownCompany) || (m.scenario==='client_contract' && m.parties.client)) && !!(m.parties.importer || (m.scenario==='our_contract' && m.ownCompany) || (m.scenario==='client_contract' && m.parties.client))],
      ['Выбран оператор ЭПД (если есть внутреннее автоплечо)', !m.route.russianRoad || !!m.epd.operator],
      ['Проверена УКЭП организации (если оформляется ЭТрН)', !m.route.russianRoad || !!m.epd.companyUKEP],
      ['Проверены роли грузоотправителя и грузополучателя', !!m.parties.shipper && !!m.parties.consignee],
      ['Проверен статус документов', docs.length > 0 && done === docs.length],
      ['Уточнено российское автоплечо', !m.route.russianRoad || (!!m.route.russianFrom && !!m.route.russianTo && !!m.route.russianCarrier)]
    ];
    var complete = checks.filter(function (x) { return x[1]; }).length;
    return '<div class="ew-progress"><b>' + complete + ' из ' + checks.length + ' контрольных пунктов заполнено</b><div><i style="width:' + (complete/checks.length*100) + '%"></i></div></div>'
      + '<div class="ew-final-list">' + checks.map(function (x) { return '<div class="' + (x[1]?'is-ok':'') + '"><span>' + (x[1]?'✓':'○') + '</span>' + esc(x[0]) + '</div>'; }).join('') + '</div>'
      + '<label class="ew-field ew-wide"><span>Заметки по сделке</span><textarea rows="4" data-field="notes">' + esc(m.notes) + '</textarea><small>Внутренние комментарии: кто что обещал, что ожидается, какие есть расхождения.</small></label>'
      + '<div class="ew-note"><b>Граница возможностей</b><p>Модуль помогает собрать сведения, проверить комплектность и подготовить рабочий пакет. Он не является оператором ИС ЭПД, не формирует юридически подписанную ЭТрН в ГИС ЭПД и не заменяет проверку договора юристом или бухгалтером.</p></div>';
  }
  function content() {
    var k = state.step;
    if (k === 'parties') return renderParties();
    if (k === 'cargo') return renderCargo();
    if (k === 'roles') return renderRoles();
    if (k === 'documents') return renderDocuments();
    if (k === 'kontur') return window.EtrnKontur ? window.EtrnKontur.render(state.model) : '';
    if (k === 'videos') return renderVideos();
    return renderFinish();
  }
  window.EtrnKontur && (window.EtrnKontur._model = function () { return state.model; });
  function draw() {
    var root = $('#etrnWorkflowRoot'); if (!root) return;
    root.innerHTML = '<div class="ew-shell"><header class="ew-head"><div><span class="ew-eyebrow">IOMASTAVKA · РАБОЧИЙ МОДУЛЬ</span><h2>Оформление перевозки</h2><p>От договорной схемы до проверки документов и готовности к рейсу</p></div><div class="ew-head-actions"><button type="button" data-ew="refresh" class="ew-btn ew-ghost">Обновить сделки</button><button type="button" id="ewSave" data-ew="save" class="ew-btn ew-primary"' + (!state.dirty || !state.dealId ? ' disabled' : '') + '>Сохранить</button></div></header>'
      + '<div class="ew-dealbar"><label><span>Сделка CRM</span><select id="ewDeal"><option value="">Загрузка сделок…</option></select></label><div class="ew-newdeal"><input id="ewNewTitle" placeholder="Название новой сделки"><button type="button" class="ew-btn ew-ghost" data-ew="new">+ Создать</button></div><span class="ew-save-state" id="ewSaveState">' + (state.dirty?'Есть несохранённые изменения':'Данные хранятся в карточке сделки') + '</span></div>'
      + (!state.dealId ? '<div class="ew-empty"><b>Выбери сделку CRM</b><p>Рабочая схема, участники, документы и статусы будут сохранены в выбранной сделке. Можно создать новую сделку прямо здесь.</p></div>' : '<div class="ew-layout"><nav class="ew-steps">' + steps.map(function (s,i) { return '<button type="button" data-step="' + s[0] + '" class="' + (state.step===s[0]?'on':'') + '"><span>' + String(i+1).padStart(2,'0') + '</span>' + esc(s[1]) + '</button>'; }).join('') + '</nav><section class="ew-main"><div class="ew-main-top"><div><span>СДЕЛКА · ' + esc((state.deals.find(function(d){return d.id===state.dealId;})||{}).number || '') + '</span><h3>' + esc((state.deals.find(function(d){return d.id===state.dealId;})||{}).title || 'Оформление') + '</h3></div><span class="ew-tag">' + (state.model.scenario==='our_contract'?'Наш контракт':'Контракт клиента') + '</span></div><div class="ew-content">' + content() + '</div><footer class="ew-footer"><button type="button" class="ew-btn ew-ghost" data-ew="prev"' + (steps.findIndex(function(s){return s[0]===state.step})===0?' disabled':'') + '>Назад</button><span>' + esc(steps.find(function(s){return s[0]===state.step})[1]) + '</span><button type="button" class="ew-btn ew-primary" data-ew="next"' + (state.step==='finish'?' disabled':'') + '>Далее</button></footer></section></div>') + '</div>';
    var s = $('#ewDeal'); if (s && state.dealId) s.value = state.dealId;
  }
  function readField(el) {
    var path = el.dataset.field; if (!path) return;
    var val = el.type === 'checkbox' ? el.checked : el.value;
    if (path === 'scenario') {
      if (val === 'our_contract' && state.model.ownCompany === 'asia_import') { alert('ООО «Азия Импорт» работает в этой модели только по договору ТЭО. Для договора поставки выбери ООО «Аралия Трек».'); return; }
      state.model.scenario = val;
      state.model.agreementType = val === 'our_contract' ? 'supply' : 'forwarding';
      if (val === 'our_contract') {
        state.model.parties.buyer = ownName(); state.model.parties.importer = ownName();
      } else {
        state.model.parties.buyer = state.model.parties.client; state.model.parties.importer = state.model.parties.client;
      }
    } else if (path === 'parties.client' && state.model.scenario === 'client_contract') {
      var oldClient = state.model.parties.client; setPath(state.model, path, val);
      if (!state.model.parties.buyer || state.model.parties.buyer === oldClient) state.model.parties.buyer = val;
      if (!state.model.parties.importer || state.model.parties.importer === oldClient) state.model.parties.importer = val;
    } else if (path === 'ownCompany') {
      state.model.ownCompany = val;
      if (val === 'asia_import') { state.model.scenario = 'client_contract'; state.model.agreementType = 'forwarding'; state.model.parties.buyer = state.model.parties.client; state.model.parties.importer = state.model.parties.client; }
      if (state.model.scenario === 'our_contract') {
        state.model.parties.buyer = ownName(); state.model.parties.importer = ownName();
      }
    } else setPath(state.model, path, val);
    markDirty();
    if (path === 'scenario' || path === 'ownCompany' || path === 'route.russianRoad') draw();
  }
  function save() {
    if (!state.dealId) return Promise.reject(new Error('Сначала выбери сделку CRM'));
    state.saving = true; var b = $('#ewSave'); if (b) { b.disabled = true; b.textContent = 'Сохраняю…'; }
    return api('/api/etrn-workflow/' + encodeURIComponent(state.dealId), {method:'PUT',body:state.model}).then(function(r) {
      state.model = mergeModel(r.item); state.dirty = false; state.saving = false;
      var status = $('#ewSaveState'); if (status) status.textContent = 'Сохранено ' + new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
      var btn = $('#ewSave'); if (btn) { btn.disabled = true; btn.textContent = 'Сохранено'; }
    }).catch(function(e) {
      state.saving = false; var status = $('#ewSaveState'); if (status) status.textContent = e.message;
      var btn = $('#ewSave'); if (btn) { btn.disabled = false; btn.textContent = 'Повторить сохранение'; }
      throw e;
    });
  }
  function createDeal() {
    var input = $('#ewNewTitle'), title = input && input.value.trim();
    if (!title) { alert('Введи название сделки'); return; }
    api('/api/deals', {method:'POST',body:{title:title,source:'Звонок',funnel:'Контракт клиента',stage:'В работе'}}).then(function(r) {
      return loadDeals().then(function(){ return loadDeal(r.id); });
    }).catch(function(e){ alert(e.message); });
  }
  function bind(root) {
    if (root.dataset.bound === '1') return; root.dataset.bound = '1';
    root.addEventListener('input', function(e) { if (e.target.matches('[data-field]')) readField(e.target); if (e.target.matches('[data-doc-note]')) { var id=e.target.dataset.docNote; state.model.documents[id]=state.model.documents[id]||{}; state.model.documents[id].note=e.target.value; markDirty(); } });
    root.addEventListener('change', function(e) {
      if (e.target.matches('[data-field]')) readField(e.target);
      if (e.target.matches('[data-doc-status]')) { var id=e.target.dataset.docStatus; state.model.documents[id]=state.model.documents[id]||{}; state.model.documents[id].status=e.target.value; markDirty(); }
      if (e.target.id === 'ewDeal') loadDeal(e.target.value).catch(function(x){alert(x.message);});
    });
    root.addEventListener('click', function(e) {
      var step=e.target.closest('[data-step]'); if(step){ if(state.dirty && !confirm('Есть несохранённые изменения. Перейти без сохранения?')) return; state.step=step.dataset.step; draw(); return; }
      var a=e.target.closest('[data-ew]'); if(!a)return;
      if(a.dataset.ew==='save') save().catch(function(){});
      if(a.dataset.ew==='refresh') loadDeals().catch(function(x){alert(x.message);});
      if(a.dataset.ew==='new') createDeal();
      if(a.dataset.ew==='next'||a.dataset.ew==='prev') {
        var i=steps.findIndex(function(s){return s[0]===state.step;});
        if(state.dirty) { if(!confirm('Сохранить изменения перед переходом?')) return; save().then(function(){ state.step=steps[Math.max(0,Math.min(steps.length-1,i+(a.dataset.ew==='next'?1:-1)))][0]; draw(); }).catch(function(){}); }
        else { state.step=steps[Math.max(0,Math.min(steps.length-1,i+(a.dataset.ew==='next'?1:-1)))][0]; draw(); }
      }
    });
  }
  function render() {
    var root=$('#etrnWorkflowRoot'); if(!root)return; bind(root); draw();
    loadDeals().then(function(){ if(!state.dealId && state.deals.length) { state.dealId=state.deals[0].id; return loadDeal(state.dealId); } }).catch(function(e){ root.innerHTML='<div class="ew-error">'+esc(e.message)+'</div>'; });
  }
  window.IOMA_ETRN_WORKFLOW={render:render};
  document.addEventListener('DOMContentLoaded', function(){ var root=$('#etrnWorkflowRoot'); if(root)bind(root); });
})();