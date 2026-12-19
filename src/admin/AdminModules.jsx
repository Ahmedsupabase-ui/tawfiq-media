import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight, CheckCircle2, CircleAlert, ExternalLink, Facebook, FileImage, ImagePlus,
  LoaderCircle, PlayCircle, Plus, RefreshCw, Search, ShieldCheck, Trash2,
  UploadCloud, UserCog, Video, X, Pencil, Copy, Check, Link2, LockKeyhole
} from "lucide-react";

const API = (import.meta.env.VITE_TAWFIQ_API_URL || "https://tawfiq-media-api.tawfiq-media-news.workers.dev").replace(/\/$/, "");
const ROLE_LABELS = {
  super_admin: "المدير العام",
  admin: "مدير الموقع",
  chief_editor: "رئيس التحرير",
  editor: "محرر",
  journalist: "صحفي",
  media_manager: "مسؤول الوسائط"
};
const ROLE_CODES = ["super_admin", "admin", "chief_editor", "editor", "journalist", "media_manager"];

async function parseApi(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const messages = {
      unauthorized: "انتهت جلسة الدخول، سجّل الدخول مجددًا.",
      editorial_permission_required: "لا تملك صلاحية تنفيذ هذه العملية.",
      media_file_required: "اختر صورة أولًا.",
      unsupported_media_type: "الملفات المدعومة: JPG وPNG وWebP وGIF وAVIF.",
      media_file_too_large: "حجم الصورة يجب ألا يتجاوز 12 ميغابايت.",
      media_in_use: "لا يمكن حذف هذه الصورة لأنها مستخدمة في خبر أو ملف كاتب.",
      invalid_video_url: "أدخل رابط YouTube أو Facebook أو Vimeo صالحًا ويبدأ بـ HTTPS.",
      video_article_required: "اختر الخبر المرتبط بالفيديو.",
      last_super_admin: "لا يمكن إزالة صلاحية آخر مدير عام نشط.",
      cannot_remove_own_super_admin: "لا يمكنك إزالة صلاحية المدير العام عن حسابك.",
      cannot_change_own_status: "لا يمكنك تعطيل حسابك الحالي.",
      team_member_not_found: "لم يتم العثور على عضو الفريق.",
      facebook_app_credentials_invalid: "تحقق من App ID وApp Secret من إعدادات تطبيق Meta.",
      facebook_app_not_configured: "أدخل بيانات تطبيق Meta واحفظها أولًا.",
      facebook_credentials_save_failed: "تعذر حفظ بيانات Meta مشفّرة. تحقق من إعداد الخادم.",
      facebook_integration_not_configured: "لم يتم إعداد ربط فيسبوك بعد."
    };
    throw new Error(messages[data.error] || data.error || "تعذر إكمال العملية. حاول مرة أخرى.");
  }
  return data;
}

function formatBytes(value) {
  const bytes = Number(value) || 0;
  if (bytes < 1024) return bytes + " بايت";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}
