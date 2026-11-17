'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanWorkflow, OWN_COMPANIES } = require('../etrn-workflow-api');

test('keeps the two fixed IOMASTAVKA legal entities and tax regimes', () => {
  assert.equal(OWN_COMPANIES.asia_import.name, 'ООО «Азия Импорт»');
  assert.equal(OWN_COMPANIES.asia_import.tax, 'УСН');
  assert.equal(OWN_COMPANIES.araliu_track.name, 'ООО «Аралия Трек»');
  assert.equal(OWN_COMPANIES.araliu_track.tax, 'ОСНО');
});

test('normalizes the client-contract scenario and preserves party roles separately', () => {
  const item = cleanWorkflow({
    scenario: 'client_contract',
    ownCompany: 'araliu_track',
    parties: {
      client: 'ООО Клиент',
      buyer: 'ООО Клиент',
      importer: 'ООО Клиент',
      carrier: 'ООО Перевозчик',
      shipper: 'Склад поставщика',
      consignee: 'Склад клиента'
    }
  });
  assert.equal(item.scenario, 'client_contract');
  assert.equal(item.ownCompany, 'araliu_track');
  assert.equal(item.parties.buyer, 'ООО Клиент');
  assert.equal(item.parties.importer, 'ООО Клиент');
  assert.equal(item.parties.carrier, 'ООО Перевозчик');
  assert.equal(item.parties.shipper, 'Склад поставщика');
  assert.equal(item.parties.consignee, 'Склад клиента');
});

test('does not treat an international waybill as an e-waybill by default', () => {
  const item = cleanWorkflow({
    route: { internationalMode: 'road', russianRoad: false, russianStatus: 'not_applicable' },
    epd: { operator: 'kontur', companyUKEP: true }
  });
  assert.equal(item.route.internationalMode, 'road');
  assert.equal(item.route.russianRoad, false);
  assert.equal(item.route.russianStatus, 'not_applicable');
  assert.equal(item.epd.operator, 'kontur');
});

test('sanitizes unknown enum values and document statuses', () => {
  const item = cleanWorkflow({
    scenario: 'invented',
    ownCompany: 'unknown',
    route: { mode: 'invented' },
    epd: { operator: 'invented' },
    documents: { etrn: { status: 'signed-by-magic', note: 'ok' }, '../bad': { status: 'checked' } }
  });
  assert.equal(item.scenario, 'client_contract');
  assert.equal(item.ownCompany, '');
  assert.equal(item.route.mode, 'multimodal');
  assert.equal(item.epd.operator, '');
  assert.equal(item.documents.etrn.status, 'not_requested');
  assert.equal(item.documents['../bad'], undefined);
});

test('Asia Import can only use forwarding services, never a supply contract', () => {
  const item = cleanWorkflow({ ownCompany: 'asia_import', agreementType: 'supply', scenario: 'our_contract' });
  assert.equal(item.ownCompany, 'asia_import');
  assert.equal(item.agreementType, 'forwarding');
  assert.equal(item.scenario, 'client_contract');
});

test('Aralia Track supports both supply and forwarding agreements', () => {
  const supply = cleanWorkflow({ ownCompany: 'araliu_track', agreementType: 'supply' });
  const forwarding = cleanWorkflow({ ownCompany: 'araliu_track', agreementType: 'forwarding' });
  assert.equal(supply.scenario, 'our_contract');
  assert.equal(forwarding.scenario, 'client_contract');
});
