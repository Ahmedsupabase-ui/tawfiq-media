import type { ComponentProps } from "react";
import { Clock3, Play, Images } from "lucide-react";
import { Skeleton } from "./ui";

export type Language = "ar" | "fr";
export type Navigate = (page: string) => void;
export interface Story {
  id: string;
  slug: string;
  title: string;
  excerpt?: string;
  category_slug?: string;
  category_ar?: string;
  category_fr?: string;
  content_language?: Language;
  published_at?: string;
  cover_image_url?: string;
  is_breaking?: number;
  is_featured?: number;
  views?: number;
  video_count?: number;
  photo_count?: number;
  has_thumb?: number;
  preview_images?: string[];
}
export const API_BASE = "https://api.tawfiq-media.net";
export async function getApi<T>(
  path: string,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(API_BASE + path, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok)
    throw Object.assign(new Error("request_failed"), {
      status: response.status,
    });
  return response.json();
}
export function pathForPage(page: string) {
  if (page.startsWith("search:")) return "/search?" + page.slice(7);
  if (page.startsWith("article:"))
    return "/article/" + encodeURIComponent(page.slice(8));
  if (page.startsWith("category:"))
    return "/category/" + encodeURIComponent(page.slice(9));
  return page === "home" ? "/" : "/" + page;
}
type LinkProps = ComponentProps<"a"> & { page: string; onNavigate: Navigate };
export function PageLink({ page, onNavigate, onClick, ...props }: LinkProps) {
  return (
    <a
      href={pathForPage(page)}
      {...props}
      onClick={(event) => {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        onNavigate(page);
      }}
    />
  );
}
export function Loading({
  lang,
  lead = false,
}: {
  lang: Language;
  lead?: boolean;
}) {
  return (
    <div className={"feed-status" + (lead ? " lead-grid" : "")} role="status">
      <span className="sr-only">
        {lang === "ar" ? "جارٍ التحميل…" : "Chargement…"}
      </span>
      {lead && (
        <div>
          <Skeleton className="aspect-video" />
          <Skeleton className="mt-4 h-7 w-4/5" />
          <Skeleton className="mt-3 h-4 w-3/5" />
        </div>
      )}
      <div>
        {[0, 1, 2].map((i) => (
          <div key={i} className="loading-row">
            <Skeleton className="aspect-[7/5]" />
            <div>
              <Skeleton className="mb-3 h-3 w-2/5" />
              <Skeleton className="h-5 w-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
const dateFormat = (locale: string) =>
  new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    timeZone: "Africa/Nouakchott",
  });
const formats = { ar: dateFormat("ar-MR"), fr: dateFormat("fr-FR") };
export function Published({ value, lang }: { value?: string; lang: Language }) {
  if (!value) return null;
  const raw = value.replace(" ", "T");
  const date = new Date(raw + (/Z$|[+-]\d{2}:?\d{2}$/.test(raw) ? "" : "Z"));
  if (isNaN(+date)) return null;
  const iso = date.toISOString();
  return (
    <time dateTime={iso} className="article-date">
      <Clock3 size={13} aria-hidden />
      {iso.slice(0, 10) !== new Date().toISOString().slice(0, 10) &&
        formats[lang].format(date) + " · "}
      <bdi dir="ltr">{iso.slice(11, 16)}</bdi>
    </time>
  );
}
type CardProps = {
  article: Story;
  lang: Language;
  onOpen: (slug: string) => void;
  compact?: boolean;
  lead?: boolean;
  feature?: boolean;
  program?: boolean;
};
export function ArticleCard({
  article: a,
  lang,
  onOpen,
  compact,
  lead,
  feature,
}: CardProps) {
  const category = lang === "fr" ? a.category_fr : a.category_ar;
  const Title = lead ? "h1" : feature ? "h3" : "strong";
  const language = a.content_language || lang;
  const tiles =
    (lead || feature) && !a.video_count
      ? a.preview_images?.slice(0, 3)
      : undefined;
  const mode = lead
    ? "lead"
    : feature
      ? "feature"
      : compact
        ? "compact"
        : "standard";
  return (
    <PageLink
      page={"article:" + a.slug}
      onNavigate={() => onOpen(a.slug)}
      className={
        "article-card article-card--" +
        mode +
        (!a.cover_image_url ? " text-only" : "")
      }
    >
      {a.cover_image_url && (
        <div
          className={
            "photo" + (tiles?.length ? " mosaic tiles-" + tiles.length : "")
          }
        >
          <img
            className="article-card-image"
            onLoad={(e) => {
              const image = e.currentTarget;
              image.toggleAttribute(
                "data-portrait",
                image.naturalHeight >= image.naturalWidth,
              );
            }}
            src={
              a.cover_image_url +
              (a.has_thumb && !lead && !feature ? "?size=small" : "")
            }
            alt=""
            loading={lead ? "eager" : "lazy"}
            fetchPriority={lead ? "high" : "low"}
            decoding="async"
            width="800"
            height="450"
          />
          {tiles?.map((url, i) => (
            <span className="mosaic-tile" key={url}>
              <img src={url} loading="lazy" alt="" />
              {i === 2 && Number(a.photo_count) > 4 && (
                <b dir="ltr">+{Number(a.photo_count) - 4}</b>
              )}
            </span>
          ))}
          {Number(a.video_count) > 0 && (
            <Play
              className="play-mark"
              fill="currentColor"
              aria-label={lang === "ar" ? "فيديو" : "Vidéo"}
            />
          )}
          {Number(a.photo_count) > 1 && (
            <span className="story-count">
              <Images size={15} />
              {a.photo_count}
            </span>
          )}
        </div>
      )}
      <div className="article-card-content">
        <div className="article-card-meta">
          {category && <span className="article-category">{category}</span>}
          {lang === "fr" && language === "ar" && (
            <span lang="fr">En arabe</span>
          )}
          {a.is_breaking && !lead ? (
            <span className="breaking-label">
              {lang === "ar" ? "عاجل" : "Urgent"}
            </span>
          ) : null}
          <Published lang={lang} value={a.published_at} />
        </div>
        <Title
          className="headline"
          lang={language}
          dir={language === "ar" ? "rtl" : "ltr"}
        >
          {a.title}
        </Title>
        {(lead || (!a.cover_image_url && !compact)) && a.excerpt && (
          <p className="article-excerpt" lang={language} dir="auto">
            {a.excerpt}
          </p>
        )}
      </div>
    </PageLink>
  );
}
