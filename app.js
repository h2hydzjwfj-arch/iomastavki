const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

// Запросы к серверу сайта помечаются языком и анонимным номером посетителя —
// так в журнале администратора видно, какие расчёты сделал один и тот же гость.
(()=>{try{
  const K='iomaVid';let v=window.safeGetStorage?window.safeGetStorage(K,''):'';
  if(!/^[a-z0-9]{8,32}$/.test(v||'')){v=(Math.random().toString(36).slice(2,10)+Date.now().toString(36)).slice(0,20);if(window.safeSetStorage)window.safeSetStorage(K,v)}
  const f=window.fetch.bind(window);
  window.fetch=(u,o)=>{try{const s=typeof u==='string'?u:(u&&u.url)||'';
    if(/^\/api\//.test(s)||s.indexOf(location.origin+'/api/')===0){o=Object.assign({},o||{});const h=new Headers(o.headers||(typeof u!=='string'&&u.headers)||{});h.set('X-Ioma-Visitor',v);h.set('X-Ioma-Lang',window.safeGetStorage?window.safeGetStorage('iomastavka_lang','ru'):'ru');o.headers=h}
  }catch(e){}return f(u,o)};
}catch(e){}})();

// --- Левая кнопка-док: открытие при наведении мыши ---
(function(){
  const dock = document.getElementById('controlDock');
  const tools = document.getElementById('controlTools');
  const launcher = document.getElementById('controlLauncher');
  if(!dock) return;
  dock.addEventListener('mouseenter', () => {
    dock.classList.add('open');
    if(tools) tools.setAttribute('aria-hidden','false');
    if(launcher) launcher.setAttribute('aria-expanded','true');
  });
  dock.addEventListener('mouseleave', () => {
    dock.classList.remove('open');
    if(tools) tools.setAttribute('aria-hidden','true');
    if(launcher) launcher.setAttribute('aria-expanded','false');
  });
})();

// --- Загрузка КП / ставок из файла в калькуляторе ---
(function(){
  const fileInput = document.getElementById('rateFileUpload');
  const statusEl = document.getElementById('rateUploadStatus');
  if(!fileInput) return;
  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if(!file) return;
    if(statusEl){ statusEl.textContent = 'Обрабатываю КП… Это может занять до 15 секунд.'; statusEl.style.color = '#78909f'; }
    const formData = new FormData();
    formData.append('file', file);
    try {
      const r = await fetch('/api/rates/import', { method: 'POST', body: formData });
      const d = await r.json();
      if (r.ok && d.ok) {
        if(statusEl){ statusEl.textContent = 'Успешно! Добавлено ставок: ' + (d.added||0); statusEl.style.color = '#26704a'; }
        try { await loadRates(); } catch(_) {}
        setTimeout(()=>{ if(statusEl) statusEl.textContent=''; }, 6000);
      } else {
        throw new Error(d.error || 'Ошибка загрузки');
      }
    } catch (err) {
      if(statusEl){ statusEl.textContent = 'Ошибка: ' + (err.message||err); statusEl.style.color = '#a94d4d'; }
    }
  });
})();


// HARDENED UI BOOT: these handlers are intentionally independent from the rest of the app.
// If an optional module fails later, the core windows, close buttons and theme controls still work.
(() => {
  const viewMap = {calculator:'calculatorView',assistant:'assistantView',forwarders:'forwardersView',news:'newsView',article:'articleView',customsView:'customsView'};
  const open = (name) => {
    const id=viewMap[name]; if(!id) return false;
    const target=document.getElementById(id); if(!target) return false;
    document.querySelectorAll('.view-layer').forEach(v=>{v.classList.remove('open');v.setAttribute('aria-hidden','true')});
    target.classList.add('open'); target.setAttribute('aria-hidden','false'); document.body.classList.add('view-open');
        // Отрисовка содержимого при открытии вида
    try {
      if (name === 'forwarders' && typeof renderDirectory === 'function') renderDirectory();
      if (name === 'news' && typeof loadNews === 'function') loadNews();
      if (name === 'assistant') setTimeout(function(){ document.getElementById('assistantInput')?.focus(); }, 120);
      if (name === 'customsView') setTimeout(function(){ document.getElementById('customsCode')?.focus(); }, 120);
    } catch (err) { console.warn('view render:', err); }
    return true;
  };
  const close = () => { document.querySelectorAll('.view-layer').forEach(v=>{v.classList.remove('open');v.setAttribute('aria-hidden','true')}); document.body.classList.remove('view-open'); };
  window.__iomaOpenView=open; window.__iomaCloseViews=close;
  // Окно закрывается только кликом по фону: нажали И отпустили мышь за окном.
  // Если зажали внутри окна (например, выделяли текст) и отпустили снаружи — окно остаётся.
  let downOn=null;
  document.addEventListener('pointerdown',e=>{downOn=e.target;window.__iomaDownOn=e.target},true);
  // решение владельца: окно закрывается только крестиком — случайный щелчок мимо ничего не закрывает
  window.__iomaBackdropClick=()=>false;
  document.addEventListener('click',(e)=>{
    const trigger=e.target.closest?.('[data-open-view]');
    if(trigger){ const name=trigger.getAttribute('data-open-view'); if(open(name)){e.preventDefault();e.stopPropagation();return;} }
    const closeBtn=e.target.closest?.('[data-close-view],.view-close');
    if(closeBtn){ close(); e.preventDefault(); e.stopPropagation(); return; }
    if(window.__iomaBackdropClick(e)){close();}
  }, true);
})();

