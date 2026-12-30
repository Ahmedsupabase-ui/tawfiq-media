import { useEffect, useRef, useState, useMemo } from "react";
import {
  Check,
  ImagePlus,
  Send,
  Video,
  X,
  LoaderCircle,
  Star,
} from "lucide-react";
import {
  describePost,
  fileProblem,
  MAX_TEXT,
  MAX_PHOTOS,
  PHOTO_TYPES,
  VIDEO_TYPES,
} from "../../shared/quick-post.js";

import { optimizePhoto } from "./optimizePhoto";
import { Assistant, ReaderPreview } from "./PostReview";
import { draftStore, fingerprint, thumbnail } from "./localDraft";
import { retryUpload, uploadAlbum, uploadMovie, chunkSize } from "./postUpload";
const problems = {
  restart_movie: "انتهت مهلة أجزاء الفيديو. اضغط النشر لإعادة الرفع.",
  paused: "توقف الرفع. يمكنك المتابعة أو تعديل المسودة.",
  invalid_category: "هذا القسم غير متاح الآن. اختر قسمًا آخر.",
  photos_expired: "انتهت مهلة الصور المؤقتة. اضغط نشر لإعادة رفعها.",
  network: "انقطع الاتصال. أعد المحاولة لاستكمال الرفع.",
  invalid_post: "اكتب نص الخبر أولًا.",
  invalid_attachment:
    "اختر صورة JPG أو PNG أو WebP أو AVIF أو GIF، أو فيديو MP4 أو WebM أو MOV.",
  video_too_large:
    "يجب ألا يتجاوز الفيديو 40 ميغابايت بعد الضغط. اختر مقطعًا أقصر.",
  media_file_too_large: "حجم الصورة يتجاوز 12 ميغابايت بعد الضغط.",
  unauthorized: "انتهت الجلسة. سجّل الدخول مجددًا.",
  editorial_permission_required: "لا تملك صلاحية النشر المباشر.",
  password_change_required: "غيّر كلمة المرور المؤقتة قبل النشر.",
};

// Some mobile browsers defer loading video until playback. A poster is optional.
async function videoPoster(video) {
  if (video && !video.error && video.readyState < 2) {
    await new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        video.removeEventListener("loadeddata", finish);
        video.removeEventListener("error", finish);
        resolve();
      };
      const timer = setTimeout(finish, 3000);
      video.addEventListener("loadeddata", finish);
      video.addEventListener("error", finish);
    });
  }
  if (!video?.videoWidth || !video.videoHeight || video.readyState < 2)
    return null;
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(
      1,
      1200 / Math.max(video.videoWidth, video.videoHeight),
    );
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  } catch {
    return null;
  }
}

function Preview({ item, remove, cover, disabled, single, move, index }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const local = URL.createObjectURL(item.file);
    setUrl(local);
    return () => URL.revokeObjectURL(local);
  }, [item.file]);
  return (
    <div className="quick-preview" data-tile={index}>
      {!single && !disabled && (
        <button
          type="button"
          className="reorder"
          aria-label={"نقل الصورة " + (index + 1)}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            e.currentTarget.closest(".quick-preview").classList.add("dragging");
          }}
          onPointerCancel={(e) =>
            e.currentTarget
              .closest(".quick-preview")
              .classList.remove("dragging")
          }
          onPointerUp={(e) => {
            e.currentTarget
              .closest(".quick-preview")
              .classList.remove("dragging");
            const tile = document
              .elementFromPoint(e.clientX, e.clientY)
              ?.closest("[data-tile]");
            if (tile) move(index, Number(tile.dataset.tile));
          }}
          onClick={(e) => {
            if (e.detail === 0) move(index, index ? index - 1 : 1);
          }}
        >
          ⠿
        </button>
      )}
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