function dateText(value) {
  if (!value) return "—";
  const date = new Date(value.includes("T") ? value : value.replace(" ", "T") + "Z");
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("ar-MR", { dateStyle: "medium" }).format(date);
}
function Status({ children, tone = "neutral" }) {
  return <span className={"admin-chip admin-chip--" + tone}>{children}</span>;
}
function Alert({ kind = "error", children }) {
  const Icon = kind === "success" ? CheckCircle2 : CircleAlert;
  return <div className={"admin-work-alert admin-work-alert--" + kind}><Icon size={18}/><span>{children}</span></div>;
}
function ConfirmDialog({ title, description, confirmLabel = "حذف نهائي", busy, onCancel, onConfirm }) {
  return (
    <div className="admin-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onCancel(); }}>
      <section className="admin-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-confirm-title" dir="rtl">
        <button className="admin-dialog-close" type="button" onClick={onCancel} disabled={busy} aria-label="إغلاق"><X size={19}/></button>
        <span className="admin-dialog-danger-icon"><Trash2 size={22}/></span>
        <h2 id="admin-confirm-title">{title}</h2>
        <p>{description}</p>
        <div className="admin-dialog-actions">
          <button type="button" className="admin-secondary-button" onClick={onCancel} disabled={busy}>إلغاء</button>
          <button type="button" className="admin-danger-button" onClick={onConfirm} disabled={busy}>
            {busy ? <LoaderCircle className="admin-spin" size={17}/> : <Trash2 size={17}/>} {confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}

function useAdminApi(getToken) {
  const request = useCallback(async (path, options = {}) => {
    const token = await getToken();
    if (!token) throw new Error("انتهت جلسة الدخول.");
    const headers = { Authorization: "Bearer " + token, ...(options.headers || {}) };
    if (options.body && !(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
    const response = await fetch(API + path, { ...options, headers });
    return parseApi(response);
  }, [getToken]);
  return request;
}

export function MediaManager({ getToken, onBack, roles = [] }) {
  const request = useAdminApi(getToken);
  const canDelete = roles.includes("super_admin") || roles.includes("admin") || roles.includes("media_manager");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null);
  const [altAr, setAltAr] = useState("");
  const [altFr, setAltFr] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [deleting, setDeleting] = useState(null);
  const [copiedId, setCopiedId] = useState("");

  const reload = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const data = await request("/api/admin/media");
      setItems(data.media || []);
    } catch (e) { setError(e.message || "تعذر تحميل مكتبة الوسائط."); }
    finally { setLoading(false); }
  }, [request]);
  useEffect(() => { reload(); }, [reload]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => !q || (item.original_name || "").toLowerCase().includes(q) || (item.alt_ar || "").toLowerCase().includes(q));
  }, [items, query]);

  async function upload(event) {
    event.preventDefault();
    if (!file) { setError("اختر صورة من جهازك."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("altAr", altAr);
      form.append("altFr", altFr);
      await request("/api/admin/media", { method: "POST", body: form });
      setFile(null); setAltAr(""); setAltFr("");
      const input = document.getElementById("admin-media-upload");
      if (input) input.value = "";
      setMessage("تم رفع الصورة وحفظها في مكتبة الوسائط.");
      await reload();
    } catch (e) { setError(e.message || "تعذر رفع الصورة."); }
    finally { setBusy(false); }
  }

  async function deleteMedia() {
    if (!deleting) return;
    setBusy(true); setError("");
    try {
      await request("/api/admin/media/" + encodeURIComponent(deleting.id), { method: "DELETE" });
      setItems((old) => old.filter((item) => item.id !== deleting.id));
      setMessage("تم حذف الملف من R2 ومكتبة الوسائط.");
      setDeleting(null);
    } catch (e) { setError(e.message || "تعذر حذف الملف."); }
    finally { setBusy(false); }
  }

  async function copyUrl(item) {
    const url = window.location.origin + item.url;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(""), 1500);
    } catch { setError("تعذر نسخ الرابط من المتصفح."); }
  }

  return (
    <section className="admin-workspace" dir="rtl">
      <div className="admin-workspace-heading">
        <div><span className="admin-kicker">MEDIA LIBRARY</span><h1>مكتبة الوسائط</h1><p>ارفع صور الأخبار وخزّنها بأمان في Cloudflare R2.</p></div>
        <button className="admin-secondary-button" type="button" onClick={onBack}><ArrowRight size={17}/> لوحة التحكم</button>
      </div>
      {error && <Alert>{error}</Alert>}
      {message && <Alert kind="success">{message}</Alert>}
      <div className="admin-workspace-stats">
        <div><span>إجمالي الملفات</span><strong>{items.length}</strong></div>
        <div><span>النتائج الحالية</span><strong>{filtered.length}</strong></div>
        <div><span>حد الملف</span><strong>12 MB</strong></div>
      </div>
      <form className="admin-upload-panel" onSubmit={upload}>
        <div className="admin-panel-heading"><span className="admin-module-icon"><ImagePlus size={21}/></span><div><strong>رفع صورة جديدة</strong><small>JPG · PNG · WebP · GIF · AVIF</small></div></div>
        <label className="admin-file-drop" htmlFor="admin-media-upload">
          <UploadCloud size={25}/>
          <strong>{file ? file.name : "اضغط لاختيار صورة من جهازك"}</strong>
          <span>{file ? formatBytes(file.size) : "يمكن رفع صورة واحدة في كل مرة، حتى 12 ميغابايت."}</span>
          <input id="admin-media-upload" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={(e) => setFile(e.target.files?.[0] || null)}/>
        </label>
        <div className="admin-form-grid">
          <label className="admin-field"><span>النص البديل بالعربية</span><input value={altAr} onChange={(e) => setAltAr(e.target.value)} maxLength={240} placeholder="وصف الصورة لقارئ الشاشة ومحركات البحث"/></label>
          <label className="admin-field"><span>Texte alternatif en français</span><input dir="ltr" value={altFr} onChange={(e) => setAltFr(e.target.value)} maxLength={240} placeholder="Description de l’image"/></label>
        </div>
        <div className="admin-form-actions"><button type="submit" className="admin-primary-button" disabled={busy || !file}>{busy ? <LoaderCircle className="admin-spin" size={17}/> : <UploadCloud size={17}/>} رفع إلى المكتبة</button></div>
      </form>
      <div className="admin-list-toolbar">
        <label className="admin-search-field"><Search size={18}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث باسم الملف…"/></label>
        <button className="admin-icon-button" type="button" onClick={reload} disabled={loading} aria-label="تحديث"><RefreshCw size={18}/></button>
      </div>
      {loading ? <div className="admin-module-empty"><LoaderCircle className="admin-spin" size={24}/> جارٍ تحميل المكتبة…</div> :
        filtered.length === 0 ? <div className="admin-module-empty"><FileImage size={32}/><strong>{items.length ? "لا توجد نتائج" : "مكتبة الوسائط فارغة"}</strong><span>ستظهر الصور التي ترفعها هنا ويمكنك نسخ رابطها لاستخدامه في الأخبار.</span></div> :
        <div className="admin-media-grid">{filtered.map((item) => (
          <article className="admin-media-card" key={item.id}>
            <div className="admin-media-preview"><img src={API + item.url} alt={item.alt_ar || item.original_name} loading="lazy"/></div>
            <div className="admin-media-info"><strong title={item.original_name}>{item.original_name}</strong><span>{formatBytes(item.size_bytes)} · {dateText(item.created_at)}</span></div>
            <div className="admin-media-actions">
              <button type="button" className="admin-secondary-button" onClick={() => copyUrl(item)}><Copy size={15}/>{copiedId === item.id ? "نُسخ الرابط" : "نسخ الرابط"}</button>
              {canDelete && <button type="button" className="admin-danger-icon-button" onClick={() => setDeleting(item)} aria-label="حذف الصورة"><Trash2 size={17}/></button>}
            </div>
          </article>
        ))}</div>}
      {deleting && <ConfirmDialog title="حذف الصورة نهائيًا؟" description={`سيتم حذف «${deleting.original_name}» من R2 وقاعدة البيانات. لا يمكن التراجع عن هذه العملية.`} busy={busy} onCancel={() => !busy && setDeleting(null)} onConfirm={deleteMedia}/>}
    </section>
  );
}