const I18N = {
  ru:{title:'Расчёт ставки',from:'Откуда',to:'Куда',cargo:'ГРУЗ',weight:'Вес, кг',pieces:'Количество мест',distance:'Расстояние, км',auto:'Автоматически',dimensions:'ГАБАРИТЫ ОДНОГО МЕСТА',volumeAll:'Объём — по всем местам',length:'Длина',width:'Ширина',height:'Высота',forwarder:'Экспедитор',transport:'Вид транспорта',incoterms:'Условия поставки',dimWeight:'Объёмный вес',chooseForwarder:'Выберите экспедитора',chooseTransport:'Выберите транспорт',selected:'ЭКСПЕДИТОР',none:'Не выбран',calculate:'Рассчитать',agents:'Экспедиторы',assistant:'ИИ-ассистент',assistantSub:'Спросите что угодно по логистике',assistantHelp:'Можно писать обычным языком: маршрут, ставка, Incoterms, таможня, расчёт веса или новая ставка.',send:'Отправить',news:'Новости',newsSub:'Логистика · Китай · Таможня',logout:'Выйти',thinking:'Думаю над вашим ответом…',aiOff:'ИИ не подключён. Добавьте OPENAI_API_KEY в Render.',newsLoading:'Загружаю новости…',noNews:'Новости пока недоступны.',weatherError:'Погода временно недоступна.',todayDate:'—',home:'Главная',heroEyebrow:'ЛОГИСТИКА · КИТАЙ → РОССИЯ',heroText:'Купим в Китае. Привезём в Россию.\nОплатим поставщику, доставим авиа, авто, ЖД или морем, растаможим и сертифицируем — под ключ. Можем просто привезти ваш груз.',tileRates:'Расчёт ставок',tileRatesSub:'Маршрут, ставка и транспорт',tileAI:'AI-ассистент',tileAISub:'Текстом или голосом',tileAgents:'Экспедиторы',tileAgentsSub:'Контакты и направления перевозок',tileNews:'Новости ВЭД',tileNewsSub:'Китай · логистика · таможня',directoryEyebrow:'СПРАВОЧНИК',directorySub:'Поставщики и контакты по направлениям.',intelligence:'ИНТЕЛЛЕКТ',assistantSub2:'Логистика, расчёты и ВЭД — голосом или текстом.',attach:'Файл',fileHint:'Файл можно добавить вместе с сообщением',voice:'Микрофон',intelligenceFeed:'ИНФОРМАЦИОННАЯ ЛЕНТА',newsSub2:'Китай · логистика · таможня',chargeWeight:'Расчётный вес',company:'Компания',contact:'Контакт',phone:'Телефон',email:'Email',website:'Сайт',directions:'Направления',note:'Примечание',all:'Все',close:'Закрыть',weatherUpdating:'',distanceWaiting:'',autoByTransport:'Автоматически по транспорту',transportRail:'ЖД',transportRoad:'Авто',transportAir:'Авиа',transportSea:'Море',transportMulti:'Море + ЖД',menu:'Меню',ready:'Готов к разговору',listen:'Слушаю…',transcribe:'Расшифровываю…',recognized:'Речь распознана',fail:'Не удалось распознать голос',mic:'Нет доступа к микрофону',unavailable:'Голос недоступен',currencyCny:'CNY',currencyUsd:'USD',currencyEur:'EUR',oneCny:'1 CNY',oneUsd:'1 USD',oneEur:'1 EUR',cbr:'ЦБ РФ',articleLoading:'Готовлю статью…',articleError:'Не удалось подготовить статью.',articleListen:'Аудиоподкаст',articlePlay:'Слушать',articlePause:'Пауза',articleSource:'Материал подготовлен на основе новости',articleBack:'К новостям',autoVolumeLabel:'Объём',autoVolumetricLabel:'Объёмный вес',factorLabel:'Фактор',themeLight:'Светлая тема',themeDark:'Тёмная тема',themeToggle:'Сменить тему',customsEyebrow:'ТАМОЖЕННЫЙ КОНТРОЛЬ',customsTitle:'Проверка ТН ВЭД',customsHelp:'Укажите 10 цифр кода — покажу пошлину, НДС и разрешительные документы. Со стоимостью товара (в любой валюте) — суммы и таможенный сбор.',customsPlaceholder:'Например, 8467890000',customsCheck:'Проверить код'},

  tr:{title:'Navlun Hesaplama',from:'Nereden',to:'Nereye',cargo:'KARGO',weight:'Ağırlık, kg',pieces:'Parça sayısı',distance:'Mesafe, km',auto:'Otomatik',dimensions:'TEK PARÇA ÖLÇÜLERİ',volumeAll:'Hacim — tüm parçalar',length:'Uzunluk',width:'Genişlik',height:'Yükseklik',forwarder:'Forwarder',transport:'Taşıma şekli',incoterms:'Teslim şekli',dimWeight:'Hacimsel ağırlık',chooseForwarder:'Forwarder seçin',chooseTransport:'Taşıma şeklini seçin',selected:'FORWARDER',none:'Seçilmedi',calculate:'Hesapla',agents:'Forwarderlar',assistant:'Yapay zekâ asistanı',assistantSub:'Lojistik hakkında sorun',assistantHelp:'Rota, navlun, Incoterms, gümrük, ağırlık hesabı veya yeni bir fiyatı doğal dille yazabilirsiniz.',send:'Gönder',news:'Haberler',newsSub:'Lojistik · Çin · Gümrük',logout:'Çıkış',thinking:'Yanıt hazırlanıyor…',aiOff:'Yapay zekâ bağlı değil. Render üzerinde OPENAI_API_KEY ekleyin.',newsLoading:'Haberler yükleniyor…',noNews:'Haberler şu anda kullanılamıyor.',weatherError:'Hava durumu geçici olarak kullanılamıyor.',todayDate:'—',home:'Ana sayfa',heroEyebrow:'LOJİSTİK · ÇİN → RUSYA',heroText:'Doğru hesaplama. Akıllı asistan.\nKargo operasyonu için gereken her şey tek yerde.',tileRates:'Navlun hesaplama',tileRatesSub:'Rota, fiyat ve taşıma şekli',tileAI:'Yapay zekâ asistanı',tileAISub:'Metin veya ses',tileAgents:'Forwarderlar',tileAgentsSub:'İletişim bilgileri ve taşıma yönleri',tileNews:'Dış ticaret haberleri',tileNewsSub:'Çin · lojistik · gümrük',directoryEyebrow:'REHBER',directorySub:'Taşıma yönlerine göre tedarikçiler ve iletişim bilgileri.',intelligence:'ZEKA',assistantSub2:'Lojistik, hesaplamalar ve dış ticaret — sesli veya yazılı.',attach:'Dosya',fileHint:'Mesajınıza dosya ekleyebilirsiniz',voice:'Mikrofon',intelligenceFeed:'BİLGİ AKIŞI',newsSub2:'Çin · lojistik · gümrük',chargeWeight:'Hesaplanan ağırlık',company:'Şirket',contact:'Yetkili',phone:'Telefon',email:'E-posta',website:'Web sitesi',directions:'Yönler',note:'Not',all:'Tümü',close:'Kapat',weatherUpdating:'',distanceWaiting:'',autoByTransport:'Taşıma şekline göre otomatik',transportRail:'Demiryolu',transportRoad:'Karayolu',transportAir:'Hava yolu',transportSea:'Deniz yolu',transportMulti:'Deniz + Demiryolu',menu:'Menü',ready:'Konuşmaya hazır',listen:'Dinliyorum…',transcribe:'Yazıya dökülüyor…',recognized:'Konuşma algılandı',fail:'Ses tanınamadı',mic:'Mikrofon erişimi yok',unavailable:'Ses kullanılamıyor',currencyCny:'CNY',currencyUsd:'USD',currencyEur:'EUR',oneCny:'1 CNY',oneUsd:'1 USD',oneEur:'1 EUR',cbr:'Rusya Merkez Bankası',articleLoading:'Makale hazırlanıyor…',articleError:'Makale hazırlanamadı.',articleListen:'Sesli podcast',articlePlay:'Dinle',articlePause:'Duraklat',articleSource:'Seçilen haber temel alınarak hazırlandı',articleBack:'Haberlere dön',autoVolumeLabel:'Hacim',autoVolumetricLabel:'Hacimsel ağırlık',factorLabel:'Faktör',themeLight:'Açık tema',themeDark:'Koyu tema',themeToggle:'Temayı değiştir',customsEyebrow:'GÜMRÜK KONTROLÜ',customsTitle:'GTİP KODU KONTROLÜ',customsHelp:'EAEU GTİP kodunu girin — gümrük vergisi, KDV, gümrük harçları, işaretleme ve diğer önlemler otomatik olarak kontrol edilir.',customsPlaceholder:'Örneğin 8467890000',customsCheck:'Kodu kontrol et'},  en:{title:'Rate calculation',from:'From',to:'To',cargo:'CARGO',weight:'Weight, kg',pieces:'Pieces',distance:'Distance, km',auto:'Automatic',dimensions:'DIMENSIONS OF ONE PIECE',volumeAll:'Volume — all pieces',length:'Length',width:'Width',height:'Height',forwarder:'Forwarder',transport:'Transport',incoterms:'Incoterms',dimWeight:'Volumetric weight',chooseForwarder:'Choose forwarder',chooseTransport:'Choose transport',selected:'FORWARDER',none:'Not selected',calculate:'Calculate',agents:'Forwarders',assistant:'AI assistant',assistantSub:'Ask anything about logistics',assistantHelp:'Write naturally: route, rate, Incoterms, customs, weight calculation or a new rate.',send:'Send',news:'News',newsSub:'Logistics · China · Customs',logout:'Log out',thinking:'Thinking about your answer…',aiOff:'AI is not connected. Add OPENAI_API_KEY in Render.',newsLoading:'Loading news…',noNews:'News are temporarily unavailable.',weatherError:'Weather is temporarily unavailable.',todayDate:'—',home:'Home',heroEyebrow:'LOGISTICS · CHINA → RUSSIA',heroText:'We buy in China. We deliver to Russia.\nSupplier payment, air, road, rail or sea delivery, customs clearance and certification — turnkey. Or we simply ship your cargo.',tileRates:'Rate calculation',tileRatesSub:'Route, rate and transport',tileAI:'AI assistant',tileAISub:'Text or voice',tileAgents:'Forwarders',tileAgentsSub:'Contacts and transport directions',tileNews:'Trade news',tileNewsSub:'China · logistics · customs',directoryEyebrow:'DIRECTORY',directorySub:'Suppliers and contacts by transport direction.',intelligence:'INTELLIGENCE',assistantSub2:'Logistics, rates and foreign trade — by voice or text.',attach:'File',fileHint:'Attach a file with your message',voice:'Microphone',intelligenceFeed:'NEWS FEED',newsSub2:'China · logistics · customs',chargeWeight:'Chargeable weight',company:'Company',contact:'Contact',phone:'Phone',email:'Email',website:'Website',directions:'Directions',note:'Note',all:'All',close:'Close',weatherUpdating:'',distanceWaiting:'',autoByTransport:'Automatic by transport',transportRail:'Rail',transportRoad:'Road',transportAir:'Air',transportSea:'Sea',transportMulti:'Sea + Rail',menu:'Menu',ready:'Ready to talk',listen:'Listening…',transcribe:'Transcribing…',recognized:'Speech recognized',fail:'Could not recognize speech',mic:'Microphone access denied',unavailable:'Voice unavailable',currencyCny:'CNY',currencyUsd:'USD',currencyEur:'EUR',oneCny:'1 CNY',oneUsd:'1 USD',oneEur:'1 EUR',cbr:'CBR',articleLoading:'Preparing article…',articleError:'Could not prepare the article.',articleListen:'Audio podcast',articlePlay:'Listen',articlePause:'Pause',articleSource:'Prepared from the selected news item',articleBack:'Back to news',autoVolumeLabel:'Volume',autoVolumetricLabel:'Volumetric weight',factorLabel:'Factor',themeLight:'Light theme',themeDark:'Dark theme',themeToggle:'Switch theme',customsEyebrow:'CUSTOMS CONTROL',customsTitle:'HS / TN VED CHECK',customsHelp:'Enter the 10-digit code — you get the duty, VAT and required permits. Add the goods value (any currency) to see amounts and the customs fee.',customsPlaceholder:'For example, 8467890000',customsCheck:'Check code'},
  zh:{title:'运价计算',from:'起运地',to:'目的地',cargo:'货物',weight:'重量，公斤',pieces:'件数',distance:'距离，公里',auto:'自动',dimensions:'单件尺寸',volumeAll:'体积 — 所有件',length:'长度',width:'宽度',height:'高度',forwarder:'货运代理',transport:'运输方式',incoterms:'贸易术语',dimWeight:'体积重量',chooseForwarder:'选择货运代理',chooseTransport:'选择运输方式',selected:'货运代理',none:'未选择',calculate:'计算',agents:'货运代理',assistant:'AI 助手',assistantSub:'咨询物流问题',assistantHelp:'可以直接输入路线、运价、贸易术语、清关或体积重量问题。',send:'发送',news:'新闻',newsSub:'物流 · 中国 · 海关',logout:'退出',thinking:'正在组织答案…',aiOff:'AI 尚未连接。请在 Render 添加 OPENAI_API_KEY。',newsLoading:'正在加载新闻…',noNews:'暂时没有新闻。',weatherError:'天气暂时不可用。',todayDate:'—',home:'首页',heroEyebrow:'物流 · 中国 → 俄罗斯',heroText:'在中国采购。运到俄罗斯。\n向供应商付款，空运、公路、铁路或海运，清关和认证 —— 一站式服务。也可以只运输您的货物。',tileRates:'运价计算',tileRatesSub:'路线、运价和运输方式',tileAI:'AI 助手',tileAISub:'文字或语音',tileAgents:'货运代理',tileAgentsSub:'联系方式和运输方向',tileNews:'外贸新闻',tileNewsSub:'中国 · 物流 · 海关',directoryEyebrow:'通讯录',directorySub:'按运输方向查看供应商和联系方式。',intelligence:'智能',assistantSub2:'物流、运价和外贸 — 支持语音或文字。',attach:'文件',fileHint:'可以随消息添加文件',voice:'麦克风',intelligenceFeed:'资讯',newsSub2:'中国 · 物流 · 海关',chargeWeight:'计费重量',company:'公司',contact:'联系人',phone:'电话',email:'邮箱',website:'网站',directions:'运输方向',note:'备注',all:'全部',close:'关闭',weatherUpdating:'',distanceWaiting:'',autoByTransport:'根据运输方式自动计算',transportRail:'铁路',transportRoad:'公路',transportAir:'空运',transportSea:'海运',transportMulti:'海运 + 铁路',menu:'菜单',ready:'准备好开始对话',listen:'正在听…',transcribe:'正在转写…',recognized:'已识别语音',fail:'无法识别语音',mic:'没有麦克风权限',unavailable:'语音不可用',currencyCny:'CNY',currencyUsd:'USD',currencyEur:'EUR',oneCny:'1 CNY',oneUsd:'1 USD',oneEur:'1 EUR',cbr:'中国人民银行',articleLoading:'正在准备文章…',articleError:'无法生成文章。',articleListen:'音频播客',articlePlay:'播放',articlePause:'暂停',articleSource:'根据所选新闻整理',articleBack:'返回新闻',autoVolumeLabel:'体积',autoVolumetricLabel:'体积重量',factorLabel:'换算系数',themeLight:'浅色主题',themeDark:'深色主题',themeToggle:'切换主题',customsEyebrow:'海关监管',customsTitle:'海关编码检查',customsHelp:'输入10位海关编码 — 显示关税、增值税和所需许可文件。填写货值（任意货币）可计算金额和海关手续费。',customsPlaceholder:'例如 8467890000',customsCheck:'检查编码'},
  de:{title:'Tarifberechnung',from:'Von',to:'Nach',cargo:'FRACHT',weight:'Gewicht, kg',pieces:'Anzahl Packstücke',distance:'Entfernung, km',auto:'Automatisch',dimensions:'MASSE EINES PACKSTÜCKS',volumeAll:'Volumen — alle Packstücke',length:'Länge',width:'Breite',height:'Höhe',forwarder:'Spediteur',transport:'Transportart',incoterms:'Lieferbedingungen',dimWeight:'Volumengewicht',chooseForwarder:'Spediteur wählen',chooseTransport:'Transport wählen',selected:'SPEDITEUR',none:'Nicht gewählt',calculate:'Berechnen',agents:'Spediteure',assistant:'KI-Assistent',assistantSub:'Fragen Sie alles zur Logistik',assistantHelp:'Schreiben Sie ganz normal: Route, Tarif, Incoterms, Zoll, Gewichtsberechnung oder ein neuer Tarif.',send:'Senden',news:'Nachrichten',newsSub:'Logistik · China · Zoll',logout:'Abmelden',thinking:'Ich denke über die Antwort nach…',aiOff:'KI ist nicht verbunden. Fügen Sie OPENAI_API_KEY in Render hinzu.',newsLoading:'Nachrichten werden geladen…',noNews:'Nachrichten sind vorübergehend nicht verfügbar.',weatherError:'Wetter ist vorübergehend nicht verfügbar.',todayDate:'—',home:'Startseite',heroEyebrow:'LOGISTIK · CHINA → RUSSLAND',heroText:'Wir kaufen in China. Wir liefern nach Russland.\nZahlung an den Lieferanten, Luft-, Lkw-, Bahn- oder Seefracht, Verzollung und Zertifizierung — schlüsselfertig. Oder wir transportieren einfach Ihre Fracht.',tileRates:'Tarifberechnung',tileRatesSub:'Route, Tarif und Transport',tileAI:'KI-Assistent',tileAISub:'Per Text oder Sprache',tileAgents:'Spediteure',tileAgentsSub:'Kontakte und Transportrichtungen',tileNews:'Außenhandelsnachrichten',tileNewsSub:'China · Logistik · Zoll',directoryEyebrow:'VERZEICHNIS',directorySub:'Lieferanten und Kontakte nach Richtungen.',intelligence:'INTELLIGENZ',assistantSub2:'Logistik, Berechnungen und Außenhandel — per Sprache oder Text.',attach:'Datei',fileHint:'Sie können der Nachricht eine Datei anhängen',voice:'Mikrofon',intelligenceFeed:'NACHRICHTENFEED',newsSub2:'China · Logistik · Zoll',chargeWeight:'Abrechnungsgewicht',company:'Firma',contact:'Kontakt',phone:'Telefon',email:'E-Mail',website:'Website',directions:'Richtungen',note:'Anmerkung',all:'Alle',close:'Schließen',weatherUpdating:'',distanceWaiting:'',autoByTransport:'Automatisch nach Transportart',transportRail:'Bahn',transportRoad:'Lkw',transportAir:'Luftfracht',transportSea:'Seefracht',transportMulti:'See + Bahn',menu:'Menü',ready:'Bereit zum Gespräch',listen:'Ich höre zu…',transcribe:'Wird transkribiert…',recognized:'Sprache erkannt',fail:'Sprache konnte nicht erkannt werden',mic:'Kein Zugriff auf das Mikrofon',unavailable:'Sprache nicht verfügbar',currencyCny:'CNY',currencyUsd:'USD',currencyEur:'EUR',oneCny:'1 CNY',oneUsd:'1 USD',oneEur:'1 EUR',cbr:'Bank von Russland',articleLoading:'Artikel wird vorbereitet…',articleError:'Der Artikel konnte nicht vorbereitet werden.',articleListen:'Audio-Podcast',articlePlay:'Anhören',articlePause:'Pause',articleSource:'Auf Grundlage der Nachricht erstellt',articleBack:'Zurück zu den Nachrichten',autoVolumeLabel:'Volumen',autoVolumetricLabel:'Volumengewicht',factorLabel:'Faktor',themeLight:'Helles Design',themeDark:'Dunkles Design',themeToggle:'Design wechseln',customsEyebrow:'ZOLLKONTROLLE',customsTitle:'Zolltarifnummer prüfen',customsHelp:'Geben Sie den 10-stelligen Code ein — ich zeige Zoll, Mehrwertsteuer und Genehmigungsdokumente. Mit dem Warenwert (in beliebiger Währung) — Beträge und Zollgebühr.',customsPlaceholder:'Zum Beispiel 8467890000',customsCheck:'Code prüfen'},
  fr:{title:'Calcul du tarif',from:'Départ',to:'Arrivée',cargo:'MARCHANDISE',weight:'Poids, kg',pieces:'Nombre de colis',distance:'Distance, km',auto:'Automatique',dimensions:'DIMENSIONS D’UN COLIS',volumeAll:'Volume — tous les colis',length:'Longueur',width:'Largeur',height:'Hauteur',forwarder:'Transitaire',transport:'Mode de transport',incoterms:'Conditions de livraison',dimWeight:'Poids volumétrique',chooseForwarder:'Choisir un transitaire',chooseTransport:'Choisir le transport',selected:'TRANSITAIRE',none:'Non choisi',calculate:'Calculer',agents:'Transitaires',assistant:'Assistant IA',assistantSub:'Posez toute question sur la logistique',assistantHelp:'Écrivez simplement : itinéraire, tarif, Incoterms, douane, calcul du poids ou nouveau tarif.',send:'Envoyer',news:'Actualités',newsSub:'Logistique · Chine · Douane',logout:'Se déconnecter',thinking:'Je réfléchis à la réponse…',aiOff:'L’IA n’est pas connectée. Ajoutez OPENAI_API_KEY dans Render.',newsLoading:'Chargement des actualités…',noNews:'Actualités temporairement indisponibles.',weatherError:'Météo temporairement indisponible.',todayDate:'—',home:'Accueil',heroEyebrow:'LOGISTIQUE · CHINE → RUSSIE',heroText:'Nous achetons en Chine. Nous livrons en Russie.\nPaiement du fournisseur, transport aérien, routier, ferroviaire ou maritime, dédouanement et certification — clés en main. Ou nous transportons simplement votre marchandise.',tileRates:'Calcul des tarifs',tileRatesSub:'Itinéraire, tarif et transport',tileAI:'Assistant IA',tileAISub:'Par texte ou par voix',tileAgents:'Transitaires',tileAgentsSub:'Contacts et directions de transport',tileNews:'Actualités du commerce extérieur',tileNewsSub:'Chine · logistique · douane',directoryEyebrow:'ANNUAIRE',directorySub:'Fournisseurs et contacts par direction.',intelligence:'INTELLIGENCE',assistantSub2:'Logistique, calculs et commerce extérieur — par voix ou par texte.',attach:'Fichier',fileHint:'Vous pouvez joindre un fichier au message',voice:'Micro',intelligenceFeed:'FIL D’ACTUALITÉ',newsSub2:'Chine · logistique · douane',chargeWeight:'Poids taxable',company:'Société',contact:'Contact',phone:'Téléphone',email:'E-mail',website:'Site',directions:'Directions',note:'Remarque',all:'Tous',close:'Fermer',weatherUpdating:'',distanceWaiting:'',autoByTransport:'Automatique selon le transport',transportRail:'Rail',transportRoad:'Route',transportAir:'Aérien',transportSea:'Maritime',transportMulti:'Mer + rail',menu:'Menu',ready:'Prêt à discuter',listen:'J’écoute…',transcribe:'Transcription…',recognized:'Parole reconnue',fail:'Impossible de reconnaître la voix',mic:'Pas d’accès au micro',unavailable:'Voix indisponible',currencyCny:'CNY',currencyUsd:'USD',currencyEur:'EUR',oneCny:'1 CNY',oneUsd:'1 USD',oneEur:'1 EUR',cbr:'Banque de Russie',articleLoading:'Préparation de l’article…',articleError:'Impossible de préparer l’article.',articleListen:'Podcast audio',articlePlay:'Écouter',articlePause:'Pause',articleSource:'Préparé à partir de l’actualité',articleBack:'Retour aux actualités',autoVolumeLabel:'Volume',autoVolumetricLabel:'Poids volumétrique',factorLabel:'Facteur',themeLight:'Thème clair',themeDark:'Thème sombre',themeToggle:'Changer de thème',customsEyebrow:'CONTRÔLE DOUANIER',customsTitle:'Vérifier le code douanier',customsHelp:'Saisissez le code à 10 chiffres — j’indique les droits, la TVA et les documents d’autorisation. Avec la valeur des marchandises (toute devise) — montants et redevance douanière.',customsPlaceholder:'Par exemple 8467890000',customsCheck:'Vérifier le code'}
};

