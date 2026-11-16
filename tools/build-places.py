import json, re, math, unicodedata, csv, sys

SRC = json.load(open('/home/claude/lutangar/cities.json/cities.json'))
# ---------------- палладий: пиньинь → кириллица
INI = [('zh', 'чж'), ('ch', 'ч'), ('sh', 'ш'), ('b', 'б'), ('p', 'п'), ('m', 'м'), ('f', 'ф'), ('d', 'д'), ('t', 'т'), ('n', 'н'), ('l', 'л'), ('g', 'г'), ('k', 'к'), ('h', 'х'),
       ('j', 'цз'), ('q', 'ц'), ('x', 'с'), ('r', 'ж'), ('z', 'цз'), ('c', 'ц'), ('s', 'с')]
FIN = {'a': 'а', 'o': 'о', 'e': 'э', 'ai': 'ай', 'ei': 'эй', 'ao': 'ао', 'ou': 'оу', 'an': 'ань', 'en': 'энь', 'ang': 'ан', 'eng': 'эн', 'ong': 'ун', 'er': 'эр',
       'i': 'и', 'ia': 'я', 'ie': 'е', 'iao': 'яо', 'iu': 'ю', 'ian': 'янь', 'in': 'инь', 'iang': 'ян', 'ing': 'ин', 'iong': 'юн',
       'u': 'у', 'ua': 'уа', 'uo': 'о', 'uai': 'уай', 'ui': 'уй', 'uan': 'уань', 'un': 'унь', 'uang': 'уан', 'v': 'юй', 've': 'юэ', 'ue': 'юэ'}
ZERO = {'a': 'а', 'ai': 'ай', 'an': 'ань', 'ang': 'ан', 'ao': 'ао', 'e': 'э', 'ei': 'эй', 'en': 'энь', 'eng': 'эн', 'er': 'эр', 'o': 'о', 'ou': 'оу',
        'yi': 'и', 'ya': 'я', 'yao': 'яо', 'ye': 'е', 'you': 'ю', 'yan': 'янь', 'yin': 'инь', 'yang': 'ян', 'ying': 'ин', 'yong': 'юн', 'yo': 'ё',
        'yu': 'юй', 'yue': 'юэ', 'yuan': 'юань', 'yun': 'юнь', 'wu': 'у', 'wa': 'ва', 'wo': 'во', 'wai': 'вай', 'wei': 'вэй', 'wan': 'вань', 'wen': 'вэнь', 'wang': 'ван', 'weng': 'вэн'}
SYL = dict(ZERO)
for i, ic in INI:
    for f, fc in FIN.items():
        s = i + f
        if i in ('j', 'q', 'x') and f in ('u', 'ue', 'uan', 'un'):  # ü после j q x
            fc = {'u': 'юй', 'ue': 'юэ', 'uan': 'юань', 'un': 'юнь'}[f]
        if i in ('z', 'c', 's') and f == 'i': fc = 'ы'
        if i in ('zh', 'ch', 'sh', 'r') and f == 'i': fc = 'и'
        if i in ('l', 'n') and f in ('v', 've'): fc = {'v': 'юй', 've': 'юэ'}[f]
        if f in ('ia', 'ie', 'iao', 'iu', 'ian', 'iang', 'iong') and i in ('zh', 'ch', 'sh', 'r', 'z', 'c', 's', 'f', 'g', 'k', 'h'): continue
        SYL[s] = ic + fc
SYL.update({'lue': 'люэ', 'nue': 'нюэ'})
MAXL = max(map(len, SYL))
def seg(w):
    n = len(w); best = [None] * (n + 1); best[0] = []
    for i in range(n):
        if best[i] is None: continue
        for l in range(MAXL, 0, -1):
            s = w[i:i + l]
            if len(s) == l and s in SYL and (best[i + l] is None or len(best[i + l]) > len(best[i]) + 1): best[i + l] = best[i] + [s]
    return best[n]
def plain(s): return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')
def pall(name):
    out = []
    for w in re.split(r"([\s\-]+)", name):
        if not w.strip() or re.fullmatch(r'[\s\-]+', w): out.append(w); continue
        parts = []
        for p in w.split("'"):
            sg = seg(p.lower())
            if sg is None: return None
            parts.append(''.join(SYL[x] for x in sg))
        word = ''.join(parts)
        out.append(word[:1].upper() + word[1:])
    return ''.join(out)