function Progress({ state, total, skip, pause, cancel }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(
      () => setSeconds(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, []);
  const labels = {
    prepare: "تجهيز المرفقات",
    album: "ضغط ورفع الصور · " + state.done + " من " + total,
    encode: "ضغط الفيديو على جهازك",
    movie: "رفع أجزاء الفيديو",
    retry: "انقطع الاتصال · جارٍ إعادة المحاولة",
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
      <progress
        max="100"
        value={state.percent}
        aria-label={labels[state.stage]}
      />
      <small>أبقِ الصفحة مفتوحة حتى يكتمل النشر.</small>
      {state.stage !== "save" && (
        <div>
          <button type="button" onClick={pause}>
            إيقاف مؤقت
          </button>
          <button type="button" onClick={cancel}>
            إلغاء الرفع
          </button>
        </div>
      )}
      {state.stage === "encode" && (
        <button type="button" onClick={skip}>
          تخطي الضغط
        </button>
      )}
    </div>
  );
}

export default function QuickPost({
  userId,
  categories,
  busy,
  setBusy,
  onPublished,
}) {
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState([]);
  const [page, setPage] = useState(0);
  const [movie, setMovie] = useState(null);
  const [movieURL, setMovieURL] = useState("");
  const [previewFailed, setPreviewFailed] = useState(false);
  const [missingAttachments, setMissingAttachments] = useState(false);
  const [loadingMovie, setLoadingMovie] = useState(false);
  const [attemptPreview,setAttemptPreview] = useState(0);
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
  const [breaking, setBreaking] = useState(false);
  const [title, setTitle] = useState(null),
    [translation, setTranslation] = useState(null),
    [excerpt, setExcerpt] = useState("");
  const [preview, setPreview] = useState(false),
    [ready, setReady] = useState(false),
    [status, setStatus] = useState(""),
    [resume, setResume] = useState(false);
  const [checking, setChecking] = useState(false),
    [duplicates, setDuplicates] = useState(0);
  const store = useMemo(() => draftStore(userId), [userId]);
  const movieId = useRef(""),
    transfer = useRef({}),
    uploadControl = useRef(),
    record = useRef(),
    queue = useRef(Promise.resolve()),
    timer = useRef(),
    cancelled = useRef(false);
  const recentKey = "tm-files-" + userId;
  const recent = () => {
    try {
      return JSON.parse(localStorage.getItem(recentKey) || "[]");
    } catch {
      return [];
    }
  };
  const history = useRef([]);
  record.current = {
    breaking,
    text,
    title,
    category,
    translation,
    excerpt,
    photos,
    movie,
    movieId: movieId.current,
    partial: missingAttachments,
  };
  function save() {
    clearTimeout(timer.current);
    const data = {
      ...record.current,
      movieId: movieId.current,
      requestId: requestId.current,
      transfer: { ...transfer.current },
    };
    const empty = !data.text && !data.movie && !data.photos.length;
    queue.current = queue.current
      .then(async () => {
        if (empty) {
          await store.clear();
          setStatus("");
          return;
        }
        const result = await store.save(data);
        setStatus(result?.partial
          ? "حُفظ النص فقط. تعذر حفظ المرفقات على الجهاز؛ أبقِ الصفحة مفتوحة."
          : "حُفظت المسودة على هذا الجهاز");
      })
      .catch(() => setStatus("تعذر الحفظ على الجهاز. أبقِ الصفحة مفتوحة."));
    return queue.current;
  }
  useEffect(() => {
    let current = true;
    store
      .load()
      .then((d) => {
        if (!current || !d) return;
        setBreaking(Boolean(d.breaking));
        setText(d.text);
        setTitle(d.title ?? null);
        setCategory(d.category);
        setTranslation(d.translation);
        setExcerpt(d.excerpt);
        setPhotos(d.photos);
        setMovie(d.movie);
        movieId.current = d.movieId;
        requestId.current = d.requestId;
        transfer.current = d.transfer || {};
        setResume(Boolean(d.requestId));
        setStatus(d.partial ? "استُعيد النص. أعد اختيار المرفقات التي لم تُحفظ." : "استُعيدت المسودة");
        setMissingAttachments(Boolean(d.partial));
      })
      .catch(() => setStatus("تعذرت استعادة المسودة المحلية"))
      .finally(() => {
        if (current) setReady(true);
      });
    return () => {
      current = false;
      clearTimeout(timer.current);
    };
  }, [store]);
  useEffect(() => {
    if (!ready) return;
    if (text || movie || photos.length) setStatus("جارٍ حفظ المسودة على هذا الجهاز…");
    const flush = () => {
      if (document.hidden) save();
    };
    document.addEventListener("visibilitychange", flush);
    timer.current = setTimeout(save, 250);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      clearTimeout(timer.current);
    };
  }, [
    ready,
    missingAttachments,
    breaking,
    text,
    title,
    category,
    translation,
    excerpt,
    photos,
    movie,
  ]);
  function move(from, to) {
    if (from === to || to < 0 || to >= photos.length || posting) return;
    const list = [...photos];
    list.splice(to, 0, list.splice(from, 1)[0]);
    edit();
    setPhotos(list);
  }
  function discard() {
    setMissingAttachments(false);
    setBreaking(false);
    setText("");
    setTitle(null);
    setExcerpt("");
    setTranslation(null);
    setPhotos([]);
    setMovie(null);
    setPage(0);
    setCategory("");
    setDuplicates(0);
    movieId.current = "";
    transfer.current = {};
    history.current = [];
    edit();
    record.current = { text: "", photos: [] };
    save();
  }
  const meta = text.trim() ? describePost(text) : null;
  const section =
    categories.find((c) => c.slug === meta?.category) ||
    categories.find((c) => c.slug === "national");
  const current = Math.min(page, Math.max(0, Math.ceil(photos.length / 6) - 1));

  useEffect(() => {
    if (!movie) {
      setMovieURL("");
      return;
    }
    const local = URL.createObjectURL(movie);
    setPreviewFailed(false);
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
    setResume(false);
    requestId.current = "";
  }
  async function choose(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    if (event.target === movieInput.current) {
      let file = files[0];
      const suffix=file.name.split(".").pop()?.toLowerCase();
      const type=({"mp4":"video/mp4","m4v":"video/mp4","mov":"video/quicktime","webm":"video/webm"})[suffix];
      if (!VIDEO_TYPES.has(file.type) && type) file = new File([file],file.name,{type,lastModified:file.lastModified});
      if (!VIDEO_TYPES.has(file.type) || !file.size) {
        setError(problems.invalid_attachment);
        return;
      }
      if (file.size > 120 * 1024 * 1024) {
        setError("اختر فيديو لا يتجاوز 120 ميغابايت قبل الضغط.");
        return;
      }
      setLoadingMovie(true);
      try {
        // Android content providers may invalidate picker-backed files once
        // the activity closes. Read a stable copy before editing or saving.
        file = new File([await file.arrayBuffer()],file.name,{type:file.type,lastModified:file.lastModified});
      } catch {
        setError("تعذر قراءة الفيديو. أعد اختياره من ذاكرة الهاتف.");
        return;
      } finally { setLoadingMovie(false); }
      edit();
      movieId.current = crypto.randomUUID();
      transfer.current = {};
      setStatus("جارٍ حفظ المسودة على هذا الجهاز…");
      setMovie(file);
      setPreviewFailed(false);
      return;
    }
    if (photos.length + files.length > MAX_PHOTOS) {
      setError(
        "الحد الأقصى 300 صورة. يمكنك إضافة " +
          (MAX_PHOTOS - photos.length) +
          " صورة أخرى.",
      );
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
    setPhotos([
      ...photos,
      ...files.map((file) => ({ file, id: crypto.randomUUID() })),
    ]);
  }
  async function publish(event) {
    event.preventDefault();
    if (!meta || busy || posting || !ready || checking || loadingMovie || missingAttachments) return;
    if (breaking && !window.confirm("نشر الخبر كعاجل وإرسال إشعار للمشتركين؟"))
      return;
    const ctrl = new AbortController();
    uploadControl.current = ctrl;
    cancelled.current = false;
    const guard = () => {
      if (ctrl.signal.aborted) throw new Error("paused");
    };
    setBusy(true);
    setState({ stage: "prepare" });
    setError("");
    try {
      const data = new FormData();
      requestId.current ||= crypto.randomUUID();
      await save();
      const known = new Set(recent()),
        seen = new Set(),
        unique = [];
      let prior = 0;
      setChecking(true);
      try {
        for (const item of [...photos, ...(movie ? [{ file: movie }] : [])]) {
          guard();
          const key = (item.hash ||= await fingerprint(item.file).catch(() =>
            crypto.randomUUID(),
          ));
          if (known.has(key)) prior++;
          if (!seen.has(key) && item.id) unique.push(item);
          seen.add(key);
        }
        history.current = [...seen];
      } finally {
        setChecking(false);
      }
      guard();
      if (
        unique.length !== photos.length &&
        window.confirm(
          "اكتشفنا " +
            (photos.length - unique.length) +
            " صورة مكررة. هل تريد حذف التكرار ومراجعة الألبوم قبل النشر؟",
        )
      ) {
        setDuplicates(photos.length - unique.length);
        setPhotos(unique);
        return;
      }
      if (
        prior &&
        !resume &&
        !window.confirm(
          "سبق نشر " +
            prior +
            " من هذه المرفقات من هذا الجهاز. هل تريد نشرها مجددًا؟",
        )
      )
        return;
      data.set("requestId", requestId.current);
      if (breaking) data.set("breaking", "1");
      if (title?.trim()) data.set("title", title?.trim());
      if (excerpt) data.set("excerpt", excerpt);
      if (translation)
        for (const [k, v] of Object.entries(translation)) data.set(k, v);
      data.set("text", text.trim());
      if (category) data.set("category", category);
      let saved = 0;
      if (movie) {
        video.current?.pause();
        let encoded = movie;
        if (transfer.current.encoded) encoded = transfer.current.encoded;
        if (
          !transfer.current.id &&
          "VideoEncoder" in window &&
          "VideoDecoder" in window &&
          (previewFailed || movie.size > 1024 * 1024)
        ) {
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
                previewFailed,
              );
          } catch {
            encoded = movie;
          } finally {
            controller.current = null;
          }
        }
        guard();
        const issue = fileProblem(encoded);
        if (issue) throw new Error(issue);
        saved += movie.size - encoded.size;
        if (encoded.size > chunkSize) {
          if (!transfer.current.id) {
            transfer.current = {
              id: crypto.randomUUID(),
              encoded: encoded === movie ? null : encoded,
              next: 1,
            };
            await save();
          }
          setState({ stage: "movie", percent: 0 });
          await uploadMovie(
            encoded,
            transfer.current.id,
            (percent, next) => {
              setState({ stage: "movie", percent });
              if (next !== transfer.current.next) {
                transfer.current.next = next;
                save();
              }
            },
            ctrl.signal,
            transfer.current.next,
            () => setState({ stage: "retry" }),
          );
          data.set("movieId", transfer.current.id);
        } else data.set("file", encoded);
        if (!photos.length) {
          const poster = await videoPoster(video.current);
          if (poster?.size && poster.size <= 1024 * 1024)
            data.set("poster", poster, "poster.jpg");
        }
      }
      guard();
      const thumb = await thumbnail(photos[0]?.file || data.get("poster"));
      if (thumb) data.set("thumb", thumb, "small.jpg");
      if (photos.length === 1 && !movie && !photos[0].sent) {
        const image = await optimizePhoto(photos[0].file);
        const issue = fileProblem(image);
        if (issue) throw new Error(issue);
        data.set("file", image);
        saved += photos[0].file.size - image.size;
      } else if (photos.length) {
        await uploadAlbum(photos, setState, ctrl.signal, () => {
          clearTimeout(timer.current);
          timer.current = setTimeout(save, 500);
        });
        for (const item of photos) {
          data.append("photos", item.id);
          saved += item.file.size - item.sent;
        }
      }
      guard();
      await save();
      setState({ stage: "upload", percent: 0 });
      const result = await retryUpload("/api/admin/quick-post", data, (fraction) =>
        setState(
          fraction === 1
            ? { stage: "save" }
            : { stage: "upload", percent: Math.floor(fraction * 100) },
        ),
        ctrl.signal, () => setState({ stage: "retry" }),
      );
      if (!result.slug) throw new Error("post_failed");
      try {
        localStorage.setItem(
          recentKey,
          JSON.stringify(
            [...new Set([...history.current, ...recent()])].slice(0, 1500),
          ),
        );
      } catch {
        /* optional */
      }
      discard();
      setPublished({ slug: result.slug, saved });
      onPublished();
    } catch (err) {
      if (err.message === "restart_movie") transfer.current = {};
      setResume(!cancelled.current);
      if (err.message === "photos_expired")
        photos.forEach((item) => {
          item.sent = 0;
        });
      await save();
      setError(
        cancelled.current
          ? "أُلغي الرفع وبقيت المسودة قابلة للتعديل."
          : ctrl.signal.aborted
            ? problems.paused
            : (err.photo ? "الصورة " + err.photo + " · " : "") +
              (problems[err.message] ||
                "تعذّر تأكيد النشر. احتفظنا بالنص والمرفقات هنا، أعد المحاولة."),
      );
    } finally {
      setBusy(false);
      setState(null);
    }
  }

  if (!ready)
    return (
      <div className="quick-post" role="status">
        تجهيز مساحة النشر…
      </div>
    );
  const stop = (cancel) => {
    cancelled.current = cancel;
    uploadControl.current?.abort();
    controller.current?.abort();
  };
  return (
    <form className="quick-post" aria-label="نشر سريع" onSubmit={publish}>
      <div className="quick-heading">
        <label htmlFor="quick-body">
          <span className="admin-logo" aria-hidden />
          نشر سريع
        </label>
        <select
          disabled={posting}
          value={category}
          aria-label="قسم الخبر"
          onChange={(e) => {
            edit();
            setCategory(e.target.value);
          }}
        >
          <option value="">
            تلقائي{meta && section ? " · " + section.name_ar : ""}
          </option>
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
          setTranslation(null);
          setExcerpt("");
        }}
      />
      {photos.length > 0 && (
        <>
          {photos.length > 1 && (
            <div className="album-nav">
              <strong>{photos.length} صورة</strong>
              <button
                type="button"
                disabled={!current}
                onClick={() => setPage(current - 1)}
              >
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
                move={move}
                index={photos.indexOf(item)}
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
              المعاينة غير متاحة على هذا الجهاز. سنحاول تجهيز الفيديو عند النشر.
              <button type="button" onClick={() => {setPreviewFailed(false);setAttemptPreview(n => n+1);}}>إعادة المعاينة</button>
            </p>
          ) : (
            <video
              key={movieURL+attemptPreview}
              src={movieURL}
              ref={video}
              onError={() => setPreviewFailed(true)}
              playsInline
              controls
              preload="metadata"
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
              movieId.current = "";
              transfer.current = {};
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
          <label>
            <span>
              {title ? "عنوان الخبر" : "العنوان التلقائي · اضغط للتعديل"}
            </span>
            <textarea
              dir="auto"
              rows={1}
              maxLength={240}
              value={title ?? meta.title}
              onBlur={() => {
                if (!title?.trim()) setTitle(null);
              }}
              disabled={posting}
              onChange={(e) => {
                edit();
                setTranslation(null);
                setTitle(e.target.value);
              }}
            />
          </label>
          {title && (
            <button
              type="button"
              disabled={posting}
              onClick={() => {
                edit();
                setTitle(null);
                setTranslation(null);
              }}
            >
              اعتماد العنوان التلقائي
            </button>
          )}
        </div>
      ) : (
        <p className="cms-hint">
          سنستخرج العنوان والملخص من نصك. يمكنك إضافة حتى 300 صورة وفيديو.
        </p>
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
        accept={[...VIDEO_TYPES.keys(),".mp4",".mov",".m4v",".webm"].join(",")}
        onChange={choose}
        disabled={posting}
      />
      {duplicates > 0 && (
        <p role="status">أزلنا {duplicates} صورة مكررة من الاختيار.</p>
      )}
      {meta && !posting && (
        <div className="review-options">
          <Assistant
            text={text}
            disabled={posting}
            categories={categories}
            apply={(d, fr) => {
              edit();
              setText(d.text);
              setTitle(d.title);
              setExcerpt(d.excerpt);
              setCategory(d.category);
              setTranslation(
                fr
                  ? {
                      titleFr: d.titleFr,
                      bodyFr: d.bodyFr,
                      excerptFr: d.excerptFr,
                    }
                  : null,
              );
            }}
          />
          <button type="button" onClick={() => setPreview(true)}>
            معاينة
          </button>
        </div>
      )}
      {meta && !posting && (
        <details className="urgency">
          <summary>خيارات النشر{breaking ? " · عاجل" : ""}</summary>
          <label>
            <input
              type="checkbox"
              checked={breaking}
              onChange={(e) => {
                edit();
                setBreaking(e.target.checked);
              }}
            />{" "}
            خبر عاجل وإشعار المتابعين
          </label>
        </details>
      )}
      {translation && (
        <small>
          النسخة الفرنسية مرفقة. تعديل النص أو العنوان يزيل الترجمة.
        </small>
      )}
      {preview && (
        <ReaderPreview
          onClose={() => setPreview(false)}
          photos={photos}
          movieURL={movieURL}
          text={text}
          title={title?.trim() || meta.title}
          section={
            categories.find((c) => c.slug === category)?.name_ar ||
            section?.name_ar
          }
        />
      )}
      {posting ? (
        <Progress
          pause={() => stop(false)}
          cancel={() => stop(true)}
          state={state}
          total={photos.length}
          skip={() => controller.current?.abort()}
        />
      ) : (
        <div className="quick-actions">
          <button type="button" onClick={() => photoInput.current.click()}>
            <ImagePlus size={19} />
            صور
          </button>
          <button type="button" disabled={loadingMovie} onClick={() => movieInput.current.click()}>
            <Video size={20} />
            {loadingMovie ? "جاري قراءة الفيديو…" : "فيديو"}
          </button>
          <button
            type="submit"
            className="cms-primary-button"
            disabled={!meta || busy || loadingMovie || missingAttachments}
          >
            <Send size={16} />
            {resume ? "متابعة" : "نشر"}
          </button>
        </div>
      )}
      {!posting && status && (text || photos.length > 0 || movie) && (
        <div className="draft-status">
          <small>{status}</small>
          <button
            type="button"
            onClick={() => {
              if (window.confirm("مسح المسودة المحلية ومرفقاتها؟")) discard();
            }}
          >
            مسح
          </button>
        </div>
      )}
      {missingAttachments && (
        <div className="draft-status" role="alert">
          <small>تعذر استعادة بعض المرفقات. أعد اختيارها ثم أكّد أن المنشور جاهز.</small>
          <button type="button" onClick={() => {if(window.confirm("هل تأكدت من المرفقات؟")) {setMissingAttachments(false); edit();}}}>تأكيد المرفقات</button>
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
          {published.saved > 104857 && (
            <small>وفّرت {(published.saved / 1048576).toFixed(1)} م.ب</small>
          )}
          <a
            href={"/article/" + encodeURIComponent(published.slug)}
            target="_blank"
            rel="noreferrer"
          >
            عرض الخبر
          </a>
        </div>
      )}
    </form>
  );
}