const modes={air:{ru:'Авиа',en:'Air',zh:'空运',factor:167},road:{ru:'Авто',en:'Road',zh:'公路',factor:400},rail:{ru:'ЖД',en:'Rail',zh:'铁路',factor:500},sea:{ru:'Море',en:'Sea',zh:'海运',factor:1000},multimodal:{ru:'Море + ЖД',en:'Sea + Rail',zh:'海运+铁路',factor:1000}};
const modeGroups=[['rail','transportRail'],['road','transportRoad'],['air','transportAir'],['sea','transportSea'],['multimodal','transportMulti']];
let lang=(window.safeGetStorage?window.safeGetStorage('iomastavka_lang','ru'):'ru')||'ru'; if(['ru','en','zh','tr','de','fr'].indexOf(lang)<0)lang='ru'; // турецкий убран с сайта — у кого был выбран, показываем русский
let rates={}; let currentArticleNews=null; let selectedForwarder=''; let selectedMode=''; let selectedFactor=167;
let selectedCities={from:null,to:null};
let dimensionUnit='mm';
let agentDirectory=[]; // контакты агентов приходят с сервера только администратору (/api/agents)
let chatHistory=[];

// Быстрый локальный справочник. Он работает мгновенно и не ждёт API.
const cities=window.IOMA_CITIES, ASIA_CODES=new Set(['cn','kr','in']);
function tr(k){return (I18N[lang]||I18N.ru)[k]||I18N.ru[k]||k} // de/fr: русский текст переводит словарь i18n-v3
function modeName(k){return modes[k]?.[lang]||modes[k]?.ru||k}
function setDimensionLabels(){
 const labels={length:['Длина','Length','长度'],width:['Ширина','Width','宽度'],height:['Высота','Height','高度']};
 Object.entries(labels).forEach(([id,texts])=>{
   const label=$('#'+id)?.previousElementSibling; if(!label)return;
   label.textContent=tr(id)+' ';
   const span=document.createElement('span'); span.className='dimension-unit-label'; span.textContent=unitLabel(); label.appendChild(span);
 });
}
function applyLang(){
 document.documentElement.lang=lang;
 $$('[data-i18n]').forEach(el=>{const key=el.dataset.i18n;if(key==='heroText')el.innerHTML=tr(key).replace(/\n/g,'<br>');else el.textContent=tr(key)});
 const ph=lang==='zh'?['中国城市','俄罗斯城市']:lang==='en'?['City in China','City in Russia']:lang==='tr'?['Çin şehri','Rusya şehri']:lang==='de'?['Stadt in China','Stadt in Russland']:lang==='fr'?['Ville en Chine','Ville en Russie']:['Город в Китае','Город в России'];
 $('#fromCity').placeholder=ph[0]; $('#toCity').placeholder=ph[1]; $('#distance').placeholder='0';
 $('#weight').placeholder='0'; $('#pieces').placeholder='1'; $('#length').placeholder='0'; $('#width').placeholder='0'; $('#height').placeholder='0';
 $('#assistantInput').placeholder=lang==='zh'?'输入消息…':lang==='en'?'Write a message…':lang==='tr'?'Mesajınızı yazın…':lang==='de'?'Nachricht schreiben…':lang==='fr'?'Écrivez un message…':'Напишите сообщение…';
 $('#fileNames').textContent=tr('fileHint'); $('#voiceState').textContent=tr('ready');
 $('.close-button').forEach?.(x=>{});
 $$('[data-i18n-aria]').forEach(el=>el.setAttribute('aria-label',tr(el.dataset.i18nAria)));
$$('[data-i18n-placeholder]').forEach(el=>el.placeholder=tr(el.dataset.i18nPlaceholder));
 $('#menuButton')?.setAttribute('title',tr('menu')); $('#menuButton')?.setAttribute('aria-label',tr('menu'));
 $$('.close-button').forEach(el=>{el.setAttribute('aria-label',tr('close'));el.setAttribute('title',tr('close'))});
 $$('.lang').forEach(b=>b.classList.toggle('active',b.dataset.lang===lang)); if(window.safeSetStorage)window.safeSetStorage('iomastavka_lang',lang); 
 setDimensionLabels(); renderForwarderMenu(); renderTransportMenu(); renderIncoterms(); renderFactors();
 renderSuggestions($('#fromSuggestions'),$('#fromCity').value.trim()?cityMatches($('#fromCity').value,'asia'):[],$('#fromCity'),'asia');
 renderSuggestions($('#toSuggestions'),$('#toCity').value.trim()?cityMatches($('#toCity').value,'russia'):[],$('#toCity'),'russia');

 if($('#forwardersView')?.classList.contains('open'))renderDirectory();
 if($('#newsView')?.classList.contains('open'))loadNews();
 if($('#articleView')?.classList.contains('open')&&currentArticleNews)openArticle(currentArticleNews);
 updateCityPlaceholders();
}
$$('.lang').forEach(b=>b.onclick=()=>{lang=b.dataset.lang;applyLang();autoDistance()});

function updateCityPlaceholders(){
 const examples={ru:[['Пекин','Шанхай','Нинбо','Гуанчжоу'],['Москва','Санкт-Петербург','Екатеринбург','Новосибирск']],en:[['Beijing','Shanghai','Ningbo','Guangzhou'],['Moscow','Saint Petersburg','Yekaterinburg','Novosibirsk']],tr:[['Pekin','Şanghay','Ningbo','Guangzhou'],['Moskova','St Petersburg','Yekaterinburg','Novosibirsk']],zh:[['北京','上海','宁波','广州'],['莫斯科','圣彼得堡','叶卡捷琳堡','新西伯利亚']]};
 const arr=examples[lang]||examples.ru; let i=0;
 clearInterval(window.cityPlaceholderTimer); if(window.IOMA_CALC_PH)return; /* подсказки в полях расчёта теперь рисует calc-ux.js — свои не ставим, иначе тексты накладываются */ const tick=()=>{if(!$('#fromCity')?.value)$('#fromCity').placeholder=arr[0][i%arr[0].length];if(!$('#toCity')?.value)$('#toCity').placeholder=arr[1][i%arr[1].length];i++};tick();window.cityPlaceholderTimer=setInterval(tick,2000);
}

async function loadRates(){if(window.__v3role!=='admin')return;try{const r=await fetch('/api/rates',{credentials:'same-origin'});if(r.ok){const d=await r.json();rates=d||{};window.rateRecords=Array.isArray(d.records)?d.records:[]}}catch{} renderForwarderMenu();renderTransportMenu()}
function companyModes(company){
  const found=agentDirectory.filter(a=>a.company===company).flatMap(a=>a.modes||[]);
  return [...new Set(found.concat(rates[company]?.modes||[]))];
}
async function loadAgents(){if(window.__v3role!=='admin')return;try{const r=await fetch('/api/agents',{cache:'no-store',credentials:'same-origin'});const d=r.ok?await r.json():null;if(Array.isArray(d?.records)&&d.records.length){const seen=new Set(agentDirectory.map(a=>[normalizeTextCompany(a.company),normalizeTextCompany(a.contact),normalizeTextCompany(a.email),normalizeTextCompany(a.phone)].join('|')));d.records.forEach(a=>{const k=[normalizeTextCompany(a.company),normalizeTextCompany(a.contact),normalizeTextCompany(a.email),normalizeTextCompany(a.phone)].join('|');if(!seen.has(k)){agentDirectory.push(a);seen.add(k)}})}}catch{}renderForwarderMenu();renderDirectory();}
function allForwarderNames(){return [...new Set(agentDirectory.map(a=>a.company).filter(Boolean).concat(Object.keys(rates)))];}
function forwarderModes(name){return companyModes(name)}
function filteredAgents(){return agentDirectory.filter(a=>{
  const ms=a.modes||[];
  if(!selectedMode)return true;
  return ms.includes(selectedMode) || (selectedMode==='sea'&&ms.includes('multimodal')) || (selectedMode==='rail'&&ms.includes('multimodal'));
})}
function renderForwarderMenu(){
 const menu=$('#forwarderMenu'); if(!menu)return; menu.innerHTML='';
 const list=filteredAgents();
 list.forEach(agent=>{
   const b=document.createElement('button'); b.type='button'; b.className='hover-item agent-option';
   const main=document.createElement('strong'); main.textContent=agent.company;
   b.append(main);
   b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();selectForwarder(agent.company);menu.classList.remove('open')});
   menu.appendChild(b);
 });
 if(!list.length) menu.innerHTML=`<div class="hover-item">${tr('none')}</div>`;
}
function selectForwarder(name){
 selectedForwarder=name; $('#forwarderBtn span').textContent=name; renderTransportMenu(); showRecommendation(name);
}
function renderTransportMenu(){
 const menu=$('#transportMenu'); if(!menu)return; menu.innerHTML='';
 const list=selectedForwarder?forwarderModes(selectedForwarder):Object.keys(modes);
 list.filter(k=>modes[k]).forEach(k=>{const b=document.createElement('button');b.className='hover-item';b.textContent=modeName(k);b.onclick=()=>{selectedMode=k;selectedFactor=modes[k].factor;$('#transportBtn span').textContent=modeName(k);renderFactors();updateAutoVolume();renderForwarderMenu();renderTransportMenu();menu.classList.remove('open')};menu.appendChild(b)})
}
function renderIncoterms(){const m=$('#incotermMenu');m.innerHTML='';['EXW','FCA','FOB','CIF','DAP','DDP'].forEach(x=>{const b=document.createElement('button');b.className='hover-item';b.textContent=x;b.onclick=()=>{$('#incotermBtn span').textContent=x;m.classList.remove('open')};m.appendChild(b)})}
function renderFactors(){selectedFactor=selectedMode&&modes[selectedMode]?modes[selectedMode].factor:167;}

// Dropdowns work both by hover and by click/tap.
['forwarderBtn','transportBtn','incotermBtn'].forEach(id=>{const btn=$('#'+id);const menu=$('#'+id.replace('Btn','Menu'));if(btn&&menu)btn.addEventListener('click',e=>{e.stopPropagation();const open=menu.style.visibility==='visible'||menu.classList.contains('open');$$('.hover-menu').forEach(m=>m.classList.remove('open'));if(!open)menu.classList.add('open')})});
document.addEventListener('click',e=>{$$('.hover-menu').forEach(m=>{if(!e.target.closest('.hover-select'))m.classList.remove('open')})});

// Navigation controls. Keep a single source of truth to avoid duplicate handlers.
$('#controlLauncher')?.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();const dock=$('#controlDock'),tools=$('#controlTools');const open=dock?.classList.toggle('open');if(dock)dock.setAttribute('aria-expanded',String(!!open));if(tools)tools.setAttribute('aria-hidden',String(!open));});
document.addEventListener('click',e=>{const dock=$('#controlDock');if(dock?.classList.contains('open')&&!e.target.closest('#controlDock')){dock.classList.remove('open');dock.setAttribute('aria-expanded','false');$('#controlTools')?.setAttribute('aria-hidden','true')}});
$('#customsButton')?.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();window.__iomaOpenView?.('customsView')});
$('#agentImportButton')?.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();openAgentImporter()});
$('#logoutButton')?.addEventListener('click',async()=>{try{await fetch('/api/logout',{method:'POST'})}finally{location.href='/'}});
function toggleTheme(){setTheme(document.body.classList.contains('manual-dark')?'light':'dark')}
$('#themeToggleButton')?.addEventListener('click',toggleTheme);
$('#v3theme')?.addEventListener('click',function(e){e.preventDefault();toggleTheme()});
document.addEventListener('click',function(e){
 const t=e.target.closest&&e.target.closest('[data-theme="light"],[data-theme="dark"],.theme-toggle');
 if(!t||t.id==='themeToggleButton'||t.id==='v3theme')return;
 e.preventDefault();const explicit=t.getAttribute('data-theme');
 setTheme(explicit==='light'||explicit==='dark'?explicit:(document.body.classList.contains('manual-dark')?'light':'dark'));
},true);
setTheme.change=0;
setTheme(window.safeGetStorage?window.safeGetStorage('iomastavka_theme3','light'):'light');
window.IOMA_THEME={set:setTheme,toggle:toggleTheme,current:()=>document.body.classList.contains('manual-dark')?'dark':'light'};

