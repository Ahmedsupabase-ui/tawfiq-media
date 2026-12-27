import { useState, useEffect } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogClose,
} from "../components/ui";
import { X, WandSparkles } from "lucide-react";
import PhotoAlbum from "../components/PhotoAlbum";
import { API_BASE } from "../components/news";
export function ReaderPreview({
  photos,
  movieURL,
  title,
  text,
  section,
  onClose,
}) {
  const [urls, setUrls] = useState([]);
  useEffect(() => {
    const urls = photos.map((item) => URL.createObjectURL(item.file));
    setUrls(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [photos]);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent dir="rtl" className="review-post">
        <header>
          <DialogTitle>معاينة قبل النشر</DialogTitle>
          <DialogClose aria-label="إغلاق">
            <X />
          </DialogClose>
        </header>
        <article className="article-detail">
          <span className="article-category">{section}</span>
          <h1 dir="auto">{title}</h1>
          {movieURL && <video src={movieURL} controls playsInline />}
          {urls.length > 1 ? (
            <PhotoAlbum photos={urls} title={title} lang="ar" />
          ) : (
            urls.length === 1 && (
              <img className="article-cover" src={urls[0]} alt="" />
            )
          )}
          <div className="article-body" dir="auto">
            {text.trim().startsWith(title)
              ? text.trim().slice(title.length).trim()
              : text}
          </div>
        </article>
        <DialogClose className="cms-primary-button">العودة للتحرير</DialogClose>
      </DialogContent>
    </Dialog>
  );
}

export function Assistant({ text, apply, categories, disabled }) {
  const [loading, setLoading] = useState(false),
    [draft, setDraft] = useState(null),
    [error, setError] = useState("");
  const [translate, setTranslate] = useState(true);
  useEffect(() => {
    setDraft(null);
    setError("");
  }, [text]);
  async function generate() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(API_BASE + "/api/admin/suggest", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (response.status === 429) {
        setError("بلغنا حد المساعد اليومي. يمكنك النشر يدويًا الآن.");
        return;
      }
      const { suggestion } = await response.json();
      if (!response.ok || !suggestion) throw new Error();
      setDraft({
        ...suggestion,
        source: text,
        category: categories.some((c) => c.slug === suggestion.category)
          ? suggestion.category
          : "",
      });
    } catch {
      setError("تعذر توليد الاقتراح. النص الأصلي محفوظ ويمكنك النشر كالمعتاد.");
    } finally {
      setLoading(false);
    }
  }
  const field = (name, label, fr = false) => (
    <label key={name}>
      {label}
      <textarea
        dir={fr ? "ltr" : "rtl"}
        lang={fr ? "fr" : "ar"}
        rows={name.startsWith("body") || name === "text" ? 5 : 2}
        maxLength={
          name.includes("title") ? 240 : name.includes("excerpt") ? 500 : 100000
        }
        value={draft[name]}
        onChange={(e) => setDraft({ ...draft, [name]: e.target.value })}
      />
    </label>
  );
  return (
    <details className="assistant">
      <summary>
        <WandSparkles size={16} /> مساعد التحرير والترجمة
      </summary>
      <p>
        يعالج Cloudflare AI النص فقط عند طلبك. راجع الأسماء والأرقام والترجمة
        قبل اعتمادها.
      </p>
      <button
        type="button"
        className="cms-ghost-button"
        disabled={disabled || loading || !text.trim() || text.length > 2200}
        onClick={generate}
      >
        {loading ? "جارٍ إعداد الاقتراح…" : "اقتراح صياغة وترجمة"}
      </button>
      {text.length > 2200 && (
        <small>المساعد متاح لنص لا يتجاوز 2200 حرف.</small>
      )}
      {error && <p role="alert">{error}</p>}
      {draft?.source === text && (
        <div>
          {field("title", "العنوان")}
          {field("excerpt", "الملخص")}
          {field("text", "النص بعد التدقيق")}
          <label>
            القسم
            <select
              value={draft.category}
              onChange={(e) => setDraft({ ...draft, category: e.target.value })}
            >
              <option value="">تلقائي</option>
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name_ar}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={translate}
              onChange={(e) => setTranslate(e.target.checked)}
            />{" "}
            إرفاق النسخة الفرنسية
          </label>
          {translate && (
            <>
              {field("titleFr", "Titre", true)}
              {field("excerptFr", "Résumé", true)}
              {field("bodyFr", "Texte", true)}
            </>
          )}
          <button
            type="button"
            className="cms-primary-button"
            disabled={
              disabled ||
              !draft.text.trim() ||
              !draft.title.trim() ||
              (translate && (!draft.titleFr.trim() || !draft.bodyFr.trim()))
            }
            onClick={() => {
              apply(draft, translate);
              setDraft(null);
            }}
          >
            اعتماد في المسودة
          </button>
          <button
            type="button"
            className="cms-ghost-button"
            onClick={() => setDraft(null)}
          >
            تجاهل
          </button>
        </div>
      )}
    </details>
  );
}