export function VideosManager({ getToken, onBack }) {
  const request = useAdminApi(getToken);
  const [videos, setVideos] = useState([]);
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ articleId: "", title: "", externalUrl: "" });
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [deleting, setDeleting] = useState(null);

  const reload = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const data = await request("/api/admin/videos");
      setVideos(data.videos || []); setArticles(data.articles || []);
    } catch (e) { setError(e.message || "تعذر تحميل الفيديوهات."); }
    finally { setLoading(false); }
  }, [request]);
  useEffect(() => { reload(); }, [reload]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return videos.filter((v) => !q || (v.title || "").toLowerCase().includes(q) || (v.article_title || "").toLowerCase().includes(q) || (v.external_url || "").toLowerCase().includes(q));
  }, [videos, query]);

  function resetForm() { setEditing(null); setForm({ articleId: "", title: "", externalUrl: "" }); }
  function editVideo(item) { setEditing(item.id); setForm({ articleId: item.article_id, title: item.title || "", externalUrl: item.external_url || "" }); window.scrollTo({ top: 0, behavior: "smooth" }); }

  async function save(event) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const payload = JSON.stringify(form);
      if (editing) await request("/api/admin/videos/" + encodeURIComponent(editing), { method: "PATCH", body: payload });
      else await request("/api/admin/videos", { method: "POST", body: payload });
      resetForm();
      setMessage(editing ? "تم تحديث رابط الفيديو." : "تمت إضافة الفيديو وربطه بالخبر.");
      await reload();
    } catch (e) { setError(e.message || "تعذر حفظ الفيديو."); }
    finally { setBusy(false); }
  }

  async function removeVideo() {
    if (!deleting) return;
    setBusy(true); setError("");
    try {
      await request("/api/admin/videos/" + encodeURIComponent(deleting.id), { method: "DELETE" });
      setVideos((old) => old.filter((v) => v.id !== deleting.id));
      setDeleting(null); setMessage("تم حذف رابط الفيديو.");
    } catch (e) { setError(e.message || "تعذر حذف الفيديو."); }
    finally { setBusy(false); }
  }

  return (
    <section className="admin-workspace" dir="rtl">
      <div className="admin-workspace-heading">
        <div><span className="admin-kicker">VIDEO DESK</span><h1>إدارة الفيديوهات</h1><p>اربط فيديوهات YouTube وFacebook وVimeo بالأخبار المنشورة أو المسودات.</p></div>
        <button className="admin-secondary-button" type="button" onClick={onBack}><ArrowRight size={17}/> لوحة التحكم</button>
      </div>
      {error && <Alert>{error}</Alert>}
      {message && <Alert kind="success">{message}</Alert>}
      <form className="admin-upload-panel" onSubmit={save}>
        <div className="admin-panel-heading"><span className="admin-module-icon"><Video size={21}/></span><div><strong>{editing ? "تحرير رابط فيديو" : "إضافة فيديو"}</strong><small>لا يتم رفع الفيديو إلى الموقع؛ نحتفظ بالرابط الخارجي فقط.</small></div></div>
        <div className="admin-form-grid">
          <label className="admin-field"><span>الخبر المرتبط *</span><select required value={form.articleId} onChange={(e) => setForm((old) => ({ ...old, articleId: e.target.value }))}><option value="">اختر الخبر</option>{articles.map((a) => <option key={a.id} value={a.id}>{a.title} · {a.status === "published" ? "منشور" : "مسودة"}</option>)}</select></label>
          <label className="admin-field"><span>عنوان الفيديو</span><input value={form.title} onChange={(e) => setForm((old) => ({ ...old, title: e.target.value }))} maxLength={240} placeholder="عنوان مختصر للفيديو"/></label>
        </div>
        <label className="admin-field"><span>رابط الفيديو *</span><input required type="url" dir="ltr" value={form.externalUrl} onChange={(e) => setForm((old) => ({ ...old, externalUrl: e.target.value }))} placeholder="https://www.youtube.com/watch?v=..."/></label>
        <div className="admin-form-actions"><button type="submit" className="admin-primary-button" disabled={busy || articles.length === 0}>{busy ? <LoaderCircle className="admin-spin" size={17}/> : editing ? <Pencil size={17}/> : <Plus size={17}/>} {editing ? "حفظ التعديلات" : "إضافة الفيديو"}</button>{editing && <button type="button" className="admin-secondary-button" onClick={resetForm} disabled={busy}>إلغاء التحرير</button>}</div>
        {articles.length === 0 && <small className="admin-field-hint">أنشئ خبرًا أولًا حتى تتمكن من ربط الفيديو به.</small>}
      </form>
      <div className="admin-list-toolbar"><label className="admin-search-field"><Search size={18}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث عن فيديو أو خبر…"/></label><button type="button" className="admin-icon-button" onClick={reload} disabled={loading} aria-label="تحديث"><RefreshCw size={18}/></button></div>
      {loading ? <div className="admin-module-empty"><LoaderCircle className="admin-spin" size={24}/> جارٍ تحميل الفيديوهات…</div> :
        filtered.length === 0 ? <div className="admin-module-empty"><PlayCircle size={32}/><strong>{videos.length ? "لا توجد نتائج مطابقة" : "لا توجد فيديوهات بعد"}</strong><span>أضف رابط فيديو واربطه بالخبر المناسب ليظهر في سجل الفيديوهات.</span></div> :
        <div className="admin-data-list">{filtered.map((item) => (
          <article className="admin-data-row" key={item.id}>
            <span className="admin-row-icon"><PlayCircle size={20}/></span>
            <div className="admin-data-main"><strong>{item.title || item.article_title || "فيديو دون عنوان"}</strong><span>{item.article_title} · {item.provider.toUpperCase()}</span><a href={item.external_url} target="_blank" rel="noreferrer" dir="ltr">{item.external_url}</a></div>
            <div className="admin-row-actions"><button type="button" className="admin-secondary-button" onClick={() => editVideo(item)}><Pencil size={15}/> تحرير</button><button type="button" className="admin-danger-icon-button" onClick={() => setDeleting(item)} aria-label="حذف"><Trash2 size={17}/></button><a className="admin-icon-button" href={item.external_url} target="_blank" rel="noreferrer" aria-label="فتح الفيديو"><ExternalLink size={16}/></a></div>
          </article>
        ))}</div>}
      {deleting && <ConfirmDialog title="حذف رابط الفيديو؟" description={`سيتم حذف رابط «${deleting.title || deleting.article_title}» من قاعدة البيانات. لن يتم حذف الفيديو من المنصة الأصلية.`} confirmLabel="حذف الرابط" busy={busy} onCancel={() => !busy && setDeleting(null)} onConfirm={removeVideo}/>}
    </section>
  );
}