NAIVE = [('zh', 'ж'), ('ch', 'ч'), ('sh', 'ш'), ('ng', 'нг'), ('a', 'а'), ('b', 'б'), ('c', 'ц'), ('d', 'д'), ('e', 'е'), ('f', 'ф'), ('g', 'г'), ('h', 'х'), ('i', 'и'), ('j', 'дж'),
         ('k', 'к'), ('l', 'л'), ('m', 'м'), ('n', 'н'), ('o', 'о'), ('p', 'п'), ('q', 'ч'), ('r', 'р'), ('s', 'с'), ('t', 'т'), ('u', 'у'), ('v', 'в'), ('w', 'в'), ('x', 'кс'), ('y', 'й'), ('z', 'з')]
def naive(name):
    s = plain(name).lower(); o = ''; i = 0
    while i < len(s):
        for a, b in NAIVE:
            if s.startswith(a, i): o += b; i += len(a); break
        else: o += s[i]; i += 1
    return o
# ---------------- обратная транслитерация (BGN/PCGN) для России
def ru_back(name):
    s = name.replace('’', "'").replace('ʹ', "'").replace('”', '"')
    rules = [("shch", 'щ'), ("zh", 'ж'), ("kh", 'х'), ("ts", 'ц'), ("ch", 'ч'), ("sh", 'ш'), ("yu", 'ю'), ("ya", 'я'), ("yë", 'ё'), ("yo", 'ё'), ("ë", 'ё'), ("'", 'ь'), ('"', 'ъ'),
             ("a", 'а'), ("b", 'б'), ("v", 'в'), ("g", 'г'), ("d", 'д'), ("z", 'з'), ("i", 'и'), ("k", 'к'), ("l", 'л'), ("m", 'м'), ("n", 'н'), ("o", 'о'), ("p", 'п'),
             ("r", 'р'), ("s", 'с'), ("t", 'т'), ("u", 'у'), ("f", 'ф')]
    out = []
    for w in re.split(r"([\s\-]+)", s):
        lw = w.lower(); o = ''; i = 0
        while i < len(lw):
            if lw.startswith('ye', i) and (i == 0 or lw[i - 1] in 'aeiouy\'ъь'): o += 'е'; i += 2; continue
            if lw.startswith('ye', i): o += 'ье'; i += 2; continue
            if lw[i] == 'e': o += 'э' if i == 0 else 'е'; i += 1; continue
            if lw.startswith('yy', i): o += 'ый'; i += 2; continue
            dg = next((b for a, b in (('yu', 'ю'), ('ya', 'я'), ('yë', 'ё'), ('yo', 'ё')) if lw.startswith(a, i)), None)
            if dg: o += ('ь' if i and lw[i - 1] not in "aeiouyë'ъь -" and dg != 'ё' and False else '') + dg; i += 2; continue
            if lw[i] == 'y':
                nxt = lw[i + 1] if i + 1 < len(lw) else ''
                prev = lw[i - 1] if i else ''
                o += 'й' if (prev in 'aeiouy' or not prev or nxt in 'aeiou') else 'ы'; i += 1; continue
            for a, b in rules:
                if lw.startswith(a, i): o += b; i += len(a); break
            else: o += lw[i]; i += 1
        out.append(o[:1].upper() + o[1:] if o else w)
    return ''.join(out)
EXC_CN = {'Beijing': 'Пекин', 'Harbin': 'Харбин', 'Urumqi': 'Урумчи', 'Hohhot': 'Хух-Хото', 'Erenhot': 'Эрэн-Хото', 'Manzhouli': 'Маньчжурия', 'Lhasa': 'Лхаса', 'Kashgar': 'Кашгар',
          'Hong Kong': 'Гонконг', 'Macau': 'Макао', "Xi'an": 'Сиань', 'Xian': 'Сиань', 'Nanjing': 'Нанкин', 'Ürümqi': 'Урумчи', 'Hailar': 'Хайлар', 'Khorgos': 'Хоргос', 'Korla': 'Корла',
          'Hotan': 'Хотан', 'Aksu': 'Аксу', 'Kuqa': 'Куча', 'Turpan': 'Турфан', 'Hami': 'Хами', 'Altay': 'Алтай', 'Tacheng': 'Чугучак', 'Yining': 'Кульджа', 'Alashankou': 'Алашанькоу',
          'Suifenhe': 'Суйфэньхэ', 'Heihe': 'Хэйхэ', 'Erlian': 'Эрлянь', 'Xinjiang': 'Синьцзян', 'Guangzhou': 'Гуанчжоу', 'Tianjin': 'Тяньцзинь', 'Shenzhen': 'Шэньчжэнь'}
