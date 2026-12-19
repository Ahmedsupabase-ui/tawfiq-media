import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpLeft,
  BookOpen,
  Check,
  ChevronDown,
  Clapperboard,
  Facebook,
  FileText,
  Globe2,
  Menu,
  MessageCircle,
  Newspaper,
  Phone,
  Play,
  Radio,
  Search,
  Send,
  X,
} from "lucide-react";
import { BRAND, CATEGORIES, COPY, NAVIGATION, TEAM } from "./data/site.js";

function BrandMark({ compact = false }) {
  return (
    <div className={`brand-lockup ${compact ? "brand-lockup--compact" : ""}`}>
      <img src="/tawfiq-mark.svg" alt="التوفيق ميديا | TAWFIQ MEDIA" className="brand-image" />
    </div>
  );
}

function SectionHeading({ eyebrow, title, description, action, onAction, rtl }) {
  return (
    <div className="section-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {action && (
        <button className="text-link" onClick={onAction}>
          {action} {rtl ? <ArrowLeft size={17} /> : <ArrowRight size={17} />}
        </button>
      )}
    </div>
  );
}

function EmptyState({ copy, rtl, icon: Icon = Newspaper }) {
  return (
    <div className="empty-state">
      <div className="empty-state-icon"><Icon size={25} strokeWidth={1.6} /></div>
      <h3>{copy.noContent}</h3>
      <p>{copy.noContentText}</p>
    </div>
  );
}

function Header({ lang, setLang, page, setPage, copy }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const rtl = lang === "ar";

  const navigate = (id) => {
    setPage(id);
    setMenuOpen(false);
    setSearchOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <header className="site-header">
      <div className="topline">
        <div className="container topline-inner">
          <span className="topline-note"><span className="live-dot" /> {copy.editorial}</span>
          <div className="topline-actions">
            <a href={BRAND.facebook} target="_blank" rel="noreferrer" aria-label="Facebook"><Facebook size={15} /></a>
            <a href={`https://wa.me/${BRAND.phoneInternational.replace("+", "")}`} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle size={15} /></a>
            <button className="language-button" onClick={() => setLang(rtl ? "fr" : "ar")} aria-label="Change language">
              <Globe2 size={15} /> {copy.language}
            </button>
          </div>
        </div>
      </div>

      <div className="container masthead">
        <button className="mobile-menu-button" onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen ? copy.close : copy.open}>
          {menuOpen ? <X /> : <Menu />}
        </button>
        <button className="brand-button" onClick={() => navigate("home")} aria-label="Tawfiq Media home">
          <BrandMark />
        </button>
        <div className="masthead-center">
          <span>{rtl ? "منصة إعلامية" : "MÉDIA & INFORMATION"}</span>
          <span className="masthead-rule" />
          <span>{rtl ? "الأخبار · التقارير · البرامج" : "ACTUALITÉS · REPORTAGES · ÉMISSIONS"}</span>
        </div>
        <button className="search-button" onClick={() => setSearchOpen(!searchOpen)} aria-label={rtl ? "بحث" : "Recherche"}>
          {searchOpen ? <X /> : <Search />}
        </button>
      </div>

      {searchOpen && (
        <div className="search-panel">
          <div className="container search-panel-inner">
            <Search size={18} />
            <span>{rtl ? "سيتم تفعيل البحث عند إضافة المحتوى." : "La recherche sera disponible après l’ajout des contenus."}</span>
          </div>
        </div>
      )}

      <nav className={`nav-wrap ${menuOpen ? "nav-wrap--open" : ""}`}>
        <div className="container nav-inner">
          {NAVIGATION.map((item) => (
            <button key={item.id} className={page === item.id ? "nav-item active" : "nav-item"} onClick={() => navigate(item.id)}>
              {item[lang]}
            </button>
          ))}
          <button className="nav-contact" onClick={() => navigate("contact")}>
            {rtl ? "تواصل معنا" : "Nous contacter"} <ArrowUpLeft size={16} />
          </button>
        </div>
      </nav>
    </header>
  );
}

