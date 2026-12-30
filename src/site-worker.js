import { CATEGORIES } from "./data/site.js";
const ORIGIN = "https://tawfiq-media.net";
const API = "https://api.tawfiq-media.net";
const staticPages = {home:"الرئيسية",news:"الأخبار",reports:"التقارير",programs:"البرامج",videos:"الفيديوهات",team:"طاقم العمل",about:"من نحن",contact:"اتصل بنا"};
const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const clean = value => String(value || "").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim();
const iso = value => {
  if(!value)return "";
  const raw=String(value).replace(" ","T");
  const date=new Date(raw+(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(raw)?"":"Z"));
  return Number.isNaN(date.getTime())?"":date.toISOString();
};
const xmlResponse = xml => new Response('<?xml version="1.0" encoding="UTF-8"?>'+xml,{headers:{"Content-Type":"application/xml; charset=utf-8","Cache-Control":"public, max-age=300"}});
const unavailable=()=>new Response("Service temporarily unavailable",{status:503,headers:{"Cache-Control":"no-store","Retry-After":"60"}});
async function fetchAPI(path){return fetch(API+path,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(5000)})}
async function sitemap(path){
  const urls=[...Object.keys(staticPages).map(p=>p==="home"?"/":"/"+p),...CATEGORIES.map(c=>"/category/"+encodeURIComponent(c.slug))];
  const entry=(p,last)=>"<url><loc>"+esc(ORIGIN+p)+"</loc>"+(last?"<lastmod>"+esc(last)+"</lastmod>":"")+"</url>";
  const urlset=entries=>xmlResponse('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+entries.join("")+"</urlset>");
  if(path==="/news-sitemap.xml"){
    const result=await fetchAPI("/api/public/news-map");
    if(!result.ok)return unavailable();
    const {articles}=await result.json();
    const nodes=articles.filter(a=>iso(a.published_at)).map(a=>"<url><loc>"+ORIGIN+"/article/"+esc(encodeURIComponent(a.slug))+"</loc><news:news><news:publication><news:name>التوفيق ميديا</news:name><news:language>ar</news:language></news:publication><news:publication_date>"+iso(a.published_at)+"</news:publication_date><news:title>"+esc(clean(a.title).replace(/^#/,""))+"</news:title></news:news></url>");
    return xmlResponse('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">'+nodes.join("")+"</urlset>");
  }
  if(path==="/sitemap-pages.xml")return urlset(urls.map(p=>entry(p)));
  if(path==="/sitemap.xml"){
    const response=await fetchAPI("/api/public/sitemap"); if(!response.ok)return unavailable();
    const {total,pageSize}=await response.json();
    if(!Number.isSafeInteger(total)||total<0||pageSize!==1000)return unavailable();
    if(!total)return urlset(urls.map(p=>entry(p)));
    const paths=["/sitemap-pages.xml",...Array.from({length:Math.ceil(total/pageSize)},(_,i)=>"/sitemap-articles-"+(i+1)+".xml")];
    return xmlResponse('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+paths.map(p=>"<sitemap><loc>"+esc(ORIGIN+p)+"</loc></sitemap>").join("")+"</sitemapindex>");
  }
  const match=path.match(/^\/sitemap-articles-(\d+)\.xml$/);
  if(!match)return new Response("Not found",{status:404});
  const response=await fetchAPI("/api/public/sitemap?page="+match[1]);
  if(!response.ok)return unavailable();
  const {articles}=await response.json();
  if(!Array.isArray(articles))return unavailable();
  if(!articles.length)return new Response("Not found",{status:404});
  return urlset(articles.map(a=>entry("/article/"+encodeURIComponent(a.slug),iso(a.updated_at||a.published_at))));
}
export function articleMetadata(article,path){
  const title=clean(article.seo_title||article.title);
  const description=clean(article.seo_description||article.excerpt||article.body).slice(0,230);
  const canonical=ORIGIN+path;
  const image=article.cover_image_url?.startsWith(API+"/api/media/")?article.cover_image_url:ORIGIN+"/tawfiq-logo.webp";
  const schema={"@context":"https://schema.org","@type":"NewsArticle",headline:clean(article.title),description,mainEntityOfPage:canonical,inLanguage:article.content_language||"ar",publisher:{"@type":"Organization",name:"Tawfiq Media",logo:{"@type":"ImageObject",url:ORIGIN+"/tawfiq-logo.webp"}}};
  if(iso(article.published_at))schema.datePublished=iso(article.published_at);
  if(iso(article.updated_at))schema.dateModified=iso(article.updated_at);
  schema.author=article.author_name?{"@type":"Person",name:article.author_name}:{"@type":"Organization",name:"التوفيق ميديا",url:ORIGIN};
  if(article.category_ar)schema.articleSection=clean(article.category_ar);
  schema.url=canonical;
  if(article.cover_image_url?.startsWith(API+"/api/media/"))schema.image=[image];
  return {title:title+" | التوفيق ميديا",description,canonical,image,type:"article",schema};
}
export function rewriteMetadata(html,meta){
  const values={"description":meta.description,"og:title":meta.title,"og:description":meta.description,"og:image":meta.image,"og:type":meta.type||"website","twitter:title":meta.title,"twitter:description":meta.description};
  html=html.replace(/<title>[^]*?<\/title>/i,()=>"<title>"+esc(meta.title)+"</title>")
    .replace(/<meta\s+(name|property)="([^"]+)"\s+content="[^"]*"\s*\/?\s*>/gi,(tag,k,name)=>name in values?'<meta '+k+'="'+name+'" content="'+esc(values[name])+'"/>':name==="robots"&&meta.noindex?'<meta name="robots" content="noindex, follow"/>':tag)
    .replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?\s*>/i,()=>'<link rel="canonical" href="'+esc(meta.canonical)+'"/>');
  const json=meta.schema?'<script id="server-news-schema" type="application/ld+json">'+JSON.stringify(meta.schema).replace(/</g,"\\u003c")+'</script>':"";
  const extra='<meta name="twitter:image" content="'+esc(meta.image)+'"/><meta property="og:image:alt" content="'+esc(meta.title)+'"/>'+(meta.schema?.datePublished?'<meta property="article:published_time" content="'+esc(meta.schema.datePublished)+'"/>':"");
  return html.replace("</head>",()=>extra+'<meta property="og:url" content="'+esc(meta.canonical)+'"/>'+json+"</head>");
}
export default {
  async fetch(request,env){
    if(!["GET","HEAD"].includes(request.method))return new Response("Method not allowed",{status:405,headers:{Allow:"GET, HEAD"}});
    if(!env.ASSETS)return unavailable();
    const url=new URL(request.url),path=url.pathname.replace(/\/+$/,"")||"/";
    try{
      if(path==="/news-sitemap.xml"||/^\/sitemap(?:-pages|-articles-\d+)?\.xml$/.test(path))return await sitemap(path);
      if(/\.(?:js|css|webp|png|jpe?g|svg|ico|woff2?|txt|webmanifest|map)$/i.test(path))return env.ASSETS.fetch(request);
      let label=staticPages[path.slice(1)||"home"],status=200,meta;
      const canonical=ORIGIN+(path==="/home"?"/":path);
      if(path.startsWith("/article/")){
        const slug=decodeURIComponent(path.slice(9));
        const response=await fetchAPI("/api/public/articles/"+encodeURIComponent(slug)+"?language=ar");
        if(response.status===404){status=404;label="الخبر غير موجود";}
        else if(!response.ok){status=503;label="تعذر تحميل الخبر";}
        else {const {article}=await response.json();if(!article)return unavailable();meta=articleMetadata(article,canonical.slice(ORIGIN.length));}
      }else if(path.startsWith("/category/")){
        label=CATEGORIES.find(c=>c.slug===decodeURIComponent(path.slice(10)))?.ar;
        if(!label){status=404;label="القسم غير موجود";}
      }else if(["/admin","/saved","/search"].includes(path)) label=({"/admin":"لوحة الإدارة","/saved":"المحفوظات","/search":"البحث"})[path];
      else if(!label){status=404;label="الصفحة غير موجودة";}
      meta ||= {title:label+" | التوفيق ميديا",description:"التوفيق ميديا — أخبار موريتانيا والعالم، تقارير وتحقيقات وبرامج بالعربية والفرنسية.",canonical,image:ORIGIN+"/tawfiq-logo.webp",noindex:status!==200||["/admin","/saved","/search"].includes(path)};
      const shell=await env.ASSETS.fetch(new Request(new URL("/",url),{method:"GET"}));
      if(!shell.ok)return unavailable();
      const headers=new Headers(shell.headers);
      headers.delete("Content-Length");headers.delete("ETag");headers.delete("Content-Encoding");
      headers.set("Cache-Control",path==="/admin"||status!==200?"no-store":"public, max-age=60");
      if (request.method === "HEAD") return new Response(null,{status,headers});
      let html = rewriteMetadata(await shell.text(),meta);
      if (path === "/admin") {
        html = html.replace('href="/site.webmanifest"', 'href="/admin.webmanifest"')
          .replace(/<link rel="apple-touch-icon"[^>]*>/, '<link rel="apple-touch-icon" href="/admin-192.png"><meta name="apple-mobile-web-app-title" content="التحرير"><meta name="apple-mobile-web-app-capable" content="yes">');
      }
      return new Response(html,{status,headers});
    }catch{return unavailable()}
  }
};
