import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAnimate } from "motion/react-mini";
import {
  Bookmark,
  ChevronDown,
  Clapperboard,
  Facebook,
  FileText,
  Globe2,
  Home,
  Menu,
  MessageCircle,
  Moon,
  Newspaper,
  Phone,
  Play,
  Search,
  Sun,
  X,
} from "lucide-react";
import { BRAND, CATEGORIES, COPY, NAVIGATION } from "../data/site";
import { ArticleCard, getApi, Loading, PageLink, type Language, type Navigate, type Story } from "./news";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "./ui";

type Nav = { lang: Language; page: string; setPage: Navigate };
type Settings = {
  lang: Language;
  setLang: (language: Language) => void;
  theme: "light" | "dark";
  setTheme: (theme: "light" | "dark") => void;
};
const primary = [...NAVIGATION.slice(0, 5), { id: "saved", ar: "المحفوظات", fr: "Enregistrés" }];
const icons = [Home, Newspaper, FileText, Clapperboard, Play, Bookmark];
const institution = NAVIGATION.slice(5);
const categories = CATEGORIES.map((c) => ({ ...c, id: "category:" + c.slug }));
function Logo() {
  return <span className="brand-image" role="img" aria-label="التوفيق ميديا | TAWFIQ MEDIA" />;
}
function Social() {
  return (
    <div className="social">
      <a href={BRAND.facebook} target="_blank" rel="noreferrer" aria-label="Facebook">
        <Facebook size={19} />
      </a>
      <a
        href={"https://wa.me/" + BRAND.phoneInternational.slice(1)}
        target="_blank"
        rel="noreferrer"
        aria-label="WhatsApp"
      >
        <MessageCircle size={20} />
      </a>
    </div>
  );
}
function Preferences({ theme, setTheme, lang, setLang }: Settings) {
  const dark = theme === "dark",
    rtl = lang === "ar";
  return (
    <div className="preferences">
      <Button
        className="theme-button"
        onClick={() => setTheme(dark ? "light" : "dark")}
        aria-label={rtl ? (dark ? "الوضع الفاتح" : "الوضع الداكن") : dark ? "Mode clair" : "Mode sombre"}
      >
        {dark ? <Sun size={18} /> : <Moon size={18} />}
      </Button>
      <Button className="language-button" lang={rtl ? "fr" : "ar"} onClick={() => setLang(rtl ? "fr" : "ar")}>
        <Globe2 size={16} />
        {COPY[lang].language}
      </Button>
    </div>
  );
}
function Sections({ lang, page, setPage }: Nav) {
  const rtl = lang === "ar";
  const bar = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [groups, setGroups] = useState([categories]);
  const more = rtl ? "المزيد" : "Plus";
  // Pack whole labels into viewport-sized snap points, including after font swap.
  useLayoutEffect(() => {
    const box = bar.current!,
      ruler = measure.current!;
    const resize = () => {
      const widths = Array.from(ruler.children, (item) => Math.ceil(item.getBoundingClientRect().width));
      const trigger = widths.pop()!;
      const max = box.clientWidth;
      const space = widths.reduce((a, b) => a + b, 0) <= max ? max : max - trigger - 8;
      const pages: (typeof categories)[] = [[]];
      let used = 0;
      widths.forEach((width, i) => {
        if (used && used + width > space) {
          pages.push([]);
          used = 0;
        }
        pages[pages.length - 1].push(categories[i]);
        used += width;
      });
      setGroups(pages);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(box);
    for (const child of ruler.children) observer.observe(child);
    resize();
    return () => observer.disconnect();
  }, [lang]);
  useLayoutEffect(() => {
    const el = track.current!;
    const index = Math.max(
      0,
      groups.findIndex((items) => items.some((item) => item.id === page)),
    );
    el.scrollLeft = (rtl ? -1 : 1) * index * el.clientWidth;
  }, [groups, page, rtl]);
  return (
    <nav className="category-nav" aria-label={COPY[lang].categories}>
      <div className="container category-nav-inner" ref={bar}>
        <div className="ruler" ref={measure} aria-hidden>
          {categories.map((item) => (
            <span key={item.id}>{item[lang]}</span>
          ))}
          <span>
            {more}
            <ChevronDown size={16} />
          </span>
        </div>
        <div className="nav-track" ref={track}>
          {groups.map((items) => (
            <div className="nav-page" key={items[0].id}>
              {items.map((item) => (
                <PageLink
                  key={item.id}
                  page={item.id}
                  onNavigate={setPage}
                  aria-current={page === item.id ? "page" : undefined}
                >
                  {item[lang]}
                </PageLink>
              ))}
            </div>
          ))}
        </div>
        {groups.length > 1 && (
          <DropdownMenu dir={rtl ? "rtl" : "ltr"}>
            <DropdownMenuTrigger className="more-trigger">
              {more}
              <ChevronDown size={16} />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {categories.map((item) => (
                <DropdownMenuItem asChild key={item.id} onSelect={() => setPage(item.id)}>
                  <PageLink
                    page={item.id}
                    onNavigate={setPage}
                    aria-current={page === item.id ? "page" : undefined}
                  >
                    {item[lang]}
                  </PageLink>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </nav>
  );
}
function QuickSearch({ lang, setPage }: Pick<Nav, "lang" | "setPage">) {
  const rtl = lang === "ar";
  const [value, setValue] = useState("");
  const [rows, setRows] = useState<Story[]>([]);
  const [status, setStatus] = useState("idle");
  const [retry, setRetry] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const q = value.trim();
  useEffect(() => {
    if (!q) {
      setStatus("idle");
      return;
    }
    setStatus("loading");
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await getApi<{ articles: Story[] }>(
          "/api/public/articles?" + new URLSearchParams({ language: lang, q, sort: "latest", limit: "5" }),
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setRows(data.articles);
          setStatus("ready");
        }
      } catch {
        if (!controller.signal.aborted) setStatus("error");
      }
    }, 320);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [lang, q, retry]);
  const target = "search:" + (q ? new URLSearchParams({ q }).toString() : "");
  return (
    <DialogContent
      className="quick-search"
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        input.current?.focus();
      }}
    >
      <div className="panel-heading">
        <DialogTitle>{rtl ? "البحث في الأخبار" : "Rechercher une actualité"}</DialogTitle>
        <DialogClose aria-label={rtl ? "إغلاق البحث" : "Fermer la recherche"}>
          <X />
        </DialogClose>
      </div>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(target);
        }}
      >
        <input
          ref={input}
          value={value}
          maxLength={150}
          type="search"
          aria-label={rtl ? "كلمات البحث" : "Mots-clés"}
          placeholder={rtl ? "ابحث في الأرشيف…" : "Titre ou contenu…"}
          onChange={(e) => setValue(e.target.value)}
        />
        {value && (
          <Button
            className="clear"
            aria-label={rtl ? "مسح النص" : "Effacer"}
            onClick={() => {
              setValue("");
              input.current?.focus();
            }}
          >
            <X size={18} />
          </Button>
        )}
        <Button className="button-primary" type="submit" aria-label={rtl ? "بحث" : "Rechercher"}>
          <Search size={20} />
        </Button>
      </form>
      <div aria-live="polite">
        {status === "loading" && <Loading lang={lang} />}
        {status === "error" && (
          <p>
            {rtl ? "تعذّر البحث." : "Recherche indisponible."}{" "}
            <Button onClick={() => setRetry((n) => n + 1)}>{rtl ? "إعادة المحاولة" : "Réessayer"}</Button>
          </p>
        )}
        {status === "ready" &&
          (rows.length ? (
            rows.map((a) => (
              <ArticleCard
                key={a.id}
                compact
                article={a}
                lang={lang}
                onOpen={(slug) => setPage("article:" + slug)}
              />
            ))
          ) : (
            <p>{rtl ? "لا توجد نتائج مطابقة" : "Aucun résultat correspondant"}</p>
          ))}
      </div>
      <PageLink className="text-link" page={target} onNavigate={setPage}>
        {rtl ? "البحث المتقدم وجميع النتائج" : "Recherche avancée et résultats"}
      </PageLink>
    </DialogContent>
  );
}
export function Header(props: Nav & Settings) {
  const { lang, setPage, page } = props;
  const rtl = lang === "ar",
    copy = COPY[lang];
  const [panel, setPanel] = useState<"menu" | "search" | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [header, animate] = useAnimate<HTMLElement>();
  useEffect(() => setPanel(null), [page]);
  useEffect(() => {
    const el = header.current!;
    let last = scrollY,
      hidden = false;
    const show = (hide: boolean) => {
      if (hidden === hide) return;
      hidden = hide;
      animate(
        el,
        { transform: hide ? "translateY(-100%)" : "translateY(0%)" },
        { duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 0.2, ease: "easeOut" },
      );
    };
    const onScroll = () => {
      const y = Math.max(0, scrollY);
      if (Math.abs(y - last) < 9 && y > 0) return;
      show(!panel && y > el.offsetHeight && y > last && !document.body.hasAttribute("data-scroll-locked"));
      last = y;
    };
    const reveal = () => show(false);
    el.style.transform = "translateY(0%)";
    window.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("focusin", reveal);
    el.addEventListener("keydown", reveal);
    return () => {
      window.removeEventListener("scroll", onScroll);
      el.removeEventListener("focusin", reveal);
      el.removeEventListener("keydown", reveal);
    };
  }, [header, animate, panel, page]);
  const navigate = (id: string) => {
    setPanel(null);
    setPage(id);
  };
  const current = (id: string) =>
    id === page || (id === "news" && page.startsWith("article:")) ? "page" : undefined;
  const links = (items: typeof primary, withIcons = false) =>
    items.map((item, i) => {
      const Icon = icons[i];
      return (
        <PageLink page={item.id} key={item.id} onNavigate={navigate} aria-current={current(item.id)}>
          {withIcons && <Icon size={18} aria-hidden />}
          {item[lang]}
        </PageLink>
      );
    });
  return (
    <header className="site-header" ref={header}>
      <div className="topline">
        <div className="container topline-inner">
          <time dateTime={new Date().toISOString().slice(0, 10)}>
            {new Intl.DateTimeFormat(rtl ? "ar-MR" : "fr-FR", {
              weekday: "long",
              day: "numeric",
              month: "long",
              timeZone: "Africa/Nouakchott",
            }).format(new Date())}
          </time>
          <Preferences {...props} />
        </div>
      </div>
      <div className="container masthead">
        <div className="mast-start">
          <Sheet open={panel === "menu"} onOpenChange={(open) => setPanel(open ? "menu" : null)}>
            <SheetTrigger className="mobile-menu-button" aria-label={copy.open}>
              <Menu />
            </SheetTrigger>
            <SheetContent
              dir={rtl ? "rtl" : "ltr"}
              onTouchStart={(e) => {
                const t = e.touches[0];
                start.current = { x: t.clientX, y: t.clientY };
              }}
              onTouchEnd={(e) => {
                if (!start.current) return;
                const touch = e.changedTouches[0];
                if (
                  (touch.clientX - start.current.x) * (rtl ? 1 : -1) > 75 &&
                  Math.abs(touch.clientY - start.current.y) < 55
                )
                  setPanel(null);
                start.current = null;
              }}
            >
              <div className="panel-heading">
                <SheetTitle>
                  <span className="sr-only">{rtl ? "القائمة" : "Menu"}</span>
                  <Logo />
                </SheetTitle>
                <SheetClose aria-label={copy.close}>
                  <X />
                </SheetClose>
              </div>
              <nav aria-label={rtl ? "القائمة الرئيسية" : "Navigation principale"}>
                {links(primary, true)}
                <h3>{copy.categories}</h3>
                {links(categories.filter((c) => !["programs", "investigations"].includes(c.slug)))}
                <h3>{rtl ? "عن المؤسسة" : "Tawfiq Media"}</h3>
                {links(institution)}
              </nav>
              <div className="sheet-tools">
                <Preferences {...props} />
                <Social />
              </div>
            </SheetContent>
          </Sheet>
          <div className="desk-links">{links(primary.slice(0, 3))}</div>
        </div>
        <PageLink page="home" onNavigate={navigate} className="brand-button" aria-label={copy.home}>
          <Logo />
        </PageLink>
        <div className="mast-end">
          <div className="desk-links">{links(primary.slice(3))}</div>
          <Dialog open={panel === "search"} onOpenChange={(open) => setPanel(open ? "search" : null)}>
            <DialogTrigger className="search-button" aria-label={rtl ? "بحث" : "Recherche"}>
              <Search />
            </DialogTrigger>
            {panel === "search" && <QuickSearch lang={lang} setPage={navigate} />}
          </Dialog>
        </div>
      </div>
      <Sections lang={lang} page={page} setPage={setPage} />
    </header>
  );
}
export function Footer({ lang, setPage }: Pick<Nav, "lang" | "setPage">) {
  const rtl = lang === "ar",
    copy = COPY[lang];
  const groups = [
    { title: rtl ? "روابط الموقع" : "Navigation", items: primary },
    { title: copy.categories, items: categories },
    { title: rtl ? "عن المؤسسة" : "Tawfiq Media", items: institution },
  ];
  const links = (items: typeof primary) => (
    <div className="footer-links">
      {items.map((item) => (
        <PageLink key={item.id} page={item.id} onNavigate={setPage}>
          {item[lang]}
        </PageLink>
      ))}
    </div>
  );
  return (
    <footer className="site-footer">
      <div className="container footer-main">
        <div className="footer-brand">
          <div className="flex items-center justify-between">
            <Logo />
            <Social />
          </div>
          <p>{copy.footerText}</p>
          <a className="footer-phone" href={"tel:" + BRAND.phoneInternational}>
            <Phone size={16} />
            <bdi dir="ltr">{BRAND.phone}</bdi>
          </a>
        </div>
        <Accordion type="single" collapsible className="footer-folds" dir={rtl ? "rtl" : "ltr"}>
          {groups.map((g) => (
            <AccordionItem key={g.title} value={g.title}>
              <AccordionTrigger>{g.title}</AccordionTrigger>
              <AccordionContent>{links(g.items)}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
        {groups.map((g) => (
          <div className="footer-col" key={g.title}>
            <h2>{g.title}</h2>
            {links(g.items)}
          </div>
        ))}
      </div>
      <div className="container footer-bottom">
        © {new Date().getFullYear()} TAWFIQ MEDIA · {copy.rights}
      </div>
    </footer>
  );
}