function HomePage({ lang, copy, setPage }) {
  const rtl = lang === "ar";
  const Arrow = rtl ? ArrowLeft : ArrowRight;
  return (
    <>
      <section className="hero container">
        <div className="hero-copy">
          <div className="hero-kicker"><span className="kicker-line" />{copy.heroEyebrow}</div>
          <h1>{copy.heroTitle}<br /><em>{copy.heroTitleAccent}</em></h1>
          <p className="hero-description">{copy.heroText}</p>
          <div className="hero-actions">
            <button className="button-primary" onClick={() => setPage("news")}>{copy.exploreNews} <Arrow size={18} /></button>
            <button className="button-quiet" onClick={() => setPage("about")}>{copy.discover}</button>
          </div>
          <div className="hero-meta">
            <span><Check size={15} /> {rtl ? "العربية والفرنسية" : "Arabe & français"}</span>
            <span><Globe2 size={15} /> {rtl ? "تغطية إعلامية" : "Couverture médiatique"}</span>
          </div>
        </div>
        <div className="hero-art" aria-label="Tawfiq Media">
          <div className="hero-orbit orbit-one" />
          <div className="hero-orbit orbit-two" />
          <div className="hero-glow" />
          <div className="hero-emblem">
            <BrandMark compact />
            </div>
          <span className="art-label art-label-top">{rtl ? "خبر" : "INFO"}</span>
          <span className="art-label art-label-bottom">{rtl ? "صورة" : "IMAGE"}</span>
        </div>
      </section>

      <section className="category-section container">
        <SectionHeading
          eyebrow={rtl ? "اكتشف المحتوى" : "EXPLORER"}
          title={copy.categories}
          description={copy.categoriesText}
        />
        <div className="category-grid">
          {CATEGORIES.map((item) => (
            <button key={item.slug} className="category-card" onClick={() => setPage(`category:${item.slug}`)}>
              <span className="category-number">{item.number}</span>
              <strong>{item[lang]}</strong>
              <span className="category-arrow"><Arrow size={17} /></span>
            </button>
          ))}
        </div>
      </section>

      <HomeLatest lang={lang} copy={copy} setPage={setPage} />

      <section className="partner-promo container" aria-label={rtl ? "الإعلانات والشراكات" : "Publicité et partenariats"}>
        <div className="partner-promo-copy">
          <span className="partner-promo-kicker">{rtl ? "مساحة للإعلان والشراكة" : "PUBLICITÉ & PARTENARIATS"}</span>
          <h2>{rtl ? "اجعل علامتك التجارية أقرب إلى جمهور التوفيق ميديا." : "Rapprochez votre marque du public de Tawfiq Media."}</h2>
          <p>{rtl ? "مساحة مخصصة لإعلانات الشركات والمؤسسات والمبادرات، مع إبراز واضح للمحتوى الإعلاني." : "Un espace dédié aux entreprises, institutions et initiatives, avec une identification claire des contenus sponsorisés."}</p>
        </div>
        <a className="partner-promo-link" href={`https://wa.me/${BRAND.phoneInternational.replace("+", "")}?text=${encodeURIComponent(rtl ? "السلام عليكم، أود الاستفسار عن الإعلان والشراكة مع التوفيق ميديا." : "Bonjour, je souhaite obtenir des informations sur la publicité et les partenariats avec Tawfiq Media.")}`} target="_blank" rel="noreferrer">
          {rtl ? "اطلب مساحة إعلانية" : "Demander un espace publicitaire"} <ArrowUpLeft size={17}/>
        </a>
      </section>

      <section className="editorial-strip container">
        <div className="editorial-strip-icon"><Radio size={26} /></div>
        <div>
          <span className="eyebrow">{rtl ? "التوفيق ميديا" : "TAWFIQ MEDIA"}</span>
          <h2>{rtl ? "من الخبر إلى الصورة… نضع المعلومة بين يديك." : "De l’information à l’image, au plus près de vous."}</h2>
        </div>
        <button className="round-arrow" onClick={() => setPage("about")} aria-label={copy.discover}><Arrow size={20} /></button>
      </section>
    </>
  );
}

const PUBLIC_API = (import.meta.env.VITE_TAWFIQ_API_URL || "https://tawfiq-media-api.tawfiq-media-news.workers.dev").replace(/\/$/, "");

function formatPublicDate(value, lang) {
  if (!value) return "";
  const date = new Date(value.includes("T") ? value : value.replace(" ", "T") + "Z");
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(lang === "ar" ? "ar-MR" : "fr-FR", { dateStyle: "medium" }).format(date);
}