export function FacebookSyncManager({ getToken, onBack }) {
  const request = useAdminApi(getToken);
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [appId, setAppId] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [showCredentials, setShowCredentials] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState("");

  const resultCode = new URLSearchParams(window.location.search).get("facebook");
  const resultMessages = {
    connected: "تم ربط صفحة فيسبوك بنجاح. ستصل المنشورات الجديدة تلقائيًا.",
    authorization_failed: "لم تكتمل موافقة فيسبوك. حاول الاتصال مجددًا.",
    authorization_expired: "انتهت صلاحية طلب الربط. اضغط الاتصال مرة أخرى.",
    page_not_found: "لم تظهر الصفحة المطلوبة ضمن الصفحات التي يديرها الحساب الذي وافق على الربط.",
    page_permission_required: "الحساب لا يملك إحدى صلاحيات إدارة الصفحة المطلوبة. امنح مدير الصفحة صلاحية إدارة المحتوى أو الإشراف ثم أعد المحاولة.",
    connection_failed: "لم يكتمل الربط مع Meta. تحقق من إعدادات التطبيق وصلاحياته ثم أعد المحاولة."
  };

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await request("/api/admin/integrations/facebook/status");
      setStatus(data);
      setAppId(data.appId || "");
    } catch (e) {
      setError(e.message || "تعذر قراءة حالة ربط فيسبوك.");
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { reload(); }, [reload]);

  async function saveCredentials(event) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      await request("/api/admin/integrations/facebook/configure", {
        method: "POST",
        body: JSON.stringify({ appId, appSecret })
      });
      setAppSecret("");
      setShowCredentials(false);
      setMessage("تم حفظ بيانات التطبيق بصورة مشفّرة داخل الخادم.");
      await reload();
    } catch (e) {
      setError(e.message || "تعذر حفظ بيانات التطبيق.");
    } finally {
      setBusy(false);
    }
  }

  async function connectPage() {
    setBusy(true); setError(""); setMessage("");
    try {
      const data = await request("/api/admin/integrations/facebook/connect", { method: "POST" });
      if (!data.url) throw new Error("لم يتم إنشاء رابط موافقة فيسبوك.");
      window.location.assign(data.url);
    } catch (e) {
      setError(e.message || "تعذر بدء الربط.");
      setBusy(false);
    }
  }

  async function copyValue(value, key) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      window.setTimeout(() => setCopied(""), 1500);
    } catch {
      setError("تعذر النسخ. حدّد النص وانسخه يدويًا.");
    }
  }

  const connected = Boolean(status?.connected);
  return (
    <section className="admin-workspace" dir="rtl">
      <div className="admin-workspace-heading">
        <div><span className="admin-kicker">FACEBOOK PAGE SYNC</span><h1>ربط صفحة فيسبوك</h1><p>اربط الصفحة مرة واحدة، ثم تُستورد المنشورات الجديدة تلقائيًا إلى الأخبار.</p></div>
        <button className="admin-secondary-button" type="button" onClick={onBack}><ArrowRight size={17}/> لوحة التحكم</button>
      </div>
      {resultCode && resultMessages[resultCode] && <Alert kind={resultCode === "connected" ? "success" : "error"}>{resultMessages[resultCode]}</Alert>}
      {error && <Alert>{error}</Alert>}
      {message && <Alert kind="success">{message}</Alert>}
      {loading ? <div className="admin-module-empty"><LoaderCircle className="admin-spin" size={24}/> جارٍ فحص حالة الربط…</div> : (
        <>
          <div className="admin-team-notice">
            <ShieldCheck size={19}/>
            <span>تتم المصادقة عبر نافذة Meta الرسمية. لا نطلب كلمة مرور فيسبوك، ولا نحفظ رموز الوصول مكشوفة؛ تُشفّر بيانات الاعتماد داخل الخادم.</span>
          </div>
          <div className="admin-workspace-stats">
            <div><span>حالة الربط</span><strong>{connected ? "متصل" : "غير متصل"}</strong></div>
            <div><span>رقم الصفحة</span><strong dir="ltr">61568465128849</strong></div>
            <div><span>آخر مزامنة</span><strong>{status?.page?.lastSyncAt ? dateText(status.page.lastSyncAt) : "لم تبدأ بعد"}</strong></div>
          </div>
          {connected && (
            <div className="admin-team-notice">
              <CheckCircle2 size={19}/>
              <span>الصفحة المتصلة: <strong>{status.page?.name || "Facebook Page"}</strong>. ستستقبل المنصة إشعارات المنشورات الجديدة من الصفحة.</span>
            </div>
          )}
          {(!status?.configured || showCredentials) && (
            <form className="admin-upload-panel" onSubmit={saveCredentials}>
              <div className="admin-panel-heading"><span className="admin-module-icon"><ShieldCheck size={21}/></span><div><strong>بيانات تطبيق Meta</strong><small>أدخل App ID وApp Secret من إعدادات تطبيق Tawfiq Media في Meta for Developers. يُرسل السر إلى الخادم عبر HTTPS ويُحفظ مشفّرًا.</small></div></div>
              {!status?.configured && <div className="admin-help-text">أنشئ التطبيق من <a href="https://developers.facebook.com/apps/" target="_blank" rel="noreferrer">Meta for Developers</a>، واختر حالة الاستخدام Manage everything on your Page، ثم انسخ App ID وApp Secret من App settings → Basic. لا ترسل السر في رسالة أو بريد.</div>}
              <div className="admin-form-grid">
                <label className="admin-field"><span>App ID *</span><input required inputMode="numeric" dir="ltr" value={appId} onChange={(e) => setAppId(e.target.value)} placeholder="رقم التطبيق"/></label>
                <label className="admin-field"><span>App Secret *</span><input required type="password" dir="ltr" autoComplete="off" value={appSecret} onChange={(e) => setAppSecret(e.target.value)} placeholder="سر التطبيق"/></label>
              </div>
              <div className="admin-form-actions"><button className="admin-primary-button" type="submit" disabled={busy || !appId.trim() || !appSecret.trim()}>{busy ? <LoaderCircle className="admin-spin" size={17}/> : <ShieldCheck size={17}/>} حفظ مشفّر</button>{status?.configured && <button className="admin-secondary-button" type="button" onClick={() => setShowCredentials(false)} disabled={busy}>إلغاء</button>}</div>
            </form>
          )}
          {status?.configured && (
            <div className="admin-upload-panel">
              <div className="admin-panel-heading"><span className="admin-module-icon"><Facebook size={21}/></span><div><strong>التفويض عبر فيسبوك</strong><small>سيطلب Meta موافقتك على صلاحيات الصفحة اللازمة للمزامنة.</small></div></div>
              <div className="admin-form-actions"><button type="button" className="admin-primary-button" onClick={connectPage} disabled={busy || connected}>{busy ? <LoaderCircle className="admin-spin" size={17}/> : <ExternalLink size={17}/>} {connected ? "الصفحة متصلة" : "ربط صفحة فيسبوك"}</button><button type="button" className="admin-secondary-button" onClick={() => setShowCredentials(true)} disabled={busy}>تغيير بيانات التطبيق</button></div>
            </div>
          )}
          <div className="admin-upload-panel">
            <div className="admin-panel-heading"><span className="admin-module-icon"><Link2 size={21}/></span><div><strong>إعداد Webhooks في Meta</strong><small>استخدم القيم التالية في إعدادات تطبيق Meta.</small></div></div>
            <label className="admin-field"><span>Callback URL</span><div className="admin-copy-value" dir="ltr"><code>{status?.callbackUrl}</code><button type="button" onClick={() => copyValue(status?.callbackUrl || "", "callback")}><Copy size={15}/>{copied === "callback" ? "نُسخ" : "نسخ"}</button></div></label>
            <label className="admin-field"><span>Verify Token</span><div className="admin-copy-value" dir="ltr"><code>{status?.verificationToken || "غير متاح"}</code><button type="button" onClick={() => copyValue(status?.verificationToken || "", "verify")} disabled={!status?.verificationToken}><Copy size={15}/>{copied === "verify" ? "نُسخ" : "نسخ"}</button></div></label>
            <p className="admin-help-text">في لوحة Meta افتح Webhooks، اختر Page، ثم اشترك في الحقل feed. أضف Callback URL وVerify Token أعلاه. أضف عنوان التحويل OAuth التالي إلى Valid OAuth Redirect URIs:</p>
            <code className="admin-mono-block" dir="ltr">https://tawfiq-media.net/api/integrations/facebook/callback</code>
          </div>
          <div className="admin-workspace-footer">
            <button type="button" className="admin-secondary-button" onClick={reload} disabled={busy}><RefreshCw size={16}/> تحديث الحالة</button>
          </div>
        </>
      )}
    </section>
  );
}

