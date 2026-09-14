const express=require('express');const helmet=require('helmet');const rateLimit=require('express-rate-limit');const cookieParser=require('cookie-parser');const crypto=require('crypto');
const app=express();app.set('trust proxy',1);const PORT=Number(process.env.PORT||10000);const SESSION_SECRET=process.env.SESSION_SECRET||crypto.randomBytes(32).toString('hex');const PASSWORD_HASH=process.env.ADMIN_PASSWORD_HASH||'scrypt$16384$8$1$bd186dac2105a3d050c5f769e28d25a2$51e731def6ff02e823b43cb8cfce55adcad745c5c72935ce68d875f583096288';
function timingSafe(a,b){const aa=Buffer.from(a),bb=Buffer.from(b);return aa.length===bb.length&&crypto.timingSafeEqual(aa,bb)}
function verifyPassword(password){const p=String(PASSWORD_HASH).split('$');if(p[0]!=='scrypt'||p.length!==6)return false;const[,N,r,pp,salt,hash]=p;try{const d=crypto.scryptSync(password,salt,Buffer.from(hash,'hex').length,{N:Number(N),r:Number(r),p:Number(pp)}).toString('hex');return timingSafe(d,hash)}catch{return false}}
function sign(x){return crypto.createHmac('sha256',SESSION_SECRET).update(x).digest('base64url')}function token(){const body=Buffer.from(JSON.stringify({exp:Date.now()+8*60*60*1000})).toString('base64url');return body+'.'+sign(body)}
function auth(req,res,next){const t=req.cookies.auth;if(!t)return res.status(401).json({error:'Требуется вход'});const[b,s]=t.split('.');if(!b||!s||!timingSafe(sign(b),s))return res.status(401).json({error:'Недействительная сессия'});try{const d=JSON.parse(Buffer.from(b,'base64url').toString());if(!d||d.exp<Date.now())throw 0;next()}catch{return res.status(401).json({error:'Сессия истекла'})}}
const raw=[
['Multiwell','Kane','+7 999 999-99-99','aaa@example.test','www.multiwell.net',['Прямое Ж/Д','Авто','Море'],'Сборные груза'],['Multiwell','Sakiya','+7 999 999-99-99','aaa@example.test','www.multiwell.net',['Прямое Ж/Д','Авто','Море'],'Сборные груза'],['CR FREIGHT','Ирина Андреева','+7 999 999-99-99','aaa@example.test','',['Авиа'],'Опасный'],['CR FREIGHT','Ella и другие','','aaa@example.test','',['Авиа'],'Опасный'],['TRANSIT, LLC','Konstantin Leonov','+7 999 999-99-99','aaa@example.test','www.transitllc.ru',['Прямое Ж/Д','Авто','Море','Море + Ж/Д'],'Сборные груза, Ж/Д по России'],['TRANSIT, LLC','Tatyana Iskaleeva','+7 999 999-99-99','aaa@example.test','www.transitllc.ru',['Прямое Ж/Д','Авто','Море','Море + Ж/Д'],'Сборные груза, Ж/Д по России'],['TRANSIT, LLC','','','aaa@example.test','www.transitllc.ru',['Прямое Ж/Д','Авто','Море','Море + Ж/Д'],'Сборные груза, Ж/Д по России'],['Русмарин','Евгений Ермоленко','+7 999 999-99-99','aaa@example.test','www.rusmarine.ru',['Прямое Ж/Д','Авто','Авиа','Море','Море + Ж/Д'],'Сборные груза'],['Qtavia','Anastasiia Snatkina','+7 999 999-99-99','aaa@example.test','https://qtavia.com/',['Авиа'],''],['Qtavia','Linara Iliazova','+7 999 999-99-99','aaa@example.test','https://qtavia.com/',['Авиа'],''],['Qtavia','Naida Azadova','+7 999 999-99-99','aaa@example.test','https://qtavia.com/',['Авиа'],''],['ФЛГ','Александр Токарев','+7 999 999-99-99','aaa@example.test','https://flgrussia.com/',['Прямое Ж/Д','Авто'],'Сборные груза'],['РусКарго','Alina Karpova','+7 999 999-99-99','aaa@example.test','https://r-cargo.com/',['Прямое Ж/Д','Авто','Море','Море + Ж/Д'],''],['YM Trans Group','Милена Никитина','+7 999 999-99-99','aaa@example.test','www.ymtrans.ru',['Прямое Ж/Д','Авто','Море','Море + Ж/Д'],''],['JENTY','Marina Kostukovich','+7 999 999-99-99','aaa@example.test','https://jenty-spedition.ru/',['Авто'],'Сборные груза'],['Consolidator-DV LLC','Timofei Bakanovich','+7 999 999-99-99','aaa@example.test','http://consolidator-dv.ru/',['Море'],'Сборные груза'],['ТАМГА','Осипов Николай','+7 999 999-99-99','aaa@example.test','https://tamga80.ru/ru',['Авто'],'Сборные груза, Негабарит'],['Green Avia','Kuzmina Maria','+7 999 999-99-99','aaa@example.test','https://avia-dostavka.com/',['Авиа'],''],['Sky Cargo Service','Ekaterina Ivanova','+7 999 999-99-99','aaa@example.test','www.scs-aero.ru',['Авиа'],''],['Альфа Транзит','Щепина Виктория','+7 999 999-99-99','aaa@example.test','www.alfa-transit.com',['Прямое Ж/Д','Авто','Море','Море + Ж/Д'],'Сборные груза, Ж/Д по России, Негабарит, Опасный'],['Шатл Логистик / Shuttle-Logistic','Братасенко Михаил','+7 999 999-99-99','aaa@example.test','www.shuttle-logistic.ru',['Прямое Ж/Д','Авто','Море','Море + Ж/Д'],'Сборные груза, Ж/Д по России, Негабарит, Опасный'],['Chengdu Tiechi Silk Road Supply Chain Management','Lily','+7 999 999-99-99','aaa@example.test','http://tsrscm.com/ru/',['Прямое Ж/Д'],'Сборные груза'],['GUANGZHOU ETY TRANS INTERNATIONAL FREIGHT FORWARDING','Vera Yao','+7 999 999-99-99','aaa@example.test','www.cnetytrans.com',['Прямое Ж/Д','Море','Море + Ж/Д'],''],['A2','Микулин Владимир','+7 999 999-99-99','aaa@example.test','a2-express.com',['Авиа'],''],['RUTENSIL Logistics','Алина','+7 999 999-99-99','aaa@example.test','http://rutensil.com/',['Прямое Ж/Д','Авто','Море','Море + Ж/Д'],'Сборные груза, Европа'],['ВТХ','Станислав','+7 999 999-99-99','aaa@example.test','http://vostoktransholding.ru/',['Море','Море + Ж/Д'],'Сборные груза, США, Европа'],['ВТХ','Алексей','+7 999 999-99-99','aaa@example.test','http://vostoktransholding.ru/',['Море','Море + Ж/Д'],'Сборные груза, США, Европа'],['Chongqing Gudali Supply Chain Management','Logan','+7 999 999-99-99','aaa@example.test','aaa@example.test',['Прямое Ж/Д','Авто'],'Сборные груза'],['Вэй Трейд','Рукосуева Евгения Олеговна','+7 999 999-99-99','aaa@example.test','https://way-trade.ru/',['Прямое Ж/Д','Авто','Море + Ж/Д'],''],['WAY GROUP','Общий','+7 999 999-99-99','aaa@example.test','https://www.wayg.ru/',['Прямое Ж/Д','Авто','Море','Море + Ж/Д'],'Сборные груза, Негабарит'],['ФИТ, Владивосток','Маргарита','+7 999 999-99-99','aaa@example.test','https://www.fesco.ru/ru/',['Прямое Ж/Д','Море','Море + Ж/Д'],'Сборные груза, Ж/Д по России, Негабарит'],['Нью Вэй Лоджистик','Боев Сергей','+7 999 999-99-99','aaa@example.test','https://newwaylogistic.ru/',['Море','Море + Ж/Д'],'Ж/Д по России, Опасный'],['ВЕЛЕС','Венера Рашидова','+7 999 999-99-99','aaa@example.test','www.velesforwarding.ru',['Море'],'Новороссийск, Негабарит, Опасный'],['ГАЛЕАС','Роман','+7 999 999-99-99','aaa@example.test','https://galeasgroup.ru/',['Море'],'Новороссийск'],['Znylogistics','Maya','','aaa@example.test','',['Авто'],'Турция'],['РТТК','Алексей Веслополов (Чита)','+7 999 999-99-99','aaa@example.test','https://www.rttk.net/',['Ж/Д','Авто'],'Негабарит, Россия, Китай'],['Tu-Tell','Вадим','+7 999 999-99-99','aaa@example.test','https://www.tutell.com/',['Авто'],'Сборные груза, Турция, Европа'],['СДЕК','Палащук Владислав Сергеевич','+7 999 999-99-99','aaa@example.test','www.cdek.ru',['Мелкие груза'],'Китай'],['ИП Полчанинов Кирилл Александрович','Кирилл','+7 999 999-99-99','aaa@example.test','',['Автовывоз с СВХ, машина 42-43 куб.м.'],'Россия, Москва, МО'],['ИП Диана Куркина','Евгений','+7 999 999-99-99','aaa@example.test','',['Автовывоз с СВХ, машина до 18 куб.м.'],'Россия, Москва, МО'],['','Алексей','+7 999 999-99-99','','',['Автовывоз с СВХ, более 20 куб.м.'],'Россия, Москва, МО']];
function slug(s){return String(s).toLowerCase().replace(/[^a-zа-я0-9]+/gi,'-').replace(/^-|-$/g,'').slice(0,40)||'agent'}
const agents=raw.map((a,i)=>({id:`${slug(a[0]||'agent')}-${i+1}`,name:a[0]||'Без названия',contact:a[1],phone:a[2],email:a[3],site:a[4],transport:a[5],notes:a[6]}));
app.use(helmet({contentSecurityPolicy:false}));
app.use(express.static(__dirname));
app.get('/',(req,res)=>res.sendFile(__dirname + '/index.html'));app.use(express.json({limit:'50kb'}));app.use(cookieParser());app.use('/api/login',rateLimit({windowMs:15*60*1000,max:10,standardHeaders:true,legacyHeaders:false}));
app.post('/api/login',(req,res)=>{const p=typeof req.body?.password==='string'?req.body.password:'';if(!verifyPassword(p))return res.status(401).json({error:'Неверный пароль'});res.cookie('auth',token(),{httpOnly:true,secure:true,sameSite:'lax',maxAge:8*60*60*1000,path:'/'});return res.json({ok:true})});
app.post('/api/logout',(req,res)=>{res.clearCookie('auth',{httpOnly:true,secure:true,sameSite:'lax',path:'/'});res.json({ok:true})});app.get('/api/me',(req,res)=>{if(!req.cookies.auth)return res.json({authenticated:false});auth(req,res,()=>res.json({authenticated:true}))});app.get('/api/agents',auth,(req,res)=>res.json(agents));app.get('/api/health',(req,res)=>res.json({ok:true}));
let weatherCache={data:null,at:0};
app.get('/api/weather',auth,async(req,res)=>{
  const key=process.env.OPENWEATHER_API_KEY;
  try{
    const nowMoscow=new Date().toLocaleString('en-US',{timeZone:'Europe/Moscow'});
    const moscowDate=new Date(nowMoscow);
    const hour=moscowDate.getHours();
    const isNight=hour>=21||hour<6;
    if(weatherCache.data&&Date.now()-weatherCache.at<5*60*1000){
      const cached={...weatherCache.data,type:isNight ? (weatherCache.data.dayType==='clear' ? 'night' : `night ${weatherCache.data.dayType}`) : weatherCache.data.dayType};
      return res.json(cached);
    }
    if(!key){
      const data={ok:true,city:'Москва и область',temp:null,description:'',type:isNight?'night':'clear',dayType:isNight?'night':'clear'};
      weatherCache={data,at:Date.now()};return res.json(data);
    }
    const u=`https://api.openweathermap.org/data/2.5/weather?lat=55.7558&lon=37.6173&appid=${encodeURIComponent(key)}&units=metric&lang=ru`;
    const r=await fetch(u);
    if(!r.ok)throw new Error('OpenWeather error');
    const d=await r.json();
    const id=d.weather?.[0]?.id||800;
    let dayType='clear';
    if(id>=200&&id<600)dayType='rain';
    else if(id>=600&&id<700)dayType='snow';
    else if(id>=700&&id<800)dayType='clouds';
    else if(id>=800)dayType=id===800?'clear':'clouds';
    const type=isNight ? (dayType==='clear' ? 'night' : `night ${dayType}`) : dayType;
    const data={ok:true,city:'Москва и область',temp:Math.round(d.main.temp),description:d.weather?.[0]?.description||'',type,dayType};
    weatherCache={data,at:Date.now()};return res.json(data);
  }catch{
    const nowMoscow=new Date().toLocaleString('en-US',{timeZone:'Europe/Moscow'});
    const hour=new Date(nowMoscow).getHours();
    const night=hour>=21||hour<6;
    const type=night?'night':'clear';
    return res.json({ok:true,city:'Москва и область',temp:null,description:'',type,dayType:type});
  }
});
app.get('/api/cities',auth,async(req,res)=>{
  const q=String(req.query.q||'').trim();
  const country=String(req.query.country||'').toUpperCase();
  const language=['ru','en','zh'].includes(String(req.query.language||'').toLowerCase())?String(req.query.language).toLowerCase():'ru';
  if(!q)return res.json({results:[]});
  try{
    const u=new URL('https://geocoding-api.open-meteo.com/v1/search');
    u.searchParams.set('name',q);
    u.searchParams.set('count','8');
    u.searchParams.set('language',language);
    u.searchParams.set('format','json');
    if(country)u.searchParams.set('countryCode',country);
    const r=await fetch(u);
    if(!r.ok)return res.json({results:[]});
    const d=await r.json();
    const results=(d.results||[]).map(x=>({name:x.name,admin:[x.admin1,x.admin2].filter(Boolean).join(', '),country:x.country||'',label:[x.name,x.admin1,x.country].filter(Boolean).join(', '),lat:x.latitude,lon:x.longitude}));
    res.json({results});
  }catch{res.json({results:[]})}
});
app.get('/api/route-distance',auth,async(req,res)=>{const {fromLat,fromLon,toLat,toLon}=req.query;const nums=[fromLat,fromLon,toLat,toLon].map(Number);if(nums.some(Number.isNaN))return res.status(400).json({error:'Некорректные координаты'});try{const [a,b,c,d]=nums;const u=`https://router.project-osrm.org/route/v1/driving/${encodeURIComponent(b)},${encodeURIComponent(a)};${encodeURIComponent(d)},${encodeURIComponent(c)}?overview=false`;const r=await fetch(u,{headers:{'User-Agent':'iomastavka/1.0'}});if(!r.ok)return res.json({ok:false});const x=await r.json();const meters=x.routes?.[0]?.distance;if(!meters)return res.json({ok:false});res.json({ok:true,distanceKm:Math.round(meters/100)/10})}catch{res.json({ok:false})}});
app.listen(PORT,()=>console.log(`iomastavka listening on ${PORT}`));
