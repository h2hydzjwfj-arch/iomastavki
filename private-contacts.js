'use strict';
// Server-only. Do not include this list in prompts, assets or responses.
let contacts = [];
try {
  const list = JSON.parse(process.env.IOMA_MANAGER_CONTACTS || '[]');
  contacts = list.filter(
    (x) => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === 'string' && v.trim()),
  );
} catch {
  console.warn('Проверьте формат справочника подрядчиков');
}
const normalize = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^а-яёa-z]/giu, '');
const terms = contacts
  .flatMap(([company, name]) => [normalize(company), normalize(name.split(/\s+/).at(-1)).slice(0, -1)])
  .filter((s) => s.length >= 4);
function contains(value) {
  const text = normalize(JSON.stringify(value ?? ''));
  return terms.some((word) => text.includes(word));
}
module.exports = { contacts, contains };