export function TeamManager({ getToken, onBack, currentUserId }) {
  const request = useAdminApi(getToken);
  const [members, setMembers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [confirmMember, setConfirmMember] = useState(null);

  const reload = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const data = await request("/api/admin/team");
      setMembers((data.users || []).map((u) => ({ ...u, role_codes: (u.role_codes || "").split(",").filter(Boolean) })));
      setRoles(data.roles || []);
    } catch (e) { setError(e.message || "تعذر تحميل فريق التحرير."); }
    finally { setLoading(false); }
  }, [request]);
  useEffect(() => { reload(); }, [reload]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter((m) => !q || (m.display_name || "").toLowerCase().includes(q) || (m.email || "").toLowerCase().includes(q));
  }, [members, query]);

  async function toggleRole(member, roleCode, enabled) {
    setBusyId(member.id); setError(""); setMessage("");
    try {
      await request("/api/admin/team/users/" + encodeURIComponent(member.id) + "/roles", {
        method: "POST", body: JSON.stringify({ roleCode, enabled })
      });
      setMembers((old) => old.map((m) => m.id === member.id ? {
        ...m, role_codes: enabled ? [...new Set([...m.role_codes, roleCode])] : m.role_codes.filter((r) => r !== roleCode)
      } : m));
      setMessage("تم تحديث صلاحيات " + member.display_name + ".");
    } catch (e) { setError(e.message || "تعذر تحديث الصلاحيات."); }
    finally { setBusyId(""); }
  }

  async function changeStatus() {
    const member = confirmMember;
    if (!member) return;
    setBusyId(member.id); setError("");
    const nextStatus = member.status === "active" ? "suspended" : "active";
    try {
      await request("/api/admin/team/users/" + encodeURIComponent(member.id), {
        method: "PATCH", body: JSON.stringify({ status: nextStatus })
      });
      setMembers((old) => old.map((m) => m.id === member.id ? { ...m, status: nextStatus } : m));
      setMessage(nextStatus === "active" ? "تم إعادة تفعيل الحساب." : "تم تعليق الحساب.");
      setConfirmMember(null);
    } catch (e) { setError(e.message || "تعذر تغيير حالة الحساب."); }
    finally { setBusyId(""); }
  }

  return (
    <section className="admin-workspace" dir="rtl">
      <div className="admin-workspace-heading">
        <div><span className="admin-kicker">EDITORIAL TEAM</span><h1>فريق التحرير</h1><p>إدارة أدوار وصلاحيات الحسابات المعتمدة في الموقع.</p></div>
        <button className="admin-secondary-button" type="button" onClick={onBack}><ArrowRight size={17}/> لوحة التحكم</button>
      </div>
      {error && <Alert>{error}</Alert>}
      {message && <Alert kind="success">{message}</Alert>}
      <div className="admin-team-notice"><ShieldCheck size={19}/><span>إدارة الفريق متاحة للمدير العام فقط. الحسابات الجديدة يجب أن تُنشأ في نظام تسجيل الدخول أولًا، ثم تُمنح الصلاحيات من هنا.</span></div>
      <div className="admin-workspace-stats"><div><span>عدد الحسابات</span><strong>{members.length}</strong></div><div><span>النشطة</span><strong>{members.filter((m) => m.status === "active").length}</strong></div><div><span>الأدوار المتاحة</span><strong>{roles.length}</strong></div></div>
      <div className="admin-list-toolbar"><label className="admin-search-field"><Search size={18}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث باسم العضو أو بريده…"/></label><button type="button" className="admin-icon-button" onClick={reload} disabled={loading} aria-label="تحديث"><RefreshCw size={18}/></button></div>
      {loading ? <div className="admin-module-empty"><LoaderCircle className="admin-spin" size={24}/> جارٍ تحميل الفريق…</div> :
        visible.length === 0 ? <div className="admin-module-empty"><UserCog size={32}/><strong>لا توجد حسابات مطابقة</strong><span>ستظهر الحسابات المعتمدة هنا بعد تسجيلها في نظام الدخول.</span></div> :
        <div className="admin-team-list">{visible.map((member) => {
          const isSelf = member.id === currentUserId;
          return (
            <article className="admin-team-card" key={member.id}>
              <div className="admin-team-member-top"><span className="admin-avatar">{(member.display_name || "؟").slice(0,1)}</span><div className="admin-team-identity"><strong>{member.display_name}</strong><span dir="ltr">{member.email || "بدون بريد"}</span><small>انضم في {dateText(member.created_at)}</small></div><Status tone={member.status === "active" ? "success" : "warning"}>{member.status === "active" ? "نشط" : "معلّق"}</Status></div>
              <div className="admin-role-editor"><strong>الصلاحيات</strong><div className="admin-role-options">{roles.map((role) => {
                const enabled = member.role_codes.includes(role.code);
                const locked = isSelf && role.code === "super_admin";
                return <label className={enabled ? "admin-role-option is-enabled" : "admin-role-option"} key={role.code}><input type="checkbox" checked={enabled} disabled={locked || busyId === member.id || (!enabled && role.code === "super_admin" && member.status !== "active")} onChange={(e) => toggleRole(member, role.code, e.target.checked)}/><span>{ROLE_LABELS[role.code] || role.name}</span></label>;
              })}</div></div>
              <div className="admin-team-card-footer">{isSelf ? <span className="admin-self-note"><LockKeyhole size={14}/> لا يمكن تعطيل حسابك الحالي أو نزع دور المدير العام.</span> :
                <button type="button" className={member.status === "active" ? "admin-danger-button" : "admin-primary-button"} onClick={() => setConfirmMember(member)} disabled={busyId === member.id}>{member.status === "active" ? "تعليق الحساب" : "إعادة تفعيل الحساب"}</button>}</div>
            </article>
          );
        })}</div>}
      {confirmMember && <ConfirmDialog title={confirmMember.status === "active" ? "تعليق حساب العضو؟" : "إعادة تفعيل الحساب؟"} description={confirmMember.status === "active" ? "لن يستطيع هذا العضو الدخول إلى لوحة التحرير حتى تعيد تفعيل حسابه." : "سيتمكن هذا العضو من تسجيل الدخول مجددًا حسب الأدوار المسندة إليه."} confirmLabel={confirmMember.status === "active" ? "تعليق الحساب" : "تفعيل الحساب"} busy={busyId === confirmMember.id} onCancel={() => !busyId && setConfirmMember(null)} onConfirm={changeStatus}/>}
    </section>
  );
}
