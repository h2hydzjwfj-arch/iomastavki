'use strict';

const OWN_COMPANIES = {
  asia_import: { name: 'ООО «Азия Импорт»', tax: 'УСН' },
  araliu_track: { name: 'ООО «Аралия Трек»', tax: 'ОСНО' }
};
const SCENARIOS = new Set(['our_contract', 'client_contract']);
const MODES = new Set(['road', 'rail', 'sea', 'air', 'multimodal']);
const LEG_STATES = new Set(['not_applicable', 'planned', 'in_progress', 'done']);
const DOC_STATES = new Set(['not_requested', 'requested', 'received', 'checked', 'not_required']);

function cleanText(v, max = 300) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}
function cleanNumber(v) {
  if (v == null || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n < 1e9 ? n : null;
}
function cleanEnum(v, set, fallback) { return set.has(v) ? v : fallback; }
function cleanWorkflow(src = {}) {
  const p = src.parties || {}, c = src.cargo || {}, r = src.route || {}, docs = src.documents || {};
  const docOut = {};
  for (const [k, v] of Object.entries(docs).slice(0, 40)) {
    if (!/^[a-z0-9_-]{1,50}$/i.test(k)) continue;
    docOut[k] = {
      status: cleanEnum(v && v.status, DOC_STATES, 'not_requested'),
      note: cleanText(v && v.note, 500)
    };
  }
  const ownCompany = cleanEnum(src.ownCompany, new Set(Object.keys(OWN_COMPANIES)), '');
  const agreementType = ownCompany === 'asia_import' ? 'forwarding' : cleanEnum(src.agreementType, new Set(['supply', 'forwarding']), src.scenario === 'our_contract' ? 'supply' : 'forwarding');
  const scenario = ownCompany === 'asia_import' ? 'client_contract' : (agreementType === 'supply' ? 'our_contract' : 'client_contract');
  return {
    version: 2,
    scenario,
    agreementType,
    ownCompany,
    parties: {
      client: cleanText(p.client), supplier: cleanText(p.supplier), carrier: cleanText(p.carrier),
      carrierContractParty: cleanText(p.carrierContractParty), customsBroker: cleanText(p.customsBroker),
      shipper: cleanText(p.shipper), consignee: cleanText(p.consignee),
      buyer: cleanText(p.buyer), importer: cleanText(p.importer),
      warehouse: cleanText(p.warehouse), contact: cleanText(p.contact), phone: cleanText(p.phone)
    },
    cargo: {
      description: cleanText(c.description, 1000), hsCode: cleanText(c.hsCode, 20),
      weightKg: cleanNumber(c.weightKg), volumeM3: cleanNumber(c.volumeM3),
      packages: cleanNumber(c.packages), dangerous: !!c.dangerous,
      temperature: cleanText(c.temperature, 120), marks: cleanText(c.marks, 500)
    },
    route: {
      mode: cleanEnum(r.mode, MODES, 'multimodal'),
      internationalMode: cleanEnum(r.internationalMode, MODES, 'road'),
      origin: cleanText(r.origin), destination: cleanText(r.destination),
      internationalCarrier: cleanText(r.internationalCarrier),
      russianRoad: !!r.russianRoad, russianFrom: cleanText(r.russianFrom),
      russianTo: cleanText(r.russianTo), russianCarrier: cleanText(r.russianCarrier),
      internationalStatus: cleanEnum(r.internationalStatus, LEG_STATES, 'planned'),
      russianStatus: cleanEnum(r.russianStatus, LEG_STATES, 'not_applicable')
    },
    custody: {
      ourCompanyTakesCargo: !!(src.custody && src.custody.ourCompanyTakesCargo),
      expeditorReceiptIssued: !!(src.custody && src.custody.expeditorReceiptIssued),
      ourCompanyContractsCarrier: !!(src.custody && src.custody.ourCompanyContractsCarrier)
    },
    epd: {
      operator: cleanEnum(src.epd && src.epd.operator, new Set(['kontur','other','none']), ''),
      companyUKEP: !!(src.epd && src.epd.companyUKEP),
      employeeMCHD: !!(src.epd && src.epd.employeeMCHD),
      driverAppReady: !!(src.epd && src.epd.driverAppReady)
    },
    kontur: (function (k) { k = k || {}; const o = {}; ['waybillNo','orderNo','shipperInn','consigneeInn','carrierInn','pack','readdressPhone','driverName','driverPhone','dlSeries','dlNo','plate','truck'].forEach(function (f) { o[f] = cleanText(k[f], 200); }); return o; })(src.kontur),
    documents: docOut,
    notes: cleanText(src.notes, 5000),
    updatedAt: new Date().toISOString()
  };
}

function setup(app, ctx) {
  const { store, admin, newId } = ctx;
  const findDeal = (db, id) => (db.deals || []).find(x => x.id === id && !x.deletedAt);
  app.get('/api/etrn-workflow/deals', admin, (req, res) => {
    const db = store.load();
    const items = (db.deals || []).filter(x => !x.deletedAt).slice(0, 500).map(x => ({
      id: x.id, number: x.number || '', title: x.title || x.cargo || 'Сделка',
      funnel: x.funnel || '', company: x.company || '', cargo: x.cargo || '',
      updatedAt: x.updatedAt || x.createdAt || ''
    }));
    res.json({ ok: true, items });
  });
  app.get('/api/etrn-workflow/:dealId', admin, (req, res) => {
    const db = store.load(), deal = findDeal(db, req.params.dealId);
    if (!deal) return res.status(404).json({ ok: false, error: 'Сделка не найдена' });
    const saved = db.etrnWorkflows && db.etrnWorkflows[deal.id];
    res.json({ ok: true, item: saved ? cleanWorkflow(saved) : cleanWorkflow({
      scenario: deal.funnel === 'Наш контракт' ? 'our_contract' : 'client_contract',
      parties: { client: deal.company || deal.contactName || '', buyer: '', importer: '' },
      cargo: { description: deal.cargo || '', weightKg: deal.weight, volumeM3: deal.volume, packages: deal.places },
      route: { mode: deal.mode === 'auto' ? 'road' : deal.mode || 'multimodal', origin: deal.from || '', destination: deal.to || '' }
    }) });
  });
  app.put('/api/etrn-workflow/:dealId', admin, (req, res) => {
    const db = store.load(), deal = findDeal(db, req.params.dealId);
    if (!deal) return res.status(404).json({ ok: false, error: 'Сделка не найдена' });
    const workflow = cleanWorkflow(req.body || {});
    if (!db.etrnWorkflows) db.etrnWorkflows = {};
    db.etrnWorkflows[deal.id] = workflow;
    deal.updatedAt = new Date().toISOString();
    deal.activity = deal.activity || [];
    deal.activity.push({
      id: newId ? newId(4) : require('crypto').randomBytes(4).toString('hex'),
      at: deal.updatedAt, type: 'note', by: (req.who && req.who.name) || 'Администратор',
      text: 'Обновлён рабочий модуль оформления перевозки.', internal: true
    });
    store.save(db);
    res.json({ ok: true, item: workflow });
  });
}

module.exports = { setup, cleanWorkflow, OWN_COMPANIES };
