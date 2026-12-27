import { useEffect, useRef, useState } from "react";
import { Check, ImagePlus, Send, Video, X, LoaderCircle, Star } from "lucide-react";
import {
  describePost,
  fileProblem,
  MAX_TEXT,
  MAX_PHOTOS,
  PHOTO_TYPES,
  VIDEO_TYPES,
} from "../../shared/quick-post.js";

import { optimizePhoto } from "./optimizePhoto";
import { upload, uploadAlbum } from "./postUpload";
const problems = {
  invalid_category: "هذا القسم غير متاح الآن. اختر قسمًا آخر.",
  photos_expired: "انتهت مهلة الصور المؤقتة. اضغط نشر لإعادة رفعها.",
  network: "انقطع الاتصال. أعد المحاولة لاستكمال الرفع.",
  invalid_post: "اكتب نص الخبر أولًا.",
  invalid_attachment: "اختر صورة JPG أو PNG أو WebP أو AVIF أو GIF، أو فيديو MP4 أو WebM أو MOV.",
  video_too_large: "يجب ألا يتجاوز الفيديو 40 ميغابايت بعد الضغط. اختر مقطعًا أقصر.",
  media_file_too_large: "حجم الصورة يتجاوز 12 ميغابايت بعد الضغط.",
  unauthorized: "انتهت الجلسة. سجّل الدخول مجددًا.",
  editorial_permission_required: "لا تملك صلاحية النشر المباشر.",
  password_change_required: "غيّر كلمة المرور المؤقتة قبل النشر.",
};

// Some mobile browsers defer loading video until playback. A poster is optional.
async function videoPoster(video) {
  if (video && !video.error && video.readyState < 2) {
    await new Promise(resolve => {
      const finish = () => {
        clearTimeout(timer);
        video.removeEventListener("loadeddata",finish);
        video.removeEventListener("error",finish);
        resolve();
      };
      const timer = setTimeout(finish,3000);
      video.addEventListener("loadeddata",finish);
      video.addEventListener("error",finish);
    });
  }
  if (!video?.videoWidth || !video.videoHeight || video.readyState < 2) return null;
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1200 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  } catch {
    return null;
  }
}

function Preview({ item, remove, cover, disabled, single }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const local = URL.createObjectURL(item.file);
    setUrl(local);
    return () => URL.revokeObjectURL(local);
  }, [item.file]);
  return (
    <div className="quick-preview">
      {url && <img src={url} alt={item.file.name} />}
      <button
        type="button"
        aria-label={single ? "إزالة المرفق" : "إزالة " + item.file.name}
        onClick={remove}
        disabled={disabled}
      >
        <X size={17} />
      </button>
      {!single &&
        (cover ? (
          <button
            type="button"
            className="pick-cover"
            aria-label={"تعيين غلاف " + item.file.name}
            disabled={disabled}
            onClick={cover}
          >
            <Star size={16} />
          </button>
        ) : (
          <span>الغلاف</span>
        ))}
    </div>
  );
}

function Progress({ state, total, skip }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  const labels = {
    prepare: "تجهيز المرفقات",
    album: "ضغط ورفع الصور · " + state.done + " من " + total,
    encode: "ضغط الفيديو على جهازك",
    upload: "رفع المنشور",
    save: "حفظ الخبر على الموقع",
  };
  return (
    <div className="post-progress" role="status" aria-live="polite">
      <div>
        <LoaderCircle size={18} />
        <strong>{labels[state.stage]}</strong>
        <bdi dir="ltr" aria-live="off">
          {state.percent != null ? state.percent + "% · " : ""}
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
        </bdi>
      </div>
      <progress max="100" value={state.percent} aria-label={labels[state.stage]} />
      <small>أبقِ الصفحة مفتوحة حتى يكتمل النشر.</small>
      {state.stage === "encode" && (
        <button type="button" onClick={skip}>
          تخطي الضغط
        </button>
      )}
    </div>
  );
}

