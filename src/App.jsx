import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, ArrowUpLeft, BookOpen, Clapperboard, Copy,
  Facebook, FileText, Flag, Globe2, GraduationCap, Landmark, Menu, MessageCircle,
  Newspaper, Palette, Phone, Play, Radio, Search, TrendingUp, Trophy, Users,
  UserRound, X, Clock, AlertCircle, Sun, Moon
} from "lucide-react";
import { BRAND, CATEGORIES, COPY, NAVIGATION } from "./data/site.js";
import AdminPage from "./AdminPage.jsx";

const API_BASE = "https://api.tawfiq-media.net";

async function getApi(path) {
  const response = await fetch(API_BASE + path, { headers: { Accept: "application/json" } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "request_failed");
  return payload;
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
      <h3>{title || (lang === "ar" ? "لا توجد منشورات حالياً" : "Aucune publication pour le moment")}</h3>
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

function ArticleCard({ article, lang, onOpen, compact = false }) {
  const category = lang === "fr" ? article.category_fr : article.category_ar;
  const DirectionArrow = lang === "ar" ? ArrowLeft : ArrowRight;
  return (
    <button
      type="button"
      className={"article-card" + (compact ? " article-card--compact" : "")}
      onClick={() => onOpen(article.slug)}
      aria-label={(lang === "ar" ? "اقرأ الخبر: " : "Lire l’article : ") + article.title}
    >
      {article.cover_image_url ? (
        <img className="article-card-image" src={article.cover_image_url} alt="" loading="lazy" decoding="async" />
      ) : (
        <span className="article-card-placeholder" aria-hidden="true"><Newspaper size={28} /></span>
      )}
      <span className="article-card-content">
        <span className="article-card-meta">
          {category && <span className="article-category">{category}</span>}
          {article.is_breaking ? <span className="breaking-label">{lang === "ar" ? "عاجل" : "Urgent"}</span> : null}
          <span className="article-date"><Clock size={13} /> {formatDate(article.published_at, lang)}</span>
        </span>
        <strong>{article.title}</strong>
        {article.excerpt && <span className="article-excerpt">{article.excerpt}</span>}
        <span className="article-read-more">{lang === "ar" ? "اقرأ التفاصيل" : "Lire la suite"} <DirectionArrow size={15} /></span>
      </span>
    </button>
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
          <button type="button" key={article.id} onClick={() => onOpen("article:" + article.slug)}>
            <span>{article.title}</span><DirectionArrow size={14} />
          </button>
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
  const Icon = CATEGORY_ICONS[category.slug] || Newspaper;
  const Arrow = lang === "ar" ? ArrowLeft : ArrowRight;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={category[lang]}
      className="editorial-category group relative flex min-h-[126px] flex-col items-start justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 text-start shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-indigo-200 hover:shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-100 sm:min-h-[142px] sm:p-5"
    >
      <span className="flex w-full items-center justify-between">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-50 text-royal transition-colors duration-200 group-hover:bg-midnight group-hover:text-white">
          <Icon size={21} strokeWidth={1.8} aria-hidden="true" />
        </span>
        <span className="grid h-8 w-8 place-items-center rounded-full bg-slate-50 text-slate-400 transition-all duration-200 group-hover:bg-indigo-50 group-hover:text-royal">
          <Arrow size={16} aria-hidden="true" />
        </span>
      </span>
      <strong className="relative z-10 mt-5 text-[14px] font-extrabold leading-7 text-midnight sm:text-base">
        {category[lang]}
      </strong>
      <span className="pointer-events-none absolute -bottom-8 -right-7 h-24 w-24 rounded-full bg-indigo-50 opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
    </button>
  );
}

function NewsIntroAnimation({ lang }) {
  const rtl = lang === "ar";
  const ticker = rtl
    ? ["أخبار موريتانيا", "تقارير ميدانية", "أخبار دولية", "تغطيات مصورة"]
    : ["ACTUALITÉS", "REPORTAGES", "INTERNATIONAL", "VIDÉOS"];
  const waveHeights = [7, 12, 17, 10, 15, 8, 19, 11, 16, 8, 14, 18, 9, 15, 11, 17, 7];
  return (
    <div
      className="news-intro-screen"
      role="img"
      aria-label={rtl ? "مقدمة إخبارية متحركة للتوفيق ميديا" : "Animated Tawfiq Media news introduction"}
    >
      <div className="news-intro-grid" aria-hidden="true" />
      <div className="news-intro-light news-intro-light--one" aria-hidden="true" />
      <div className="news-intro-light news-intro-light--two" aria-hidden="true" />

      <div className="news-intro-topbar" aria-hidden="true">
        <span className="news-intro-id">TAWFIQ MEDIA <i /> NEWSROOM</span>
        <span className="news-intro-status"><i /> {rtl ? "التغطية الإخبارية" : "NEWS COVERAGE"}</span>
      </div>

      <div className="news-intro-center" aria-hidden="true">
        <div className="news-intro-emblem">
          <span className="news-intro-orbit news-intro-orbit--outer" />
          <span className="news-intro-orbit news-intro-orbit--inner" />
          <span className="news-intro-emblem-glow" />
          <span className="news-intro-symbol" />
          <span className="news-intro-scan" />
        </div>
        <div className="news-intro-copy">
          <span className="news-intro-kicker">{rtl ? "التوفيق ميديا تقدم" : "TAWFIQ MEDIA PRESENTS"}</span>
          <strong>{rtl ? "الخبر أولاً" : "THE NEWS FIRST"}</strong>
          <span>{rtl ? "نواكب الحدث وننقل الصورة" : "CLOSER TO THE FACTS"}</span>
        </div>
      </div>

      <div className="news-intro-footer" aria-hidden="true">
        <div className="news-intro-wave">
          {waveHeights.map((height, index) => <i key={index} style={{ "--wave-index": index, "--wave-height": height + "px" }} />)}
        </div>
        <span className="news-intro-footer-label">{rtl ? "أخبار · تقارير · تغطيات" : "NEWS · REPORTS · COVERAGE"}</span>
      </div>

      <div className="news-intro-ticker" aria-hidden="true">
        <div className="news-intro-ticker-track">
          {[...ticker, ...ticker].map((item, index) => <span key={index}>{item}<i /></span>)}
        </div>
      </div>
    </div>
  );
}

function AdSlot({lang,placement}){
 const [ads,setAds]=useState([]);
 useEffect(()=>{let active=true;getApi("/api/public/ads?placement="+encodeURIComponent(placement)).then(d=>{if(active)setAds(Array.isArray(d.ads)?d.ads:[]);}).catch(()=>{if(active)setAds([]);});return()=>{active=false;};},[placement]);
 if(!ads.length)return null;
 return <section className={"ad-slot ad-slot--"+placement} aria-label={lang==="ar"?"إعلانات ورعاية":"Publicités et partenariats"}>{ads.map(a=><a className="ad-card" key={a.id} href={API_BASE+a.click_url} target="_blank" rel="sponsored noopener noreferrer"><img src={API_BASE+a.image_url} alt={lang==="fr"?(a.alt_fr||a.name):(a.alt_ar||a.name)} loading="lazy"/><span><small>{lang==="ar"?"إعلان":"PUBLICITÉ"}</small><strong>{a.name}</strong></span></a>)}</section>;
}
function setMetaContent(selector,content,attribute,key){if(!content)return;let el=document.head.querySelector(selector);if(!el){el=document.createElement("meta");el.setAttribute(attribute,key);document.head.appendChild(el);}el.setAttribute("content",content);}
function setCanonicalUrl(value){let link=document.head.querySelector('link[rel="canonical"]');if(!link){link=document.createElement("link");link.rel="canonical";document.head.appendChild(link);}link.href=value;}

function ArticleCollection({ lang, category, onOpen, icon: Icon = Newspaper }) {
  const PAGE_SIZE = 12;
  const [articles, setArticles] = useState([]);
  const [status, setStatus] = useState("loading");
  const [attempt, setAttempt] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const requestKey = lang + "|" + (category || "");
  const requestKeyRef = useRef(requestKey);
  requestKeyRef.current = requestKey;

  useEffect(() => {
    let active = true;
    const key = requestKey;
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
        setArticles(next);
        setHasMore(data.hasMore === true || (data.hasMore === undefined && next.length === PAGE_SIZE));
        setStatus("ready");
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
      setArticles((current) => current.concat(next));
      setHasMore(data.hasMore === true || (data.hasMore === undefined && next.length === PAGE_SIZE));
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
            <div className="video-frame">
              {embed?.type === "local" ? <video src={embed.src} controls preload="metadata" /> :
                embed?.type === "iframe" ? <iframe src={embed.src} title={video.title || video.article_title || "Tawfiq Media video"} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /> :
                <a href={video.external_url} target="_blank" rel="noreferrer"><Play size={30} /> {lang === "ar" ? "مشاهدة الفيديو" : "Voir la vidéo"}</a>}
            </div>
            <div className="video-card-copy">
              <strong>{video.title || video.article_title}</strong>
              {video.article_slug && <button onClick={() => onOpen(video.article_slug)}>{lang === "ar" ? "قراءة الخبر المرتبط" : "Lire l’article associé"} <ArrowLeft size={14} /></button>}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function SectionHeading({ title, action, onAction, lang }) {
  const Arrow = lang === "ar" ? ArrowLeft : ArrowRight;
  return (
    <div className="section-heading">
      <h2>{title}</h2>
      {action && <button className="text-link" onClick={onAction}>{action} <Arrow size={17} /></button>}
    </div>
  );
}

function PageIntro({ title, description, icon: Icon }) {
  return (
    <div className="page-intro">
      {Icon && <div className="page-intro-icon"><Icon size={26} /></div>}
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </div>
  );
}

function HomePage({ lang, copy, setPage }) {
  const rtl = lang === "ar";
  const Arrow = rtl ? ArrowLeft : ArrowRight;
  const { articles, status, retry } = useArticles(lang, null, 12);
  const breakingArticles = articles.filter((article) => article.is_breaking);
  const latestArticles = articles.slice(0, 6);
  return (
    <>
      <BreakingTicker articles={breakingArticles} lang={lang} onOpen={setPage} />
      <section className="hero container">
        <div className="hero-copy">
          <h1>{copy.heroTitle}<br /><em>{copy.heroTitleAccent}</em></h1>
          <p className="hero-description">{copy.heroText}</p>
        </div>
        <div className="hero-art news-intro-art" aria-label="Tawfiq Media news intro">
          <NewsIntroAnimation lang={lang} />
        </div>
      </section>
      <AdSlot lang={lang} placement="home_top" />

      <section className="latest-section">
        <div className="container">
          <SectionHeading title={copy.latest} action={copy.allNews} onAction={() => setPage("news")} lang={lang} />
          {status === "loading" && <div className="feed-status" role="status">{rtl ? "جارٍ تحميل آخر الأخبار…" : "Chargement des dernières actualités…"}</div>}
          {status === "error" && <EmptyState lang={lang} title={rtl ? "تعذر تحميل الأخبار" : "Impossible de charger les actualités"} icon={AlertCircle} onRetry={retry} />}
          {status === "ready" && (latestArticles.length ? (
            <div className="article-grid">{latestArticles.map((article) => <ArticleCard key={article.id} article={article} lang={lang} onOpen={(slug) => setPage("article:" + slug)} />)}</div>
          ) : (
            <EmptyState
              lang={lang}
              title={rtl ? "لا توجد أخبار منشورة حاليًا" : "Aucune actualité publiée"}
              description={rtl ? "تابع الأقسام التحريرية لاكتشاف المواد الجديدة فور نشرها." : "Parcourez nos rubriques pour retrouver les nouvelles publications dès leur mise en ligne."}
            />
          ))}
        </div>
      </section>
      <section id="editorial-sections" className="category-section container">
        <div className="mb-6 flex items-end justify-between border-b border-slate-200 pb-4">
          <h2 className="m-0 text-2xl font-black tracking-tight text-midnight sm:text-3xl">{copy.categories}</h2>
        </div>
        <div className="editorial-category-grid grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {CATEGORIES.map((item) => (
            <CategoryCard
              key={item.slug}
              category={item}
              lang={lang}
              onSelect={() => setPage("category:" + item.slug)}
            />
          ))}
        </div>
      </section>

      <AdSlot lang={lang} placement="home_mid" />

      <section className="editorial-strip container">
        <div className="editorial-strip-icon"><Radio size={26} /></div>
        <div><span className="eyebrow">TAWFIQ MEDIA</span><h2>{rtl ? "من الخبر إلى الصورة… نضع المعلومة بين يديك." : "De l’information à l’image, au plus près de vous."}</h2></div>
        <button className="round-arrow" onClick={() => setPage("about")} aria-label={copy.discover}><Arrow size={20} /></button>
      </section>
    </>
  );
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
      <ArticleCollection lang={lang} category={detail.category} onOpen={(slug) => setPage("article:" + slug)} icon={Icon} />
    </main>
  );
}

function CategoryPage({ lang, copy, slug, setPage, onBack }) {
  const category = CATEGORIES.find((item) => item.slug === slug);
  if (!category) return <ListingPage lang={lang} copy={copy} page="news" setPage={setPage} />;
  return (
    <main className="inner-page container">
      <button
        type="button"
        onClick={onBack}
        className="mb-7 inline-flex min-h-10 items-center gap-2 rounded-full border border-slate-200 bg-white px-4 text-sm font-bold text-slate-600 shadow-sm transition hover:border-indigo-200 hover:text-royal"
      >
        {lang === "ar" ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}
        {lang === "ar" ? "كل الأقسام" : "Toutes les rubriques"}
      </button>
      <PageIntro title={category[lang]} icon={Newspaper} />
      <ArticleCollection lang={lang} category={slug} onOpen={(articleSlug) => setPage("article:" + articleSlug)} />
    </main>
  );
}

function ArticlePage({ lang, slug, setPage, onBack }) {
  const BackArrow = lang === "ar" ? ArrowRight : ArrowLeft;
  const [article, setArticle] = useState(null);
  const [status, setStatus] = useState("loading");
  const [copied, setCopied] = useState(false);
  const { articles: relatedArticles } = useArticles(lang, null, 8);
  const copyArticleLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  useEffect(() => {
    let active = true;
    setStatus("loading");
    getApi("/api/public/articles/" + encodeURIComponent(slug) + "?language=" + lang)
      .then((data) => { if (active) { setArticle(data.article || null); setStatus(data.article ? "ready" : "error"); } })
      .catch(() => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, [slug, lang]);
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
  },[article]);
  if (status === "loading") return <main className="inner-page container"><div className="feed-status" role="status">{lang === "ar" ? "جارٍ تحميل المادة الصحفية…" : "Chargement de l’article…"}</div></main>;
  if (status === "error" || !article) return <main className="inner-page container"><EmptyState lang={lang} title={lang === "ar" ? "المادة غير متاحة" : "Article indisponible"} description={lang === "ar" ? "قد يكون الرابط غير صحيح أو أن المادة لم تعد منشورة." : "Le lien est invalide ou l’article n’est plus publié."} icon={AlertCircle} /><button className="button-quiet back-button" onClick={onBack}>{lang === "ar" ? "رجوع" : "Retour"}</button></main>;
  const category = lang === "fr" ? article.category_fr : article.category_ar;
  const bodyParagraphs = String(article.body || "").split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  return (
    <main className="article-page container">
      <button className="article-back" onClick={onBack}><BackArrow size={16} /> {String(window.history.state?.from || "").startsWith("category:") ? (lang === "ar" ? "العودة إلى القسم" : "Retour à la rubrique") : (lang === "ar" ? "العودة إلى الأخبار" : "Retour aux actualités")}</button>
      <article className="article-detail">
        <div className="article-detail-meta">
          {category && <span className="article-category">{category}</span>}
          {article.is_breaking ? <span className="breaking-label">{lang === "ar" ? "عاجل" : "Urgent"}</span> : null}
          <span><Clock size={14} /> {formatDate(article.published_at, lang)}</span>
        </div>
        <h1>{article.title}</h1>
        {article.excerpt && <p className="article-lead">{article.excerpt}</p>}
        <div className="article-share-actions">
          <a aria-label={lang === "ar" ? "مشاركة الخبر على فيسبوك" : "Partager sur Facebook"} href={"https://www.facebook.com/sharer/sharer.php?u="+encodeURIComponent(window.location.href)} target="_blank" rel="noreferrer"><Facebook size={15}/> {lang==="ar"?"مشاركة":"Partager"}</a>
          <a aria-label={lang === "ar" ? "مشاركة الخبر عبر واتساب" : "Partager sur WhatsApp"} href={"https://wa.me/?text="+encodeURIComponent(article.title+" "+window.location.href)} target="_blank" rel="noreferrer"><MessageCircle size={15}/> WhatsApp</a>
          <button type="button" onClick={copyArticleLink}><Copy size={15}/> {copied ? (lang === "ar" ? "تم نسخ الرابط" : "Lien copié") : (lang==="ar"?"نسخ الرابط":"Copier le lien")}</button>
        </div>
        {article.cover_image_url && <img className="article-cover" src={article.cover_image_url} alt={article.title} loading="eager" decoding="async" />}
        {article.content_language && article.content_language !== lang && <p className="language-fallback-note">{lang === "ar" ? "هذه المادة متاحة حاليًا باللغة الفرنسية فقط." : "Cet article est actuellement disponible en arabe uniquement."}</p>}
        <div className="article-body">{bodyParagraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
        {Array.isArray(article.videos) && article.videos.length > 0 && (
          <section className="article-attached-videos">
            <h2>{lang === "ar" ? "مواد مرئية مرتبطة" : "Vidéos associées"}</h2>
            <VideosInline videos={article.videos} lang={lang} />
          </section>
        )}
      </article>
      {relatedArticles.filter((item) => item.slug !== slug).length > 0 && (
        <section className="article-related">
          <SectionHeading
            eyebrow={lang === "ar" ? "اقرأ أيضًا" : "À LIRE AUSSI"}
            title={lang === "ar" ? "مواد ذات صلة" : "À découvrir"}
            lang={lang}
          />
          <div className="article-grid">
            {relatedArticles.filter((item) => item.slug !== slug).slice(0, 3).map((item) => (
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
      <div className="video-frame">
        {embed?.type === "local" ? <video src={embed.src} controls preload="metadata" /> :
          embed?.type === "iframe" ? <iframe src={embed.src} title={video.title || "Tawfiq Media"} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen /> :
          <a href={video.external_url} target="_blank" rel="noreferrer"><Play size={28} /></a>}
      </div>
      <div className="video-card-copy"><strong>{video.title || (lang === "ar" ? "فيديو" : "Vidéo")}</strong></div>
    </article>;
  })}</div>;
}

function VideosListingPage({ lang, setPage }) {
  return <main className="inner-page container"><PageIntro title={lang === "ar" ? "الفيديوهات" : "Vidéos"} icon={Play} /><VideosPage lang={lang} onOpen={(slug) => setPage("article:" + slug)} /></main>;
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
      <PageIntro title={copy.teamTitle} icon={Users} />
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
  const [searchArticles, setSearchArticles] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  useEffect(() => { setMenuOpen(false); setSearchOpen(false); setQuery(""); }, [page]);
  useEffect(() => { const close = event => { if (event.key === "Escape") { setMenuOpen(false); setSearchOpen(false); } }; window.addEventListener("keydown", close); return () => window.removeEventListener("keydown", close); }, []);
  const rtl = lang === "ar";
  const DirectionArrow = rtl ? ArrowLeft : ArrowRight;
  useEffect(() => {
    if (!searchOpen) return;
    let active = true;
    setSearchLoading(true);
    setSearchError(false);
    getApi("/api/public/articles?language=" + lang + "&limit=50")
      .then((data) => { if (active) setSearchArticles(Array.isArray(data.articles) ? data.articles : []); })
      .catch(() => { if (active) { setSearchArticles([]); setSearchError(true); } })
      .finally(() => { if (active) setSearchLoading(false); });
    return () => { active = false; };
  }, [searchOpen, lang]);
  const matching = searchArticles.filter((item) => {
    const value = (item.title || "") + " " + (item.excerpt || "") + " " + (item.category_ar || "") + " " + (item.category_fr || "");
    return query.trim() && value.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  }).slice(0, 8);
  const navigate = (id) => {
    setPage(id);
    setMenuOpen(false);
    setSearchOpen(false);
    setQuery("");

  };
  const activeSection = /^(category|article):/.test(page) ? "news" : page.split(":")[0];
  return (
    <header className="site-header">
      <div className="topline"><div className="container topline-inner">
        <time className="edition-date" dateTime={new Date().toISOString().slice(0,10)}>{new Intl.DateTimeFormat(rtl ? "ar-MR" : "fr-FR", { weekday:"long", day:"numeric", month:"long", timeZone:"Africa/Nouakchott" }).format(new Date())}</time>
        <div className="topline-actions">
          <a href={BRAND.facebook} target="_blank" rel="noreferrer" aria-label="Facebook"><Facebook size={15} /></a>
          <a href={"https://wa.me/" + BRAND.phoneInternational.replace("+", "")} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle size={15} /></a>
          <button className="theme-button" type="button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={rtl ? (theme === "dark" ? "الوضع الفاتح" : "الوضع الداكن") : (theme === "dark" ? "Mode clair" : "Mode sombre")} aria-pressed={theme === "dark"}>{theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}</button>
          <button className="language-button" onClick={() => setLang(rtl ? "fr" : "ar")}><Globe2 size={15} /> {copy.language}</button>
        </div>
      </div></div>
      <div className="container masthead">
        <button className="mobile-menu-button" onClick={() => {setMenuOpen(!menuOpen); setSearchOpen(false);}} aria-label={menuOpen ? copy.close : copy.open} aria-expanded={menuOpen} aria-controls="site-navigation">{menuOpen ? <X /> : <Menu />}</button>
        <button className="brand-button" onClick={() => navigate("home")} aria-label="Tawfiq Media home"><BrandMark /></button>
        <button className="search-button" onClick={() => {setSearchOpen(!searchOpen); setMenuOpen(false);}} aria-label={rtl ? "بحث" : "Recherche"} aria-expanded={searchOpen} aria-controls="site-search">{searchOpen ? <X /> : <Search />}</button>
      </div>
      {searchOpen && (
        <div className="search-panel" id="site-search">
          <div className="container search-panel-inner" role="search">
            <Search size={19} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={rtl ? "ابحث في الأخبار والتقارير…" : "Rechercher dans les actualités…"}
              aria-label={rtl ? "ابحث في الأخبار والتقارير" : "Rechercher dans les actualités"}
              autoComplete="off"
              autoFocus
            />
            {query && <button type="button" className="search-clear" onClick={() => setQuery("")} aria-label={rtl ? "مسح البحث" : "Effacer la recherche"}><X size={17} /></button>}
            {searchLoading && <span className="search-loading" role="status">{rtl ? "جارٍ التحميل…" : "Chargement…"}</span>}
            {query.trim() ? (
              <div className="search-results" role="region" aria-label={rtl ? "نتائج البحث" : "Résultats de recherche"}>
                {matching.map((article) => {
                  const category = rtl ? article.category_ar : article.category_fr;
                  return (
                    <button className="search-result" type="button" key={article.id} onClick={() => navigate("article:" + article.slug)}>
                      {article.cover_image_url ? <img src={article.cover_image_url} alt="" loading="lazy" /> : <span className="search-result-placeholder"><Newspaper size={19} /></span>}
                      <span className="search-result-copy">
                        <strong>{article.title}</strong>
                        <small>{category || (rtl ? "أخبار" : "Actualités")} · {formatDate(article.published_at, lang)}</small>
                        {article.excerpt && <span>{article.excerpt}</span>}
                      </span>
                      <DirectionArrow size={16} aria-hidden="true" />
                    </button>
                  );
                })}
                {!searchLoading && !matching.length && <p role="status">{searchError ? (rtl ? "تعذر الاتصال. أغلق البحث وحاول مجددًا." : "Connexion impossible. Rouvrez la recherche pour réessayer.") : (rtl ? "لا توجد نتائج مطابقة. جرّب كلمة أخرى." : "Aucun résultat. Essayez un autre terme.")}</p>}
              </div>
            ) : (
              <p className="search-hint">{rtl ? "اكتب كلمة أو اسم قسم للعثور على الأخبار." : "Saisissez un mot ou une rubrique pour trouver des actualités."}</p>
            )}
          </div>
        </div>
      )}
      <nav id="site-navigation" aria-label={rtl ? "القائمة الرئيسية" : "Navigation principale"} className={"nav-wrap" + (menuOpen ? " nav-wrap--open" : "")}>
        <div className="container nav-inner">
          {NAVIGATION.filter((item) => item.id !== "contact").map((item) => <button key={item.id} type="button" aria-current={activeSection === item.id ? "page" : undefined} className={activeSection === item.id ? "nav-item active" : "nav-item"} onClick={() => navigate(item.id)}>{item[lang]}</button>)}
          <button className="nav-contact" onClick={() => navigate("contact")}>{rtl ? "تواصل معنا" : "Nous contacter"} <ArrowUpLeft size={16} /></button>
        </div>
      </nav>
    </header>
  );
}

function Footer({ lang, copy, setPage }) {
  const rtl = lang === "ar";
  const navigate = (id) => { setPage(id); };
  return (
    <footer className="site-footer">
      <div className="container footer-main">
        <div className="footer-brand"><BrandMark inverse /><div className="footer-socials"><a href={BRAND.facebook} target="_blank" rel="noreferrer" aria-label="Facebook"><Facebook /></a><a href={"https://wa.me/" + BRAND.phoneInternational.replace("+", "")} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle /></a></div></div>
        <div className="footer-links"><h3>{rtl ? "روابط الموقع" : "Navigation"}</h3>{NAVIGATION.map((item) => <button key={item.id} onClick={() => navigate(item.id)}>{item[lang]}</button>)}</div>
        <div className="footer-contact"><h3>{copy.contact}</h3><a href={BRAND.facebook} target="_blank" rel="noreferrer"><Facebook size={16} /> Facebook</a><a href={"https://wa.me/" + BRAND.phoneInternational.replace("+", "")} target="_blank" rel="noreferrer"><MessageCircle size={16} /> WhatsApp</a><a href={"tel:" + BRAND.phoneInternational}><Phone size={16} /> <span dir="ltr">{BRAND.phone}</span></a></div>
      </div>
      <div className="container footer-bottom"><span>© {new Date().getFullYear()} TAWFIQ MEDIA. {copy.rights}.</span></div>
    </footer>
  );
}

function routeFromLocation(){
 const pp=window.location.pathname.replace(/^\/+|\/+$/g,"").split("/").filter(Boolean);
 const valid=["home","news","reports","programs","videos","team","about","contact"];
 if(pp[0]==="article"&&pp[1])return "article:"+decodeURIComponent(pp.slice(1).join("/"));
 if(pp[0]==="category"&&pp[1])return "category:"+decodeURIComponent(pp.slice(1).join("/"));
 if(valid.includes(pp[0]))return pp[0];
 const hp=window.location.hash.replace(/^#\/?/,"").split("/").filter(Boolean);
 if(hp[0]==="article"&&hp[1])return "article:"+decodeURIComponent(hp.slice(1).join("/"));
 if(hp[0]==="category"&&hp[1])return "category:"+decodeURIComponent(hp.slice(1).join("/"));
 return valid.includes(hp[0])?hp[0]:"home";
}
function pathForPage(page){
 if(page.startsWith("article:"))return "/article/"+encodeURIComponent(page.slice(8));
 if(page.startsWith("category:"))return "/category/"+encodeURIComponent(page.slice(9));
 return page==="home"?"/":"/"+page;
}

export default function App() {
  const isAdminPage = window.location.pathname === "/admin" || window.location.pathname === "/admin/";
  const [lang, setLang] = useState(() => { try { return localStorage.getItem("tawfiq-lang") === "fr" ? "fr" : "ar"; } catch { return "ar"; } });
  const [theme, setTheme] = useState(() => { try { const saved = localStorage.getItem("tawfiq-theme"); if (saved === "light" || saved === "dark") return saved; } catch {} return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; });
  useEffect(() => { document.documentElement.dataset.theme = isAdminPage ? "light" : theme; try { localStorage.setItem("tawfiq-theme", theme); localStorage.setItem("tawfiq-lang", lang); } catch {} }, [theme, lang, isAdminPage]);
  const [page, setPageState] = useState(routeFromLocation);
  const pageRef = useRef(page);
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
    const routeLabel = page.startsWith("article:") ? (rtl ? "خبر" : "Article") :
      page.startsWith("category:") ? (rtl ? "القسم" : "Rubrique") : (copy[page] || copy.home);
    document.title = routeLabel + " | " + (rtl ? "التوفيق ميديا" : "Tawfiq Media");
    const description=rtl?"التوفيق ميديا: أخبار موريتانيا والعالم، تقارير وتحقيقات وبرامج بالعربية والفرنسية.":"Tawfiq Media : actualités de Mauritanie et du monde, reportages et émissions en arabe et en français.";
    setMetaContent('meta[name="description"]',description,"name","description");
    setMetaContent('meta[property="og:title"]',document.title,"property","og:title");
    setMetaContent('meta[property="og:description"]',description,"property","og:description");
    setMetaContent('meta[property="og:type"]',"website","property","og:type");
    setMetaContent('meta[property="og:url"]',window.location.origin+window.location.pathname,"property","og:url");
    setCanonicalUrl(window.location.origin+window.location.pathname);
  }, [lang, rtl, page, copy, isAdminPage]);
  useEffect(() => {
    if(window.location.pathname.startsWith("/admin"))return;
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

      pageRef.current = nextPage;
      setPageState(nextPage);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          window.scrollTo({ top: nextScrollY, left: 0, behavior: "auto" });
        });
      });
    };

    window.addEventListener("popstate", restoreRoute);
    
    return () => {
      window.removeEventListener("popstate", restoreRoute);
      
      window.history.scrollRestoration = previousRestoration;
    };
  }, [isAdminPage]);
  if (isAdminPage) return <AdminPage />;
  let content;
  if (page.startsWith("article:")) content = <ArticlePage key={page + lang} slug={page.slice(8)} lang={lang} setPage={setPage} onBack={() => goBack("news")} />;
   else if (page.startsWith("category:")) content = <CategoryPage lang={lang} copy={copy} slug={page.slice(9)} setPage={setPage} onBack={() => { if (window.history.state?.from === "home") { window.history.back(); } else { setPage("home"); requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("editorial-sections")?.scrollIntoView({block:"start"}))); } }} />;
  else if (["news", "reports", "programs"].includes(page)) content = <ListingPage lang={lang} copy={copy} page={page} setPage={setPage} />;
  else if (page === "videos") content = <VideosListingPage lang={lang} setPage={setPage} />;
  else if (page === "team") content = <TeamPage lang={lang} copy={copy} />;
  else if (page === "about") content = <AboutPage lang={lang} copy={copy} />;
  else if (page === "contact") content = <ContactPage lang={lang} copy={copy} />;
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
