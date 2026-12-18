'use strict';
// Справочник населённых пунктов Китая и России для подсказок «Откуда / Куда».
// Источники: GeoNames cities1000 (CC BY 4.0, через github.com/lutangar/cities.json) и hflabs/city (CC BY 4.0).
// Мелкие сёла, которых нет в справочнике, ищет OpenStreetMap (Nominatim) — он подключён в /api/geocode.
// places.json: [русское название, латиница, регион, страна, широта, долгота, доп. ключи поиска].
// Китай — русские названия по системе Палладия + «как слышится» (Xingang → «ксинганг»), чтобы находить
// и правильное, и бытовое написание. Россия — города и посёлки с русскими названиями.
const fs = require('fs');
const path = require('path');
let P = [];
try { P = JSON.parse(fs.readFileSync(path.join(__dirname, 'places.json'), 'utf8')); } catch (e) { console.error('places.json:', e.message); }
const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/э/g, 'е').replace(/чж/g, 'ж').replace(/цз/g, 'з').replace(/кс(?=[иья])/g, 'с').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[ьъ'’ʹ`\s\-.,()]/g, '');
// латиница → «как слышится» кириллицей, чтобы запрос на любой раскладке находил место
const LAT = [['shch', 'щ'], ['zh', 'ж'], ['ch', 'ч'], ['sh', 'ш'], ['kh', 'х'], ['ts', 'ц'], ['ng', 'нг'], ['ya', 'я'], ['yu', 'ю'], ['a', 'а'], ['b', 'б'], ['c', 'ц'], ['d', 'д'], ['e', 'е'], ['f', 'ф'], ['g', 'г'], ['h', 'х'], ['i', 'и'], ['j', 'дж'], ['k', 'к'], ['l', 'л'], ['m', 'м'], ['n', 'н'], ['o', 'о'], ['p', 'п'], ['q', 'ч'], ['r', 'р'], ['s', 'с'], ['t', 'т'], ['u', 'у'], ['v', 'в'], ['w', 'в'], ['x', 'кс'], ['y', 'й'], ['z', 'з']];
function toCyr(s) { s = norm(s); let o = '', i = 0; while (i < s.length) { const r = LAT.find(([a]) => s.startsWith(a, i)); if (r) { o += r[1]; i += r[0].length; } else { o += s[i]; i++; } } return o; }
const IDX = P.map(p => { const keys = new Set([norm(p[0]), norm(p[1]), toCyr(p[1]), ...(p[6] || []).map(norm)]); keys.delete(''); return [...keys]; });
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; let best = i; for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); best = Math.min(best, cur[j]); } if (best > max) return max + 1; prev = cur; }
  return prev[b.length];
}
// scope: 'asia' — сначала Китай, 'russia' — сначала Россия
function search(q, scope, limit) {
  const a = norm(q), c = toCyr(q); if (!a) return [];
  const pref = scope === 'russia' ? 'ru' : 'cn', out = [];
  const max = a.length >= 7 ? 2 : a.length >= 4 ? 1 : 0;
  for (let i = 0; i < P.length; i++) {
    let tier = 9;
    for (const k of IDX[i]) {
      if (k === a || k === c) { tier = 0; break; }
      if (k.startsWith(a) || k.startsWith(c)) tier = Math.min(tier, 1);
      else if (tier > 2 && max && (lev(k.slice(0, a.length), a, max) <= max || lev(k.slice(0, c.length), c, max) <= max)) tier = 3;
    }
    if (tier < 9) out.push([tier + (P[i][3] === pref ? 0 : 0.5) - (P[i][7] || 0) * 0.3, i]);
  }
  out.sort((x, y) => x[0] - y[0] || P[x[1]][0].length - P[y[1]][0].length);
  return out.slice(0, limit || 20).map(([t, i]) => { const p = P[i]; return { id: catalog[i].id, region:p[2], kind:p[8].kind, name: p[0], nameEn: p[1] || p[0], nameZh: p[1] || p[0], admin1: p[3] === 'cn' && p[1] ? p[1] + ', ' + p[2] : p[2], country:catalog[i].country, country_code: p[3].toUpperCase(), latitude: p[4], longitude: p[5], fuzzy: t >= 3 }; });
}
function coords(name) { const a = norm(name); if (!a) return null; const i = IDX.findIndex(k => k.includes(a)); return i < 0 ? null : { lat: P[i][4], lon: P[i][5], name: P[i][0], cc: P[i][3] }; }
const PROV = { Anhui: 'Аньхой', Beijing: 'Пекин', Chongqing: 'Чунцин', Fujian: 'Фуцзянь', Gansu: 'Ганьсу', Guangdong: 'Гуандун', Guangxi: 'Гуанси', Guizhou: 'Гуйчжоу', Hainan: 'Хайнань', Hebei: 'Хэбэй', Heilongjiang: 'Хэйлунцзян', Henan: 'Хэнань', Hubei: 'Хубэй', Hunan: 'Хунань', 'Inner Mongolia': 'Внутренняя Монголия', Jiangsu: 'Цзянсу', Jiangxi: 'Цзянси', Jilin: 'Цзилинь', Liaoning: 'Ляонин', Ningxia: 'Нинся', Qinghai: 'Цинхай', Shaanxi: 'Шэньси', Shandong: 'Шаньдун', Shanghai: 'Шанхай', Shanxi: 'Шаньси', Sichuan: 'Сычуань', Tianjin: 'Тяньцзинь', Tibet: 'Тибет', Xinjiang: 'Синьцзян', Yunnan: 'Юньнань', Zhejiang: 'Чжэцзян', 'Hong Kong': 'Гонконг', Macau: 'Макао' };
P.forEach(p => { if (PROV[p[2]]) p[2] = PROV[p[2]]; });
const catalog=P.map(([name,en,region,cc,lat,lon,aliases,priority,meta])=>({
 id:cc+'-'+require('crypto').createHash('sha256').update(JSON.stringify([name,en,region,cc,lat,lon])).digest('hex').slice(0,16),
 name,en,region,cc,lat,lon,aliases,priority,...meta,country:({cn:'Китай',ru:'Россия',in:'Индия',kr:'Корея'})[cc]
}));
const byId=new Map(catalog.map(p=>[p.id,p]));
if(byId.size!==catalog.length)throw Error('Duplicate place ID');
function route(body){
 const data={};
 for(const side of ['from','to']){
   if(!body[side+'Id'])continue;
   const p=byId.get(body[side+'Id']);if(!p)return null;
   Object.assign(data,{[side]:p.name,[side+'Id']:p.id,[side+'Country']:p.cc,[side+'Region']:p.region});
 }
 return data;
}
const primaryByName=new Map();
for(const p of catalog){
 const key=p.cc+p.name;
 if(!primaryByName.has(key)||p.priority>primaryByName.get(key).priority)primaryByName.set(key,p);
}
function primary(p){return !p.custom&&primaryByName.get(p.cc+p.name)===p}
module.exports = { primary,catalog,byId,route,search, coords, count: () => P.length, norm };
