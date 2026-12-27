import { useEffect, useRef, useState } from "react";
import { Check, ImagePlus, Send, Video, X } from "lucide-react";
import { describePost, fileProblem, MAX_TEXT, PHOTO_TYPES, VIDEO_TYPES } from "../../shared/quick-post.js";

const problems = {
  invalid_post: "اكتب نص الخبر أولًا.",
  invalid_attachment: "اختر صورة JPG أو PNG أو WebP أو AVIF أو GIF، أو فيديو MP4 أو WebM أو MOV.",
  video_too_large: "حجم الفيديو يتجاوز 40 ميغابايت.",
  media_file_too_large: "حجم الصورة يتجاوز 12 ميغابايت.",
  unauthorized: "انتهت الجلسة. سجّل الدخول مجددًا.",
  editorial_permission_required: "لا تملك صلاحية النشر المباشر.",
  password_change_required: "غيّر كلمة المرور المؤقتة قبل النشر.",
};

// Some mobile browsers defer loading video until playback. A poster is optional.
function videoPoster(video) {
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

export default function QuickPost({ categories, busy, setBusy, request, onPublished }) {
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [published, setPublished] = useState("");
  const [posting, setPosting] = useState(false);
  const requestId = useRef("");
  const photoInput = useRef(null);
  const movieInput = useRef(null);
  const video = useRef(null);
  const isVideo = VIDEO_TYPES.has(file?.type);
  const meta = text.trim() ? describePost(text) : null;
  const section =
    categories.find((c) => c.slug === meta?.category) || categories.find((c) => c.slug === "national");

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!text.trim() && !file) return;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [text, file]);

  function edited() {
    setError("");
    setPublished("");
    requestId.current = "";
  }

  function choose(event) {
    const candidate = event.target.files?.[0];
    event.target.value = "";
    if (!candidate) return;
    const problem = fileProblem(candidate);
    if (problem) {
      setError(problems[problem]);
      return;
    }
    edited();
    setFile(candidate);
  }

  async function publish(event) {
    event.preventDefault();
    if (!meta || busy || posting) return;
    setBusy(true);
    setPosting(true);
    setError("");
    try {
      const data = new FormData();
      requestId.current ||= crypto.randomUUID();
      data.set("requestId", requestId.current);
      data.set("text", text.trim());
      if (file) data.set("file", file);
      if (isVideo) {
        const poster = await videoPoster(video.current);
        if (poster?.size && poster.size <= 1024 * 1024) data.set("poster", poster, "poster.jpg");
      }
      const result = await request("/api/admin/quick-post", { method: "POST", body: data });
      if (!result.ok || !result.slug) throw new Error("post_failed");
      setText("");
      setFile(null);
      requestId.current = "";
      setPublished(result.slug);
      onPublished();
    } catch (err) {
      setError(problems[err.message] || "تعذّر تأكيد النشر. احتفظنا بالنص والمرفق هنا، أعد المحاولة.");
    } finally {
      setBusy(false);
      setPosting(false);
    }
  }

  return (
    <form className="quick-post" aria-label="نشر سريع" onSubmit={publish} aria-busy={posting}>
      <div className="quick-heading">
        <label htmlFor="quick-body">نشر سريع</label>
        <span>على موقع التوفيق ميديا</span>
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
        onChange={(event) => {
          edited();
          setText(event.target.value);
        }}
      />
      {file && preview && (
        <div className="quick-preview">
          {isVideo ? (
            <video
              key={preview}
              src={preview}
              ref={video}
              playsInline
              controls
              preload="auto"
              aria-label="معاينة الفيديو"
            />
          ) : (
            <img src={preview} alt="معاينة الصورة" />
          )}
          <button
            type="button"
            aria-label="إزالة المرفق"
            disabled={posting}
            onClick={() => {
              edited();
              setFile(null);
            }}
          >
            <X size={19} />
          </button>
        </div>
      )}
      {meta ? (
        <div className="quick-summary">
          <span>العنوان التلقائي{section ? " · " + section.name_ar : ""}</span>
          <strong dir="auto">{meta.title}</strong>
        </div>
      ) : (
        <p className="cms-hint">سنختار العنوان والملخص والقسم من نصك تلقائيًا.</p>
      )}
      <input
        type="file"
        ref={photoInput}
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
      <div className="quick-actions">
        <button type="button" disabled={posting} onClick={() => photoInput.current.click()}>
          <ImagePlus size={19} />
          صورة
        </button>
        <button type="button" disabled={posting} onClick={() => movieInput.current.click()}>
          <Video size={20} />
          فيديو
        </button>
        <button type="submit" className="cms-primary-button" disabled={!meta || busy}>
          {posting ? (
            "جارٍ النشر…"
          ) : (
            <>
              <Send size={16} />
              نشر
            </>
          )}
        </button>
      </div>
      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      {published && (
        <div className="quick-done" role="status">
          <Check size={18} />
          تم نشر الخبر
          <a href={"/article/" + encodeURIComponent(published)} target="_blank" rel="noreferrer">
            عرض الخبر
          </a>
        </div>
      )}
    </form>
  );
}
