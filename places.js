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
let IDX=[];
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
  for (let i = 0; i < catalog.length; i++) {
    let tier = 9;
    for (const k of IDX[i]) {
      if (k === a || k === c) { tier = 0; break; }
      if (k.startsWith(a) || k.startsWith(c)) tier = Math.min(tier, 1);
      else if (tier > 2 && max && (lev(k.slice(0, a.length), a, max) <= max || lev(k.slice(0, c.length), c, max) <= max)) tier = 3;
    }
    if (tier < 9) out.push([tier + (catalog[i].cc === pref ? 0 : 0.5) - (catalog[i].priority || 0) * 0.3, i]);
  }
  out.sort((x, y) => x[0] - y[0] || catalog[x[1]].name.length - catalog[y[1]].name.length);
  return out.slice(0, limit || 20).map(([t,i])=>{const p=catalog[i];return {id:p.id,region:p.region,kind:p.kind,name:p.name,nameEn:p.en,nameZh:p.en,admin1:p.cc==='cn'?p.en+', '+p.region:p.region,country:p.country,country_code:p.cc.toUpperCase(),latitude:p.lat,longitude:p.lon,fuzzy:t>=3}});
}
function coords(name){const a=norm(name);if(!a)return null;const p=catalog[IDX.findIndex(k=>k.includes(a))];return p&&p.lat!=null?{lat:p.lat,lon:p.lon,name:p.name,cc:p.cc}:null}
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
const chineseNames={Moscow:'莫斯科','Saint Petersburg':'圣彼得堡',Vladivostok:'符拉迪沃斯托克',Novosibirsk:'新西伯利亚',Kazan:'喀山',Yekaterinburg:'叶卡捷琳堡'};
for(const p of catalog)if(p.cc==='ru' && chineseNames[p.en])p.aliases=[...(p.aliases||[]),chineseNames[p.en]];
const primaryByName=new Map();
function reindex(){
 IDX=catalog.map(p=>[...new Set([norm(p.name),norm(p.en),toCyr(p.en),...(p.aliases||[]).map(norm)])].filter(Boolean));
 primaryByName.clear();
 for(const p of catalog){
 const key=p.cc+p.name;
 if(!primaryByName.has(key)||p.priority>primaryByName.get(key).priority)primaryByName.set(key,p);
}
}
reindex();
function primary(p){return !p.custom&&primaryByName.get(p.cc+p.name)===p}
module.exports = { primary,reindex,catalog,byId,route,search, coords, count: () => catalog.length, norm };