function openAgentImporter(){
  let v=$('#agentImportView'); if(!v){v=document.createElement('section');v.id='agentImportView';v.className='view-layer';v.innerHTML=`<div class="agent-import-shell"><button class="close-button" data-agent-import-close>×</button><span class="eyebrow">ИМПОРТ ЭКСПЕДИТОРОВ</span><h2>Обновить справочник</h2><p>Вставь текст или прикрепи КП/контакты. ИИ выделит компании, контакты, телефоны, почты, сайты и направления и добавит их в справочник.</p><textarea id="agentImportText" placeholder="Вставь сюда текст…"></textarea><div class="agent-import-actions"><label class="attach-button icon-only" for="agentImportFile" title="Прикрепить файл"><svg viewBox="0 0 24 24"><path d="M8.5 12.5 14.9 6.1a3.3 3.3 0 0 1 4.7 4.7l-8.9 8.9a5 5 0 0 1-7.1-7.1l9.2-9.2a2.9 2.9 0 0 1 4.1 4.1l-8.8 8.8a1.4 1.4 0 0 1-2-2l7.9-7.9"/></svg></label><input id="agentImportFile" type="file" accept=".pdf,.txt,.csv,.xlsx,.xls,.docx,.rtf,.json,.png,.jpg,.jpeg,.webp"><button id="agentImportRun" class="calculate">Обновить справочник</button></div><div id="agentImportStatus"></div></div>`;document.querySelector('main').appendChild(v);v.querySelector('[data-agent-import-close]').onclick=()=>window.__iomaCloseViews?.();v.addEventListener('click',e=>{if(e.target===v&&window.__iomaDownOn===v)v.classList.remove('open')});$('#agentImportFile').onchange=()=>{const f=$('#agentImportFile').files?.[0];if(f)$('#agentImportStatus').textContent=f.name};$('#agentImportRun').onclick=async()=>{const st=$('#agentImportStatus');st.textContent='Обрабатываю…';try{let text=$('#agentImportText').value.trim();const f=$('#agentImportFile').files?.[0];if(f)text+=(text?'\n\n':'')+await extractAttachment(f);if(!text)throw new Error('Добавь текст или файл');const r=await fetch('/api/agents/import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})});const d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||'Не удалось обновить');if(Array.isArray(d.records)&&d.records.length){agentDirectory=agentDirectory.concat(d.records);renderDirectory();}st.textContent=`Добавлено новых контактов: ${d.added||d.records?.length||0}`;setTimeout(()=>window.__iomaCloseViews?.(),900)}catch(e){st.textContent=e.message||'Ошибка'}}}
  document.querySelectorAll('.view-layer').forEach(x=>{x.classList.remove('open');x.setAttribute('aria-hidden','true')}); v.classList.add('open'); v.setAttribute('aria-hidden','false'); document.body.classList.add('view-open'); window.scrollTo(0,0);
}

function setTheme(mode){
 mode=mode==='dark'?'dark':'light';const dark=mode==='dark',html=document.documentElement;
 if(html.getAttribute('data-ioma-theme')!==mode){
   html.classList.add('theme-switching');
   const token=++setTheme.change;
   requestAnimationFrame(()=>requestAnimationFrame(()=>{
     if(token===setTheme.change)html.classList.remove('theme-switching');
   }));
 }
 const meta=document.querySelector('meta[name="theme-color"]');
 if(meta)meta.content=dark?'#09152d':'#f8f9fc';
 html.setAttribute('data-ioma-theme',mode);html.classList.toggle('ioma-theme-dark',dark);
 document.body.classList.toggle('manual-dark',dark);document.body.classList.toggle('manual-light',!dark);
 if(window.safeSetStorage)window.safeSetStorage('iomastavka_theme3',mode);
 const label=dark?tr('themeLight'):tr('themeDark'),b=$('#themeToggleButton'),i=$('#themeIcon'),v3=$('#v3theme');
 if(i)i.textContent=dark?'☾':'☀';
 if(b){b.title=label;b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(dark));}
 if(v3){v3.title=label;v3.setAttribute('aria-label',label);v3.setAttribute('aria-pressed',String(dark));}
 document.dispatchEvent(new CustomEvent('ioma:themechange',{detail:{mode:mode}}));
}
let newsCache=[];
let newsPrefetchPromise=null;
function prefetchNews(){if(newsCache.length)return Promise.resolve(newsCache);if(newsPrefetchPromise)return newsPrefetchPromise;const fallback=[{title:'Китай — Россия: что проверить перед расчётом мультимодальной перевозки',link:'',date:new Date().toISOString(),source:'IOMASTAVKA',description:'Incoterms, габариты, объёмный вес, терминальные расходы и документы.'},{title:'ТН ВЭД и импорт: какие данные собрать до запроса ставки',link:'',date:new Date().toISOString(),source:'IOMASTAVKA',description:'Описание товара, код ТН ВЭД, инвойс, упаковка, разрешительные документы и базис поставки.'},{title:'ЖД, море или авиа: как выбрать транспорт из Китая',link:'',date:new Date().toISOString(),source:'IOMASTAVKA',description:'Сравнение сроков, расчётного веса и структуры стоимости.'}];newsPrefetchPromise=fetch('/api/news',{cache:'no-store',credentials:'same-origin'}).then(r=>{if(!r.ok)throw new Error('news');return r.json()}).then(d=>{newsCache=Array.isArray(d.items)&&d.items.length?d.items:fallback;return newsCache}).catch(()=>{newsCache=fallback;return newsCache});return newsPrefetchPromise}
prefetchNews().then(items=>{if(items.length&&document.getElementById('newsView')?.classList.contains('open'))renderNewsItems(items)});

const views={home:'#homeView',calculator:'#calculatorView',assistant:'#assistantView',forwarders:'#forwardersView',news:'#newsView',article:'#articleView',customsView:'#customsView'};
function showView(name){
  if(name==='home'){window.__iomaCloseViews?.();return;}
  if(window.__iomaOpenView?.(name)){
    if(name==='forwarders')renderDirectory();
    if(name==='news')loadNews();
    if(name==='assistant')setTimeout(()=>$('#assistantInput')?.focus(),120);
  }
}

async function showRecommendation(name){
 const el=$('#recommendation'); if(!el)return;
 if(!document.body.classList.contains('role-admin')){el.classList.add('hidden');return;}
 const from=$('#fromCity')?.value?.trim()||'',to=$('#toCity')?.value?.trim()||'',distance=Number($('#distance')?.value)||0;
 if(!from||!to){el.classList.add('hidden');return;}
 try{
  const q=new URLSearchParams({...IOMA_CATALOG.formFields(),from,to,mode:selectedMode||'',distance:String(distance)});
  const d=await fetch('/api/rates/recommend?'+q.toString()).then(r=>r.json());
  const pool=(d.matches||[]).filter(x=>Number.isFinite(Number(x.rate)));
  const best=pool[0];
  if(best){
    const rate=` — ${best.rate} ${best.currency||'RUB'}`;
    el.textContent=lang==='ru'?`Совет: присмотритесь к ${best.company}${rate}. Есть сохранённая ставка по похожему направлению.`:lang==='en'?`Tip: consider ${best.company}${rate}. A saved rate exists for a similar route.`:lang==='zh'?`建议关注 ${best.company}${rate}。数据库中有相似路线的历史运价。`:lang==='de'?`Tipp: Schauen Sie sich ${best.company}${rate} an. Für eine ähnliche Route gibt es einen gespeicherten Tarif.`:lang==='fr'?`Conseil : regardez ${best.company}${rate}. Un tarif enregistré existe pour un itinéraire similaire.`:lang==='tr'?`İpucu: ${best.company}${rate} seçeneğine bakın. Benzer bir güzergâh için kayıtlı fiyat var.`:`Tip: consider ${best.company}${rate}. A saved rate exists for a similar route.`;
    el.classList.remove('hidden');
  } else el.classList.add('hidden');
 }catch{el.classList.add('hidden')}
}
function normalizeTextCompany(s=''){return String(s).toLowerCase().replace(/[^a-zа-яё0-9]+/gi,'')}

const UNIT_SCALE={mm:1,cm:10,m:1000};
function unitLabel(){return dimensionUnit==='mm'?'мм':dimensionUnit==='cm'?'см':'м'}
function setDimensionUnit(next){
 if(!UNIT_SCALE[next]||next===dimensionUnit)return;
 ['length','width','height'].forEach(id=>{
   const el=$('#'+id); const old=Number(el.value); if(Number.isFinite(old)&&old>0){const mm=old*UNIT_SCALE[dimensionUnit]; const nextValue=mm/UNIT_SCALE[next]; el.value=Number.isInteger(nextValue)?nextValue:Number(nextValue.toFixed(3));}
 });
 dimensionUnit=next;
 updateDimensionUnitUI();
 containerFitWarning();
}
function updateDimensionUnitUI(){
 $('#dimensionUnit').value=dimensionUnit;
 const title=$('#dimensionsTitle'); if(title) title.textContent=tr('dimensions')+(lang==='zh'?'，':', ')+unitLabel();
 setDimensionLabels();
}
function dimensionsMm(){
 return ['length','width','height'].map(id=>(Number($('#'+id).value)||0)*UNIT_SCALE[dimensionUnit]);
}
function fmtNum(n){const x=Number(n);if(!Number.isFinite(x))return '0';return Math.abs(x-Math.round(x))<1e-9?String(Math.round(x)):x.toFixed(3).replace(/0+$/,'').replace(/\.$/,'')} function updateAutoVolume(){const [l,w,h]=dimensionsMm(),pieces=Number($('#pieces').value)||1,volume=(l*w*h/1e9)*pieces,factor=selectedMode&&modes[selectedMode]?modes[selectedMode].factor:167;const v=$('#autoVolume'),vw=$('#autoVolumetricWeight'),f=$('#autoFactor');if(v)v.textContent=volume?fmtNum(volume)+' m³':'0 m³';if(vw)vw.textContent=volume?fmtNum(volume*factor)+' kg':'0 kg';if(f)f.textContent=factor+' kg/m³';}
function normalize(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')}
function cityName(c){if(Array.isArray(c)) return String(c[1]||c[0]||c[2]||'').trim(); if(c&&typeof c==='object') return String(c.name||c.nameEn||c.nameZh||'').trim(); return String(c||'').trim()}
function editDistance(a,b){a=normalize(a);b=normalize(b);const m=a.length,n=b.length;if(!m||!n)return Math.max(m,n);let prev=Array.from({length:n+1},(_,i)=>i);for(let i=1;i<=m;i++){const cur=[i];for(let j=1;j<=n;j++)cur[j]=Math.min(cur[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));prev=cur}return prev[n]}
function cityMatches(q,target){
 return IOMA_CATALOG.search(q,target==='asia'?'from':'to').map(IOMA_CATALOG.tuple);
}
function closeCitySuggestions(box){
 box.classList.remove('open');
 if(box.hidePopover&&box.matches(':popover-open'))box.hidePopover();
}
function positionCitySuggestions(box,input){
 if(!box.classList.contains('open'))return;
 const r=input.getBoundingClientRect(),room=Math.max(100,window.innerHeight-r.bottom-12),above=r.top>room&&room<170;
 box.style.left=r.left+'px';box.style.width=r.width+'px';
 box.style.setProperty('max-height',Math.min(290,above?r.top-12:room)+'px','important');
 box.style.top=above?'auto':r.bottom+5+'px';
 box.style.bottom=above?window.innerHeight-r.top+5+'px':'auto';
}
function renderSuggestions(box,list,input,target){
 box.replaceChildren();
 list.forEach(c=>{
   const d=document.createElement('button');d.type='button';
   const title=c[lang==='zh'?2:lang==='ru'?0:1]||c[0];
   const name=document.createElement('strong');name.textContent=title;
   const sub=document.createElement('small');sub.textContent=c[8]?.address||[c[3],c[4]].filter(Boolean).join(' · ');
   d.append(name,sub);
   d.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')e.preventDefault()});
   d.onclick=()=>{
     input.dataset.place=c[8]?.id||'';
     input.value=title;selectedCities[target==='asia'?'from':'to']=c;
     closeCitySuggestions(box);input.setAttribute('aria-expanded','false');
     input.dispatchEvent(new Event('change',{bubbles:true}));autoDistance();
   };
   box.append(d);
 });
 if(list.length&&document.activeElement===input){
   box.classList.add('open');input.setAttribute('aria-expanded','true');
   if(box.showPopover&&!box.matches(':popover-open'))box.showPopover();
   positionCitySuggestions(box,input);
 }else closeCitySuggestions(box);
}
function setupAutocomplete(inputId,boxId,target){
 const input=$('#'+inputId),box=$('#'+boxId);
 if(!input||!box)return;
 box.setAttribute('popover','manual');box.classList.add('city-picker');
 input.setAttribute('aria-controls',boxId);input.setAttribute('aria-expanded','false');
 let picking=false;
 function stop(){closeCitySuggestions(box);input.setAttribute('aria-expanded','false')}
 function refresh(){renderSuggestions(box,cityMatches(input.value.trim(),target),input,target)}
 input.addEventListener('input',()=>{
   delete input.dataset.place;
   selectedCities[inputId==='fromCity'?'from':'to']=null;
   refresh();
 });
 input.addEventListener('focus',refresh);
 input.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&box.classList.contains('open')){e.stopPropagation();stop()}
   if(e.key==='ArrowDown'&&box.classList.contains('open')){e.preventDefault();box.querySelector('button')?.focus()}
   if(e.key==='Enter'&&box.classList.contains('open')){e.preventDefault();box.querySelector('button')?.click()}
 });
 box.addEventListener('pointerdown',()=>{picking=true});
 document.addEventListener('pointerup',()=>{setTimeout(()=>{picking=false},0)});
 box.addEventListener('keydown',e=>{
   if(e.key==='Escape'){e.stopPropagation();input.focus();stop()}
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){
     e.preventDefault();
     (e.key==='ArrowDown'?e.target.nextElementSibling:e.target.previousElementSibling||input)?.focus();
   }
 });
 input.parentElement.addEventListener('focusout',e=>{
   if(!picking&&!input.parentElement.contains(e.relatedTarget))stop();
 });
 document.addEventListener('pointerdown',e=>{if(!input.parentElement.contains(e.target))stop()},true);
 window.addEventListener('resize',()=>positionCitySuggestions(box,input));
 window.addEventListener('scroll',()=>positionCitySuggestions(box,input),true);
}
setupAutocomplete('fromCity','fromSuggestions','asia');setupAutocomplete('toCity','toSuggestions','russia');

