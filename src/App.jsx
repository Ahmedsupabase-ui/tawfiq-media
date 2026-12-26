import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, ArrowUpLeft, BookOpen, Clapperboard, Copy,
  Facebook, FileText, Flag, Globe2, GraduationCap, Landmark, Menu, MessageCircle,
  Newspaper, Palette, Phone, Play, Radio, Search, TrendingUp, Trophy, Users,
  UserRound, X, Clock, AlertCircle, Sun, Moon, Bookmark, Share2, ChevronLeft, ChevronRight, Minus, Plus
} from "lucide-react";
import { BRAND, CATEGORIES, COPY, NAVIGATION } from "./data/site.js";
const AdminPage = lazy(() => import("./AdminPage.jsx"));

const API_BASE = "https://api.tawfiq-media.net";

async function getApi(path) {
  const response = await fetch(API_BASE + path, { headers: { Accept: "application/json" } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(payload.error || "request_failed"); error.status = response.status; throw error; }
  return payload;
}

function PageLink({ page, onNavigate, children, ...props }) {
  return <a href={pathForPage(page)} {...props} onClick={event => {
    if (!onNavigate || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); onNavigate(page);
  }}>{children}</a>;
}

function BrandMark({ compact = false, inverse = false }) {
  const light = compact || inverse;
  return (
    <div className={"brand-lockup" + (compact ? " brand-lockup--compact" : "") + (light ? " brand-lockup--light" : "")}>
      <span className="brand-image" role="img" aria-label="التوفيق ميديا | TAWFIQ MEDIA" />
    </div>
  );
}

function formatDate(value, lang) {
  if (!value) return "";
  const raw = String(value).replace(" ", "T");
  const date = new Date(raw + (/Z$|[+-]\d{2}:?\d{2}$/.test(raw) ? "" : "Z"));
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-MR" : "fr-FR", {
    year: "numeric", month: "long", day: "numeric"
  }).format(date);
}

function EmptyState({ lang, title, description, icon: Icon = Newspaper, onRetry }) {
  return (
    <div className="empty-state">
      <div className="empty-state-icon"><Icon size={25} strokeWidth={1.6} /></div>
      <h2>{title || (lang === "ar" ? "لا توجد منشورات حالياً" : "Aucune publication pour le moment")}</h2>
      <p>{description || (lang === "ar" ? "سيظهر المحتوى هنا فور نشر مواد جديدة." : "Les contenus apparaîtront ici dès leur publication.")}</p>
      {onRetry && <button className="button-quiet retry-button" onClick={onRetry}>{lang === "ar" ? "إعادة المحاولة" : "Réessayer"}</button>}
    </div>
  );
}