export default function QuickPost({ categories, busy, setBusy, onPublished }) {
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState([]);
  const [page, setPage] = useState(0);
  const [movie, setMovie] = useState(null);
  const [movieURL, setMovieURL] = useState("");
  const [previewFailed, setPreviewFailed] = useState(false);
  const [category, setCategory] = useState("");
  const [error, setError] = useState("");
  const [published, setPublished] = useState(null);
  const [state, setState] = useState(null);
  const posting = Boolean(state);
  const requestId = useRef("");
  const photoInput = useRef(null),
    movieInput = useRef(null),
    video = useRef(null),
    controller = useRef(null);
  const meta = text.trim() ? describePost(text) : null;
  const section =
    categories.find((c) => c.slug === meta?.category) || categories.find((c) => c.slug === "national");
  const current = Math.min(page, Math.max(0, Math.ceil(photos.length / 6) - 1));

  useEffect(() => {
    if (!movie) {
      setMovieURL("");
      return;
    }
    const local = URL.createObjectURL(movie);
    setMovieURL(local);
    return () => URL.revokeObjectURL(local);
  }, [movie]);

  useEffect(() => {
    if (!text.trim() && !movie && !photos.length) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [text, movie, photos]);

  function edit() {
    setError("");
    setPublished(null);
    requestId.current = "";
  }
  function choose(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    if (event.target === movieInput.current) {
      const file = files[0];
      if (!VIDEO_TYPES.has(file.type) || !file.size) {
        setError(problems.invalid_attachment);
        return;
      }
      if (file.size > 120 * 1024 * 1024) {
        setError("اختر فيديو لا يتجاوز 120 ميغابايت قبل الضغط.");
        return;
      }
      edit();
      setMovie(file);
      setPreviewFailed(false);
      return;
    }
    if (photos.length + files.length > MAX_PHOTOS) {
      setError("الحد الأقصى 300 صورة. يمكنك إضافة " + (MAX_PHOTOS - photos.length) + " صورة أخرى.");
      return;
    }
    if (files.some((file) => !PHOTO_TYPES.includes(file.type) || !file.size)) {
      setError(problems.invalid_attachment);
      return;
    }
    if (files.some((file) => file.size > 32 * 1024 * 1024)) {
      setError("اختر صورًا أصغر من 32 ميغابايت قبل الضغط.");
      return;
    }
    edit();
    setPage(Math.floor(photos.length / 6));
    setPhotos([...photos, ...files.map((file) => ({ file, id: crypto.randomUUID() }))]);
  }
  async function publish(event) {
    event.preventDefault();
    if (!meta || busy || posting) return;
    setBusy(true);
    setState({ stage: "prepare" });
    setError("");
    try {
      const data = new FormData();
      requestId.current ||= crypto.randomUUID();
      data.set("requestId", requestId.current);
      data.set("text", text.trim());
      if (category) data.set("category", category);
      let saved = 0;
      if (movie) {
        video.current?.pause();
        let encoded = movie;
        if ("VideoEncoder" in window && "VideoDecoder" in window && movie.size > 1024 * 1024) {
          const abort = new AbortController();
          controller.current = abort;
          setState({ stage: "encode", percent: 0 });
          try {
            const { encodeMovie } = await import("./encodeMovie");
            if (!abort.signal.aborted)
              encoded = await encodeMovie(
                movie,
                (percent) => setState({ stage: "encode", percent }),
                abort.signal,
              );
          } catch {
            encoded = movie;
          } finally {
            controller.current = null;
          }
        }
        const issue = fileProblem(encoded);
        if (issue) throw new Error(issue);
        saved += movie.size - encoded.size;
        data.set("file", encoded);
        if (!photos.length) {
          const poster = await videoPoster(video.current);
          if (poster?.size && poster.size <= 1024 * 1024) data.set("poster", poster, "poster.jpg");
        }
      }
      if (photos.length === 1 && !movie && !photos[0].sent) {
        const image = await optimizePhoto(photos[0].file);
        const issue = fileProblem(image);
        if (issue) throw new Error(issue);
        data.set("file", image);
        saved += photos[0].file.size - image.size;
      } else if (photos.length) {
        await uploadAlbum(photos, setState);
        for (const item of photos) {
          data.append("photos", item.id);
          saved += item.file.size - item.sent;
        }
      }
      setState({ stage: "upload", percent: 0 });
      const result = await upload("/api/admin/quick-post", data, (fraction) =>
        setState(
          fraction === 1 ? { stage: "save" } : { stage: "upload", percent: Math.floor(fraction * 100) },
        ),
      );
      if (!result.slug) throw new Error("post_failed");
      setText("");
      setPhotos([]);
      setPage(0);
      setMovie(null);
      setCategory("");
      requestId.current = "";
      setPublished({ slug: result.slug, saved });
      onPublished();
    } catch (err) {
      if (err.message === "photos_expired")
        photos.forEach((item) => {
          item.sent = 0;
        });
      setError(
        (err.photo ? "الصورة " + err.photo + " · " : "") +
          (problems[err.message] || "تعذّر تأكيد النشر. احتفظنا بالنص والمرفقات هنا، أعد المحاولة."),
      );
    } finally {
      setBusy(false);
      setState(null);
    }
  }

  return (
    <form className="quick-post" aria-label="نشر سريع" onSubmit={publish}>
      <div className="quick-heading">
        <label htmlFor="quick-body">نشر سريع</label>
        <select
          disabled={posting}
          value={category}
          aria-label="قسم الخبر"
          onChange={(e) => {
            edit();
            setCategory(e.target.value);
          }}
        >
          <option value="">تلقائي{meta && section ? " · " + section.name_ar : ""}</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name_ar}
            </option>
          ))}
        </select>
      </div>
      <textarea
        id="quick-body"
        dir="auto"
        rows={3}
        maxLength={MAX_TEXT}
        required
        disabled={posting}
        value={text}
        placeholder="اكتب الخبر هنا…"
        onChange={(e) => {
          edit();
          setText(e.target.value);
        }}
      />
      {photos.length > 0 && (
        <>
          {photos.length > 1 && (
            <div className="album-nav">
              <strong>{photos.length} صورة</strong>
              <button type="button" disabled={!current} onClick={() => setPage(current - 1)}>
                السابق
              </button>
              <bdi>
                {current + 1} / {Math.ceil(photos.length / 6)}
              </bdi>
              <button
                type="button"
                disabled={(current + 1) * 6 >= photos.length}
                onClick={() => setPage(current + 1)}
              >
                التالي
              </button>
            </div>
          )}
          <div className={photos.length === 1 ? "" : "album-select"}>
            {photos.slice(current * 6, current * 6 + 6).map((item) => (
              <Preview
                key={item.id}
                item={item}
                single={photos.length === 1}
                disabled={posting}
                remove={() => {
                  edit();
                  setPhotos(photos.filter((p) => p !== item));
                }}
                cover={
                  item === photos[0]
                    ? null
                    : () => {
                        edit();
                        setPhotos([item, ...photos.filter((p) => p !== item)]);
                        setPage(0);
                      }
                }
              />
            ))}
          </div>
        </>
      )}
      {movie && movieURL && (
        <div className="quick-preview">
          {previewFailed ? (
            <p className="cms-hint">
              تعذرت معاينة الفيديو على هذا الجهاز. تأكد من الصيغة أو اختر فيديو MP4 متوافقًا.
            </p>
          ) : (
            <video
              key={movieURL}
              src={movieURL}
              ref={video}
              onError={() => setPreviewFailed(true)}
              playsInline
              controls
              preload="auto"
              aria-label="معاينة الفيديو"
            />
          )}
          <button
            type="button"
            aria-label="إزالة الفيديو"
            disabled={posting}
            onClick={() => {
              edit();
              setMovie(null);
            }}
          >
            <X size={19} />
          </button>
          <small dir="auto">
            {movie.name} · {(movie.size / 1048576).toFixed(1)} MB
          </small>
        </div>
      )}
      {meta ? (
        <div className="quick-summary">
          <span>العنوان التلقائي</span>
          <strong dir="auto">{meta.title}</strong>
        </div>
      ) : (
        <p className="cms-hint">سنستخرج العنوان والملخص من نصك. يمكنك إضافة حتى 300 صورة وفيديو.</p>
      )}
      <input
        type="file"
        ref={photoInput}
        multiple
        hidden
        accept={PHOTO_TYPES.join(",")}
        onChange={choose}
        disabled={posting}
      />
      <input
        type="file"
        ref={movieInput}
        hidden
        accept={[...VIDEO_TYPES.keys()].join(",")}
        onChange={choose}
        disabled={posting}
      />
      {posting ? (
        <Progress state={state} total={photos.length} skip={() => controller.current?.abort()} />
      ) : (
        <div className="quick-actions">
          <button type="button" onClick={() => photoInput.current.click()}>
            <ImagePlus size={19} />
            صور
          </button>
          <button type="button" onClick={() => movieInput.current.click()}>
            <Video size={20} />
            فيديو
          </button>
          <button type="submit" className="cms-primary-button" disabled={!meta || busy}>
            <Send size={16} />
            نشر
          </button>
        </div>
      )}
      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      {published && (
        <div className="quick-done" role="status">
          <Check size={18} />
          تم نشر الخبر
          {published.saved > 104857 && <small>وفّرت {(published.saved / 1048576).toFixed(1)} م.ب</small>}
          <a href={"/article/" + encodeURIComponent(published.slug)} target="_blank" rel="noreferrer">
            عرض الخبر
          </a>
        </div>
      )}
    </form>
  );
}