document.addEventListener('click',e=>{$$('.suggestions').forEach(box=>{if(!e.target.closest('.autocomplete')){if(box.classList.contains('city-picker'))closeCitySuggestions(box);else box.classList.remove('open')}})});
['fromCity','toCity'].forEach(id=>$('#'+id)?.addEventListener('blur',()=>setTimeout(autoDistance,120)));
let autoDistanceTimer=0;
['fromCity','toCity'].forEach(id=>$('#'+id)?.addEventListener('input',()=>{clearTimeout(autoDistanceTimer);autoDistanceTimer=setTimeout(autoDistance,350);}));
function haversineKm(a,b){const R=6371,rad=x=>x*Math.PI/180;const dLat=rad(b[0]-a[0]),dLon=rad(b[1]-a[1]);const q=Math.sin(dLat/2)**2+Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(dLon/2)**2;return 2*R*Math.asin(Math.sqrt(q))}
async function resolveCityCoordinates(city,target){
 if(Array.isArray(city)&&city[6]!=null&&city[7]!=null&&Number.isFinite(Number(city[6]))&&Number.isFinite(Number(city[7])))return [Number(city[6]),Number(city[7])];
 const q=cityName(city); if(!q)return null;
 const isAsia=/^(asia|china)$/i.test(String(target||'')); const local=cities.filter(c=>isAsia?ASIA_CODES.has(String(c[5]||'').toLowerCase()):String(c[5]||'').toLowerCase()==='ru');
 const hit=local.find(c=>[c[0],c[1],c[2]].some(v=>normalize(v)===normalize(q))) || local.find(c=>[c[0],c[1],c[2]].some(v=>normalize(v).startsWith(normalize(q))));
 if(hit&&hit[6]!=null&&hit[7]!=null&&Number.isFinite(Number(hit[6]))&&Number.isFinite(Number(hit[7])))return [Number(hit[6]),Number(hit[7])];
 try{const url=`/api/cities?q=${encodeURIComponent(q)}&limit=8&country=${/^(asia|china)$/i.test(String(target||''))?'ASIA':'RU'}`;const r=await fetch(url);if(!r.ok)return null;const d=await r.json();const x=(d.results||[]).find(v=>{const cc=String(v.country_code||'').toUpperCase();return (/^(asia|china)$/i.test(String(target||''))?ASIA_CODES.has(cc.toLowerCase()):cc==='RU')&&Number.isFinite(Number(v.latitude))&&Number.isFinite(Number(v.longitude))}) || (d.results||[]).find(v=>Number.isFinite(Number(v.latitude))&&Number.isFinite(Number(v.longitude)));return x?[Number(x.latitude),Number(x.longitude)]:null}catch{return null}
}
let distanceRequestId=0;
async function autoDistance(){
 const requestId=++distanceRequestId;
 const fromText=$('#fromCity')?.value?.trim()||'', toText=$('#toCity')?.value?.trim()||'';
 if(!fromText||!toText){$('#distance').value='';$('#distance').dataset.auto='';return}
 const a=selectedCities.from && selectedCities.from.slice(0,3).includes(fromText)?selectedCities.from:[fromText];
 const b=selectedCities.to && selectedCities.to.slice(0,3).includes(toText)?selectedCities.to:[toText];
 const [ca,cb]=await Promise.all([resolveCityCoordinates(a,'china'),resolveCityCoordinates(b,'russia')]);
 if(requestId!==distanceRequestId||!ca||!cb)return;
 const km=Math.round(haversineKm(ca,cb));$('#distance').value=km;$('#distance').dataset.auto='1';
 showRecommendation(selectedForwarder);
}

function fitsContainer(dims, container){
 const sorted=[...dims].sort((a,b)=>b-a), c=[...container].sort((a,b)=>b-a);
 return sorted.every((v,i)=>v<=c[i]);
}
function containerFitWarning(){
 const box=$('#containerWarning'); if(!box)return;
 const dims=dimensionsMm(); const [l,w,h]=dims;
 if(!l||!w||!h){box.classList.add('hidden');return}
 const c20=[5898,2352,2390], c40=[12032,2352,2390], c40hc=[12032,2352,2690];
 let text='';
 if(fitsContainer(dims,c20)) text='';
 else if(fitsContainer(dims,c40)) text='⚠️ В 20 DC не войдёт. Потребуется 40 DC.';
 else if(fitsContainer(dims,c40hc)) text='⚠️ В 20 DC и 40 DC не войдёт. Потребуется 40 HC.';
 else text='⚠️ Габариты не помещаются даже в 40 HC. Нужен негабарит / OOG и отдельное согласование.';
 box.textContent=text;box.classList.toggle('hidden',!text);
}
['length','width','height','pieces'].forEach(id=>$('#'+id)?.addEventListener('input',()=>{containerFitWarning();updateAutoVolume()}));
$('#dimensionUnit').addEventListener('change',e=>setDimensionUnit(e.target.value));
updateDimensionUnitUI();
containerFitWarning();
const W6=(ru,en,zh,tr,de,fr)=>({ru,en,zh,tr,de,fr})[lang]||en;
$('#calculate').onclick=async()=>{const weight=Number($('#weight').value)||0,pieces=Number($('#pieces').value)||1,[l,w,h]=dimensionsMm();selectedFactor=selectedMode&&modes[selectedMode]?modes[selectedMode].factor:167;renderFactors();const volume=l*w*h/1e9*pieces,volumetric=volume*selectedFactor,charge=Math.max(weight,volumetric);const result=$('#result');result.classList.remove('hidden');result.innerHTML=`<div class="result-loading">${W6('Ищу подходящую ставку…','Finding a matching rate…','正在寻找匹配的运价…','Uygun fiyat aranıyor…','Passender Tarif wird gesucht…','Recherche d’un tarif adapté…')}</div>`;containerFitWarning();
 try{const qs=new URLSearchParams({...IOMA_CATALOG.formFields(),from:$('#fromCity').value.trim(),to:$('#toCity').value.trim(),mode:selectedMode||'',distance:$('#distance').value||''});const r=await fetch('/api/rates/recommend?'+qs.toString());const d=await r.json();const rows=(d.matches||[]).filter(x=>Number.isFinite(Number(x.rate)));const best=rows[0];const fmtMoney=n=>new Intl.NumberFormat(({ru:'ru-RU',zh:'zh-CN',de:'de-DE',fr:'fr-FR',tr:'tr-TR'})[lang]||'en-US',{maximumFractionDigits:3}).format(Number(n));const chinese=x=>/中国|china|chinese|\.cn$/i.test(String(x?.company||'')+' '+String(x?.source||'')+' '+String(x?.notes||''));let html='';
 if(best){let price=Number(best.rate);let commission=0;if(chinese(best)){commission=price*.05;price+=commission}html=`<div class="result-price-window"><div class="result-kicker">${W6('РАСЧЁТ ПЕРЕВОЗКИ','TRANSPORT QUOTE','运输报价','NAVLUN HESABI','TRANSPORTANGEBOT','DEVIS DE TRANSPORT')}</div><div class="result-price">${fmtMoney(price)} <span>${escapeHtml(best.currency||'USD')}</span></div><div class="result-meta"><b>${escapeHtml(best.company||'—')}</b> · ${escapeHtml(best.basis||'shipment')} · ${escapeHtml(best.mode||selectedMode||'—')}</div><div class="result-grid"><span>${W6('Грузовой вес','Chargeable weight','计费重量','Ücretli ağırlık','Frachtgewicht','Poids taxable')}<b>${fmtNum(charge)} kg</b></span><span>${W6('Объём','Volume','体积','Hacim','Volumen','Volume')}<b>${fmtNum(volume)} m³</b></span><span>${W6('Расстояние','Distance','距离','Mesafe','Entfernung','Distance')}<b>${fmtNum(Number($('#distance').value)||0)} km</b></span><span>${W6('Ставка','Base rate','基础运价','Baz fiyat','Basistarif','Tarif de base')}<b>${fmtMoney(best.rate)} ${escapeHtml(best.currency||'')}</b></span>${best.transitDays?`<span>${W6('Срок','Transit','时效','Süre','Laufzeit','Délai')}<b>${escapeHtml(String(best.transitDays))} ${W6('дн.','days','天','gün','Tage','jours')}</b></span>`:''}</div>${commission?`<div class="commission-note">+ 5% ${W6('комиссия китайского перевозчика уже включена','Chinese carrier transfer commission included','已含中国承运人手续费','Çinli taşıyıcı komisyonu dahil','Provision des chinesischen Frachtführers inbegriffen','commission du transporteur chinois incluse')}</div>`:''}<div class="terminal-warning">⚠️ ${W6('Обязательно уточнить терминальные расходы в пункте прибытия.','Confirm terminal charges at destination.','务必确认目的地的码头费用。','Varış noktasındaki terminal masraflarını mutlaka teyit edin.','Terminalkosten am Zielort unbedingt klären.','Vérifiez impérativement les frais de terminal à destination.')}</div>${best.notes?`<div class="result-notes">${escapeHtml(best.notes)}</div>`:''}</div>`}
 else {html=`<div class="result-price-window"><div class="result-kicker">${W6('СТАВКА НЕ НАЙДЕНА','NO MATCHING RATE','未找到匹配运价','UYGUN FİYAT BULUNAMADI','KEIN PASSENDER TARIF','AUCUN TARIF CORRESPONDANT')}</div><div class="result-price muted">—</div><p>${W6('В базе нет однозначной ставки для этого маршрута. Я не буду придумывать цену. Добавьте КП или выберите экспедитора/транспорт с сохранённой ставкой.','There is no unambiguous saved rate for this route. I will not invent a price. Add a quote or choose a forwarder/transport with a saved rate.','数据库中没有该路线的明确运价，不会虚构价格。请添加报价或选择已有运价的代理商/运输方式。','Bu güzergâh için kayıtlı net bir fiyat yok. Fiyat uydurmayacağım. Bir teklif ekleyin veya kayıtlı fiyatı olan forwarder/taşıma seçin.','Für diese Route gibt es keinen eindeutigen gespeicherten Tarif. Ich erfinde keinen Preis. Fügen Sie ein Angebot hinzu oder wählen Sie Spediteur/Transport mit gespeichertem Tarif.','Aucun tarif enregistré sans ambiguïté pour cet itinéraire. Je n’invente pas de prix. Ajoutez un devis ou choisissez un transitaire/transport avec un tarif enregistré.')}</p><div class="terminal-warning">⚠️ ${W6('Даже при найденной ставке обязательно уточнять терминальные расходы в пункте прибытия.','Always confirm destination terminal charges.','务必确认目的地码头费用。','Varış terminal masraflarını her zaman teyit edin.','Terminalkosten am Zielort immer klären.','Vérifiez toujours les frais de terminal à destination.')}</div></div>`}
 result.innerHTML=html;
 }catch(e){result.innerHTML=`<div class="result-price-window"><div class="result-kicker">${W6('НЕ УДАЛОСЬ РАССЧИТАТЬ','CALCULATION ERROR','计算失败','HESAPLAMA HATASI','BERECHNUNGSFEHLER','ERREUR DE CALCUL')}</div><p>${escapeHtml(e.message||'Ошибка')}</p></div>`}
 showRecommendation(selectedForwarder);setTimeout(()=>{$('#result')?.addEventListener('click',e=>{if(e.target===e.currentTarget||e.target.closest('.result-price-window')===null)e.currentTarget.classList.add('hidden')},{once:false})},0)};

let distanceTimer=null;
['fromCity','toCity'].forEach(id=>$('#'+id)?.addEventListener('input',()=>{clearTimeout(distanceTimer);distanceTimer=setTimeout(autoDistance,450)}));
['fromCity','toCity'].forEach(id=>$('#'+id)?.addEventListener('change',autoDistance));

