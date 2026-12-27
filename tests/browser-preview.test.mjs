import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker from '../api/worker.js';
import {CATEGORIES} from '../src/data/site.js';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out=process.env.PREVIEW_OUTPUT || path.resolve('.preview'),dist=path.resolve('dist');
fs.mkdirSync(out,{recursive:true});
const db=new DatabaseSync(':memory:');
db.exec(`
CREATE TABLE cover_previews(media_id TEXT,jpeg BLOB);
CREATE TABLE articles(id TEXT,slug TEXT,status TEXT,category_id TEXT,author_id TEXT,is_breaking INT,is_featured INT,published_at TEXT,updated_at TEXT,cover_media_id TEXT);
CREATE TABLE categories(id TEXT,slug TEXT,name_ar TEXT,name_fr TEXT);
CREATE TABLE article_translations(article_id TEXT,language TEXT,title TEXT,excerpt TEXT,body TEXT,seo_title TEXT,seo_description TEXT);
CREATE TABLE authors(id TEXT,display_name TEXT);
CREATE TABLE media(id TEXT,alt_ar TEXT,alt_fr TEXT);
CREATE TABLE article_photos(article_id TEXT,media_id TEXT,position INTEGER);
CREATE TABLE videos(id TEXT,article_id TEXT,provider TEXT,external_url TEXT,external_id TEXT,title TEXT,created_at TEXT,sort_order INT);
CREATE TABLE page_views(page_path TEXT,view_date TEXT,language TEXT,views INT);
INSERT INTO authors VALUES ('author','فريق الاختبار');
INSERT INTO media VALUES ('photo-1','صورة أرشيفية لسوق في نواكشوط — Vanbest / CC BY-SA 2.0','Archive, marché de Nouakchott — Vanbest / CC BY-SA 2.0'),('photo-2','شارع في نواكشوط — Bertramz / CC BY-SA 3.0','Une rue à Nouakchott — Bertramz / CC BY-SA 3.0'),('photo-3','صورة أرشيفية لقطاع الصيد في نواكشوط — Francesca Calisti / CC BY-SA 4.0','Archive de la pêche à Nouakchott — Francesca Calisti / CC BY-SA 4.0');
`);
for(const c of CATEGORIES)db.prepare('INSERT INTO categories VALUES (?,?,?,?)').run(c.slug,c.slug,c.ar,c.fr);
const titles=[
 ['جولة مصورة في شوارع وأسواق مدينة نواكشوط','Dans les rues et marchés de Nouakchott'],
 ['صورة من الأرشيف: الحياة اليومية في الحي الخامس','Archives : la vie quotidienne au Cinquième Quartier'],
 ['قطاع الصيد البحري في موريتانيا بعدسة المصورين','La pêche en Mauritanie, en images'],
 ['ملف بصري حول الأنشطة الاقتصادية في المدينة','Dossier visuel sur les activités économiques de la ville'],
 ['قراءة في المشهد الثقافي والتراث المحلي','Culture et patrimoine local'],
 ['لقطات توثيقية من الحياة الاجتماعية','Images de la vie sociale'],
 ['نموذج لتغطية صحفية في قسم التعليم','Exemple de couverture : éducation'],
 ['مادة تجريبية لقسم التقارير والتحقيقات','Exemple de reportage et enquête']
];
for(let i=1;i<=36;i++){
 const c=CATEGORIES[i===1?0:i===2?3:i===3?2:i%10];
 const [ar,fr]=titles[(i-1)%titles.length];
 const photo='photo-'+((i-1)%3+1);
 const date='2026-12-'+String(26-Math.floor((i-1)/2)).padStart(2,'0')+' 10:30:00';
 db.prepare('INSERT INTO articles VALUES (?,?,?,?,?,?,?,?,?,?)').run('a'+i,'demo-'+i,'published',c.slug,'author',0,i===1?1:0,date,date,photo);
 db.prepare('INSERT INTO article_translations VALUES (?,?,?,?,?,?,?)').run('a'+i,'ar',i<=8?ar:'مادة اختبار محلية '+i+' — '+ar,'محتوى اختبار لعرض التسلسل التحريري وتنسيق الصور والعناوين، وليس خبرًا منشورًا.',('هذا نص مخصص لاختبار تنسيق المقالات الطويلة وتباعد الفقرات وسهولة القراءة، وليس مادة صحفية حقيقية. تتيح هذه المعاينة التحقق من عرض النص على الهاتف والحاسوب.\n\n').repeat(9),null,null);
 db.prepare('INSERT INTO article_translations VALUES (?,?,?,?,?,?,?)').run('a'+i,'fr',i<=8?fr:'Article de test '+i+' — '+fr,'Contenu local de démonstration, destiné uniquement à évaluer la hiérarchie éditoriale.',('Ce texte de démonstration sert à tester la lisibilité, la typographie et la mise en page. Il ne constitue pas une actualité publiée.\n\n').repeat(9),null,null);
}
db.exec("INSERT INTO page_views VALUES ('/article/demo-1',date('now'),'ar',42),('/article/demo-3',date('now'),'ar',26),('/article/demo-2',date('now'),'ar',14);");
const env={DB:{prepare(sql){let stmt=db.prepare(sql);return{bind(...values){return{all:async()=>({results:stmt.all(...values)}),first:async()=>stmt.get(...values)}}}}}};
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.txt':'text/plain','.xml':'application/xml','.webmanifest':'application/manifest+json'};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
let errors=[];
async function context({width=1440,height=1000,theme='light',lang='ar',empty=false,pending=false}={}){
 const c=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,colorScheme:theme,reducedMotion:'reduce'});
 await c.addInitScript(({theme,lang,demo})=>{localStorage.setItem('tawfiq-theme',theme);localStorage.setItem('tawfiq-lang',lang);if(demo){addEventListener('DOMContentLoaded',()=>{const style=document.createElement('style');style.textContent='body::before{content:"معاينة محلية • بيانات اختبار فقط / LOCAL DEMO";display:block;position:relative;z-index:100;text-align:center;color:white;background:#2629B8;padding:6px 8px;font:700 12px Arial;direction:rtl}';document.head.append(style);});}}, {theme,lang,demo:!empty});
 await c.route('http://localhost:5173/**',async route=>{
  const url=new URL(route.request().url());
  const file=path.join(dist,url.pathname);
  const target=fs.existsSync(file)&&fs.statSync(file).isFile()?file:path.join(dist,'index.html');
  await route.fulfill({status:200,contentType:types[path.extname(target)]||'application/octet-stream',body:fs.readFileSync(target)});
 });
 await c.route('https://api.tawfiq-media.net/**',async route=>{
  const url=new URL(route.request().url());let body={};let status=200;
  if(url.pathname.startsWith('/api/media/')){
    let f=path.join(process.env.PREVIEW_FIXTURES||'.preview',url.pathname.split('/').pop()+'.jpg');
    if(fs.existsSync(f))return route.fulfill({status:200,contentType:'image/jpeg',body:fs.readFileSync(f),headers:{'access-control-allow-origin':'http://localhost:5173'}});return route.fulfill({status:200,contentType:'image/webp',body:fs.readFileSync(path.join(dist,'tawfiq-logo.webp'))});
  }
  if(url.pathname==='/api/public/analytics/view')body={ok:true};
  else if(url.pathname==='/api/public/ads')body={ads:[]};
  else if(url.pathname==='/api/public/team')body={members:[]};
  else if(url.pathname.startsWith('/api/public/articles')){
    if(empty)body={articles:[],hasMore:false};
    else {const result=await worker.fetch(new Request(url.toString()),env);status=result.status;body=await result.json();}
  }else if(url.pathname==='/api/public/videos')body={videos:[]};
  else if(url.pathname==='/api/auth/me'){status=401;body={error:'unauthorized'}}
  else if(url.pathname==='/api/admin/status')body={passwordSetupRequired:pending};
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body),headers:{'access-control-allow-origin':'http://localhost:5173','access-control-allow-credentials':'true','access-control-allow-headers':'Content-Type','access-control-allow-methods':'GET,POST,OPTIONS'}});
 });
 const p=await c.newPage();
 p.on('pageerror',e=>errors.push(e.message));
 return {c,p};
}
async function ready(p,url='/'){await p.goto('http://localhost:5173'+url);await p.locator('#root').waitFor();await p.waitForFunction(()=>document.querySelector('.app-shell')||document.querySelector('.admin-page'));await p.waitForFunction(()=>!document.querySelector('.feed-status'));await p.evaluate(()=>document.fonts.ready);await p.evaluate(()=>Promise.race([Promise.all([...document.images].filter(img=>img.getBoundingClientRect().top<innerHeight+100).map(img=>img.decode().catch(()=>{}))),new Promise(resolve=>setTimeout(resolve,800))]));}
const {c,p}=await context({width:390,height:844});
await ready(p,'/news');assert.equal(await p.locator('.article-card').count(),12);
await p.locator('.article-load-more-button').click();await p.waitForFunction(()=>document.querySelectorAll('.article-card').length===24);
const card=p.locator('.article-card').nth(20);await card.scrollIntoViewIfNeeded();
let y=await p.evaluate(()=>scrollY);const href=await card.getAttribute('href');await card.click();await p.waitForSelector('.article-detail h1');

