'use strict';
// Server only. Populated via the service secret, never included in model context.
let contacts = [], valid=true;
try {
  const list = JSON.parse(process.env.IOMA_MANAGER_CONTACTS || '[]');
  contacts = list.filter(
    (row) =>
      Array.isArray(row) &&
      row.length >= 2 &&
      row.length <= 4 &&
      row.every((x) => typeof x === 'string') &&
      row[0].trim() &&
      row[1].trim(),
  );
  valid=list.length===contacts.length;
} catch {
  valid=false;
  console.warn('Проверьте формат справочника подрядчиков');
}
const normalize = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^а-яёa-z]/giu, '');
const terms = contacts
  .flatMap(([company, name, , mail]) => [
    normalize(company.split('.')[0]),
    normalize(company.split(/\s+/).at(-1)),
    normalize(name.split(/\s+/).at(-1)).slice(0, -1),
    normalize((mail || '').split('@')[0]),
  ])
  .filter((x) => x.length >= 4);
const numbers = contacts
  .flatMap(([, , phone]) => (phone || '').split(/[;/]/).map((x) => x.replace(/\D/g, '').slice(1, 11)))
  .filter((x) => x.length === 10);
function contains(value) {
  const raw = JSON.stringify(value ?? '');
  const text = normalize(raw),
    digits = raw.replace(/\D/g, '');
  return /(?:fastrans|fesco|фастранс|феско)/iu.test(text) || terms.some((term) => text.includes(term)) || numbers.some((num) => digits.includes(num));
}
function allowsModel(value) {
  if(!valid || contains(value)) return false;
  if (!contacts.length && /(?:подрядчик|экспедитор|партн[её]р|contractor|forwarder|承运商|taşeron)/iu.test(JSON.stringify(value))) return false;
  return true;
}
module.exports={contacts,contains,allowsModel,configured:valid&&contacts.length>0};