// AI chat: полностью локальный бесплатный режим. Файлы извлекаются в браузере.
function getCalculatorContext(){return {...IOMA_CATALOG.formFields(),from:$('#fromCity')?.value||'',to:$('#toCity')?.value||'',distanceKm:Number($('#distance')?.value)||null,weightKg:Number($('#weight')?.value)||null,pieces:Number($('#pieces')?.value)||null,lengthMm:dimensionsMm()[0]||null,widthMm:dimensionsMm()[1]||null,heightMm:dimensionsMm()[2]||null,forwarder:selectedForwarder||'',transport:selectedMode?modeName(selectedMode):'',incoterms:$('#incotermBtn span')?.textContent||'EXW'};}
function setAIThinking(on,error=''){const box=$('#chatMessages');if(!box)return;const old=box.querySelector('.ai-thinking-bubble');if(old)old.remove();if(on){const d=document.createElement('div');d.className='chat-bubble assistant ai-thinking-bubble';d.innerHTML=`<span class=thinking-dots>•••</span><i></i><i></i><i></i>`;box.appendChild(d);box.scrollTop=box.scrollHeight}else if(error){const d=document.createElement('div');d.className='chat-bubble assistant ai-error-bubble';d.textContent=error;box.appendChild(d);box.scrollTop=box.scrollHeight}}
function addChat(role,text,shouldSpeak=false){const d=document.createElement('div');d.className=`chat-bubble ${role}`;d.textContent=text;$('#chatMessages').appendChild(d);$('#chatMessages').scrollTop=$('#chatMessages').scrollHeight;if(role==='assistant'&&shouldSpeak)speakAI(text)}
async function extractAttachment(file){
 const name=file.name.toLowerCase(), ext=name.split('.').pop();
 if(['txt','csv','json','text','md','markdown','rtf'].includes(ext)){let t=await file.text();if(ext==='rtf')t=t.replace(/\\[a-z]+\d* ?/gi,'').replace(/[{}]/g,'');return t.slice(0,120000)}
 if(ext==='pdf'){const pdfjs=await import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs');const pdf=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;let out='';for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i),c=await page.getTextContent();out+=c.items.map(x=>x.str||'').join(' ')+'\n';if(out.length>120000)break}return out.slice(0,120000)}
 if(['xlsx','xls'].includes(ext)){const XLSX=await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});return wb.SheetNames.map(n=>`[${n}]\n${XLSX.utils.sheet_to_csv(wb.Sheets[n])}`).join('\n').slice(0,120000)}
 if(ext==='docx'){const mammoth=await import('https://cdn.jsdelivr.net/npm/mammoth@1.9.0/+esm');const r=await mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()});return r.value.slice(0,120000)}
 if(['png','jpg','jpeg','webp'].includes(ext)){const T=await import('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/+esm');const r=await T.recognize(file,lang==='zh'?'eng+chi_sim':lang==='en'?'eng':lang==='tr'?'tur+eng':'rus+eng',{logger:m=>{if(m.status==='recognizing text')setAIThinking(true,`${tr('transcribe')} ${Math.round((m.progress||0)*100)}%`)}});return String(r.data.text||'').slice(0,120000)}
 throw new Error('Формат файла пока не поддерживается');
}
function detectRequestedAction(msg=''){const x=msg.toLowerCase();if(/перевед|translate|翻译/.test(x))return 'translate';if(/цифр|числ|numbers|extract.*number|数字/.test(x))return 'numbers';if(/структур|таблиц|структурир|structure|整理/.test(x))return 'structure';if(/ставк|кп|тариф|quote|rate|运价/.test(x))return 'rates';return 'analyze'}
// Ставки агентов в публичном файле не держим: разбор КП — на сервере (робот-помощник, только для сотрудников)
async function parseRatesLocally(){ return []; }
async function importLocalRates(records){if(!records.length)return 0;const r=await fetch('/api/rates/import-local',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({records})});if(!r.ok)throw new Error('Не удалось сохранить ставки');const d=await r.json();return Number(d.added||0)}
async function sendAI(fromVoice=false){
 if(!fromVoice){try{window.speechSynthesis?.cancel()}catch{}}
 const input=$('#assistantInput'), msg=input.value.trim(), files=[...($('#aiFile')?.files||[])];
 if(!msg&&!files.length){setAIThinking(false);addChat('assistant',lang==='tr'?'Bir soru yazın veya dosya ekleyin.':lang==='en'?'Write a question or attach a file.':lang==='zh'?'请输入问题或附加文件。':lang==='de'?'Schreiben Sie eine Frage oder hängen Sie eine Datei an.':lang==='fr'?'Écrivez une question ou joignez un fichier.':'Напишите вопрос или прикрепите файл.',false);return;}
 const shown=msg||(files.length?`📎 ${files.map(f=>f.name).join(', ')}`:''); addChat('user',shown,false); setAIThinking(true);
 try{let docs=[];for(const f of files){const text=await extractAttachment(f);docs.push({name:f.name,text});}let imported=0;for(const d of docs){const recs=await parseRatesLocally(d.text,d.name);if(recs.length)imported+=await importLocalRates(recs)}if(imported)await loadRates();const action=detectRequestedAction(msg);let instruction=msg||'Проанализируй прикрепленный файл и дай краткий полезный результат.';if(action==='rates'&&docs.length)instruction+=' Считай файл КП/ставками: выдели перевозчика, маршруты, транспорт, базис, цены, валюту, срок действия и ограничения. Скажи, какие ставки сохранены.';if(action==='numbers')instruction+=' Извлеки только важные цифры и подпиши, что каждая означает.';if(action==='translate')instruction+=` Переведи содержимое файла на ${({ru:'русский',en:'английский',tr:'турецкий',zh:'китайский',de:'немецкий',fr:'французский'})[lang]||'русский'} язык.`;if(action==='structure')instruction+=' Структурируй данные в удобные списки/таблицу.';const fileContext=docs.length?docs.map(d=>`\n--- ФАЙЛ: ${d.name} ---\n${d.text}`).join('\n'):'';const finalMessage=instruction+fileContext+(imported?`\n\nВ базу ставок уже сохранено записей: ${imported}. Учитывай их в ответе.`:'');const fd=new FormData();fd.append('message',finalMessage);fd.append('history',JSON.stringify(chatHistory.slice(-10)));fd.append('context',JSON.stringify(getCalculatorContext()));fd.append('language',lang);for(const f of (files||[]).slice(0,6))if(f&&f.name)fd.append('files',f,f.name);const r=await fetch('/api/ai',{method:'POST',body:fd});const raw=await r.text();let d={};try{d=JSON.parse(raw)}catch{throw new Error(raw||'AI unavailable')}if(!r.ok||!d.ok)throw new Error(d.error||'AI unavailable');const text=String(d.text||'').trim()||'Не удалось получить ответ.';setAIThinking(false);addChat('assistant',text,fromVoice);chatHistory.push({role:'user',content:finalMessage},{role:'assistant',content:text});chatHistory=chatHistory.slice(-12);if(input)input.value='';if($('#aiFile'))$('#aiFile').value='';if($('#fileNames'))$('#fileNames').textContent=tr('fileHint')}catch(e){const msg=e?.message||'Не удалось обработать запрос';setAIThinking(false,msg);addChat('assistant',(lang==='tr'?'Yanıt alınamadı: ':lang==='en'?'Could not get a response: ':lang==='zh'?'无法获取回复：':lang==='de'?'Keine Antwort erhalten: ':lang==='fr'?'Impossible d’obtenir une réponse : ':'Не удалось получить ответ: ')+msg,false)}}
$('#aiFile')?.addEventListener('change',e=>{const fs=[...e.target.files],el=$('#fileNames');if(el)el.textContent=fs.length?fs.map(f=>f.name).join(' · '):tr('fileHint')});
// Reliable send binding: works with mouse, touch and Enter and cannot be blocked by a nested handler.
document.addEventListener('click',e=>{const b=e.target.closest?.('#sendAI');if(!b)return;e.preventDefault();e.stopPropagation();Promise.resolve(sendAI(false)).catch(err=>console.warn('AI send:',err));},true);
document.addEventListener('keydown',e=>{if(e.target?.id==='assistantInput'&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();e.stopPropagation();Promise.resolve(sendAI(false)).catch(err=>console.warn('AI send:',err));}},true);
setTimeout(()=>{const i=$('#assistantInput'),b=$('#sendAI');if(i){i.disabled=false;i.removeAttribute('readonly')}if(b){b.disabled=false;b.style.pointerEvents='auto'}},0);

// Forwarder directory: clear contact table.
function normalizeText(s=''){return String(s).toLowerCase().trim().replace(/\s+/g,' ')}
function translatedTransportLabel(m){const x=normalizeText(m); if(x.includes('авиа')||x==='air')return tr('transportAir'); if(x.includes('авто')||x==='road')return tr('transportRoad'); if(x.includes('жд')||x==='rail')return tr('transportRail'); if(x.includes('море + жд')||x.includes('sea + rail')||x==='multimodal')return tr('transportMulti'); if(x.includes('море')||x==='sea')return tr('transportSea'); return m}
function renderDirectory(){
 const grid=$('#directoryGrid'), filters=$('#directoryFilters'); if(!grid||!filters)return;
 // Never leave the directory empty because of an API/network failure: the bundled directory is the source of truth.
 if(!Array.isArray(agentDirectory)||!agentDirectory.length){
   try{agentDirectory=JSON.parse(document.getElementById('embeddedAgents')?.textContent||'[]')}catch{}
 }
 filters.innerHTML=''; const allModes=[['all',tr('all')],...modeGroups.map(([k,key])=>[k,tr(key)])];
 allModes.forEach(([key,label])=>{const b=document.createElement('button');b.className='directory-filter'+(key==='all'?' active':'');b.textContent=label;b.onclick=()=>{filters.querySelectorAll('.directory-filter').forEach(x=>x.classList.remove('active'));b.classList.add('active');renderDirectoryItems(key)};filters.appendChild(b)});
 // поиск по справочнику («лупа»): компания, контакт, почта, телефон, направления
 let dirMode='all', dirQ=(document.getElementById('directorySearch')||{}).value||'', searchTimer=0;
 if(!document.getElementById('directorySearch')){const w=document.createElement('label');w.className='directory-search';w.innerHTML='<span aria-hidden="true">⌕</span><input id="directorySearch" type="search" autocomplete="off" placeholder="Найти: компания, контакт, почта, направление…" aria-label="Поиск по экспедиторам">';filters.parentNode.insertBefore(w,filters.nextSibling);w.querySelector('input').addEventListener('input',e=>{dirQ=e.target.value;clearTimeout(searchTimer);searchTimer=setTimeout(()=>renderDirectoryItems(dirMode),160)});}
 renderDirectoryItems('all');
 function renderDirectoryItems(mode){
  dirMode=mode; const q=String(dirQ||'').trim().toLowerCase();
  const fragment=document.createDocumentFragment();
  const groups=new Map();
  agentDirectory.filter(a=>mode==='all'||(a.modes||[]).includes(mode)||(mode==='rail'&&(a.modes||[]).includes('multimodal'))||(mode==='sea'&&(a.modes||[]).includes('multimodal'))).filter(a=>!q||[a.company,a.contact,a.email,a.phone,a.site,a.notes,(a.transport||[]).join(' ')].join(' ').toLowerCase().includes(q)).forEach(a=>{
   const key=normalizeTextCompany(a.company||''); if(!groups.has(key))groups.set(key,{company:a.company,contacts:new Set(),phones:new Set(),emails:new Set(),sites:new Set(),modes:new Set(),transport:new Set(),notes:new Set()});
   const g=groups.get(key);if(a.contact)g.contacts.add(a.contact);if(a.phone)g.phones.add(a.phone);if(a.email)a.email.split(/[,;]+/).map(x=>x.trim()).filter(Boolean).forEach(x=>g.emails.add(x));if(a.site)g.sites.add(a.site);(a.modes||[]).forEach(x=>g.modes.add(x));(a.transport||[]).forEach(x=>g.transport.add(x));if(a.notes)g.notes.add(a.notes);
  });
  // компактная строка: первое значение + «+N» (остальное — по нажатию на строку), примечание в одну строку; всё экранируется
  const one=(arr,fn)=>{arr=[...arr].filter(Boolean);if(!arr.length)return '—';const f=fn||escapeHtml;const all=arr.map(f).join('<br>');return `<span class="dir-1">${f(arr[0])}</span>`+(arr.length>1?`<span class="dir-more" title="${escapeHtml(arr.join(', '))}">+${arr.length-1}</span><span class="dir-all">${all}</span>`:'')};
  const link=x=>{const u=String(x);return `<a href="${escapeHtml(/^https?:/i.test(u)?u:'https://'+u)}" target="_blank" rel="noopener">${escapeHtml(u.replace(/^https?:\/\//,''))}</a>`};
  [...groups.values()].forEach(g=>{const trEl=document.createElement('tr');trEl.className='dir-row';const modes=[...g.modes].map(translatedTransportLabel).join(', ')||[...g.transport].map(translatedTransportLabel).join(', ')||'—';const notes=[...g.notes].join('; ');trEl.innerHTML=`<td><b>${escapeHtml(g.company||'—')}</b></td><td>${one(g.contacts)}</td><td>${one(g.phones)}</td><td>${one(g.emails)}</td><td>${one(g.sites,link)}</td><td>${escapeHtml(modes)}</td><td><span class="dir-note" title="${escapeHtml(notes)}">${escapeHtml(notes)||'—'}</span></td>`;if(trEl.querySelector('.dir-more')||notes.length>40){trEl.classList.add('dir-has');trEl.addEventListener('click',e=>{if(e.target.closest('a'))return;trEl.classList.toggle('dir-open');window.IOMA_PAGER&&window.IOMA_PAGER.run()})}fragment.appendChild(trEl)});
  grid.replaceChildren(fragment);
 }
}