# ---------------- регионы: ближайший известный город
cdb = open('/home/claude/iomastavki/cities-db.js', encoding='utf-8').read()
known = json.loads(re.search(r'(\[\[.*\]\])', cdb, re.S).group(1))
cn_known = [k for k in known if k[5] == 'cn']
hf = [r for r in csv.DictReader(open('/home/claude/hflabs/city/city.csv', encoding='utf-8'))]
def dist(a, b, c, d): return math.hypot(a - c, (b - d) * math.cos(math.radians((a + c) / 2))) * 111
def lev(a, b):
    if abs(len(a) - len(b)) > 3: return 9
    p = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        q = [i]
        for j, cb in enumerate(b, 1): q.append(min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (ca != cb)))
        p = q
    return p[-1]
places = []
for x in SRC:
    cc = x['country']
    if cc not in ('CN', 'RU'): continue
    lat, lon = float(x['lat']), float(x['lng'])
    en = plain(x['name']).replace(' Chengguanzhen', '').replace(' Jiedao', '').replace(' Zhen', '').strip()
    if cc == 'CN':
        ru = EXC_CN.get(en) or pall(en) or naive(en).capitalize()
        k = min(cn_known, key=lambda k: dist(lat, lon, k[6], k[7]))
        region = k[3]
        keys = {naive(en)}
    else:
        ru = {'Moscow': 'Москва', 'Saint Petersburg': 'Санкт-Петербург', 'Sevastopol': 'Севастополь'}.get(en) or ru_back(x['name']); region = ''
        h = min(hf, key=lambda r: dist(lat, lon, float(r['geo_lat']), float(r['geo_lon']))) if hf else None
        if h:
            d = dist(lat, lon, float(h['geo_lat']), float(h['geo_lon'])); nm = h['city'] or h['settlement'] or (h['region'] if h['region_type'] == 'г' else '')
            if d < 12 and nm and lev(nm.lower().replace('ё', 'е'), ru.lower().replace('ё', 'е')) <= 2: ru = nm
            if d < 200: region = (h['region'] + (' ' + h['region_type'] if h['region_type'] not in ('г', 'Респ') else '')).strip() if h['region_type'] != 'Респ' else 'Респ. ' + h['region']
        keys = set()
    places.append([ru, en, region, cc.lower(), round(lat, 4), round(lon, 4), sorted(keys)])
# города России из hflabs, которых нет в выборке
have = {(p[0].lower(), round(p[4], 1), round(p[5], 1)) for p in places if p[3] == 'ru'}
for h in hf:
    nm = h['city'] or h['settlement'] or (h['region'] if h['region_type'] == 'г' else ''); lat, lon = float(h['geo_lat']), float(h['geo_lon'])
    if not nm or any(abs(p[4] - lat) < .05 and abs(p[5] - lon) < .08 and p[0] == nm for p in places if p[3] == 'ru' and p[0][:1] == nm[:1]): continue
    places.append([nm, '', h['region'] + ('' if h['region_type'] in ('г',) else ' ' + h['region_type']), 'ru', round(lat, 4), round(lon, 4), []])
