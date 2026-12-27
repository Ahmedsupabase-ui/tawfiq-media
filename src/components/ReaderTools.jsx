import { useState, useEffect, useRef } from "react";
import {
  Bell,
  BellRing,
  Facebook,
  X,
  ChevronUp,
  ChevronDown,
  Maximize2,
} from "lucide-react";
import { BRAND } from "../data/site";
import { Dialog, DialogContent, DialogClose, DialogTitle } from "./ui";
import { API_BASE, getApi, PageLink } from "./news";

async function subscribe(action, endpoint) {
  const response = await fetch(API_BASE + "/api/public/alerts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, endpoint }),
  });
  if (!response.ok) throw new Error("push_unavailable");
  return response.json();
}
async function background(lang) {
  if (!(
    "Notification" in window &&
    "PushManager" in window &&
    navigator.serviceWorker
  ))
    return false;
  if ((await Notification.requestPermission()) !== "granted") return false;
  const { key } = await subscribe("key");
  await navigator.serviceWorker.register("/alerts.js?lang=" + lang);
  const registration = await navigator.serviceWorker.ready;
  const device =
    (await registration.pushManager.getSubscription()) ||
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    }));
  try {
    await subscribe("add", device.endpoint);
  } catch {
    await device.unsubscribe();
    return false;
  }
  return true;
}
export function Follow({ lang, setPage }) {
  const ar = lang === "ar";
  const [enabled, enable] = useState(() => {
    try {
      return localStorage.getItem("tm-alerts") === "yes";
    } catch {
      return false;
    }
  });
  const [push, setPush] = useState(() => {
    try {
      return (
        localStorage.getItem("tm-push") === "yes" &&
        window.Notification?.permission === "granted"
      );
    } catch {
      return false;
    }
  });
  const [pending, setPending] = useState(false);
  const [story, show] = useState(null);
  const seen = useRef(null);
  useEffect(() => {
    if (!enabled || push) return;
    const controller = new AbortController();
    let last = 0;
    async function check() {
      if (document.hidden || Date.now() - last < 60000) return;
      last = Date.now();
      try {
        const { articles } = await getApi(
          "/api/public/articles?language=" + lang + "&limit=3",
          controller.signal,
        );
        const first = articles.find((a) => a.is_breaking);
        if (first && seen.current !== null && seen.current !== first.slug) {
          show(first);
          if (
            "Notification" in window &&
            Notification.permission === "granted"
          ) {
            try {
              new Notification(
                ar ? "عاجل · التوفيق ميديا" : "Urgent · Tawfiq Media",
                {
                  body: first.title,
                  icon: "/tawfiq-logo.webp",
                  tag: first.slug,
                },
              ).onclick = () => {
                window.focus();
                setPage("article:" + first.slug);
              };
            } catch {
              /* In-page alert is always available. */
            }
          }
        }
        seen.current = first?.slug || "";
      } catch {
        /* Wait for the next check. */
      }
    }
    check();
    const timer = setInterval(check, 120000);
    document.addEventListener("visibilitychange", check);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [enabled, lang, push]);
  async function toggle() {
    setPending(true);
    let active = false;
    try {
      if (!enabled) active = await background(lang);
      else {
        const registration = await navigator.serviceWorker?.getRegistration();
        const device = await registration?.pushManager?.getSubscription();
        if (device) {
          await device.unsubscribe();
          await subscribe("remove", device.endpoint);
        }
      }
    } catch {
      /* Browsers without Web Push still receive in-page alerts. */
    }
    seen.current = null;
    show(null);
    enable(!enabled);
    setPush(active);
    setPending(false);
    try {
      localStorage.setItem("tm-alerts", enabled ? "no" : "yes");
      localStorage.setItem("tm-push", active ? "yes" : "no");
    } catch {
      /* visit only */
    }
  }
  const Icon = enabled ? BellRing : Bell;
  return (
    <>
      <div className="follow-strip container">
        <a href={BRAND.facebook} target="_blank" rel="noreferrer">
          <Facebook size={17} />
          {ar ? "تابع التوفيق ميديا" : "Suivre Tawfiq Media"}
        </a>
        <button
          disabled={pending}
          aria-busy={pending}
          aria-pressed={enabled}
          onClick={toggle}
        >
          <Icon size={17} />
          {ar
            ? enabled
              ? "إيقاف التنبيهات"
              : "تنبيهات العاجل"
            : enabled
              ? "Désactiver"
              : "Alertes info"}
        </button>
        {pending && (
          <small role="status">
            {ar ? "جارٍ تحديث الاشتراك…" : "Mise à jour…"}
          </small>
        )}
        {enabled && !pending && (
          <small role="status">
            {push
              ? ar
                ? "تم تفعيل إشعارات الجهاز للأخبار العاجلة."
                : "Notifications activées sur cet appareil."
              : ar
                ? "ستظهر تنبيهات الأخبار العاجلة أثناء تصفح الموقع."
                : "Alertes actives pendant votre visite."}
          </small>
        )}
      </div>
      {story && (
        <aside role="alert" className="urgent-notice">
          <PageLink
            page={"article:" + story.slug}
            onNavigate={(p) => {
              show(null);
              setPage(p);
            }}
          >
            <strong>{ar ? "عاجل" : "Urgent"}</strong> <bdi>{story.title}</bdi>
          </PageLink>
          <button
            aria-label={ar ? "إغلاق" : "Fermer"}
            onClick={() => show(null)}
          >
            <X />
          </button>
        </aside>
      )}
    </>
  );
}

export function VideoViewer({ videos, lang }) {
  const ar = lang === "ar";
  const local = videos.filter((v) => v.is_local && v.video_url);
  const [index, select] = useState(null);
  const start = useRef(null);
  if (!local.length) return null;
  const current = local[index];
  const move = (step) =>
    select((i) => Math.min(local.length - 1, Math.max(0, i + step)));
  return (
    <Dialog open={index !== null} onOpenChange={(v) => !v && select(null)}>
      <button
        type="button"
        className="cinema-open"
        onClick={() => {
          document.querySelectorAll("video").forEach((v) => v.pause());
          select(0);
        }}
      >
        <Maximize2 size={16} />
        {ar ? "مشاهدة بملء الشاشة" : "Lecture plein écran"}
      </button>
      {current && (
        <DialogContent
          className="cinema"
          dir={ar ? "rtl" : "ltr"}
          onKeyDown={(e) => {
            if (e.target.tagName === "VIDEO") return;
            if (e.key === "ArrowDown") move(1);
            if (e.key === "ArrowUp") move(-1);
          }}
        >
          <header>
            <DialogTitle>
              {ar ? "فيديوهات التوفيق" : "Tawfiq vidéo"}
            </DialogTitle>
            <DialogClose aria-label={ar ? "إغلاق" : "Fermer"}>
              <X />
            </DialogClose>
          </header>
          <div
            className="movie-stage"
            onTouchStart={(e) => (start.current = e.touches[0].clientY)}
            onTouchEnd={(e) => {
              if (start.current === null) return;
              const diff = start.current - e.changedTouches[0].clientY;
              if (Math.abs(diff) > 60) move(diff > 0 ? 1 : -1);
              start.current = null;
            }}
          >
            <video
              key={current.id}
              controls
              playsInline
              poster={current.cover_image_url}
              src={current.video_url}
              preload="metadata"
            />
          </div>
          <footer>
            <strong dir="auto">{current.article_title || current.title}</strong>
            {local.length > 1 && (
              <div>
                <button
                  aria-label={ar ? "السابق" : "Précédente"}
                  disabled={!index}
                  onClick={() => move(-1)}
                >
                  <ChevronUp />
                </button>
                <bdi>
                  {index + 1} / {local.length}
                </bdi>
                <button
                  aria-label={ar ? "التالي" : "Suivante"}
                  disabled={index === local.length - 1}
                  onClick={() => move(1)}
                >
                  <ChevronDown />
                </button>
              </div>
            )}
          </footer>
        </DialogContent>
      )}
    </Dialog>
  );
}