// Customs code checker: submit to the server, which uses FTS-first web research plus OpenAI for structured analysis.
async function checkCustomsCode(){
  const input=$('#customsCode'), status=$('#customsStatus'), result=$('#customsResult');
  const code=String(input?.value||'').replace(/\D/g,'').slice(0,10);
  if(result){result.classList.add('hidden');result.innerHTML='';}
  if(code.length!==10){if(status)status.textContent=lang==='en'?'Enter all 10 digits of the code.':lang==='zh'?'请输入完整的10位编码。':'Введите все 10 цифр кода ТН ВЭД.';return;}
  if(status)status.textContent='';
  checkTnvedReport();
}
// Отчёт по коду ТН ВЭД из справочника alta.ru: дерево позиции, пошлина с суммой в ₽, НДС и сбор (как tools/tnved_check.py и бот /tnved).
let tnvedReportSeq=0,tnvedReportTimer=null;
async function checkTnvedReport(){
  const box=$('#customsReport'); if(!box)return;
  const code=String($('#customsCode')?.value||'').replace(/\D/g,'');
  if(code.length!==10){tnvedReportSeq++;box.classList.add('hidden');box.innerHTML='';return;}
  const seq=++tnvedReportSeq;
  if(!box.querySelector('.tnr-body'))box.innerHTML='<div class="tnr-wait">Смотрю справочник ТН ВЭД…</div>';
  box.classList.remove('hidden');box.classList.add('loading');
  try{
    const r=await fetch('/api/tnved/check',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({code,value:$('#customsValue')?.value||'',currency:$('#customsCur')?.value||'CNY',freight:$('#customsFreight')?.value||'',weight:$('#customsWeight')?.value||'',qty:$('#customsQty')?.value||''})});
    const d=await r.json().catch(()=>({}));
    if(seq!==tnvedReportSeq)return;
    if(!r.ok||!d.ok)throw new Error(d.error||'Не удалось проверить код');
    const lines=String(d.report||'').split('\n').map(l=>{const sub=/^\s{2,}/.test(l),t=l.trim(),m=t.match(/^(\S+ (?:Код|Пошлина|НДС|Сбор|Разрешительные|Честный знак):)\s(.*)$/);return `<div class="tnr-l${sub?' tnr-sub':''}">${m?`<b>${escapeHtml(m[1])}</b> ${escapeHtml(m[2])}`:escapeHtml(t)}</div>`}).join('');
    box.dataset.report=d.report||'';
    box.innerHTML=`<div class="tnr-body">${lines}</div><div class="tnr-foot"><button type="button" class="tnr-copy">Скопировать</button><a href="${escapeHtml(d.url||'https://www.alta.ru/tnved/')}" target="_blank" rel="noopener">Справочник alta.ru ↗</a><span>Справочно: ставки зависят от страны происхождения и условий поставки</span></div>`;
  }catch(e){if(seq===tnvedReportSeq){box.dataset.report='';box.innerHTML=`<div class="tnr-err">${escapeHtml(e.message||'Ошибка проверки')}</div>`;}}
  finally{if(seq===tnvedReportSeq)box.classList.remove('loading');}
}
['#customsValue','#customsFreight','#customsWeight','#customsQty','#customsCur'].forEach(s=>{const el=$(s);if(!el)return;el.addEventListener(el.tagName==='SELECT'?'change':'input',()=>{clearTimeout(tnvedReportTimer);tnvedReportTimer=setTimeout(checkTnvedReport,450)});el.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();clearTimeout(tnvedReportTimer);checkTnvedReport()}})});
$('#customsReport')?.addEventListener('click',e=>{const b=e.target.closest('.tnr-copy');if(!b)return;const t=$('#customsReport').dataset.report||'';const done=()=>{b.textContent='Скопировано';setTimeout(()=>{b.textContent='Скопировать'},1600)};if(navigator.clipboard&&t)navigator.clipboard.writeText(t).then(done).catch(()=>{});});
$('#customsCheck')?.addEventListener('click',e=>{e.preventDefault();checkCustomsCode()});
$('#customsCode')?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();checkCustomsCode()}});
let customsAutoTimer=null; $('#customsCode')?.addEventListener('input',()=>{const v=$('#customsCode').value.replace(/\D/g,''); if(v.length===10){clearTimeout(customsAutoTimer);customsAutoTimer=setTimeout(checkCustomsCode,250);}});

// Voice: use native SpeechRecognition when available; otherwise record audio and transcribe via OpenAI.
let recognition=null,voiceListening=false,voiceAutoSpeak=true,voiceFinalBuffer='',mediaRecorder=null,mediaChunks=[];
function voiceLang(){return lang==='zh'?'zh-CN':lang==='en'?'en-US':lang==='tr'?'tr-TR':'ru-RU'}
function setVoiceUI(on,text){$('#voiceButton')?.classList.toggle('listening',on);$('#voiceOrb')?.classList.toggle('listening',on);$('#assistantView')?.classList.toggle('voice-active',on);if($('#voiceState'))$('#voiceState').textContent=text||tr(on?'listen':'ready')}
async function transcribeRecordedAudio(){
  const blob=new Blob(mediaChunks,{type:mediaRecorder?.mimeType||'audio/webm'}); mediaChunks=[];
  if(blob.size<1000) return;
  setVoiceUI(true,tr('transcribe'));
  const fd=new FormData(); fd.append('file',blob,'voice.webm'); fd.append('language',voiceLang().slice(0,2));
  const r=await fetch('/api/transcribe',{method:'POST',body:fd,credentials:'same-origin'}); const d=await r.json();
  if(!r.ok||!d.ok) throw new Error(d.error||tr('fail'));
  const text=String(d.text||'').trim(); if(text){$('#assistantInput').value=text;sendAI(true)}
}
function initVoice(){
  const btn=$('#voiceButton'); if(!btn)return;
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(SR){
    recognition=new SR(); recognition.lang=voiceLang(); recognition.continuous=true; recognition.interimResults=true; recognition.maxAlternatives=1;
    recognition.onstart=()=>{voiceListening=true;voiceFinalBuffer='';setVoiceUI(true,tr('listen'))};
    recognition.onresult=e=>{let finalText='',interim='';for(let i=e.resultIndex;i<e.results.length;i++){const t=e.results[i][0]?.transcript||'';if(e.results[i].isFinal)finalText+=t+' ';else interim+=t}if(finalText){const clean=finalText.trim();voiceFinalBuffer+=(voiceFinalBuffer?' ':'')+clean;$('#assistantInput').value=voiceFinalBuffer;setVoiceUI(true,tr('recognized'))}else if(interim&&$('#voiceState'))$('#voiceState').textContent=interim};
    recognition.onerror=e=>{voiceListening=false;setVoiceUI(false,e.error==='not-allowed'?tr('mic'):tr('fail'))};
    recognition.onend=()=>{voiceListening=false;setVoiceUI(false,tr('ready'));if(voiceFinalBuffer.trim()){const text=voiceFinalBuffer.trim();voiceFinalBuffer='';$('#assistantInput').value=text;sendAI(true)}};
    btn.onclick=()=>{if(voiceListening){try{recognition.stop()}catch{};return}recognition.lang=voiceLang();try{recognition.start()}catch{setVoiceUI(false,tr('fail'))}};
  }else if(window.MediaRecorder && navigator.mediaDevices?.getUserMedia){
    btn.onclick=async()=>{
      if(mediaRecorder && mediaRecorder.state==='recording'){mediaRecorder.stop();return}
      try{
        const stream=await navigator.mediaDevices.getUserMedia({audio:true});
        mediaChunks=[]; mediaRecorder=new MediaRecorder(stream); voiceListening=true; setVoiceUI(true,tr('listen'));
        mediaRecorder.ondataavailable=e=>{if(e.data?.size)mediaChunks.push(e.data)};
        mediaRecorder.onerror=()=>{stream.getTracks().forEach(t=>t.stop());voiceListening=false;setVoiceUI(false,tr('fail'))};
        mediaRecorder.onstop=async()=>{stream.getTracks().forEach(t=>t.stop());voiceListening=false;try{await transcribeRecordedAudio();setVoiceUI(false,tr('ready'))}catch(e){setVoiceUI(false,e.message||tr('fail'))}};
        mediaRecorder.start();
      }catch(e){setVoiceUI(false,e.name==='NotAllowedError'?tr('mic'):tr('fail'))}
    };
  }else btn.onclick=()=>setVoiceUI(false,tr('unavailable'));
}
function speakAI(text){if(!voiceAutoSpeak||!text||!('speechSynthesis'in window))return;window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang=voiceLang();u.rate=.96;u.pitch=.98;u.volume=1;window.speechSynthesis.speak(u)}
initVoice();

// News panel: обновляется с серверного RSS-кэша.
async function loadCurrency(){
  const paint=(items)=>{const fmt=x=>x==null?'—':fmtNum(x);const dated=!!document.getElementById('v3curDate')?.value;if(items?.USD?.value!=null){$('#usdRate').textContent=fmt(items.USD.value);if(!dated)($('#homeUsd')||{}).textContent=fmt(items.USD.value)}if(items?.EUR?.value!=null){$('#eurRate').textContent=fmt(items.EUR.value);if(!dated)($('#homeEur')||{}).textContent=fmt(items.EUR.value)}if(items?.CNY?.value!=null){$('#cnyRate').textContent=fmt(items.CNY.value);if(!dated)($('#homeCny')||{}).textContent=fmt(items.CNY.value)}};
  try{
    const r=await fetch('/api/currency',{credentials:'same-origin',cache:'no-store'});
    if(!r.ok) throw new Error('currency');
    const d=await r.json();
if(!d.date||!d.items?.USD||!d.items.EUR||!d.items.CNY)throw Error();
    const label=$('#currencyDate');
    if(label.dataset.historical)return;
    label.textContent=d.date;
    label.title='Обновлено '+new Date(d.updatedAt||Date.now()).toLocaleString('ru-RU');
    paint(d.items);
  }catch{
    if($('#currencyDate').dataset.historical)return;
    $('#currencyDate').textContent='Курс временно недоступен';
    $('#currencyDate').title='';
    for(const id of ['usdRate','eurRate','cnyRate','homeUsd','homeEur','homeCny'])if($('#'+id))$('#'+id).textContent='—';
  }
}

function isUrgentNews(n){if(n&&n.urgent===true)return true;const x=normalize(String(n?.title||'')+' '+String(n?.description||'')).toLowerCase();return /(обязательн|вступ(ил|ает).*сил|запрет|ограничен|повышен.*пошлин|снижен.*пошлин|изменен.*правил|нов.*пошлин|маркировк.*обяз|электронн.*транспортн|санкц|лицензир|mandatory|effective.*date|ban|restriction|duty.*increase|tariff.*change|regulation|sanction|licen[cs])/i.test(x)}
function cleanNewsText(s=''){const t=document.createElement('div');t.innerHTML=String(s);return (t.textContent||t.innerText||'').replace(/\s+/g,' ').trim()}
function newsCat(n){if(isUrgentNews(n))return 'urgent';const x=(String(n.title||'')+' '+String(n.description||'')+' '+String(n.source||'')).toLowerCase();if(/таможен|тамож|фтс|декларац|пошлин|тн вэд|маркировк|customs|duty|tariff/.test(x))return 'customs';if(/закон|постановлен|приказ|налог|суд|регулир|правил|law|regulat/.test(x))return 'law';return 'logistics'}
function splitNewsTitle(n){let t=cleanNewsText(n.title||''),src='';const m=t.match(/^(.*\S)\s+[-–—]\s+([^-–—]{2,60})$/);if(m){t=m[1];src=m[2].trim()}return{t,src}}
function newsAgo(d){const L={ru:['сегодня','вчера','дн. назад'],en:['today','yesterday','days ago'],zh:['今天','昨天','天前'],tr:['bugün','dün','gün önce']}[lang]||['сегодня','вчера','дн. назад'];if(!d)return '';const days=Math.floor((Date.now()-new Date(d).getTime())/864e5);return days<=0?L[0]:days===1?L[1]:days+' '+L[2]}
function renderNewsItems(items){const box=$('#newsList');if(!box)return;
 const CAT={urgent:{ru:'Важно',en:'Important',zh:'重要',tr:'Önemli'},customs:{ru:'Таможня',en:'Customs',zh:'海关',tr:'Gümrük'},logistics:{ru:'Логистика',en:'Logistics',zh:'物流',tr:'Lojistik'},law:{ru:'Право',en:'Law',zh:'法规',tr:'Hukuk'}};
 const TX={ru:['Открыть источник','Свернуть','В этой рубрике пока нет новостей'],en:['Open source','Collapse','No news in this section yet'],zh:['打开来源','收起','该栏目暂无新闻'],tr:['Kaynağı aç','Kapat','Bu bölümde henüz haber yok']}[lang]||['Открыть источник','Свернуть','В этой рубрике пока нет новостей'];
 box.innerHTML='';box.dataset.empty=TX[2];
 items.forEach((n,i)=>{const cat=newsCat(n),{t,src}=splitNewsTitle(n);let desc=cleanNewsText(n.description||'');if(desc&&(desc.startsWith(t.slice(0,40))||desc.length<25))desc='';
  const el=document.createElement('article');el.className='nw nw-'+cat+(i===0?' nw-lead':'')+(cat==='urgent'?' news-urgent':'');el.dataset.cat=cat;
  el.innerHTML=`<button type="button" class="nw-h" aria-expanded="false"><span class="nw-meta"><em class="nw-cat">${escapeHtml(CAT[cat][lang]||CAT[cat].ru)}</em><span>${escapeHtml(src||n.source||'')}</span><span>${escapeHtml(newsAgo(n.date))}</span></span><strong>${escapeHtml(t)}</strong>${desc?`<span class="nw-d">${escapeHtml(desc)}</span>`:''}</button>${n.post?`<a class="nw-go nw-read" href="${escapeHtml(n.post)}">${{ru:'Читать на сайте',en:'Read on site',zh:'在本站阅读',tr:'Sitede oku',de:'Auf der Website lesen',fr:'Lire sur le site'}[lang]||'Читать на сайте'}</a>`:''}${n.link?`<a class="nw-go" href="${escapeHtml(n.link)}" target="_blank" rel="noopener">${TX[0]} ↗</a>`:''}`;
  el.querySelector('.nw-h').onclick=()=>{const o=el.classList.toggle('open');el.querySelector('.nw-h').setAttribute('aria-expanded',o)};box.appendChild(el)});
 const bar=$('#v3nf');if(bar){const cnt={all:items.length};box.querySelectorAll('.nw').forEach(x=>{cnt[x.dataset.cat]=(cnt[x.dataset.cat]||0)+1});bar.querySelectorAll('.chip').forEach(c=>{let s=c.querySelector('sup');if(!s){s=document.createElement('sup');c.appendChild(s)}s.textContent=cnt[c.dataset.c]||0;c.disabled=!cnt[c.dataset.c]})}}
