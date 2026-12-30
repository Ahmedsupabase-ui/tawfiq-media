import {createRequire} from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const dist=path.resolve('dist'),out=process.env.PREVIEW_OUTPUT||'.preview';
fs.mkdirSync(out,{recursive:true});
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2'};
const logs=[],errors=[];
async function setup(width,theme,role='super_admin'){
 const c=await browser.newContext({viewport:{width,height:900},colorScheme:theme,reducedMotion:'reduce'});
 await c.addInitScript(({theme})=>{localStorage.setItem('tawfiq-theme',theme);document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='body::before{content:"معاينة محلية • جلسة وبيانات محاكاة";display:block;text-align:center;padding:8px;color:white;background:#2629B8;font:700 13px Arial}';document.head.append(s)})},{theme});
 await c.route('http://localhost:5173/**',async r=>{const u=new URL(r.request().url());let f=path.join(dist,u.pathname);if(!fs.existsSync(f)||!fs.statSync(f).isFile())f=path.join(dist,'index.html');await r.fulfill({contentType:types[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)})});
 await c.route('https://api.tawfiq-media.net/**',async r=>{
   const u=new URL(r.request().url()),p=u.pathname;
   let data={};let status=200;
   if(p==='/api/auth/me')data={user:{id:'test-user',display_name:'حساب اختبار محلي',roles:[role]},mustChangePassword:false};
   else if(p==='/api/admin/quick-post')data={ok:true,slug:'local-only'};
   else if(p==='/api/admin/articles')data={articles:[{id:'a1',slug:'test',title_ar:'خبر اختبار محلي',status:'draft'}],hasMore:false};
   else if(p==='/api/admin/categories')data={categories:[{id:'cat',slug:'national',name_ar:'أخبار وطنية',name_fr:'National'}]};
   else if(p==='/api/admin/editorial/overview')data={counts:{total:128,published:78,drafts:40,review:10}};
   else if(p==='/api/admin/editorial/audit')data={logs:[{action:'article_updated',entity_type:'article',created_at:'2026-12-26T00:00:00Z'}]};
   else if(p==='/api/admin/article')data={article:{id:'a1',slug:'test',category_id:'cat'},translations:[{language:'ar',title:'خبر اختبار محلي',excerpt:'ملخص الاختبار',body:'محتوى اختبار'}]};
   else if(p==='/api/admin/integrations/facebook/status')data={connected:false};
   else if(p==='/api/admin/integrations/facebook/imports')data={imports:[],summary:{imported:0,failed:0,last_success:null}};
   else if(p==='/api/admin/analytics/overview')data={summary:{totalViews:0,todayViews:0,pagesViewed:0},topPages:[],daily:[]};
   else if(p==='/api/admin/media')data={media:[]};
   else if(p==='/api/admin/videos')data={videos:[],articles:[]};
   else if(p==='/api/admin/authors')data={authors:[]};
   else if(p==='/api/admin/team')data={users:[],roles:[]};
   else if(p==='/api/admin/ads')data={ads:[]};
   await r.fulfill({status,contentType:'application/json',body:JSON.stringify(data),headers:{'Access-Control-Allow-Origin':'http://localhost:5173','Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'GET,POST,PATCH,OPTIONS'}});
 });
 const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto('http://localhost:5173/admin');await p.locator('.cms-shell').waitFor();await p.locator('.cms-loading').waitFor({state:'hidden'});await p.evaluate(()=>document.fonts.ready);return {c,p};
}
for(const device of ['iPhone','Android','standalone']){
 const {p,c}=await setup(320,'light','publisher');
 await c.addInitScript(device=>{
   Object.defineProperty(navigator,'userAgent',{value:device});
   if(device==='standalone') Object.defineProperty(navigator,'standalone',{value:true});
 },device);
 await p.reload();
 await p.waitForSelector('.cms-shell');
 const install=p.getByRole('button',{name:'تثبيت كتطبيق'});
 if(device==='standalone')assert.equal(await install.count(),0);
 else {
   await install.click();
   const instructions=p.getByRole('dialog');
   assert.ok((await instructions.innerText()).includes(device==='iPhone'?'Safari':'Chrome'));
   assert.equal(await instructions.evaluate(el=>el.scrollWidth>el.clientWidth),false);
   await p.keyboard.press('Escape');
   if(device==='Android'){
     await p.evaluate(()=>{
       const event=new Event('beforeinstallprompt',{cancelable:true});
       event.prompt=()=>{document.body.dataset.prompt='called'};
       event.userChoice=Promise.resolve({outcome:'accepted'});
       window.dispatchEvent(event);
     });
     await install.click();
     await install.waitFor({state:'hidden'});
     assert.equal(await p.locator('body').getAttribute('data-prompt'),'called');
   }
 }
 await c.close();
}
console.log('PASS install help, simulated Android prompt, iPhone and standalone states');
for(const width of [320,390,768,1440])for(const theme of ['light','dark']){
 const {c,p}=await setup(width,theme);
 for(const name of ['نظرة عامة','المقالات','الأقسام','الفيديوهات','مكتبة الوسائط','الطاقم الصحفي','حسابات الفريق','فيسبوك','الإعلانات','الإحصائيات','سجل العمليات']){
   if(!['نظرة عامة','المقالات','الإعلانات'].includes(name))await p.getByRole('button',{name:'المزيد',exact:true}).click();
   await p.getByRole('navigation',{name:'أقسام الإدارة'}).getByRole('button',{name,exact:true}).click();
   const overflow=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
   logs.push({width,theme,name,overflow});if(overflow)console.log('OVERFLOW',width,theme,name);
 }
 await p.getByRole('button',{name:'نظرة عامة',exact:true}).click();
 if([390,1440].includes(width))await p.screenshot({path:out+'/admin-'+width+'-'+theme+'.png',fullPage:true});
 await c.close();
}
const {p,c}=await setup(390,'dark');
await p.getByRole('button',{name:'المقالات',exact:true}).click();
await p.getByLabel('العنوان بالعربية').fill('عنوان مسودة اختبار');
await p.getByLabel('نص المقال بالعربية').fill('مسودة للاختبار لا ترسل إلى الخادم');
await p.getByRole('button',{name:'معاينة الخبر'}).click();
assert.ok(await p.locator('.cms-preview').innerText().then(t=>t.includes('عنوان مسودة اختبار')));
await p.waitForTimeout(650);assert.ok(await p.evaluate(()=>Boolean(sessionStorage.getItem('tawfiq-cms-draft:test-user'))));
p.on('dialog',d=>d.accept());
await p.reload();await p.getByRole('button',{name:'استعادة',exact:true}).click();
assert.equal(await p.getByLabel('العنوان بالعربية').inputValue(),'عنوان مسودة اختبار');
assert.equal(await p.getByLabel('نص المقال بالعربية').inputValue(),'مسودة للاختبار لا ترسل إلى الخادم');
await p.getByRole('button',{name:'الوضع الفاتح'}).click();assert.equal(await p.locator('html').getAttribute('data-theme'),'light');await c.close();
const media=await setup(390,'light');
await media.p.getByRole('button',{name:'المزيد',exact:true}).click();
await media.p.getByRole('navigation',{name:'أقسام الإدارة'}).getByRole('button',{name:'مكتبة الوسائط',exact:true}).click();
const sample=await media.p.evaluate(()=>{
 const canvas=document.createElement('canvas')
 canvas.width=2000;canvas.height=1200
 const ctx=canvas.getContext('2d')
 ctx.fillStyle='#080d46';ctx.fillRect(0,0,2000,1200)
 return canvas.toDataURL('image/jpeg',.95).split(',')[1]
})
const file={name:'preview.jpg',mimeType:'image/jpeg',buffer:Buffer.from(sample,'base64')}
for(const compress of [true,false]){
 await media.p.locator('.cms-file-picker input').setInputFiles(file)
 const toggle=media.p.getByRole('checkbox',{name:/WebP/})
 assert.equal(await toggle.isChecked(),false)
 if(compress)await toggle.check()
 const upload=media.p.waitForRequest(r=>r.url().endsWith('/api/admin/media')&&r.method()==='POST')
 await media.p.getByRole('button',{name:'رفع الصورة',exact:true}).click()
 const posted=(await upload).postDataBuffer().toString('latin1')
 assert.ok(posted.includes(compress?'preview.webp':'preview.jpg'))
 await media.p.getByText(compress?/تم رفع نسخة/:/تم رفع الصورة/).waitFor()
}
await media.c.close()
console.log('PASS: opt-in WebP and unchanged JPEG submitted to local mock')
const quick=await setup(320,'light');
const quickForm=quick.p.locator('.quick-post');
const body=quickForm.locator('#quick-body');
const publish=quickForm.getByRole('button',{name:'نشر',exact:true});
assert.equal(await publish.isDisabled(),true);
await body.fill('جامعة نواكشوط تفتح باب التسجيل\nمعاينة محلية فقط');
assert.equal(await quickForm.locator('.quick-summary textarea').inputValue(),'جامعة نواكشوط تفتح باب التسجيل');
await quickForm.locator('input[type=file]').first().setInputFiles(file);
await quickForm.locator('img').waitFor();
await quickForm.getByRole('button',{name:'إزالة المرفق'}).click();
assert.equal(await quickForm.locator('img').count(),0);
await quickForm.locator('input[type=file]').first().setInputFiles(file);
await quickForm.locator('img').waitFor();
assert.equal(await quick.p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
const submit=quick.p.waitForRequest(r=>r.url().endsWith('/api/admin/quick-post')&&r.method()==='POST');
await publish.click();
assert.match((await submit).postDataBuffer().toString('latin1'),/preview\.(jpg|webp)/);
await quickForm.getByRole('link',{name:'عرض الخبر'}).waitFor();
assert.equal(await body.inputValue(),'');
assert.equal(await quickForm.locator('img').count(),0);
await quick.c.close();
console.log('PASS: quick post preview, remove, publish and reset');
if(process.env.TM_VIDEO_FIXTURES){
 const {p,c}=await setup(390,'light','publisher');
 const form=p.locator('.quick-post');
 const file=path.join(process.env.TM_VIDEO_FIXTURES,'11.1.mp4');
 await c.addInitScript(()=>{delete window.VideoEncoder;delete window.VideoDecoder});
 await p.reload();await p.locator('.quick-post #quick-body').waitFor();
 await form.locator('#quick-body').fill('اختبار محلي لرفع الفيديو واستعادة المسودة');
 await form.locator('input[type=file]').last().setInputFiles(file);
 await form.getByText(/11.1 MB/).waitFor();
 await p.waitForFunction(()=>document.querySelector('.quick-preview video')?.videoWidth>0);
 await form.getByText('حُفظت المسودة على هذا الجهاز').waitFor();
 await p.reload();
 await form.getByText(/11.1 MB/).waitFor();
 assert.equal(await form.locator('#quick-body').inputValue(),'اختبار محلي لرفع الفيديو واستعادة المسودة');
 await p.waitForFunction(()=>document.querySelector('.quick-preview video')?.videoWidth>0);
 const sequence=[];
 await c.route('https://api.tawfiq-media.net/api/admin/movie-part',async r=>{
   if(r.request().method()==='OPTIONS')return r.fallback();
   const n=Number(r.request().postDataBuffer().toString('latin1').match(/name="part"\r\n\r\n(\d+)/)[1]);
   sequence.push(n);
   if(sequence.length===2)return r.abort('failed');
   await r.fulfill({json:{ok:true,next:n+1},headers:{'Access-Control-Allow-Origin':'http://localhost:5173','Access-Control-Allow-Credentials':'true'}});
 });
 await form.getByRole('button',{name:'نشر',exact:true}).click();
 await form.getByRole('link',{name:'عرض الخبر'}).waitFor({timeout:60000});
 assert.deepEqual(sequence,[1,2,2,3]);
 await c.close();
 console.log('PASS real 11.1 MiB MP4 preview, IndexedDB reload, interrupted upload and automatic part retry');
}
const limited=await setup(390,'light','journalist');
assert.equal(await limited.p.locator('.quick-post').count(),0);
await limited.p.getByRole('button',{name:'المزيد',exact:true}).click();
assert.equal(await limited.p.getByRole('button',{name:'حسابات الفريق'}).count(),0);
assert.equal(await limited.p.getByRole('navigation',{name:'أقسام الإدارة'}).getByRole('button',{name:'فيسبوك',exact:true}).count(),0);
await limited.c.close();
console.log('ADMIN',logs.length,'checks; overflows',logs.filter(x=>x.overflow).length,'page errors',errors);
assert.equal(logs.filter(x=>x.overflow).length,0);assert.deepEqual(errors,[]);
console.log('PASS: role-aware navigation, Arabic preview, session autosave restoration, theme toggle');
await browser.close();
