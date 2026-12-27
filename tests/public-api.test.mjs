import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../api/worker.js";
const db=new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE articles(id TEXT,slug TEXT,status TEXT,category_id TEXT,author_id TEXT,is_breaking INT,is_featured INT,published_at TEXT,updated_at TEXT,cover_media_id TEXT);
CREATE TABLE categories(id TEXT,slug TEXT,name_ar TEXT,name_fr TEXT);
CREATE TABLE article_translations(article_id TEXT,language TEXT,title TEXT,excerpt TEXT,body TEXT,seo_title TEXT,seo_description TEXT);
CREATE TABLE authors(id TEXT,display_name TEXT);
CREATE TABLE media(id TEXT,alt_ar TEXT,alt_fr TEXT);
CREATE TABLE article_photos(article_id TEXT,media_id TEXT,position INTEGER);
CREATE TABLE cover_previews(media_id TEXT,jpeg BLOB);
CREATE TABLE videos(id TEXT,article_id TEXT,provider TEXT,external_url TEXT,external_id TEXT,title TEXT,created_at TEXT,sort_order INT);
CREATE TABLE page_views(page_path TEXT,view_date TEXT,language TEXT,views INT);
INSERT INTO categories VALUES ('cat','national','أخبار وطنية','National');
INSERT INTO authors VALUES ('author','Test author');
INSERT INTO media VALUES ('cover','وصف الصورة','Légende');
`);
for(let i=1;i<=65;i++){
 const status=i===65?"draft":"published";
 db.prepare("INSERT INTO articles VALUES (?,?,?,?,?,?,?,?,?,?)").run("a"+i,"test-"+i,status,"cat","author",0,0,"2026-11-"+String(1+Math.floor((i-1)/3)).padStart(2,"0")+" 12:00:00","2026-12-01 12:00:00","cover");
 db.prepare("INSERT INTO article_translations VALUES (?,?,?,?,?,?,?)").run("a"+i,"ar","اختبار "+i,"ملخص",i===1?"الأخْبَار الإقتصادية":i===65?"سرية مسودة":"نص تجريبي",null,null);
 db.prepare("INSERT INTO article_translations VALUES (?,?,?,?,?,?,?)").run("a"+i,"fr","Essai "+i,"Résumé",i===1?"ÉCONOMIE et société":i===65?"Brouillon secret":"Texte de test",null,null);
}
db.exec("INSERT INTO page_views VALUES('/article/test-1',date('now'),'ar',8); INSERT INTO page_views VALUES('/article/test-2',date('now'),'ar',3); INSERT INTO videos VALUES('v','a1','youtube','https://youtube.com/watch?v=test','test','Test vidéo','2026-11-01',1)");
const env={DB:{prepare(sql){const stmt=db.prepare(sql);return{all:async()=>({results:stmt.all()}),first:async()=>stmt.get(),bind(...values){return{all:async()=>({results:stmt.all(...values)}),first:async()=>stmt.get(...values)}}}}}};
async function query(params=""){const response=await worker.fetch(new Request("https://api.tawfiq-media.net/api/public/articles"+params),env);return [response.status,await response.json()]}
let [status,data]=await query("?limit=12");assert.equal(status,200);assert.equal(data.articles.length,12);assert.equal(data.hasMore,true);assert.ok(!data.articles.some(a=>a.slug==="test-65"));
let first=data.articles.map(a=>a.slug);[,data]=await query("?limit=12&offset=12");assert.ok(data.articles.every(a=>!first.includes(a.slug)));
[,data]=await query("?q="+encodeURIComponent("الاخبار الاقتصادية"));assert.deepEqual(data.articles.map(a=>a.slug),["test-1"]);
[,data]=await query("?language=fr&q=economie");assert.deepEqual(data.articles.map(a=>a.slug),["test-1"]);
[,data]=await query("?q="+encodeURIComponent("سرية"));assert.equal(data.articles.length,0);
[,data]=await query("?q=%25");assert.equal(data.articles.length,0);
[,data]=await query("?sort=popular");assert.deepEqual(data.articles.map(a=>a.slug),["test-1","test-2"]);
[,data]=await query("?category=national&type=video&from=2026-11-01&to=2026-11-01");assert.deepEqual(data.articles.map(a=>a.slug),["test-1"]);
[status,data]=await query("/test-1?language=fr");assert.equal(status,200);assert.equal(data.article.author_name,"Test author");assert.equal(data.article.cover_alt,"Légende");
[status]=await query("/test-65");assert.equal(status,404);
console.log("PASS: pagination, 64 published + draft exclusion, full archive Arabic/French content, literal wildcard, real view ordering, category/date/type, detail metadata and draft 404");
const sitemap=async path=>{const r=await worker.fetch(new Request('https://api.tawfiq-media.net/api/public/sitemap'+path),env);return r.json()};
assert.equal((await sitemap('')).total,64);
assert.equal((await sitemap('?page=1')).articles.length,64);
assert.ok(!(await sitemap('?page=1')).articles.some(a=>a.slug==='test-65'));
console.log('PASS: sitemap excludes drafts and covers the published archive');