async function loadNews(){
  const box=$('#newsList'); if(!box)return;
  const fallback=[
    {title:'Китай → Россия: что проверить перед расчётом мультимодальной перевозки',date:new Date().toISOString(),source:'IOMASTAVKA',description:'Incoterms, ТН ВЭД, габариты, объёмный вес, документы и терминальные расходы.',link:''},
    {title:'ТН ВЭД и импорт: какие данные собрать до запроса ставки',date:new Date().toISOString(),source:'IOMASTAVKA',description:'Описание товара, код ТН ВЭД, инвойс, упаковка, разрешительные документы и базис поставки.',link:''},
    {title:'ЖД, море или авиа: как выбрать транспорт из Китая',date:new Date().toISOString(),source:'IOMASTAVKA',description:'Сравнение сроков, расчётного веса и структуры стоимости.',link:''}
  ];
  if(newsCache.length){renderNewsItems(newsCache);return;}
  box.innerHTML=`<div class="news-loading">${tr('newsLoading')}</div>`;
  try{const r=await fetch('/api/news',{cache:'no-store'});const d=r.ok?await r.json():null;const items=Array.isArray(d?.items)?d.items:[];if(items.length){newsCache=items;renderNewsItems(items);return;}}catch{}
  newsCache=fallback; renderNewsItems(fallback);
}
function escapeHtml(s=''){return String(s).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}
function renderArticleMarkdown(text=''){
  const safe=escapeHtml(text); return safe.replace(/^### (.*)$/gm,'<h3>$1</h3>').replace(/^## (.*)$/gm,'<h2>$1</h2>').replace(/^# (.*)$/gm,'<h2>$1</h2>').replace(/\*\*(.*?)\*\*/g,'<strong>$1</strong>').split(/\n\s*\n/).map(p=>p.trim()?`<p>${p.replace(/\n/g,'<br>')}</p>`:'').join('');
}
async function openArticle(n){
 currentArticleNews=n;showView('article');const box=$('#articleContent');const urgent=isUrgentNews(n);const title=cleanNewsText(n.title||'');const desc=cleanNewsText(n.description||'');const source=cleanNewsText(n.source||'');const img=n.image||'';
 const L=lang==='ru'?{what:'Что произошло',impact:'Что это меняет для логистики',scheme:'Схема влияния',law:'Правовой статус',watch:'Что проверить перед отправкой',source:'Источник',note:'Материал структурирован автоматически. Для юридически значимых решений проверяйте первоисточник.'}:lang==='en'?{what:'What happened',impact:'What it means for logistics',scheme:'Impact map',law:'Legal status',watch:'What to check before shipment',source:'Source',note:'This article is structured automatically. Check the primary source for legally significant decisions.'}:lang==='tr'?{what:'Ne oldu',impact:'Lojistik için ne anlama geliyor',scheme:'Etki şeması',law:'Hukuki durum',watch:'Gönderiden önce kontrol edin',source:'Kaynak',note:'Bu makale otomatik olarak yapılandırılmıştır. Hukuki açıdan önemli kararlar için birincil kaynağı kontrol edin.'}:{what:'发生了什么',impact:'对物流意味着什么',scheme:'影响图',law:'法律状态',watch:'发货前检查',source:'来源',note:'本文自动整理。涉及法律的重要决定请核对原始来源。'};
 const flow=lang==='ru'?['Изменение','Документы / тариф','Таможня','Срок / стоимость']:lang==='en'?['Change','Documents / tariff','Customs','Time / cost']:lang==='tr'?['Değişiklik','Belgeler / vergi','Gümrük','Süre / maliyet']:['变化','文件 / 关税','海关','时间 / 成本'];
 const status=urgent?(lang==='ru'?'СРОЧНО · ЗАКОН / ТАМОЖНЯ':lang==='en'?'URGENT · LAW / CUSTOMS':lang==='tr'?'ACİL · HUKUK / GÜMRÜK':'紧急 · 法律 / 海关'):(lang==='ru'?'ЛОГИСТИКА / РЫНОК':lang==='en'?'LOGISTICS / MARKET':lang==='tr'?'LOJİSTİK / PİYASA':'物流 / 市场');
 box.innerHTML=`<div class="article-hero">${img?`<img src="${escapeHtml(img)}" alt="" loading="eager">`:`<div class="article-art"><div class="article-art-grid"></div><div class="article-art-route">CHINA <span>→</span> CUSTOMS <span>→</span> RUSSIA</div></div>`}<div class="article-hero-shade"></div><div class="article-title"><span class="eyebrow">${escapeHtml(status)}</span><h1>${escapeHtml(title)}</h1><p>${escapeHtml(source)}${n.date?' · '+escapeHtml(new Date(n.date).toLocaleDateString(lang==='ru'?'ru-RU':lang==='zh'?'zh-CN':'en-US')):''}</p></div></div><div class="article-body"><div class="article-tags"><span class="article-tag ${urgent?'urgent':''}">${escapeHtml(status)}</span></div><h2>${L.what}</h2><p>${escapeHtml(desc||title)}</p><h2>${L.impact}</h2><p>${escapeHtml(lang==='ru'?'Проверьте базис поставки, код ТН ВЭД, документы, ограничения, дату вступления изменений в силу и возможное влияние на срок и стоимость.':lang==='en'?'Check Incoterms, HS code, documents, restrictions, effective date and the possible impact on transit time and cost.':'检查贸易术语、HS编码、文件、限制措施、生效日期以及对运输时间和成本的影响。')}</p><h2>${L.scheme}</h2><div class="article-flow">${flow.map((x,i)=>`<div class="flow-step"><span>${i+1}</span><b>${escapeHtml(x)}</b></div>${i<flow.length-1?'<div class="flow-arrow">→</div>':''}`).join('')}</div>${n.video?`<div class="article-video-card"><div class="eyebrow">${lang==='ru'?'ВИДЕО ИЗ ИСТОЧНИКА':lang==='en'?'SOURCE VIDEO':'来源视频'}</div>${/youtube\.com|youtu\.be/i.test(n.video)?`<iframe class="article-video-frame" src="${escapeHtml(n.video)}" title="video" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>`:`<video controls playsinline preload="metadata" src="${escapeHtml(n.video)}"></video>`}</div>`:''}${Array.isArray(n.images)&&n.images.length>1?`<div class="article-gallery">${n.images.slice(0,4).map(x=>`<img src="${escapeHtml(x)}" loading="lazy" alt="">`).join('')}</div>`:''}<div class="article-visual-grid"><div class="article-visual-card"><h3>${lang==='ru'?'Карта маршрута и точки контроля':lang==='en'?'Route & control points':'路线与控制点'}</h3><div class="route-map"><i class="route-node n1"></i><i class="route-node n2"></i><i class="route-node n3"></i><span class="route-label l1">CHINA</span><span class="route-label l2">TRANSIT</span><span class="route-label l3">RUSSIA</span></div></div><div class="article-visual-card"><h3>${lang==='ru'?'Ключевые параметры':lang==='en'?'Key parameters':'关键参数'}</h3><table class="article-mini-table"><thead><tr><th>${lang==='ru'?'Параметр':lang==='en'?'Parameter':'参数'}</th><th>${lang==='ru'?'Проверка':lang==='en'?'Check':'检查'}</th></tr></thead><tbody><tr><td>Incoterms</td><td>EXW / FOB / FCA / DDP</td></tr><tr><td>HS / ТН ВЭД</td><td>${urgent?'⚠️ '+(lang==='ru'?'обязательно':'required'):'✓'}</td></tr><tr><td>${lang==='ru'?'Срок':lang==='en'?'Validity':'有效期'}</td><td>${urgent?'⚠️':'✓'}</td></tr><tr><td>${lang==='ru'?'Документы':lang==='en'?'Documents':'文件'}</td><td>Invoice · PL · permits</td></tr></tbody></table></div></div><div class="article-visual-card"><h3>${lang==='ru'?'Визуальная динамика факторов':lang==='en'?'Factor dynamics':'因素动态'}</h3><div class="bar-chart"><i></i><i></i><i></i><i></i><i></i></div></div><div class="law-panel ${urgent?'urgent':''}"><b>${L.law}</b><span>${escapeHtml(urgent?(lang==='ru'?'Проверить дату вступления в силу и официальный источник.':lang==='en'?'Verify the effective date and official source.':'核对生效日期和官方来源。'):(lang==='ru'?'Обычная новость; юридический статус автоматически не присваивается.':lang==='en'?'Regular news; no legal status is assigned automatically.':'普通新闻；不会自动赋予法律效力。'))}</span></div><h2>${L.watch}</h2><ul class="article-checklist"><li>Incoterms / HS code</li><li>${lang==='ru'?'Ограничения и документы':lang==='en'?'Restrictions and documents':'限制措施和文件'}</li><li>${lang==='ru'?'Срок действия и дата вступления':lang==='en'?'Validity and effective date':'有效期和生效日期'}</li></ul><div class="article-source"><b>${L.source}:</b> ${escapeHtml(source||'RSS')}<br>${escapeHtml(L.note)}</div><section class="podcast-card"><div><span class="eyebrow">${tr('articleListen')}</span><h3>${escapeHtml(title)}</h3></div><button id="articleAudioBtn" class="podcast-button">▶ ${tr('articlePlay')}</button></section></div>`;
 $('#articleAudioBtn').onclick=()=>{const u=new SpeechSynthesisUtterance(`${title}. ${desc}`);u.lang=voiceLang();u.rate=.95;window.speechSynthesis.cancel();window.speechSynthesis.speak(u);};
}
function applyWeatherVisual(d){document.body.classList.remove('weather-night','weather-sun','weather-cloud','weather-rain','weather-snow','weather-storm');const now=Math.floor(Date.now()/1000);const night=d.sunrise&&d.sunset?(now<d.sunrise||now>d.sunset):false;const main=d.main||'';const icon=d.icon||'';document.body.classList.add(night?'weather-night':main==='Thunderstorm'?'weather-storm':main==='Rain'||main==='Drizzle'?'weather-rain':main==='Snow'?'weather-snow':main==='Clouds'?'weather-cloud':'weather-sun');document.documentElement.style.setProperty('--weather-clouds',Math.min(1,(Number(d.clouds)||0)/100));document.documentElement.style.setProperty('--weather-wind',Math.min(1,(Number(d.wind)||0)/18));document.documentElement.style.setProperty('--weather-temp',Number(d.temp)||0);document.documentElement.dataset.weatherIcon=icon;const weatherNames={Clear:{ru:'Ясно',en:'Clear',tr:'Açık',zh:'晴'},Clouds:{ru:'Облачно',en:'Cloudy',tr:'Bulutlu',zh:'多云'},Rain:{ru:'Дождь',en:'Rain',tr:'Yağmur',zh:'下雨'},Drizzle:{ru:'Морось',en:'Drizzle',tr:'Çiseleme',zh:'毛毛雨'},Snow:{ru:'Снег',en:'Snow',tr:'Kar',zh:'下雪'},Thunderstorm:{ru:'Гроза',en:'Thunderstorm',tr:'Gök gürültülü fırtına',zh:'雷雨'},Mist:{ru:'Туман',en:'Mist',tr:'Sis',zh:'雾'},Fog:{ru:'Туман',en:'Fog',tr:'Sis',zh:'雾'}};const hw=$('#homeWeatherText');if(hw)hw.textContent=`${weatherNames[main]?.[lang]||main}${d.temp!=null?' · '+Math.round(d.temp)+'°':''}`;const hs=$('#homeRouteStatus');if(hs&&$('#distance')?.value)hs.textContent=lang==='ru'?`Маршрут · ${Number($('#distance').value).toLocaleString('ru-RU')} км`:lang==='en'?`Route · ${Number($('#distance').value).toLocaleString('en-US')} km`:`路线 · ${Number($('#distance').value).toLocaleString('zh-CN')} 公里`;}
function setTimeWeather(){const h=new Date().getHours();document.body.classList.remove('weather-night','weather-sun','weather-cloud','weather-rain','weather-snow','weather-storm');document.body.classList.add(h<6||h>=21?'weather-night':'weather-sun')}
async function checkWeather(){try{const cfg=await fetch('/api/config',{cache:'no-store'}).then(r=>r.json());if(!cfg.weatherConfigured){setTimeWeather();return}const wr=await fetch('/api/weather',{cache:'no-store'});if(!wr.ok)throw new Error('weather');const d=await wr.json();applyWeatherVisual(d)}catch{setTimeWeather()}}
async function backgroundRefresh(){await Promise.allSettled([loadRates(),loadCurrency()]);}
updateCityPlaceholders();
setTimeWeather();setInterval(setTimeWeather,10*60*1000);
// Do not request protected directories on public page load or when a guest returns to the tab.
window.addEventListener('ioma:admin-ready',()=>{loadRates();loadAgents()},{once:true});
renderForwarderMenu();renderTransportMenu();renderIncoterms();renderFactors();updateAutoVolume();applyLang();loadCurrency();setInterval(loadCurrency,30*60*1000);
setInterval(()=>fetch('/api/health',{cache:'no-store'}).catch(()=>{}),2*60*1000);
setInterval(()=>{fetch('/api/news',{cache:'no-store'}).catch(()=>{})},30*60*1000);
window.addEventListener('error',e=>{console.warn('iomastavka:',e.error||e.message)});window.addEventListener('unhandledrejection',e=>{console.warn('iomastavka promise:',e.reason)});


// Keep the workspace alive when the browser returns to the tab.
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')backgroundRefresh()});
window.addEventListener('online',()=>backgroundRefresh());
setInterval(()=>{if(document.visibilityState==='visible')backgroundRefresh()},10*60*1000);
