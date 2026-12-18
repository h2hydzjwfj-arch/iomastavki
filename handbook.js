'use strict';
// Immutable revisions contain changes only. Commercial imports remain in rates.json.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const geo=require('./places'),policy=require('./tariff-policy'),est=require('./estimate');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,20);
const baseSize=geo.catalog.length;
let state={revision:0,changes:{},log:[]}, storage, busy=false, settings=()=>({}), rates=()=>({records:[]});
const version=()=>state.revision;
function stamp(){
 const db=rates();
 return [version(),policy.moscow(),hash([db.records,settings().tariffs]).slice(0,10)].join('/');
}
const pending=new Map();
function install(next){
 state=next;
 for(const p of geo.catalog.splice(baseSize))geo.byId.delete(p.id);
 for(const v of Object.values(state.changes))if(v?.type==='place'){
   geo.catalog.push(v.place);geo.byId.set(v.place.id,v.place);
 }
}
async function init({cloud,dir}){
 fs.mkdirSync(dir,{recursive:true});
 storage={
   async read(name){
     const file=path.join(dir,name);
     const buf=cloud?await cloud.get('state/'+name):fs.existsSync(file)&&fs.readFileSync(file);
     return buf?JSON.parse(buf.toString()):null;
   },
   async write(name,value,immutable=false){
     const bytes=Buffer.from(JSON.stringify(value));
     if(cloud)return cloud.put('state/'+name,bytes,'application/json',!immutable);
     const file=path.join(dir,name);
     if(immutable){fs.writeFileSync(file,bytes,{flag:'wx'});return}
     fs.writeFileSync(file+'.tmp',bytes);fs.renameSync(file+'.tmp',file);
   }
 };
 const journal=await storage.read('change-log.json');
 let rev=journal?.revision||0;
 let latest=rev?await storage.read('knowledge-v'+rev+'.json'):{revision:0,changes:{},log:[]};
 if(!latest||latest.revision!==rev||latest.log.length!==rev)throw Error('Не удалось восстановить справочник');
 // A crash between the immutable write and index update must not lose an edit.
 for(;;){
   const next=await storage.read('knowledge-v'+(rev+1)+'.json');
   if(!next)break;
   if(next.revision!==rev+1||next.log.length!==rev+1)throw Error('Ошибка версии');
   latest=next;rev++;
 }
 install(latest);
 if(rev>(journal?.revision||0))await saveIndex();
}
const saveIndex=()=>storage.write('change-log.json',{revision:version(),log:state.log});
function keyed(records){
 const count=new Map();
 return records.map(r=>{
   const key=hash([r.id,r.company,r.from,r.to,r.mode,r.container,r.kind,r.incoterms,r.basis,r.currency,r.source,r.validFrom,r.validUntil]);
   const n=(count.get(key)||0)+1;count.set(key,n);
   const id='r-'+key+'-'+n, change=state.changes[id];
   const current=change&&(change.patch.status==='archived'||change.base===hash(r))?
     {...r,...(change.base===hash(r)?change.patch:{status:'archived'})}:r;
   return {id,raw:r,current};
 });
}
function apply(records){return Object.keys(state.changes).length?keyed(records).map(x=>x.current):records}
function methodology(admin){
 const t=est.mergeTariffs(settings().tariffs);
 return [
  'Объёмный вес = объём в м³ × коэффициент. Авиа '+t.air.factor+', авто '+t.ltl_auto.factor+', ЖД '+t.lcl_rail.factor+', море '+t.lcl_sea.factor+' кг/м³. Для тарифа по весу сравниваем с фактической массой.',
  'Таможенная стоимость в калькуляторе — стоимость товара, фрахт до границы ЕАЭС и страховка. Не вводите повторно расходы, уже включённые в цену.',
  'Пошлина зависит от кода ТН ВЭД и вида ставки. Для процентной ставки умножаем таможенную стоимость на ставку. Проверяйте специфические и комбинированные ставки отдельно.',
  'База НДС включает таможенную стоимость, пошлину и применимый акциз. Основная ставка с 2026 года — 22%, льготная — 10% для предусмотренных категорий. Проверьте код ТН ВЭД, описание и льготы. Источник — ФНС России, nalog.gov.ru/new2026/. Сбор за оформление учитывается отдельно.',
  'Выкуп. Сверьте договор, валюту, комиссию, инвойс и документы передачи, включая УПД, если он применим. Сравните расходы по EXW, FOB, CIF и DDP. Не дублируйте включённые фрахт, страхование и платежи.',
  ...(admin?Object.values(state.changes).filter(v=>v?.type==='rule').map(v=>v.text):[])
 ];
}
function context(admin){return 'Справочник v'+version()+' · '+policy.moscow()+' МСК\n'+methodology(admin).join('\n')}
function describe(r){return [r.from+' → '+r.to,r.mode,r.company,r.container,r.rate,r.currency,r.basis,policy.status(r)].filter(Boolean).join(' · ')}
function fail(message){throw new Error(message)}
function prepare(body,records){
 const text=String(body.command||'').trim().slice(0,800);
 const undo=body.undo;
 if(undo){
   const prev=state.log.at(-1);
   if(!prev||prev.revision!==undo)fail('Обновите историю. Доступен откат последней версии.');
   return {id:prev.id,before:prev.after,after:prev.before,value:prev.previous,action:'Откат v'+undo};
 }
 const rule=text.match(/^дополни главу (.+?) правилом\s+(.+)$/iu);
 if(rule){
   const value=rule[1]+' — '+rule[2];
   return {id:'rule-'+hash(value),before:'—',after:value,value:{type:'rule',text:value},action:'Добавление правила'};
 }
 const city=text.match(/^добавь (город|порт|район) (.+?) в справочник[, ]*(.*)$/iu);
 if(city){
   const [country='',region='']=city[3].split(',').map(s=>s.trim());
   const cc=({китай:'cn',россия:'ru',индия:'in',корея:'kr'})[country.toLowerCase()];
   if(!cc||!region||region.length>90||city[2].length>90)fail('Укажите страну и регион. Например «Добавь город Название в справочник, Китай, Гуандун».');
   const name=city[2],id=cc+'-'+hash([name,region]);
   if(geo.catalog.some(p=>p.cc===cc&&geo.norm(p.name)===geo.norm(name)&&geo.norm(p.region)===geo.norm(region)))fail('Такой пункт уже существует');
   const place={custom:true,name,en:name,cc,country,region,id,kind:city[1],priority:0,aliases:[],lat:null,lon:null};
   return {id,before:'—',after:[name,country,region].join(' · '),action:'Добавление пункта',value:{type:'place',place}};
 }
 const edit=text.match(/^(?:обнови|измени) ставку (?:по направлению )?(.+?) на ([\d .,]+)\s*([a-zа-я$€₽]*)$/iu);
 const archive=text.match(/^(?:удали|архивируй) (?:устаревшую )?ставку (.+)$/iu);
 if(!edit&&!archive)fail('Укажите ID ставки и сумму или направление отправления и назначения.');
 const q=(edit||archive)[1].trim().toLowerCase(),pair=q.split(/\s*(?:→|—|–| - )\s*/);
 const endpoints=pair.map(name=>{
   const p=geo.catalog.find(p=>geo.norm(p.name)===geo.norm(name)||geo.norm(p.en)===geo.norm(name));
   return [name,p?.name,p?.en].filter(Boolean).map(geo.norm);
 });
 const matches=keyed(records).filter(({id,current:r})=>id===q||pair.length===2&&[r.from,r.to].every((n,i)=>endpoints[i].includes(geo.norm(n))));
 if(matches.length!==1)fail(matches.length?'Уточните ID ставки. '+matches.slice(0,6).map(x=>x.id+' '+describe(x.current)).join('\n'):'Ставка не найдена. Скопируйте ID из справочника.');
 const [{id,current,raw}]=matches;
 const patch={...(state.changes[id]?.base===hash(raw)?state.changes[id].patch:{})};
 if(edit){
   if(!policy.effective_tariff(current))fail('Эта ставка не действует.');
   const unit=edit[3].toUpperCase();
   if(unit&&(({'$':'USD','€':'EUR','₽':'RUB','РУБ':'RUB','ДОЛЛАРОВ':'USD'})[unit]||unit)!==String(current.currency||'').toUpperCase())fail('Валюта не совпадает с записью');
   patch.rate=Number(edit[2].replaceAll(' ','').replace(',','.'));
   if(!(patch.rate>0&&patch.rate<=1e10))fail('Проверьте сумму');
 }else patch.status='archived';
 return {id,before:describe(current),after:describe({...current,...patch}),action:archive?'Архивация':'Изменение ставки',value:{type:'rate',base:hash(raw),patch}};
}
function mount(app,portal,read){
 settings=()=>portal.store.load().settings||{};rates=read;
 app.use('/api/knowledge',portal.admin,(req,res,next)=>{res.set('Cache-Control','private, no-store');next()});
 app.get('/api/knowledge',(req,res)=>{
   const tariffs=keyed(rates().records).map(({id,current:r})=>({id,description:describe(r),status:policy.status(r),from:r.validFrom,until:r.validUntil,source:r.source||r.sourceType||'Источник не указан'}));
   res.json({ok:true,revision:version(),tariffs,defaults:est.mergeTariffs(settings().tariffs),methods:methodology(true),log:state.log.map(({previous,...rest})=>rest).reverse(),places:geo.catalog.slice(baseSize)});
 });
 const owner=req=>hash([req.headers.cookie,req.who.name]);
 app.post('/api/knowledge/preview',(req,res)=>{
   try{
     const records=rates().records,op=prepare(req.body||{},records);
     const token=crypto.randomUUID();
     for(const [k,p] of pending)if(Date.now()>p.expires||p.owner===owner(req))pending.delete(k);
     pending.set(token,{op,owner:owner(req),revision:version(),base:hash(records),day:policy.moscow(),expires:Date.now()+180000});
     const {id,before,after,action}=op;
     res.json({ok:true,token,id,before,after,action,revision:version()});
   }catch(e){res.status(400).json({ok:false,error:e.message})}
 });
 app.post('/api/knowledge/commit',async(req,res)=>{
   const token=req.body?.token,p=pending.get(token);
   if(busy||!p||p.owner!==owner(req)||p.revision!==version()||Date.now()>p.expires||p.day!==policy.moscow()||p.base!==hash(rates().records))
     return res.status(409).json({ok:false,error:'Создайте новый предпросмотр. Данные изменились или подтверждение устарело.'});
   busy=true;pending.delete(token);
   try{
     const {value,...op}=p.op,revision=version()+1;
     const event={...op,revision,previous:state.changes[op.id]||null,actor:req.who.name,at:new Date().toISOString()};
     const next={revision,changes:{...state.changes,[op.id]:value},log:[...state.log,event]};
     await storage.write('knowledge-v'+revision+'.json',next,true);
     install(next);
     let warning='';
     try{await saveIndex()}catch{warning='Версия сохранена. Индекс журнала будет восстановлен при перезапуске.'}
     res.json({ok:true,revision,warning});
   }catch{res.status(503).json({ok:false,error:'Проверьте журнал перед повтором. Версию не удалось подтвердить.'})}
   finally{busy=false}
 });
}
module.exports={apply,mount,init,version,context,stamp};