function ArticleVideoPlayer({ video, rtl }) {
  if (video?.is_local && video.video_url) {
    return (
      <div className="public-video-player">
        <video controls playsInline preload="metadata" poster={video.cover_image_url || undefined}>
          <source src={video.video_url} type={video.content_type || "video/mp4"} />
          {rtl ? "متصفحك لا يدعم تشغيل الفيديو." : "Votre navigateur ne prend pas en charge la lecture vidéo."}
        </video>
      </div>
    );
  }
  if (video?.provider === "facebook" && video.external_url) {
    const embedUrl = new URL("https://www.facebook.com/plugins/video.php");
    embedUrl.searchParams.set("href", video.external_url);
    embedUrl.searchParams.set("show_text", "false");
    embedUrl.searchParams.set("width", "1280");
    return (
      <div className="public-video-player public-video-player--embed">
        <iframe
          src={embedUrl.toString()}
          title={video.title || (rtl ? "فيديو فيسبوك" : "Vidéo Facebook")}
          loading="lazy"
          allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
          allowFullScreen
        />
      </div>
    );
  }
  if (video?.external_url) {
    return <a className="public-video-fallback" href={video.external_url} target="_blank" rel="noreferrer">
      <Play size={18} /> {rtl ? "مشاهدة الفيديو" : "Regarder la vidéo"}
    </a>;
  }
  return null;
}