# логистические точки: порты, погранпереходы, станции, СВХ
EXTRA = [['Синьган', 'Xingang', 'Тяньцзинь (порт)', 'cn', 38.98, 117.79, ['ксинганг', 'синган', 'xingang', 'тяньцзинь порт']],
 ['Тангу', 'Tanggu', 'Тяньцзинь', 'cn', 39.02, 117.65, []], ['Наньша', 'Nansha', 'Гуандун (порт)', 'cn', 22.75, 113.6, ['наньша порт']], ['Яньтянь', 'Yantian', 'Гуандун (порт Шэньчжэня)', 'cn', 22.58, 114.27, ['янтянь']],
 ['Шэкоу', 'Shekou', 'Гуандун (порт Шэньчжэня)', 'cn', 22.48, 113.91, []], ['Хуанпу', 'Huangpu', 'Гуандун (порт Гуанчжоу)', 'cn', 23.1, 113.45, []], ['Цзэнчэн', 'Zengcheng', 'Гуандун (ЖД)', 'cn', 23.29, 113.83, ['зенгченг']],
 ['Гаои', 'Gaoyi', 'Хэбэй (ЖД)', 'cn', 37.62, 114.61, []], ['Эрэн-Хото (Эрлянь)', 'Erenhot', 'Внутренняя Монголия, погранпереход', 'cn', 43.65, 111.98, ['эрлянь', 'эрен хото', 'erlian']],
 ['Маньчжурия', 'Manzhouli', 'Внутренняя Монголия, погранпереход', 'cn', 49.6, 117.43, ['маньчжурия', 'манжоули']], ['Суйфэньхэ', 'Suifenhe', 'Хэйлунцзян, погранпереход', 'cn', 44.4, 131.15, ['суйфенхе']],
 ['Хоргос', 'Khorgos', 'Синьцзян, погранпереход', 'cn', 44.21, 80.42, ['хоргос', 'khorgos', 'horgos']], ['Алашанькоу', 'Alashankou', 'Синьцзян, погранпереход', 'cn', 45.17, 82.57, ['алашанкоу']],
 ['Хэйхэ', 'Heihe', 'Хэйлунцзян, погранпереход', 'cn', 50.24, 127.5, []], ['Пинсян', 'Pingxiang', 'Гуанси, погранпереход', 'cn', 22.1, 106.76, []],
 ['Забайкальск', 'Zabaykalsk', 'Забайкальский край, погранпереход', 'ru', 49.65, 117.33, []], ['Селятино', 'Selyatino', 'Московская обл. (ЖД терминал)', 'ru', 55.52, 36.98, []],
 ['Ворсино', 'Vorsino', 'Калужская обл. (ЖД терминал)', 'ru', 55.23, 36.69, []], ['Белый Раст', 'Bely Rast', 'Московская обл. (ЖД терминал)', 'ru', 56.13, 37.47, ['белый раст']],
 ['Электроугли', 'Elektrougli', 'Московская обл. (ЖД терминал)', 'ru', 55.73, 38.21, []], ['Порт Восточный', 'Vostochny', 'Приморский край (порт)', 'ru', 42.75, 133.07, ['восточный порт']],
 ['Находка', 'Nakhodka', 'Приморский край (порт)', 'ru', 42.81, 132.88, []], ['Зарубино', 'Zarubino', 'Приморский край (порт)', 'ru', 42.64, 131.08, []], ['Клещиха', 'Kleshchikha', 'Новосибирск (ЖД станция)', 'ru', 55.0, 82.85, []],
 ['Шушары', 'Shushary', 'Санкт-Петербург (ЖД станция)', 'ru', 59.8, 30.38, []], ['Пограничный', 'Pogranichny', 'Приморский край, погранпереход', 'ru', 44.4, 131.38, []], ['Наушки', 'Naushki', 'Бурятия, погранпереход', 'ru', 50.39, 106.1, []],
 ['Благовещенск', 'Blagoveshchensk', 'Амурская обл., погранпереход', 'ru', 50.27, 127.53, []], ['Шматово', 'Shmatovo', 'Московская обл.', 'ru', 55.6, 36.65, []], ['Можайск', 'Mozhaysk', 'Московская обл.', 'ru', 55.5, 36.03, []]]
places = EXTRA + places
# дубли (одно имя + почти те же координаты)
seen = set(); out = []
for p in places:
    k = (p[0].lower(), p[3], round(p[4]), round(p[5]))
    if k in seen: continue
    seen.add(k); out.append(p)
json.dump(out, open('/home/claude/iomastavki/places.json', 'w'), ensure_ascii=False, separators=(',', ':'))
import collections
print(len(out), collections.Counter(p[3] for p in out))
for n in ['Xingang', 'Hengshui', 'Yiwu', 'Zhengzhou', 'Dongguan', 'Wenzhou', 'Jinhua', 'Yuyao', 'Chizhou', 'Zhanjiang', 'Huizhou', 'Yueqing', 'Lanzhou', 'Hefei', 'Qingdao']:
    print(n, [p[0] + '/' + p[2] for p in out if p[1] == n][:2])
print([p[0] for p in out if p[3] == 'ru'][30:80])