function useArticles(lang, category, limit = 30) {
  const [articles, setArticles] = useState([]);
  const [status, setStatus] = useState("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setStatus("loading");
    const params = new URLSearchParams({ language: lang, limit: String(limit) });
    if (category) params.set("category", category);
    getApi("/api/public/articles?" + params.toString())
      .then((data) => {
        if (!active) return;
        setArticles(Array.isArray(data.articles) ? data.articles : []);
        setStatus("ready");
      })
      .catch(() => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, [lang, category, limit, attempt]);
  return { articles, status, retry: () => setAttempt(n => n + 1) };
}

function ArticleCard({ article, lang, onOpen, compact = false, lead = false }) {
  const category = lang === "fr" ? article.category_fr : article.category_ar;
  return (
    <PageLink page={"article:" + article.slug} onNavigate={() => onOpen(article.slug)}
      className={"article-card" + (compact ? " article-card--compact" : "") + (lead ? " article-card--lead" : "")}>
      {article.cover_image_url ? (
        <img className="article-card-image" src={article.cover_image_url} alt="" loading={lead ? "eager" : "lazy"}
          fetchPriority={lead ? "high" : "auto"} decoding="async" width="640" height="400" />
      ) : (
        <span className="article-card-placeholder" aria-hidden="true"><Newspaper size={28} /></span>
      )}
      <span className="article-card-content" lang={article.content_language || lang} dir={(article.content_language || lang) === "ar" ? "rtl" : "ltr"}>
        <span className="article-card-meta">
          {category && <span className="article-category">{category}</span>}
          {article.is_breaking ? <span className="breaking-label">{lang === "ar" ? "عاجل" : "Urgent"}</span> : null}
          <span className="article-date">{formatDate(article.published_at, lang)}</span>
        </span>
        <strong>{article.title}</strong>
        {!compact && article.excerpt && <span className="article-excerpt">{article.excerpt}</span>}
      </span>
    </PageLink>
  );
}

function BreakingTicker({ articles, lang, onOpen }) {
  const DirectionArrow = lang === "ar" ? ArrowLeft : ArrowRight;
  if (!articles.length) return null;
  return (
    <section className="breaking-ticker container" aria-label={lang === "ar" ? "الأخبار العاجلة" : "Actualités urgentes"}>
      <span className="breaking-ticker-label"><span className="breaking-ticker-dot" />{lang === "ar" ? "عاجل" : "URGENT"}</span>
      <div className="breaking-ticker-items">
        {articles.slice(0, 3).map((article) => (
          <PageLink key={article.id} page={"article:" + article.slug} onNavigate={onOpen}>
            <span>{article.title}</span><DirectionArrow size={14} />
          </PageLink>
        ))}
      </div>
    </section>
  );
}

const CATEGORY_ICONS = {
  national: Flag,
  politics: Landmark,
  economy: TrendingUp,
  society: Users,
  education: GraduationCap,
  culture: Palette,
  sports: Trophy,
  investigations: FileText,
  international: Globe2,
  programs: Clapperboard,
};

function CategoryCard({ category, lang, onSelect }) {
  const Arrow = lang === "ar" ? ArrowLeft : ArrowRight;
  return <PageLink page={"category:" + category.slug} onNavigate={onSelect} className="editorial-category">
    <strong>{category[lang]}</strong><Arrow size={16} aria-hidden="true"/>
  </PageLink>;
}

function AdSlot({lang,placement}){
 const [ads,setAds]=useState([]);
 useEffect(()=>{let active=true;getApi("/api/public/ads?placement="+encodeURIComponent(placement)).then(d=>{if(active)setAds(Array.isArray(d.ads)?d.ads:[]);}).catch(()=>{if(active)setAds([]);});return()=>{active=false;};},[placement]);
 if(!ads.length)return null;
 return <section className={"ad-slot ad-slot--"+placement} aria-label={lang==="ar"?"إعلانات ورعاية":"Publicités et partenariats"}>{ads.map(a=><a className="ad-card" key={a.id} href={API_BASE+a.click_url} target="_blank" rel="sponsored noopener noreferrer"><img src={API_BASE+a.image_url} alt={lang==="fr"?(a.alt_fr||a.name):(a.alt_ar||a.name)} loading="lazy"/><span><small>{lang==="ar"?"إعلان":"PUBLICITÉ"}</small><strong>{a.name}</strong></span></a>)}</section>;
}
function setMetaContent(selector,content,attribute,key){if(!content)return;let el=document.head.querySelector(selector);if(!el){el=document.createElement("meta");el.setAttribute(attribute,key);document.head.appendChild(el);}el.setAttribute("content",content);}
function setCanonicalUrl(value){let link=document.head.querySelector('link[rel="canonical"]');if(!link){link=document.createElement("link");link.rel="canonical";document.head.appendChild(link);}link.href=value;}

const collectionCache = new Map();
function cacheCollection(key, value) {
  collectionCache.delete(key);
  collectionCache.set(key, value);
  if (collectionCache.size > 20) collectionCache.delete(collectionCache.keys().next().value);
}
function ArticleCollection({ lang, category, onOpen, icon: Icon = Newspaper }) {
  const PAGE_SIZE = 12;
  const requestKey = lang + "|" + (category || "");
  const cached = collectionCache.get(requestKey);
  const [articles, setArticles] = useState(() => cached?.articles || []);
  const [status, setStatus] = useState(() => cached ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);
  const [hasMore, setHasMore] = useState(() => cached?.hasMore || false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const requestKeyRef = useRef(requestKey);
  requestKeyRef.current = requestKey;

  useEffect(() => {
    let active = true;
    const key = requestKey;
    const saved = collectionCache.get(key);
    if (saved && attempt === 0) {
      setArticles(saved.articles); setHasMore(saved.hasMore); setStatus("ready");
      return;
    }
    setArticles([]);
    setStatus("loading");
    setHasMore(false);
    setLoadingMore(false);
    setLoadMoreError(false);
    const params = new URLSearchParams({ language: lang, limit: String(PAGE_SIZE), offset: "0" });
    if (category) params.set("category", category);
    getApi("/api/public/articles?" + params.toString())
      .then((data) => {
        if (!active || requestKeyRef.current !== key) return;
        const next = Array.isArray(data.articles) ? data.articles : [];
        const more = data.hasMore === true || (data.hasMore === undefined && next.length === PAGE_SIZE);
        cacheCollection(key, { articles: next, hasMore: more });
        setArticles(next); setHasMore(more); setStatus("ready");
      })
      .catch(() => { if (active && requestKeyRef.current === key) setStatus("error"); });
    return () => { active = false; };
  }, [lang, category, attempt]);

  async function loadMore() {
    if (loadingMore || !hasMore) return;
    const key = requestKey;
    const offset = articles.length;
    setLoadingMore(true);
    setLoadMoreError(false);
    const params = new URLSearchParams({ language: lang, limit: String(PAGE_SIZE), offset: String(offset) });
    if (category) params.set("category", category);
    try {
      const data = await getApi("/api/public/articles?" + params.toString());
      if (requestKeyRef.current !== key) return;
      const next = Array.isArray(data.articles) ? data.articles : [];
      const combined = [...new Map(articles.concat(next).map(item => [item.id, item])).values()];
      const more = data.hasMore === true || (data.hasMore === undefined && next.length === PAGE_SIZE);
      cacheCollection(key, { articles: combined, hasMore: more });
      setArticles(combined); setHasMore(more);
    } catch {
      if (requestKeyRef.current === key) setLoadMoreError(true);
    } finally {
      if (requestKeyRef.current === key) setLoadingMore(false);
    }
  }

  if (status === "loading") return <div className="feed-status" role="status">{lang === "ar" ? "جارٍ تحميل المواد الصحفية…" : "Chargement des publications…"}</div>;
  if (status === "error") return <EmptyState lang={lang} title={lang === "ar" ? "تعذر تحميل المحتوى" : "Impossible de charger le contenu"} description={lang === "ar" ? "تحقق من الاتصال ثم أعد المحاولة." : "Vérifiez votre connexion puis réessayez."} icon={AlertCircle} onRetry={() => setAttempt(n => n + 1)} />;
  if (!articles.length) return <EmptyState lang={lang} icon={Icon} />;

  return (
    <section className="article-collection" aria-label={lang === "ar" ? "قائمة الأخبار" : "Liste des actualités"}>
      <div className="article-grid">
        {articles.map((article) => <ArticleCard key={article.id} article={article} lang={lang} onOpen={onOpen} />)}
      </div>
      {hasMore && (
        <div className="article-load-more">
          <button className="button-quiet article-load-more-button" type="button" onClick={loadMore} disabled={loadingMore}>
            {loadingMore
              ? (lang === "ar" ? "جارٍ تحميل المزيد…" : "Chargement…")
              : (lang === "ar" ? "تحميل المزيد من الأخبار" : "Charger plus d’actualités")}
            {!loadingMore && <ArrowLeft size={16} />}
          </button>
          {loadMoreError && <p role="alert">{lang === "ar" ? "تعذر تحميل المزيد. حاول مرة أخرى." : "Impossible de charger la suite. Réessayez."}</p>}
        </div>
      )}
    </section>
  );
}

function videoEmbed(video) {
  if (video.is_local && video.video_url) return { type: "local", src: video.video_url };
  const id = encodeURIComponent(video.external_id || "");
  if (video.provider === "youtube" && id) return { type: "iframe", src: "https://www.youtube-nocookie.com/embed/" + id };
  if (video.provider === "vimeo" && id) return { type: "iframe", src: "https://player.vimeo.com/video/" + id };
  if (video.provider === "facebook" && video.external_url) {
    return { type: "iframe", src: "https://www.facebook.com/plugins/video.php?href=" + encodeURIComponent(video.external_url) + "&show_text=false" };
  }
  return null;
}

function VideoFrame({video,lang}){
  const [started,setStarted]=useState(false);
  const embed=videoEmbed(video);
  const title=video.title||video.article_title||"Tawfiq Media";
  return <div className="video-frame">
    {embed?.type==="local"?<video src={embed.src} controls preload="none" poster={video.cover_image_url||undefined}/>:
      embed?.type==="iframe"?(started?<iframe src={embed.src} title={title} allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>:<button type="button" aria-label={(lang==="ar"?"تشغيل ":"Lire ")+title} onClick={()=>setStarted(true)}>{video.cover_image_url&&<img src={video.cover_image_url} alt="" loading="lazy"/>}<Play size={28}/></button>):
      <a href={video.external_url} target="_blank" rel="noreferrer"><Play size={28}/>{lang==="ar"?"مشاهدة الفيديو":"Voir la vidéo"}</a>}
  </div>;
}

function VideosPage({ lang, onOpen }) {
  const [videos, setVideos] = useState([]);
  const [status, setStatus] = useState("loading");
  useEffect(() => {
    let active = true;
    setStatus("loading");
    getApi("/api/public/videos?language=" + lang)
      .then((data) => { if (active) { setVideos(Array.isArray(data.videos) ? data.videos : []); setStatus("ready"); } })
      .catch(() => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, [lang]);
  if (status === "loading") return <div className="feed-status" role="status">{lang === "ar" ? "جارٍ تحميل الفيديوهات…" : "Chargement des vidéos…"}</div>;
  if (status === "error") return <EmptyState lang={lang} title={lang === "ar" ? "تعذر تحميل الفيديوهات" : "Impossible de charger les vidéos"} icon={AlertCircle} />;
  if (!videos.length) return <EmptyState lang={lang} icon={Play} />;
  return (
    <div className="video-grid">
      {videos.map((video) => {
        const embed = videoEmbed(video);
        return (
          <article className="video-card" key={video.id}>
            <VideoFrame video={video} lang={lang}/>
            <div className="video-card-copy">
              <strong>{video.title || video.article_title}</strong>
              {video.article_slug && <PageLink page={"article:"+video.article_slug} onNavigate={()=>onOpen(video.article_slug)}>{lang === "ar" ? "قراءة الخبر المرتبط" : "Lire l’article associé"} <ArrowLeft size={14} /></PageLink>}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function SectionHeading({ title, action, target, onAction, lang }) {
  const Arrow = lang === "ar" ? ArrowLeft : ArrowRight;
  return (
    <div className="section-heading">
      <h2>{title}</h2>
      {action && <PageLink className="text-link" page={target} onNavigate={onAction}>{action} <Arrow size={17} /></PageLink>}
    </div>
  );
}

function PageIntro({ title, description, icon: Icon }) {
  return (
    <div className="page-intro">

      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </div>
  );
}

function HomePage({ lang, copy, setPage }) {
  const rtl = lang === "ar";
  const { articles, status, retry } = useArticles(lang, null, 20);
  const [popular, setPopular] = useState([]);
  const [sections, setSections] = useState({});
  const [latestArticles,setLatestArticles]=useState([]);
  const [videos, setVideos] = useState([]);
  useEffect(() => {
    let active = true;
    setPopular([]);setVideos([]);setSections({});setLatestArticles([]);
    // Prioritize the lead feed and skip secondary requests on the empty homepage.
    if(status!=="ready"||!articles.length)return;
    getApi("/api/public/articles?language="+lang+"&sort=latest&limit=7").then(data=>{if(active)setLatestArticles(data.articles||[])}).catch(()=>{});
    Promise.all(CATEGORIES.map(c=>getApi("/api/public/articles?language="+lang+"&category="+encodeURIComponent(c.slug)+"&limit=4").then(data=>[c.slug,data.articles||[]]).catch(()=>[c.slug,[]]))).then(rows=>{if(active)setSections(Object.fromEntries(rows))});
    getApi("/api/public/articles?language=" + lang + "&sort=popular&limit=5").then(data => {
      if (active) setPopular((data.articles || []).filter(item => Number(item.views) > 0));
    }).catch(() => {});
    getApi("/api/public/videos?language=" + lang).then(data => {
      if (active) setVideos((data.videos || []).slice(0, 3));
    }).catch(() => {});
    return () => { active = false; };
  }, [lang,status,articles.length]);
  const open = slug => setPage("article:" + slug);
  const lead = articles.find(a => a.is_featured) || articles[0];
  const remaining = articles.filter(a => a.id !== lead?.id);
  const secondary = remaining.slice(0, 4);
  const latest = latestArticles.filter(a=>a.id!==lead?.id).slice(0,6);
  const section = category => {
    const rows = (sections[category.slug]||[]).filter(article => article.id !== lead?.id).slice(0, 3);
    if (!rows.length) return null;
    return <section className="home-section" key={category.slug}>
      <SectionHeading title={category[lang]} action={rtl ? "المزيد" : "Voir plus"} target={"category:" + category.slug} onAction={setPage} lang={lang} />
      <div className="article-grid">{rows.map(article => <ArticleCard key={article.id} article={article} lang={lang} onOpen={open}/>)}</div>
    </section>;
  };
  return <>
    <BreakingTicker articles={articles.filter(a => a.is_breaking)} lang={lang} onOpen={setPage} />
    <div className="container editorial-home">
      <h1 className="edition-headline">{rtl ? "أخبار اليوم" : "À la une"}</h1>
      {status === "loading" && <div className="feed-status" role="status">{rtl ? "جارٍ تحميل الأخبار…" : "Chargement des actualités…"}</div>}
      {status === "error" && <EmptyState lang={lang} title={rtl ? "تعذر تحميل الأخبار" : "Impossible de charger les actualités"} icon={AlertCircle} onRetry={retry} />}
      {status === "ready" && (!lead ? <EmptyState lang={lang} title={rtl ? "لا توجد أخبار منشورة حاليًا" : "Aucune actualité publiée"} /> : <>
        <div className={"lead-grid"+(secondary.length?"":" lead-grid--single")}>
          <ArticleCard article={lead} lang={lang} onOpen={open} lead />
          {secondary.length>0&&<div className="lead-secondary">{secondary.map(article => <ArticleCard key={article.id} article={article} lang={lang} onOpen={open} compact />)}</div>}
        </div>
        {latest.length>0&&<section className="home-section">
          <SectionHeading title={copy.latest} action={copy.allNews} target="news" onAction={setPage} lang={lang}/>
          <div className="article-grid">{latest.map(a => <ArticleCard key={a.id} article={a} lang={lang} onOpen={open} compact />)}</div>
        </section>}
        {popular.length > 0 && <section className="home-section"><SectionHeading title={rtl ? "الأكثر قراءة" : "Les plus lus"} lang={lang}/><ol className="popular-list">{popular.map((a,i) => <li key={a.id}><span>{String(i+1).padStart(2,"0")}</span><PageLink page={"article:"+a.slug} onNavigate={setPage}>{a.title}</PageLink></li>)}</ol></section>}
        {CATEGORIES.filter(c => ["national","politics","economy","society"].includes(c.slug)).map(section)}
        {videos.length > 0 && <section className="home-section"><SectionHeading title={copy.videos} action={rtl?"كل الفيديوهات":"Toutes les vidéos"} target="videos" onAction={setPage} lang={lang}/><VideosInline videos={videos} lang={lang}/></section>}
        {CATEGORIES.filter(c => ["investigations","programs"].includes(c.slug)).map(section)}
        {CATEGORIES.filter(c => !["national","politics","economy","society","investigations","programs"].includes(c.slug)).map(section)}
      </>)}
      <section id="editorial-sections" className="category-section">
        <SectionHeading title={copy.categories} lang={lang}/>
        <div className="editorial-category-grid">{CATEGORIES.map(category => <CategoryCard key={category.slug} category={category} lang={lang} onSelect={setPage}/>)}</div>
      </section>
    </div>
    <AdSlot lang={lang} placement="home_top" />
    <AdSlot lang={lang} placement="home_mid" />
  </>;
}

function ListingPage({ lang, copy, page, setPage }) {
  const detail = {
    news: { title: copy.news, icon: Newspaper, category: null },
    reports: { title: copy.reports, icon: FileText, category: "investigations" },
    programs: { title: copy.programs, icon: Clapperboard, category: "programs" }
  }[page];
  const Icon = detail.icon;
  return (
    <main className="inner-page container">
      <PageIntro title={detail.title} icon={Icon} />
      <AdSlot lang={lang} placement="news_top" />
      <ArticleCollection key={lang + page} lang={lang} category={detail.category} onOpen={(slug) => setPage("article:" + slug)} icon={Icon} />
    </main>
  );
}

function CategoryPage({ lang, copy, slug, setPage, onBack }) {
  const category = CATEGORIES.find((item) => item.slug === slug);
  if (!category) return <main className="container inner-page"><PageIntro title={lang==="ar"?"القسم غير موجود":"Rubrique introuvable"}/><PageLink page="news" onNavigate={setPage} className="button-quiet">{copy.news}</PageLink></main>;
  return (
    <main className="inner-page container">
      <button
        type="button"
        onClick={onBack}
        className="section-back"
      >
        {lang === "ar" ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}
        {lang === "ar" ? "كل الأقسام" : "Toutes les rubriques"}
      </button>
      <PageIntro title={category[lang]} icon={Newspaper} />
      <ArticleCollection key={lang + slug} lang={lang} category={slug} onOpen={(articleSlug) => setPage("article:" + articleSlug)} />
    </main>
  );
}

function SearchPage({lang,page,setPage}) {
  const rtl=lang==="ar";
  const params=useMemo(()=>new URLSearchParams(page.slice(7)),[page]);
  const [q,setQ]=useState(params.get("q")||"");
  const [category,setCategory]=useState(params.get("category")||"");
  const [from,setFrom]=useState(params.get("from")||"");
  const [to,setTo]=useState(params.get("to")||"");
  const [type,setType]=useState(params.get("type")||"");
  const offset=Math.max(0,Number(params.get("offset"))||0);
  const [results,setResults]=useState(()=>collectionCache.get(lang+"|"+page)?.articles||[]);
  const [hasMore,setHasMore]=useState(()=>collectionCache.get(lang+"|"+page)?.hasMore||false);
  const [status,setStatus]=useState(()=>collectionCache.has(lang+"|"+page)?"ready":"loading");
  const [retry,setRetry]=useState(0);
  useEffect(()=>{setQ(params.get("q")||"");setCategory(params.get("category")||"");setFrom(params.get("from")||"");setTo(params.get("to")||"");setType(params.get("type")||"")},[params]);
  function search(nextOffset=0) {
    const next=new URLSearchParams();
    for(const [key,value] of Object.entries({q:q.trim(),category,from,to,type})) if(value)next.set(key,value);
    if(nextOffset)next.set("offset",String(nextOffset));
    setPage("search:"+next.toString());
  }
  useEffect(()=>{
    const values={q:q.trim(),category,from,to,type};
    const changed=Object.entries(values).some(([key,value])=>value!==(params.get(key)||""));
    if(!changed)return;
    const timer=setTimeout(()=>search(),400);
    return ()=>clearTimeout(timer);
  },[q,category,from,to,type,params]);
  useEffect(()=>{
    let active=true;
    const key=lang+"|"+page;
    const cached=collectionCache.get(key);
    if(cached&&retry===0){setResults(cached.articles);setHasMore(cached.hasMore);setStatus("ready");return;}
    setStatus("loading");
    const request=new URLSearchParams(params);
    request.set("language",lang);request.set("limit","12");request.set("sort","latest");
    getApi("/api/public/articles?"+request).then(d=>{
      if(!active)return;
      const articles=Array.isArray(d.articles)?d.articles:[];
      cacheCollection(key,{articles,hasMore:d.hasMore===true});
      setResults(articles);setHasMore(d.hasMore===true);setStatus("ready");
    }).catch(()=>{if(active)setStatus("error")});
    return()=>{active=false};
  },[page,lang,retry,params]);
  return <main className="container inner-page">
    <PageIntro title={rtl?"البحث في الأخبار":"Recherche dans les archives"}/>
    <form className="search-filters" onSubmit={e=>{e.preventDefault();search()}}>
      <label className="search-query">{rtl?"كلمات البحث":"Mots-clés"}<input type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder={rtl?"العنوان أو المحتوى":"Titre ou contenu"}/></label>
      <label>{rtl?"القسم":"Rubrique"}<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">{rtl?"جميع الأقسام":"Toutes"}</option>{CATEGORIES.map(c=><option key={c.slug} value={c.slug}>{c[lang]}</option>)}</select></label>
      <label>{rtl?"نوع المحتوى":"Type"}<select value={type} onChange={e=>setType(e.target.value)}><option value="">{rtl?"الكل":"Tous"}</option><option value="video">{rtl?"يتضمن فيديو":"Avec vidéo"}</option><option value="article">{rtl?"دون فيديو":"Sans vidéo"}</option></select></label>
      <label>{rtl?"من تاريخ":"Du"}<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label>{rtl?"إلى تاريخ":"Au"}<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>

      <button className="button-primary" type="submit">{rtl?"بحث":"Rechercher"}</button>
    </form>
    {status==="loading"?<div className="feed-status" role="status">{rtl?"جارٍ البحث…":"Recherche…"}</div>:status==="error"?<EmptyState lang={lang} title={rtl?"تعذر البحث":"Recherche indisponible"} icon={AlertCircle} onRetry={()=>setRetry(n=>n+1)}/>:results.length?<><div className="article-grid">{results.map(article=><ArticleCard key={article.id} article={article} lang={lang} onOpen={slug=>setPage("article:"+slug)}/>)}</div><nav className="pagination" aria-label={rtl?"صفحات البحث":"Pages de résultats"}><button className="button-quiet" disabled={!offset} onClick={()=>search(Math.max(0,offset-12))}>{rtl?"السابق":"Précédent"}</button><span>{rtl?"الصفحة":"Page"} {Math.floor(offset/12)+1}</span><button className="button-quiet" disabled={!hasMore} onClick={()=>search(offset+12)}>{rtl?"التالي":"Suivant"}</button></nav></>:<EmptyState lang={lang} title={rtl?"لا توجد نتائج مطابقة":"Aucun résultat correspondant"} description={rtl?"جرّب كلمات أو فلاتر أخرى.":"Essayez d’autres mots-clés ou filtres."}/>}
  </main>;
}

function ArticlePage({ lang, slug, setPage, onBack }) {
  const BackArrow = lang === "ar" ? ArrowRight : ArrowLeft;
  const [article, setArticle] = useState(null);
  const [status, setStatus] = useState("loading");
  const [attempt,setAttempt]=useState(0);
  const [copied,setCopied]=useState("");
  const [size,setSize]=useState(18);
  const [progress,setProgress]=useState(0);
  const [saved,setSaved]=useState(()=>{try{return JSON.parse(localStorage.getItem("tawfiq-saved")||"[]").includes(slug)}catch{return false}});
  const detailRef=useRef(null);
  const { articles: relatedArticles } = useArticles(lang, article?.category_slug, 8);
  useEffect(()=>{
    const update=()=>{const el=detailRef.current;if(!el)return;const rect=el.getBoundingClientRect();const distance=Math.max(1,rect.height-innerHeight);setProgress(Math.max(0,Math.min(1,-rect.top/distance)))};
    window.addEventListener("scroll",update,{passive:true});update();
    return()=>window.removeEventListener("scroll",update);
  },[article,size]);
  function toggleSaved(){try{const entries=JSON.parse(localStorage.getItem("tawfiq-saved")||"[]");const next=saved?entries.filter(x=>x!==slug):[...new Set([...entries,slug])];localStorage.setItem("tawfiq-saved",JSON.stringify(next));setSaved(!saved)}catch{setCopied("error")}}

  const copyArticleLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied("success");
    } catch {
      setCopied("error");
    }
  };
  useEffect(() => {
    let active = true;
    setStatus("loading");
    getApi("/api/public/articles/" + encodeURIComponent(slug) + "?language=" + lang)
      .then((data) => { if (active) { setArticle(data.article || null); setStatus(data.article ? "ready" : "missing"); } })
      .catch(error => { if (active) setStatus(error.status===404?"missing":"error"); });
    return () => { active = false; };
  }, [slug, lang, attempt]);
  useEffect(() => {
    if(!article?.title)return;
    const title=article.seo_title||article.title,description=article.seo_description||article.excerpt||article.title;
    const canonical=window.location.origin+window.location.pathname;
    document.title=title+" | TAWFIQ MEDIA";
    setMetaContent('meta[name="description"]',description,"name","description");
    setMetaContent('meta[property="og:title"]',title,"property","og:title");
    setMetaContent('meta[property="og:description"]',description,"property","og:description");
    setMetaContent('meta[property="og:type"]',"article","property","og:type");
    setMetaContent('meta[property="og:url"]',canonical,"property","og:url");
    if(article.cover_image_url)setMetaContent('meta[property="og:image"]',article.cover_image_url,"property","og:image");
    setMetaContent('meta[name="twitter:card"]',"summary_large_image","name","twitter:card");
    setCanonicalUrl(canonical);
    document.getElementById("server-news-schema")?.remove();
    const node=document.createElement("script");node.type="application/ld+json";
    node.textContent=JSON.stringify({"@context":"https://schema.org","@type":"NewsArticle",headline:article.title,description,image:article.cover_image_url||undefined,datePublished:article.published_at,dateModified:article.updated_at||article.published_at,author:article.author_name?{"@type":"Person",name:article.author_name}:undefined,publisher:{"@type":"Organization",name:"Tawfiq Media",logo:{"@type":"ImageObject",url:window.location.origin+"/tawfiq-logo.webp"}},mainEntityOfPage:canonical,inLanguage:article.content_language||lang});
    document.head.appendChild(node);
    return()=>node.remove();
  },[article,lang]);
  if (status === "loading") return <main className="inner-page container"><div className="feed-status" role="status">{lang === "ar" ? "جارٍ تحميل المادة الصحفية…" : "Chargement de l’article…"}</div></main>;
  if (status === "error" || !article) return <main className="inner-page container"><EmptyState lang={lang} title={status==="missing"?(lang==="ar"?"المادة غير موجودة":"Article introuvable"):(lang==="ar"?"تعذر تحميل المادة":"Impossible de charger l’article")} description={status==="missing"?(lang==="ar"?"قد يكون الرابط غير صحيح أو أن المادة لم تعد منشورة.":"Le lien est invalide ou l’article n’est plus publié."):(lang==="ar"?"تحقق من الاتصال ثم أعد المحاولة.":"Vérifiez votre connexion puis réessayez.")} icon={AlertCircle} onRetry={status==="error"?()=>setAttempt(n=>n+1):undefined} /><button className="button-quiet back-button" onClick={onBack}>{lang === "ar" ? "رجوع" : "Retour"}</button></main>;
  const category = lang === "fr" ? article.category_fr : article.category_ar;
  const bodyParagraphs = String(article.body || "").split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  return (
    <main className="article-page container">
      <button className="article-back" onClick={onBack}><BackArrow size={16} /> {String(window.history.state?.from || "").startsWith("category:") ? (lang === "ar" ? "العودة إلى القسم" : "Retour à la rubrique") : (lang === "ar" ? "العودة إلى الأخبار" : "Retour aux actualités")}</button>
      <div aria-hidden="true" className="reading-progress" style={{transform:"scaleX("+progress+")"}}/>
      <article className="article-detail" ref={detailRef}>
        <nav className="breadcrumbs" aria-label={lang==="ar"?"مسار التنقل":"Fil d’Ariane"}><PageLink page="home" onNavigate={setPage}>{lang==="ar"?"الرئيسية":"Accueil"}</PageLink><span>/</span><PageLink page="news" onNavigate={setPage}>{lang==="ar"?"الأخبار":"Actualités"}</PageLink>{article.category_slug&&<><span>/</span><PageLink page={"category:"+article.category_slug} onNavigate={setPage}>{category}</PageLink></>}</nav>
        <div className="article-detail-meta">
          {category && <span className="article-category">{category}</span>}
          {article.is_breaking ? <span className="breaking-label">{lang === "ar" ? "عاجل" : "Urgent"}</span> : null}
          <span><Clock size={14} /> {formatDate(article.published_at, lang)} {article.published_at?.slice(11,16)}</span>
          {article.author_name&&<span>{article.author_name}</span>}
          <span>{Math.max(1,Math.ceil(String(article.body||"").trim().split(/\s+/).length/200))} {lang==="ar"?"د قراءة":"min de lecture"}</span>
        </div>
        <h1>{article.title}</h1>
        {article.excerpt && <p className="article-lead">{article.excerpt}</p>}
        <div className="article-share-actions">
          <a aria-label={lang === "ar" ? "مشاركة الخبر على فيسبوك" : "Partager sur Facebook"} href={"https://www.facebook.com/sharer/sharer.php?u="+encodeURIComponent(window.location.href)} target="_blank" rel="noreferrer"><Facebook size={15}/> {lang==="ar"?"مشاركة":"Partager"}</a>
          <a aria-label={lang === "ar" ? "مشاركة الخبر عبر واتساب" : "Partager sur WhatsApp"} href={"https://wa.me/?text="+encodeURIComponent(article.title+" "+window.location.href)} target="_blank" rel="noreferrer"><MessageCircle size={15}/> WhatsApp</a>
          <button type="button" onClick={copyArticleLink}><Copy size={15}/> {lang==="ar"?"نسخ الرابط":"Copier le lien"}</button>
          {typeof navigator.share==="function"&&<button type="button" onClick={()=>navigator.share({title:article.title,url:window.location.href}).catch(()=>{})}><Share2 size={16}/>{lang==="ar"?"مشاركة":"Partager"}</button>}
          <button type="button" aria-pressed={saved} onClick={toggleSaved}><Bookmark size={16} fill={saved?"currentColor":"none"}/>{lang==="ar"?(saved?"محفوظ":"حفظ"):(saved?"Enregistré":"Enregistrer")}</button>
          <button type="button" aria-label={lang==="ar"?"تصغير الخط":"Réduire le texte"} onClick={()=>setSize(n=>Math.max(16,n-2))} disabled={size<=16}><Minus size={16}/> A</button>
          <button type="button" aria-label={lang==="ar"?"تكبير الخط":"Agrandir le texte"} onClick={()=>setSize(n=>Math.min(26,n+2))} disabled={size>=26}><Plus size={16}/> A</button>
          {copied&&<span role="status">{copied==="success"?(lang==="ar"?"تم نسخ الرابط":"Lien copié"):(lang==="ar"?"تعذر إتمام العملية":"Action impossible")}</span>}
        </div>
        {article.cover_image_url && <figure><button className="cover-button" type="button" aria-label={lang==="ar"?"عرض الصورة بملء الشاشة":"Afficher en plein écran"} onClick={event=>{const image=event.currentTarget.querySelector("img");if(image?.requestFullscreen)image.requestFullscreen().catch(()=>window.open(article.cover_image_url,"_blank","noopener"))}}><img className="article-cover" src={article.cover_image_url} alt={article.cover_alt||article.title} loading="eager" decoding="async" width="800" height="450"/></button>{article.cover_alt&&<figcaption>{article.cover_alt}</figcaption>}</figure>}
        {article.updated_at&&article.updated_at!==article.published_at&&<p className="article-detail-meta">{lang==="ar"?"آخر تحديث:":"Mis à jour :"} {formatDate(article.updated_at,lang)} {article.updated_at.slice(11,16)}</p>}
        {article.content_language && article.content_language !== lang && <p className="language-fallback-note">{lang === "ar" ? "هذه المادة متاحة حاليًا باللغة الفرنسية فقط." : "Cet article est actuellement disponible en arabe uniquement."}</p>}
        <div className="article-body" style={{"--reading-size":size+"px"}} lang={article.content_language||lang} dir={(article.content_language||lang)==="ar"?"rtl":"ltr"}>{bodyParagraphs.map((paragraph,index)=><p key={index}>{paragraph.split(/(https?:\/\/[^\s<]+)/g).map((part,i)=>/^https?:\/\//.test(part)?<a key={i} href={part} target="_blank" rel="noopener noreferrer">{part}</a>:part)}</p>)}</div>
        {Array.isArray(article.videos) && article.videos.length > 0 && (
          <section className="article-attached-videos">
            <h2>{lang === "ar" ? "مواد مرئية مرتبطة" : "Vidéos associées"}</h2>
            <VideosInline videos={article.videos} lang={lang} />
          </section>
        )}
      </article>
      {relatedArticles.filter((item) => item.slug !== slug && article.category_slug && item.category_slug === article.category_slug).length > 0 && (
        <section className="article-related">
          <SectionHeading
            eyebrow={lang === "ar" ? "اقرأ أيضًا" : "À LIRE AUSSI"}
            title={lang === "ar" ? "مواد ذات صلة" : "À découvrir"}
            lang={lang}
          />
          <div className="article-grid">
            {relatedArticles.filter((item) => item.slug !== slug && article.category_slug && item.category_slug === article.category_slug).slice(0, 3).map((item) => (
              <ArticleCard key={item.id} article={item} lang={lang} onOpen={(nextSlug) => setPage("article:" + nextSlug)} />
            ))}
          </div>
        </section>
      )}
      <AdSlot lang={lang} placement="article_bottom" />
    </main>
  );
}

function VideosInline({ videos, lang }) {
  return <div className="video-grid">{videos.map((video) => {
    const embed = videoEmbed(video);
    return <article className="video-card" key={video.id}>
      <VideoFrame video={video} lang={lang}/>
      <div className="video-card-copy"><strong>{video.title || (lang === "ar" ? "فيديو" : "Vidéo")}</strong></div>
    </article>;
  })}</div>;
}

function VideosListingPage({ lang, setPage }) {
  return <main className="inner-page container"><PageIntro title={lang === "ar" ? "الفيديوهات" : "Vidéos"} icon={Play} /><VideosPage lang={lang} onOpen={(slug) => setPage("article:" + slug)} /></main>;
}

function SavedPage({lang,setPage}){
  const rtl=lang==="ar";
  const [articles,setArticles]=useState([]);
  const [status,setStatus]=useState("loading");
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;
    let slugs=[];try{slugs=JSON.parse(localStorage.getItem("tawfiq-saved")||"[]");if(!Array.isArray(slugs))slugs=[];}catch{}
    Promise.all(slugs.filter(x=>typeof x==="string").slice(-100).reverse().map(slug=>getApi("/api/public/articles/"+encodeURIComponent(slug)+"?language="+lang).then(data=>data.article).catch(error=>{if(error.status===404)return null;throw error}))).then(rows=>{if(active){setArticles(rows.filter(Boolean));setStatus("ready")}}).catch(()=>{if(active)setStatus("error")});
    return()=>{active=false};
  },[lang,attempt]);
  return <main className="container inner-page"><PageIntro title={rtl?"الأخبار المحفوظة":"Articles enregistrés"}/>
    {status==="loading"?<div className="feed-status" role="status">{rtl?"جارٍ التحميل…":"Chargement…"}</div>:status==="error"?<EmptyState lang={lang} icon={AlertCircle} title={rtl?"تعذر تحميل المحفوظات":"Impossible de charger les favoris"} onRetry={()=>{setStatus("loading");setAttempt(n=>n+1)}}/>:articles.length?<div className="article-grid">{articles.map(article=><ArticleCard key={article.id} article={article} lang={lang} onOpen={slug=>setPage("article:"+slug)}/>)}</div>:<EmptyState lang={lang} title={rtl?"لا توجد أخبار محفوظة":"Aucun article enregistré"} description={rtl?"استخدم زر حفظ داخل الخبر للعودة إليه لاحقًا.":"Enregistrez un article pour le retrouver ici."}/>}
  </main>;
}

function TeamPage({ lang, copy }) {
  const [members, setMembers] = useState([]);
  const [status, setStatus] = useState("loading");
  useEffect(() => {
    let active = true;
    setStatus("loading");
    getApi("/api/public/team?language=" + lang)
      .then((payload) => { if (active) { setMembers(Array.isArray(payload.members) ? payload.members : []); setStatus("ready"); } })
      .catch(() => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, [lang]);
  return (
    <main className="inner-page container">
      <PageIntro title={copy.team} icon={Users} />
      {status === "loading" && <div className="feed-status" role="status">{lang === "ar" ? "جارٍ تحميل أعضاء الطاقم…" : "Chargement de l’équipe…"}</div>}
      {status === "error" && <EmptyState lang={lang} title={copy.teamError} icon={AlertCircle} />}
      {status === "ready" && !members.length && <EmptyState lang={lang} title={copy.teamEmpty} icon={Users} />}
      {status === "ready" && members.length > 0 && <div className="team-grid">{members.map((member) => (
        <article className="team-card" key={member.id}>
          <div className="team-avatar">{member.avatar_url ? <img src={member.avatar_url} alt={member.display_name} loading="lazy" /> : <UserRound size={34} />}</div>
          <h2>{member.display_name}</h2>
          {member.position && <p className="team-position">{member.position}</p>}
          {member.bio && <p>{member.bio}</p>}
        </article>
      ))}</div>}
    </main>
  );
}

function AboutPage({ lang, copy }) {
  return (
    <main className="inner-page container">
      <PageIntro title={copy.aboutTitle} description={copy.aboutText} icon={BookOpen} />
    </main>
  );
}

function ContactPage({ lang, copy }) {
  return (
    <main className="inner-page container">
      <PageIntro title={copy.contactHeading} description={copy.contactText} icon={MessageCircle} />
      <div className="contact-grid">
        <a className="contact-card" href={BRAND.facebook} target="_blank" rel="noreferrer"><span className="contact-icon"><Facebook /></span><strong>{copy.facebook}</strong><span className="contact-detail">Facebook · Tawfiq Media</span><ArrowUpLeft size={18} className="contact-arrow" /></a>
        <a className="contact-card" href={"https://wa.me/" + BRAND.phoneInternational.replace("+", "")} target="_blank" rel="noreferrer"><span className="contact-icon"><MessageCircle /></span><strong>{copy.whatsapp}</strong><span className="contact-detail" dir="ltr">{BRAND.phone}</span><ArrowUpLeft size={18} className="contact-arrow" /></a>
        <a className="contact-card" href={"tel:" + BRAND.phoneInternational}><span className="contact-icon"><Phone /></span><strong>{copy.call}</strong><span className="contact-detail" dir="ltr">{BRAND.phone}</span><ArrowUpLeft size={18} className="contact-arrow" /></a>
      </div>
    </main>
  );
}

function Header({ lang, setLang, theme, setTheme, page, setPage, copy }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchButton = useRef(null);
  const menuButton = useRef(null);
  const rtl = lang === "ar";
  useEffect(() => { setMenuOpen(false); setSearchOpen(false); }, [page]);
  useEffect(() => {
    const escape = e => {
      if(e.key !== "Escape") return;
      if(searchOpen) { setSearchOpen(false); searchButton.current?.focus(); }
      if(menuOpen) { setMenuOpen(false); menuButton.current?.focus(); }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  },[menuOpen,searchOpen]);
  const activeSection = page.startsWith("category:") || page.startsWith("article:") ? "news" : page.split(":")[0];
  function submit(e) {
    e.preventDefault();
    if(query.trim()) setPage("search:" + new URLSearchParams({q:query.trim()}).toString());
  }
  return <header className="site-header">
    <div className="topline"><div className="container topline-inner">
      <time className="edition-date" dateTime={new Date().toISOString().slice(0,10)}>{new Intl.DateTimeFormat(rtl?"ar-MR":"fr-FR",{weekday:"long",day:"numeric",month:"long",timeZone:"Africa/Nouakchott"}).format(new Date())}</time>
      <div className="topline-actions">
        <a href={BRAND.facebook} target="_blank" rel="noreferrer" aria-label="Facebook"><Facebook size={16}/></a>
        <a href={"https://wa.me/"+BRAND.phoneInternational.replace("+","")} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle size={16}/></a>
        <button className="theme-button" type="button" onClick={()=>setTheme(theme==="dark"?"light":"dark")} aria-label={rtl?(theme==="dark"?"الوضع الفاتح":"الوضع الداكن"):(theme==="dark"?"Mode clair":"Mode sombre")} aria-pressed={theme==="dark"}>{theme==="dark"?<Sun size={19}/>:<Moon size={19}/>}</button>
        <button className="language-button" onClick={()=>setLang(rtl?"fr":"ar")}><Globe2 size={17}/>{copy.language}</button>
      </div>
    </div></div>
    <div className="container masthead">
      <button ref={menuButton} className="mobile-menu-button" onClick={()=>{setMenuOpen(!menuOpen);setSearchOpen(false)}} aria-label={menuOpen?copy.close:copy.open} aria-expanded={menuOpen} aria-controls="site-navigation">{menuOpen?<X/>:<Menu/>}</button>
      <PageLink page="home" onNavigate={setPage} className="brand-button" aria-label={copy.home}><BrandMark/></PageLink>
      <button ref={searchButton} className="search-button" onClick={()=>{setSearchOpen(!searchOpen);setMenuOpen(false)}} aria-label={rtl?"بحث":"Recherche"} aria-expanded={searchOpen} aria-controls="site-search">{searchOpen?<X size={21}/>:<Search size={21}/>}<span>{rtl?"البحث في الأخبار":"Rechercher"}</span></button>
    </div>
    {searchOpen && <div className="search-panel" id="site-search"><form role="search" className="container search-panel-inner" onSubmit={submit}>
      <input type="search" autoFocus value={query} onChange={e=>setQuery(e.target.value)} placeholder={rtl?"ابحث في أرشيف الأخبار…":"Rechercher dans les archives…"} aria-label={rtl?"البحث في أرشيف الأخبار":"Rechercher dans les archives"}/>
      <button className="button-primary" type="submit">{rtl?"بحث":"Rechercher"}</button>
    </form></div>}
    <nav id="site-navigation" aria-label={rtl?"القائمة الرئيسية":"Navigation principale"} className={"nav-wrap"+(menuOpen?" nav-wrap--open":"")}>
      <div className="container nav-inner">{[...NAVIGATION,{id:"saved",ar:"المحفوظات",fr:"Enregistrés"}].map(item => <PageLink key={item.id} page={item.id} onNavigate={setPage} aria-current={activeSection===item.id?"page":undefined} className={(item.id==="contact"?"nav-contact":"nav-item")+(activeSection===item.id?" active":"")}>{item[lang]}</PageLink>)}</div>
    </nav>
    <nav className="category-nav" aria-label={rtl?"الأقسام":"Rubriques"}><div className="container category-nav-inner">
      {CATEGORIES.map(c=><PageLink key={c.slug} page={"category:"+c.slug} onNavigate={setPage} aria-current={page==="category:"+c.slug?"page":undefined}>{c[lang]}</PageLink>)}
    </div></nav>
  </header>;
}

function Footer({ lang, copy, setPage }) {
  const rtl = lang === "ar";
  const navigate = (id) => { setPage(id); };
  return (
    <footer className="site-footer">
      <div className="container footer-main">
        <div className="footer-brand"><BrandMark inverse /><div className="footer-socials"><a href={BRAND.facebook} target="_blank" rel="noreferrer" aria-label="Facebook"><Facebook /></a><a href={"https://wa.me/" + BRAND.phoneInternational.replace("+", "")} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle /></a></div></div>
        <div className="footer-links"><h2>{rtl ? "روابط الموقع" : "Navigation"}</h2>{NAVIGATION.map((item) => <PageLink key={item.id} page={item.id} onNavigate={navigate}>{item[lang]}</PageLink>)}</div>
        <div className="footer-contact"><h2>{copy.contact}</h2><a href={BRAND.facebook} target="_blank" rel="noreferrer"><Facebook size={16} /> Facebook</a><a href={"https://wa.me/" + BRAND.phoneInternational.replace("+", "")} target="_blank" rel="noreferrer"><MessageCircle size={16} /> WhatsApp</a><a href={"tel:" + BRAND.phoneInternational}><Phone size={16} /> <span dir="ltr">{BRAND.phone}</span></a></div>
      </div>
      <div className="container footer-bottom"><span>© {new Date().getFullYear()} TAWFIQ MEDIA. {copy.rights}.</span></div>
    </footer>
  );
}

function routeFromLocation(){
 try {
 const pp=window.location.pathname.replace(/^\/+|\/+$/g,"").split("/").filter(Boolean);
 const valid=["home","news","reports","programs","videos","team","about","contact","saved"];
 if(pp[0]==="search")return "search:"+window.location.search.slice(1);
 if(pp[0]==="article"&&pp[1])return "article:"+decodeURIComponent(pp.slice(1).join("/"));
 if(pp[0]==="category"&&pp[1])return "category:"+decodeURIComponent(pp.slice(1).join("/"));
 if(pp.length===1&&valid.includes(pp[0]))return pp[0];
 const hp=window.location.hash.replace(/^#\/?/,"").split("/").filter(Boolean);
 if(hp[0]==="article"&&hp[1])return "article:"+decodeURIComponent(hp.slice(1).join("/"));
 if(hp[0]==="category"&&hp[1])return "category:"+decodeURIComponent(hp.slice(1).join("/"));
 return valid.includes(hp[0])?hp[0]:(pp.length?"not-found":"home");
 } catch { return "not-found"; }
}
function pathForPage(page){
 if(page.startsWith("search:"))return "/search?"+page.slice(7);
 if(page.startsWith("article:"))return "/article/"+encodeURIComponent(page.slice(8));
 if(page.startsWith("category:"))return "/category/"+encodeURIComponent(page.slice(9));
 return page==="home"?"/":"/"+page;
}

export default function App() {
  const isAdminPage = window.location.pathname === "/admin" || window.location.pathname === "/admin/";
  const [lang, setLang] = useState(() => { try { return localStorage.getItem("tawfiq-lang") === "fr" ? "fr" : "ar"; } catch { return "ar"; } });
  const [theme, setTheme] = useState(() => { try { const saved = localStorage.getItem("tawfiq-theme"); if (saved === "light" || saved === "dark") return saved; } catch {} return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; });
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem("tawfiq-theme", theme); localStorage.setItem("tawfiq-lang", lang); } catch {} }, [theme, lang, isAdminPage]);
  const [page, setPageState] = useState(routeFromLocation);
  const pageRef = useRef(page);
  const pendingScroll = useRef(null);
  pageRef.current = page;
  const copy = COPY[lang];
  const rtl = lang === "ar";
  const setPage = (nextPage) => {
    const currentPage = pageRef.current;
    if (nextPage === currentPage) return;

    const currentState = window.history.state && typeof window.history.state === "object"
      ? window.history.state
      : {};
    window.history.replaceState(
      { ...currentState, page: currentPage, scrollY: window.scrollY },
      ""
    );
    window.history.pushState(
      { page: nextPage, from: currentPage, scrollY: 0 },
      "",
      pathForPage(nextPage)
    );

    pageRef.current = nextPage;
    setPageState(nextPage);
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  };

  const goBack = (fallbackPage) => {
    if (typeof window.history.state?.from === "string") {
      window.history.back();
    } else {
      setPage(fallbackPage);
    }
  };
  useEffect(() => {
    document.documentElement.lang = isAdminPage ? "ar" : lang;
    document.documentElement.dir = isAdminPage || rtl ? "rtl" : "ltr";
    if(!page.startsWith("article:"))document.getElementById("server-news-schema")?.remove();
    const routeLabel = page.startsWith("article:") ? (rtl ? "خبر" : "Article") :
      page.startsWith("category:") ? (rtl ? "القسم" : "Rubrique") : (copy[page] || copy.home);
    document.title = routeLabel + " | " + (rtl ? "التوفيق ميديا" : "Tawfiq Media");
    const description=rtl?"التوفيق ميديا: أخبار موريتانيا والعالم، تقارير وتحقيقات وبرامج بالعربية والفرنسية.":"Tawfiq Media : actualités de Mauritanie et du monde, reportages et émissions en arabe et en français.";
    setMetaContent('meta[name="description"]',description,"name","description");
    setMetaContent('meta[property="og:title"]',document.title,"property","og:title");
    setMetaContent('meta[property="og:description"]',description,"property","og:description");
    setMetaContent('meta[property="og:type"]',"website","property","og:type");
    setMetaContent('meta[property="og:image"]',window.location.origin+"/tawfiq-logo.webp","property","og:image");
    setMetaContent('meta[property="og:url"]',window.location.origin+window.location.pathname,"property","og:url");
    setCanonicalUrl(window.location.origin+window.location.pathname);
  }, [lang, rtl, page, copy, isAdminPage]);
  useEffect(() => {
    if(import.meta.env.DEV||window.location.pathname.startsWith("/admin"))return;
    fetch(API_BASE+"/api/public/analytics/view",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({page:pathForPage(page),language:lang}),keepalive:true}).catch(()=>{});
  },[page,lang]);
  useEffect(() => {
    if (isAdminPage) return undefined;

    const initialPage = routeFromLocation();
    const existingState = window.history.state && typeof window.history.state === "object"
      ? window.history.state
      : {};
    window.history.replaceState(
      { ...existingState, page: initialPage, scrollY: window.scrollY },
      ""
    );

    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";

    const restoreRoute = (event) => {
      const nextPage = typeof event.state?.page === "string"
        ? event.state.page
        : routeFromLocation();
      const nextScrollY = Number(event.state?.scrollY) || 0;

      pendingScroll.current = nextScrollY;
      pageRef.current = nextPage;
      setPageState(nextPage);
    };

    let timer;
    const saveScroll=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(pendingScroll.current===null&&window.history.state?.page===pageRef.current)window.history.replaceState({...window.history.state,scrollY:window.scrollY},"")},80)};
    window.addEventListener("scroll",saveScroll,{passive:true});
    window.addEventListener("popstate", restoreRoute);
    
    return () => {
      clearTimeout(timer);window.removeEventListener("scroll",saveScroll);
      window.removeEventListener("popstate", restoreRoute);
      
      window.history.scrollRestoration = previousRestoration;
    };
  }, [isAdminPage]);
  useLayoutEffect(()=>{
    if(pendingScroll.current===null)return;
    const y=pendingScroll.current;
    let cancelled=false,timeout;
    const restore=()=>{if(cancelled)return;window.scrollTo(0,y);if(window.scrollY>=y-1||Date.now()>deadline){pendingScroll.current=null;return;}timeout=setTimeout(restore,60)};
    const deadline=Date.now()+2000;
    requestAnimationFrame(restore);
    return()=>{cancelled=true;clearTimeout(timeout)};
  },[page]);
  if (isAdminPage) return <Suspense fallback={<div className="container feed-status" role="status">جارٍ التحميل…</div>}><AdminPage theme={theme} onThemeChange={() => setTheme(t => t === "dark" ? "light" : "dark")} /></Suspense>;
  let content;
  if (page.startsWith("article:")) content = <ArticlePage key={page + lang} slug={page.slice(8)} lang={lang} setPage={setPage} onBack={() => goBack("news")} />;
   else if (page.startsWith("category:")) content = <CategoryPage lang={lang} copy={copy} slug={page.slice(9)} setPage={setPage} onBack={() => { if (window.history.state?.from === "home") { window.history.back(); } else { setPage("home"); requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("editorial-sections")?.scrollIntoView({block:"start"}))); } }} />;
  else if (["news", "reports", "programs"].includes(page)) content = <ListingPage lang={lang} copy={copy} page={page} setPage={setPage} />;
  else if (page === "videos") content = <VideosListingPage lang={lang} setPage={setPage} />;
  else if (page === "saved") content = <SavedPage lang={lang} setPage={setPage}/>;
  else if (page === "team") content = <TeamPage lang={lang} copy={copy} />;
  else if (page === "about") content = <AboutPage lang={lang} copy={copy} />;
  else if (page === "contact") content = <ContactPage lang={lang} copy={copy} />;
  else if (page.startsWith("search:")) content = <SearchPage key={lang} lang={lang} page={page} setPage={setPage}/>;
  else if(page === "not-found") content = <main className="inner-page container"><PageIntro title={rtl?"الصفحة غير موجودة":"Page introuvable"}/><PageLink page="home" onNavigate={setPage} className="button-quiet">{copy.backHome}</PageLink></main>;
  else content = <HomePage lang={lang} copy={copy} setPage={setPage} />;
  return (
    <div className={"app-shell " + (rtl ? "is-rtl" : "is-ltr")}>
      <a className="skip-link" href="#main-content">{rtl ? "انتقل إلى المحتوى" : "Passer au contenu"}</a>
      <Header lang={lang} setLang={setLang} theme={theme} setTheme={setTheme} page={page} setPage={setPage} copy={copy} />
      <div id="main-content" tabIndex="-1" role={page === "home" ? "main" : undefined}>{content}</div>
      <AdSlot lang={lang} placement="footer" />
      <Footer lang={lang} copy={copy} setPage={setPage} />
    </div>
  );
}