function ArticleFeed({ lang, copy, categorySlug = null, title, text, tag, Icon, setPage }) {
  const rtl = lang === "ar";
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError("");
    setSelected(null);
    const params = new URLSearchParams({ language: lang, limit: "30" });
    if (categorySlug) params.set("category", categorySlug);
    fetch(PUBLIC_API + "/api/public/articles?" + params.toString(), { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "news_fetch_failed");
        return data;
      })
      .then((data) => { if (active) setArticles(Array.isArray(data.articles) ? data.articles : []); })
      .catch((err) => {
        if (active && err.name !== "AbortError") setError(rtl ? "تعذر تحميل الأخبار الآن. حاول تحديث الصفحة." : "Impossible de charger les actualités. Réessayez.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [lang, categorySlug, rtl]);

  async function openArticle(item) {
    setDetailLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ language: lang });
      const response = await fetch(PUBLIC_API + "/api/public/articles/" + encodeURIComponent(item.slug) + "?" + params.toString());
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.article) throw new Error(data.error || "article_not_found");
      setSelected(data.article);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError(rtl ? "تعذر فتح الخبر. حاول مرة أخرى." : "Impossible d’ouvrir l’article.");
    } finally {
      setDetailLoading(false);
    }
  }

  if (selected) {
    return (
      <main className="inner-page container">
        <button className="button-quiet public-back-button" onClick={() => setSelected(null)}>
          {rtl ? "العودة إلى الأخبار" : "Retour aux actualités"} {rtl ? <ArrowRight size={17}/> : <ArrowLeft size={17}/>}
        </button>
        <article className="public-article-detail">
          <div className="public-article-meta">
            {selected.is_breaking ? <span className="public-breaking">{rtl ? "خبر عاجل" : "URGENT"}</span> : null}
            <span>{rtl ? selected.category_ar : selected.category_fr}</span>
            <time>{formatPublicDate(selected.published_at, lang)}</time>
          </div>
          <h1>{selected.title}</h1>
          {selected.cover_image_url && <img className="public-article-detail-image" src={selected.cover_image_url} alt={selected.title} loading="eager" />}
          {Array.isArray(selected.videos) && selected.videos.map((video) => <ArticleVideoPlayer key={video.id} video={video} rtl={rtl} />)}
          {selected.excerpt && <p className="public-article-excerpt">{selected.excerpt}</p>}
          <div className="public-article-body" dir={selected.content_language === "fr" ? "ltr" : "rtl"}>
            {(selected.body || "").split(/\n{2,}/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
          </div>
        </article>
      </main>
    );
  }

  return (
    <main className="inner-page container">
      <div className="page-intro">
        <div className="page-intro-icon"><Icon size={26}/></div>
        <span className="eyebrow">{tag}</span>
        <h1>{title}</h1>
        <p>{text}</p>
      </div>
      {error && <div className="public-feed-error" role="alert">{error}</div>}
      {loading ? (
        <div className="public-feed-state">{rtl ? "جارٍ تحميل الأخبار…" : "Chargement des actualités…"}</div>
      ) : articles.length === 0 ? (
        <EmptyState copy={copy} rtl={rtl} icon={Icon}/>
      ) : (
        <section className="public-article-grid" aria-label={title}>
          {articles.map((article) => (
            <article className="public-article-card" key={article.id}>
              {article.cover_image_url && <img className="public-article-image" src={article.cover_image_url} alt={article.title} loading="lazy" />}
              <div className="public-article-meta">
                {article.is_breaking ? <span className="public-breaking">{rtl ? "عاجل" : "URGENT"}</span> : null}
                <span>{rtl ? article.category_ar : article.category_fr}</span>
                {Number(article.video_count) > 0 && <span className="public-video-badge"><Play size={12} /> {rtl ? "يتضمن فيديو" : "Vidéo"}</span>}
                <time>{formatPublicDate(article.published_at, lang)}</time>
              </div>
              <h2>{article.title}</h2>
              {article.excerpt && <p>{article.excerpt}</p>}
              <button className="public-read-link" type="button" onClick={() => openArticle(article)} disabled={detailLoading}>
                {detailLoading ? (rtl ? "جارٍ الفتح…" : "Ouverture…") : (rtl ? "اقرأ الخبر" : "Lire l’article")}
                {rtl ? <ArrowLeft size={16}/> : <ArrowRight size={16}/>}
              </button>
            </article>
          ))}
        </section>
      )}
      <button className="button-quiet back-button" onClick={() => setPage("home")}>
        {copy.backHome} {rtl ? <ArrowRight size={17}/> : <ArrowLeft size={17}/>}
      </button>
    </main>
  );
}


function HomeLatest({ lang, copy, setPage }) {
  const rtl = lang === "ar";
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    fetch(PUBLIC_API + "/api/public/articles?" + new URLSearchParams({ language: lang, limit: "4" }), { signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("news_fetch_failed")))
      .then((data) => setArticles(Array.isArray(data.articles) ? data.articles : []))
      .catch((error) => { if (error.name !== "AbortError") setArticles([]); })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [lang]);

  return (
    <section className="latest-section">
      <div className="container">
        <SectionHeading
          eyebrow={rtl ? "من غرفة الأخبار" : "LA RÉDACTION"}
          title={copy.latest}
          description={copy.latestText}
          action={copy.allNews}
          onAction={() => setPage("news")}
          rtl={rtl}
        />
        {loading ? (
          <div className="public-feed-state">{rtl ? "جارٍ تحميل أحدث الأخبار…" : "Chargement des actualités…"}</div>
        ) : articles.length === 0 ? (
          <EmptyState copy={copy} rtl={rtl} />
        ) : (
          <div className="home-latest-grid">
            {articles.map((article) => (
              <button className="home-latest-card" key={article.id} type="button" onClick={() => setPage("article:" + article.slug)}>
                {article.cover_image_url && <img src={article.cover_image_url} alt="" loading="lazy" />}
                <span className="home-latest-meta">
                  <span>{rtl ? article.category_ar : article.category_fr}</span>
                  {Number(article.video_count) > 0 && <span className="public-video-badge"><Play size={11} /> {rtl ? "فيديو" : "Vidéo"}</span>}
                </span>
                <strong>{article.title}</strong>
                {article.excerpt && <small>{article.excerpt}</small>}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}


function ArticleDetailPage({ lang, slug, setPage }) {
  const rtl = lang === "ar";
  const [article, setArticle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ language: lang });
    fetch(PUBLIC_API + "/api/public/articles/" + encodeURIComponent(slug) + "?" + params.toString(), { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.article) throw new Error(data.error || "article_not_found");
        return data.article;
      })
      .then(setArticle)
      .catch((err) => {
        if (err.name !== "AbortError") setError(rtl ? "تعذر فتح الخبر. حاول مرة أخرى." : "Impossible d’ouvrir l’article.");
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [lang, slug, rtl]);

  if (loading) return <main className="inner-page container"><div className="public-feed-state">{rtl ? "جارٍ فتح الخبر…" : "Ouverture de l’article…"}</div></main>;
  if (error || !article) return <main className="inner-page container"><div className="public-feed-error">{error || (rtl ? "لم نعثر على الخبر." : "Article introuvable.")}</div><button className="button-quiet" onClick={() => setPage("news")}>{rtl ? "العودة إلى الأخبار" : "Retour aux actualités"}</button></main>;

  return (
    <main className="inner-page container">
      <button className="button-quiet public-back-button" onClick={() => setPage("news")}>
        {rtl ? "العودة إلى الأخبار" : "Retour aux actualités"} {rtl ? <ArrowRight size={17}/> : <ArrowLeft size={17}/>}
      </button>
      <article className="public-article-detail">
        <div className="public-article-meta">
          {article.is_breaking ? <span className="public-breaking">{rtl ? "خبر عاجل" : "URGENT"}</span> : null}
          <span>{rtl ? article.category_ar : article.category_fr}</span>
          <time>{formatPublicDate(article.published_at, lang)}</time>
        </div>
        <h1>{article.title}</h1>
        {article.cover_image_url && <img className="public-article-detail-image" src={article.cover_image_url} alt={article.title} loading="eager" />}
        {Array.isArray(article.videos) && article.videos.map((video) => <ArticleVideoPlayer key={video.id} video={video} rtl={rtl} />)}
        {article.excerpt && <p className="public-article-excerpt">{article.excerpt}</p>}
        <div className="public-article-body" dir={article.content_language === "fr" ? "ltr" : "rtl"}>
          {(article.body || "").split(/\n{2,}/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
        </div>
      </article>
    </main>
  );
}

function VideoFeed({ lang, copy, title, text, tag, Icon, setPage }) {
  const rtl = lang === "ar";
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true); setError("");
    const params = new URLSearchParams({ language: lang });
    fetch(PUBLIC_API + "/api/public/videos?" + params.toString(), { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "videos_fetch_failed");
        return data;
      })
      .then((data) => { if (active) setVideos(Array.isArray(data.videos) ? data.videos : []); })
      .catch((err) => {
        if (active && err.name !== "AbortError") setError(rtl ? "تعذر تحميل الفيديوهات الآن." : "Impossible de charger les vidéos.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [lang, rtl]);
  return (
    <main className="inner-page container">
      <div className="page-intro"><div className="page-intro-icon"><Icon size={26}/></div><span className="eyebrow">{tag}</span><h1>{title}</h1><p>{text}</p></div>
      {error && <div className="public-feed-error" role="alert">{error}</div>}
      {loading ? <div className="public-feed-state">{rtl ? "جارٍ تحميل الفيديوهات…" : "Chargement des vidéos…"}</div> :
        videos.length === 0 ? <EmptyState copy={copy} rtl={rtl} icon={Icon}/> :
        <section className="public-video-grid">{videos.map((video) => (
          <article className="public-video-card" key={video.id}>
            <div className="public-article-meta"><span>{video.provider.toUpperCase()}</span><time>{formatPublicDate(video.created_at,lang)}</time></div>
            <ArticleVideoPlayer video={video} rtl={rtl} />
            <h2>{video.title || video.article_title || (rtl ? "فيديو توفيق ميديا" : "Vidéo Tawfiq Media")}</h2>
            {video.article_title && <p>{rtl ? "مرتبط بالخبر: " : "Lié à l’article : "}{video.article_title}</p>}
            <a className="public-read-link" href={video.article_slug ? "#/news" : video.external_url} onClick={video.article_slug ? (event) => { event.preventDefault(); setPage("news"); } : undefined}>
              {rtl ? "العودة إلى الأخبار" : "Retour aux actualités"} {rtl ? <ArrowLeft size={16}/> : <ArrowRight size={16}/>}
            </a>
          </article>
        ))}</section>}
      <button className="button-quiet back-button" onClick={() => setPage("home")}>{copy.backHome} {rtl ? <ArrowRight size={17}/> : <ArrowLeft size={17}/>}</button>
    </main>
  );
}

function ListingPage({ lang, copy, page, setPage }) {
  const rtl = lang === "ar";
  const details = {
    news: { title: copy.news, text: copy.latestText, icon: Newspaper, tag: rtl ? "المستجدات" : "ACTUALITÉS" },
    reports: { title: copy.reports, text: copy.reportsText, icon: FileText, tag: rtl ? "ملفات صحفية" : "DOSSIERS" },
    programs: { title: copy.programs, text: copy.programsText, icon: Clapperboard, tag: rtl ? "برامج وحوارات" : "ÉMISSIONS" },
    videos: { title: copy.videos, text: copy.videosText, icon: Play, tag: rtl ? "مكتبة الفيديو" : "VIDÉOS" },
  }[page];
  const Icon = details.icon;
  if (page === "news") return <ArticleFeed lang={lang} copy={copy} title={details.title} text={details.text} tag={details.tag} Icon={Icon} setPage={setPage}/>;
  if (page === "reports") return <ArticleFeed lang={lang} copy={copy} categorySlug="investigations" title={details.title} text={details.text} tag={details.tag} Icon={Icon} setPage={setPage}/>;
  if (page === "videos") return <VideoFeed lang={lang} copy={copy} title={details.title} text={details.text} tag={details.tag} Icon={Icon} setPage={setPage}/>;
  return (
    <main className="inner-page container">
      <div className="page-intro"><div className="page-intro-icon"><Icon size={26}/></div><span className="eyebrow">{details.tag}</span><h1>{details.title}</h1><p>{details.text}</p></div>
      <EmptyState copy={copy} rtl={rtl} icon={Icon}/>
      <button className="button-quiet back-button" onClick={() => setPage("home")}>{copy.backHome} {rtl ? <ArrowRight size={17}/> : <ArrowLeft size={17}/>}</button>
    </main>
  );
}

function CategoryPage({ lang, copy, slug, setPage }) {
  const rtl = lang === "ar";
  const category = CATEGORIES.find((item) => item.slug === slug);
  if (!category) return <ListingPage lang={lang} copy={copy} page="news" setPage={setPage}/>;
  return <ArticleFeed lang={lang} copy={copy} categorySlug={slug} title={category[lang]} text={rtl ? "تابع آخر المواد المنشورة في هذا القسم." : "Retrouvez les dernières publications de cette rubrique."} tag={`${copy.section} · ${category.number}`} Icon={Newspaper} setPage={setPage}/>;
}

function AboutPage({ lang, copy }) {
  const rtl = lang === "ar";
  return (
    <main className="inner-page container">
      <div className="page-intro">
        <span className="eyebrow">{copy.aboutEyebrow}</span>
        <h1>{copy.aboutTitle}</h1>
        <p>{copy.aboutText}</p>
      </div>
      <div className="about-panel">
        <div className="about-panel-symbol"><BookOpen size={32} /></div>
        <p>{copy.aboutNote}</p>
        <div className="about-languages">
          <span>العربية</span><span>Français</span>
        </div>
      </div>
      <div className="about-categories">
        {CATEGORIES.slice(0, 4).map((cat) => <span key={cat.slug}>{cat[lang]}</span>)}
        {CATEGORIES.slice(4).map((cat) => <span key={cat.slug}>{cat[lang]}</span>)}
      </div>
    </main>
  );
}


function TeamPage({ lang }) {
  const rtl = lang === "ar";
  return (
    <main className="inner-page container team-page">
      <div className="page-intro">
        <span className="eyebrow">{rtl ? "غرفة الأخبار · التوفيق ميديا" : "RÉDACTION · TAWFIQ MEDIA"}</span>
        <h1>{rtl ? "طاقم موقع التوفيق ميديا" : "L’équipe de Tawfiq Media"}</h1>
        <p>{rtl ? "فريق العمل المسؤول عن إعداد الأخبار والتقارير والتغطيات الإعلامية وإنتاج المحتوى المرئي." : "Les membres de l’équipe chargés de l’actualité, des reportages et de la production audiovisuelle."}</p>
      </div>
      <section className="team-grid" aria-label={rtl ? "أعضاء الطاقم" : "Membres de l’équipe"}>
        {TEAM.map((member, index) => (
          <article className="team-card" key={member.name}>
            <div className="team-card-top">
              <span className="team-card-number">{String(index + 1).padStart(2, "0")}</span>
              <span className="team-card-mark" aria-hidden="true">{member.name.trim().slice(0, 1)}</span>
            </div>
            <span className="team-card-role">{rtl ? member.roleAr : member.roleFr}</span>
            <h2>{member.name}</h2>
            <span className="team-card-brand">TAWFIQ MEDIA</span>
          </article>
        ))}
      </section>
    </main>
  );
}

function ContactPage({ lang, copy }) {
  const rtl = lang === "ar";
  return (
    <main className="inner-page container">
      <div className="page-intro">
        <span className="eyebrow">{rtl ? "قنوات التواصل" : "NOS COORDONNÉES"}</span>
        <h1>{copy.contactHeading}</h1>
        <p>{copy.contactText}</p>
      </div>
      <div className="contact-grid">
        <a className="contact-card" href={BRAND.facebook} target="_blank" rel="noreferrer">
          <span className="contact-icon"><Facebook /></span>
          <strong>{copy.facebook}</strong>
          <span className="contact-detail">Facebook · Tawfiq Media</span>
          <ArrowUpLeft size={18} className="contact-arrow" />
        </a>
        <a className="contact-card" href={`https://wa.me/${BRAND.phoneInternational.replace("+", "")}`} target="_blank" rel="noreferrer">
          <span className="contact-icon"><MessageCircle /></span>
          <strong>{copy.whatsapp}</strong>
          <span className="contact-detail" dir="ltr">{BRAND.phone}</span>
          <ArrowUpLeft size={18} className="contact-arrow" />
        </a>
        <a className="contact-card" href={`tel:${BRAND.phoneInternational}`}>
          <span className="contact-icon"><Phone /></span>
          <strong>{copy.call}</strong>
          <span className="contact-detail" dir="ltr">{BRAND.phone}</span>
          <ArrowUpLeft size={18} className="contact-arrow" />
        </a>
      </div>
    </main>
  );
}

function Footer({ lang, copy, setPage }) {
  const rtl = lang === "ar";
  return (
    <footer className="site-footer">
      <div className="container footer-main">
        <div className="footer-brand">
          <BrandMark />
          <p>{copy.footerText}</p>
          <div className="footer-socials">
            <a href={BRAND.facebook} target="_blank" rel="noreferrer" aria-label="Facebook"><Facebook /></a>
            <a href={`https://wa.me/${BRAND.phoneInternational.replace("+", "")}`} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle /></a>
          </div>
        </div>
        <div className="footer-links">
          <h3>{rtl ? "روابط الموقع" : "Navigation"}</h3>
          {NAVIGATION.map((item) => (
            <button key={item.id} onClick={() => { setPage(item.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{item[lang]}</button>
          ))}
        </div>
        <div className="footer-contact">
          <h3>{copy.contact}</h3>
          <a href={BRAND.facebook} target="_blank" rel="noreferrer"><Facebook size={16} /> Facebook</a>
          <a href={`https://wa.me/${BRAND.phoneInternational.replace("+", "")}`} target="_blank" rel="noreferrer"><MessageCircle size={16} /> WhatsApp</a>
          <a href={`tel:${BRAND.phoneInternational}`}><Phone size={16} /> <span dir="ltr">{BRAND.phone}</span></a>
        </div>
      </div>
      <div className="container footer-bottom">
        <span>© {new Date().getFullYear()} TAWFIQ MEDIA. {copy.rights}.</span>
        <span>{rtl ? "العربية · الفرنسية" : "ARABE · FRANÇAIS"}</span>
      </div>
    </footer>
  );
}

export default function App() {
  const [lang, setLang] = useState("ar");
  const [page, setPage] = useState("home");
  const copy = COPY[lang];
  const rtl = lang === "ar";

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = rtl ? "rtl" : "ltr";
    document.title = `${rtl ? "التوفيق ميديا" : "Tawfiq Media"} | TAWFIQ MEDIA`;
  }, [lang, rtl]);

  useEffect(() => {
    const nextHash = page === "home" ? "" : page.replace(":", "/");
    window.history.replaceState(null, "", nextHash ? `#/${nextHash}` : window.location.pathname);
  }, [page]);

  const content = useMemo(() => {
    if (page.startsWith("category:")) return <CategoryPage lang={lang} copy={copy} slug={page.split(":")[1]} setPage={setPage} />;
    if (page.startsWith("article:")) return <ArticleDetailPage lang={lang} slug={page.split(":")[1]} setPage={setPage} />;
    if (["news", "reports", "programs", "videos"].includes(page)) return <ListingPage lang={lang} copy={copy} page={page} setPage={setPage} />;
    if (page === "about") return <AboutPage lang={lang} copy={copy} />;
    if (page === "team") return <TeamPage lang={lang} />;
    if (page === "contact") return <ContactPage lang={lang} copy={copy} />;
    return <HomePage lang={lang} copy={copy} setPage={setPage} />;
  }, [page, lang, copy]);

  return (
    <div className={`app-shell ${rtl ? "is-rtl" : "is-ltr"}`}>
      <Header lang={lang} setLang={setLang} page={page} setPage={setPage} copy={copy} />
      {content}
      <Footer lang={lang} copy={copy} setPage={setPage} />
    </div>
  );
}