await p.goBack();await p.waitForFunction(()=>document.querySelectorAll('.article-card').length===24);
await p.waitForTimeout(250);
const restored=await p.evaluate(()=>scrollY);
assert.ok(Math.abs(restored-y)<5,`scroll mismatch ${y} -> ${restored}`);console.log('PASS: back 24 cards, article 21, scroll',y,restored,href);
await p.goForward();await p.waitForSelector('.article-detail h1');
await p.getByRole('button',{name:'حفظ',exact:true}).click();assert.ok(await p.getByRole('button',{name:'محفوظ',exact:true}).getAttribute('aria-pressed')==='true');
assert.equal(await p.getByRole('button',{name:/تكبير الخط|تصغير الخط/}).count(),0);
assert.ok(await p.locator('.article-body').evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=17));
await p.goto('http://localhost:5173/saved');await p.waitForSelector('.article-card');assert.equal(await p.locator('.article-card').count(),1);console.log('PASS: save and saved list, font size');
await p.goto('http://localhost:5173/search?q='+encodeURIComponent('اقتصادية'));await p.waitForFunction(()=>!document.querySelector('.feed-status'));assert.ok(await p.locator('.article-card').count()>0);

await p.locator('.search-query input').fill('غير موجود إطلاقا');await p.waitForURL(/q=/);await p.waitForFunction(()=>document.body.innerText.includes('لا توجد نتائج مطابقة'));console.log('PASS: search debounce and no results');
await p.goto('http://localhost:5173/not-a-real-page');await p.waitForSelector('.page-intro');assert.ok((await p.locator('.page-intro').innerText()).includes('غير موجودة'));console.log('PASS: 404');
await c.close();
for(const lang of ['ar','fr']){
 const {c,p}=await context({width:375,height:812,lang,theme:lang==='ar'?'light':'dark'})
 await ready(p)
 const lead=p.locator('.article-card--lead')
 const before=await lead.boundingBox()
 await p.locator('.mobile-menu-button').click()
 const sheet=await p.locator('.sheet').boundingBox()
 assert.ok(Math.abs(sheet.width-375*.85)<1)
 assert.ok(Math.abs(sheet.x-(lang==='ar'?375*.15:0))<1)
 assert.equal((await lead.boundingBox()).y,before.y)
 assert.equal(await p.evaluate(()=>getComputedStyle(document.body).overflow),'hidden')
 await p.keyboard.press('Escape')
 await p.locator('.sheet').waitFor({state:'hidden'})
 await p.locator('.search-button').click()
 const query=p.locator('.quick-search input')
 await query.fill(lang==='ar'?'نواكشوط':'Nouakchott')
 await p.locator('.quick-search .article-card').first().waitFor()
 await p.locator('.clear').click()
 assert.equal(await query.inputValue(),'')
 await p.keyboard.press('Escape')
 await p.locator('.more-trigger').click()
 await p.locator('.more-links a[href="/category/sports"]').click()
 await p.waitForURL('**/category/sports')
 await p.locator('.more-links').waitFor({state:'hidden'})
 await p.locator('.footer-folds button').first().click()
 await p.locator('.footer-folds a').first().waitFor()
 await c.close()
}
{
 const {c,p}=await context({width:360,empty:true})
 await ready(p)
 await p.locator('.empty-state').waitFor()
 assert.equal(await p.locator('.breaking-ticker,.article-card,.popular-list').count(),0)
 await p.route('**/api/public/articles?**',route=>route.fulfill({status:503,json:{},headers:{'Access-Control-Allow-Origin':'*'}}),{times:1})
 await p.reload()
 await p.locator('.retry-button').click()
 await p.locator('.empty-state a').waitFor()
 await c.close()
}
console.log('PASS: mobile menu, focus dismissal, quick search, categories, footer, empty feed and retry')
let layouts=[];
for(const width of [320,360,375,390,412,430,768,1024,1366,1440,1920])for(const theme of ['light','dark'])for(const lang of ['ar','fr']){
 const {c,p}=await context({width,height:844,theme,lang});
 await ready(p);
 const result=await p.evaluate(()=>({width:innerWidth,doc:document.documentElement.scrollWidth,logo:!!document.querySelector('.brand-image'),lang:document.documentElement.lang,theme:document.documentElement.dataset.theme,nav:document.querySelector('.category-nav-inner').scrollWidth}));
 layouts.push({width,theme,lang,overflow:result.doc>width,doc:result.doc});if(layouts.length%4===0)console.log('WIDTH',width,'tested');
 if(result.doc>width)console.log('FAIL OVERFLOW',width,theme,lang,result.doc);
 await c.close();
}
const routeChecks=[];
for(const width of (process.env.FULL_LAYOUT ? [320,360,375,390,412,430,768,1024,1440] : [320,1440]))for(const theme of ['light','dark'])for(const lang of ['ar','fr']){
 const {c,p}=await context({width,height:844,theme,lang,empty:false});
 for(const route of ['/news','/category/national','/article/demo-1','/search?q=archive','/videos','/reports','/programs','/team','/contact','/about','/saved','/not-found']){
  await ready(p,route);
  const overflow=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  routeChecks.push({route,width,theme,lang,overflow});if(routeChecks.length%12===0)console.log('ROUTES',width,theme,lang,'tested');
  if(overflow)console.log('FAIL ROUTE OVERFLOW',route,width,theme,lang);
 }
 await c.close();
}
const {c:adminContext,p:admin}=await context({width:390,height:844,empty:true});
await ready(admin,'/admin');await admin.waitForSelector('.admin-auth-card');await admin.screenshot({path:out+'/admin-login-mobile.png'});console.log('PASS: admin login loads separately');await adminContext.close();
for(const theme of ['light','dark']){
 const {c,p}=await context({width:320,height:780,theme,empty:true,pending:true})
 await ready(p,'/admin')
 await p.locator('#admin-email').waitFor()
 await p.getByRole('button',{name:'تفعيل حساب المدير'}).click()
 await p.locator('#setup-secret').waitFor()
 assert.equal(await p.locator('#setup-secret').getAttribute('type'),'password')
 assert.equal(await p.locator('.admin-form-wrap input').count(),2)
 assert.equal(await p.locator('#new-password').getAttribute('minlength'),'10')
 await p.getByRole('button',{name:'إظهار كلمة المرور الجديدة'}).click()
 assert.equal(await p.locator('#new-password').getAttribute('type'),'text')
 await p.getByRole('button',{name:'إخفاء كلمة المرور الجديدة'}).click()
 assert.equal(await p.locator('#new-password').getAttribute('type'),'password')
 await p.locator('.admin-recovery-help summary').click()
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
 await p.locator('#setup-secret').fill('local-preview-only')
 await p.getByRole('button',{name:'العودة لتسجيل الدخول'}).click()
 await p.locator('#admin-password').waitFor()
 await p.getByRole('button',{name:'تفعيل حساب المدير'}).click()
 assert.equal(await p.locator('#setup-secret').inputValue(),'')
 await p.reload()
 await p.locator('#setup-secret').waitFor()
 await c.close()
}
console.log('PASS: pending activation leaves login available, masks and clears the code, and supports a direct link')
fs.writeFileSync(out+'/layout-results.json' ,JSON.stringify({layouts,routeChecks,errors},null,2));
console.log('LAYOUT',layouts.length,'overflow',layouts.filter(x=>x.overflow).length,'ROUTES',routeChecks.length,'overflow',routeChecks.filter(x=>x.overflow).length,'pageerrors',errors);assert.equal(layouts.filter(x=>x.overflow).length,0);assert.equal(routeChecks.filter(x=>x.overflow).length,0);assert.deepEqual(errors,[]);
await browser.close();
