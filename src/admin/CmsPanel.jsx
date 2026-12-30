import {Assistant} from "./PostReview";
import {Storage, RestorePanel} from "./EditorialTools";
import QuickPost from "./QuickPost.jsx";
import { optimizePhoto } from "./optimizePhoto";
import AdsManager from "./AdsManager.jsx";
import AnalyticsPanel from "./AnalyticsPanel.jsx";
import { useEffect, useMemo, useState } from "react";
import {
  Menu, Activity, AlertCircle, BookOpen, Eye, EyeOff, UserPlus, LayoutDashboard, Check, Copy, Facebook, Megaphone,
  FileImage, ImagePlus, LogOut, Newspaper, Plus,
  RefreshCw, Save, Shield, Trash2, UploadCloud, Users, Video, X
} from "lucide-react";

const API_BASE = "https://api.tawfiq-media.net";
const ROLE_LABELS = {
  publisher: "ناشر", super_admin: "مدير أعلى", admin: "مدير", chief_editor: "رئيس تحرير",
  editor: "محرر", journalist: "صحفي", media_manager: "مدير الوسائط"
};
const STATUS_LABELS = {
  draft: "مسودة", in_review: "قيد المراجعة", approved: "معتمد",
  scheduled: "مجدول", published: "منشور", archived: "مؤرشف"
};

async function apiRequest(path, options = {}) {
  const isForm = typeof FormData !== "undefined" && options.body instanceof FormData;
  const response = await fetch(API_BASE + path, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body && !isForm ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {})
    }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || "request_failed");
    error.status = response.status;
    throw error;
  }
  return payload;
}

function PublisherForm({ reload }) {
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { user } = await apiRequest("/api/admin/team/users", {
        method: "POST",
        body: JSON.stringify({ number: fields.get("number"), password: fields.get("password") })
      });
      form.reset();
      setVisible(false);
      setNotice("تم إنشاء الحساب " + user.number + ". يمكن للناشر الدخول الآن بالرقم وكلمة المرور.");
      await reload().catch(() => setError("تعذّر تحديث القائمة. حدّث البيانات لعرض الحساب."));
    } catch (err) {
      const errors = {
        number_taken: "الرقم مستخدم بالفعل. اختر رقمًا آخر أو راجع حسابات الفريق.",
        invalid_number: "استخدم رقمًا من 4 إلى 15 خانة.",
        password_too_weak: "اختر كلمة مرور من 10 إلى 128 حرفًا."
      };
      setError(errors[err.message] || explainError(err));
    } finally {
      setBusy(false);
    }
  }

  return <form className="cms-form" onSubmit={submit}>
    <p className="cms-hint">يمكن للناشر نشر جميع الأخبار وتعديلها ونقلها إلى السلة. يمكنه إدارة إعلاناته فقط، ولا يمكنه إدارة الحسابات.</p>
    <label>رقم الحساب
      <input name="number" dir="ltr" inputMode="numeric" autoComplete="off" required maxLength={32} placeholder="4 إلى 15 رقمًا" />
    </label>
    <div className="publisher-password">
      <label>كلمة المرور
        <input name="password" dir="ltr" type={visible ? "text" : "password"} autoComplete="new-password" minLength={10} maxLength={128} required placeholder="10 أحرف على الأقل" />
      </label>
      <button type="button" aria-label={visible ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"} onClick={() => setVisible(!visible)}>
        {visible ? <EyeOff size={18}/> : <Eye size={18}/>}
      </button>
    </div>
    <button className="cms-primary-button" disabled={busy}><UserPlus size={17}/>{busy ? "جارٍ الإنشاء…" : "إنشاء حساب الناشر"}</button>
    {error && <div role="alert" className="cms-alert cms-alert--error">{error}</div>}
    {notice && <div role="status" className="cms-alert cms-alert--success">{notice}</div>}
  </form>;
}

function explainError(error) {
  const labels = {
    unauthorized: "انتهت الجلسة. سجّل الدخول من جديد.",
    origin_not_allowed: "رفض الخادم الطلب بسبب مصدر الاتصال.",
    article_create_failed: "تعذر إنشاء المقال. تحقق من البيانات وحاول مرة أخرى.",
    article_update_failed: "تعذر حفظ تعديلات المقال.",
    article_not_found: "المقال غير موجود.",
    senior_editor_permission_required: "هذه العملية تحتاج صلاحية رئيس التحرير أو المدير.",
    media_in_use: "لا يمكن حذف هذا الملف لأنه مستخدم في مقال أو فيديو أو صورة عضو من الطاقم.",
    media_file_too_large: "حجم الصورة يتجاوز 12 ميغابايت.",
    unsupported_media_type: "نوع الملف غير مدعوم. ارفع صورة بصيغة JPG أو PNG أو WebP أو AVIF أو GIF.",
    invalid_video_url: "رابط الفيديو غير مدعوم. استخدم رابط YouTube أو Vimeo أو Facebook.",
    video_article_required: "اختر المقال المرتبط بالفيديو.",
    facebook_app_credentials_invalid: "تحقق من رقم تطبيق Meta والمفتاح السري.",
    facebook_app_not_configured: "أدخل بيانات تطبيق Meta واحفظها أولاً.",
    last_super_admin: "لا يمكن إزالة صلاحية آخر مدير أعلى في النظام.",
    cannot_change_own_status: "لا يمكنك تعطيل حسابك من هذه الشاشة.",
    invalid_role_or_user: "الدور أو حساب المستخدم غير موجود."
  };
  return labels[error?.message] || "تعذر تنفيذ العملية. راجع البيانات أو الصلاحيات ثم حاول مجددًا.";
}

function formatBytes(bytes) {
  const value = Number(bytes || 0);
  if (value < 1024) return value + " B";
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + " KB";
  return (value / (1024 * 1024)).toFixed(1) + " MB";
}

function makeTemporaryPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const values = crypto.getRandomValues(new Uint8Array(28));
  return Array.from(values, (value) => alphabet[value % alphabet.length]).join("");
}

const EMPTY_ARTICLE = {
  titleAr: "", excerptAr: "", bodyAr: "",
  titleFr: "", excerptFr: "", bodyFr: "",
  slug: "", categoryId: "", coverMediaId: "", isBreaking: false, isFeatured: false
};

const EMPTY_AUTHOR = {
  displayName: "", positionAr: "", positionFr: "", bio: "",
  avatarMediaId: "", sortOrder: "10", isActive: true
};

export default function CmsPanel({ user, onLogout, mustChangePassword, onChangePassword }) {
  const roles = user?.roles || [];
  const isSuperAdmin = roles.includes("super_admin");
  const isAdmin = isSuperAdmin || roles.includes("admin");
  const isPublisher = roles.includes("publisher");
  const canPublish = isAdmin || isPublisher;
  const canManageMedia = canPublish || roles.includes("media_manager");
  const canManageAuthors = isAdmin || roles.includes("chief_editor");
  const canManageVideos = isPublisher || roles.some((role) => ["super_admin", "admin", "chief_editor", "editor", "journalist"].includes(role));

  const [more, setMore] = useState(false);
  const [tab, setTab] = useState("overview");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [articles, setArticles] = useState([]);
  const [categories, setCategories] = useState([]);
  const [media, setMedia] = useState([]);
  const [videos, setVideos] = useState([]);
  const [authors, setAuthors] = useState([]);
  const [teamUsers, setTeamUsers] = useState([]);
  const [teamRoles, setTeamRoles] = useState([]);
  const [facebook, setFacebook] = useState(null);
  const [facebookImports, setFacebookImports] = useState([]);
  const [counts,setCounts] = useState(null);
  const [facebookSummary,setFacebookSummary] = useState(null);
  const [audit,setAudit] = useState([]);
  const [articleQuery,setArticleQuery] = useState("");
  const [articleStatus,setArticleStatus] = useState("");
  const [articleOffset,setArticleOffset] = useState(0);
  const [articleHasMore,setArticleHasMore] = useState(false);
  const [openingArticle, setOpeningArticle] = useState("");
  const [articleListBusy,setArticleListBusy] = useState(false);
  const [preview,setPreview] = useState("");
  const [baseline,setBaseline] = useState(JSON.stringify(EMPTY_ARTICLE));
  const [savedAt,setSavedAt] = useState("");
  const [recovery,setRecovery] = useState(null);
  const draftKey = "tawfiq-cms-draft:"+String(user?.id||"");


  const [articleId, setArticleId] = useState("");
  const [articleForm, setArticleForm] = useState(EMPTY_ARTICLE);
  const [videoId, setVideoId] = useState("");
  const [videoForm, setVideoForm] = useState({ articleId: "", externalUrl: "", title: "" });
  const [compressPhoto,setCompressPhoto] = useState(false);
  const [mediaFile, setMediaFile] = useState(null);
  const [mediaAltAr, setMediaAltAr] = useState("");
  const [mediaAltFr, setMediaAltFr] = useState("");
  const [authorId, setAuthorId] = useState("");
  const [authorForm, setAuthorForm] = useState(EMPTY_AUTHOR);
  const [teamForm, setTeamForm] = useState({ email: "", displayName: "", roleCode: "journalist" });
  const [newCredential, setNewCredential] = useState(null);
  const [facebookAppId, setFacebookAppId] = useState("");
  const [facebookAppSecret, setFacebookAppSecret] = useState("");

  const tabs = useMemo(() => {
    const items = [{ id: "overview", label: "نظرة عامة", icon: LayoutDashboard },{ id: "articles", label: "المقالات", icon: Newspaper }];
    items.push({id:"categories",label:"الأقسام",icon:BookOpen});
    if (canManageVideos) items.push({ id: "videos", label: "الفيديوهات", icon: Video });
    if (canManageMedia) items.push({ id: "media", label: "مكتبة الوسائط", icon: FileImage });
    if (canManageAuthors) items.push({ id: "authors", label: "الطاقم الصحفي", icon: Users });
    if (canPublish) items.push({ id: "ads", label: "الإعلانات", icon: Megaphone });
    if (isSuperAdmin) {
      items.push({ id: "users", label: "حسابات الفريق", icon: Shield });
      items.push({ id: "facebook", label: "فيسبوك", icon: Facebook });
      items.push({ id: "analytics", label: "الإحصائيات", icon: Activity });
      items.push({id:"audit",label:"سجل العمليات",icon:BookOpen});
    }
    return items;
  }, [canManageVideos, canManageMedia, canManageAuthors, isSuperAdmin, canPublish]);

  async function loadArticles(offset=articleOffset,query=articleQuery,status=articleStatus) {
    if(typeof offset!=="number")offset=articleOffset;
    setArticleListBusy(true);
    try{
      const params=new URLSearchParams({offset:String(offset),q:query,status});
      const [articleData,categoryData,overview]=await Promise.all([
        apiRequest("/api/admin/articles?"+params),apiRequest("/api/admin/categories"),
        apiRequest("/api/admin/editorial/overview")
      ]);
      setArticles(Array.isArray(articleData.articles)?articleData.articles:[]);
      setCategories(Array.isArray(categoryData.categories)?categoryData.categories:[]);
      setCounts(overview.counts||null);setArticleOffset(offset);setArticleHasMore(Boolean(articleData.hasMore));
    }catch(e){setError(explainError(e));}
    finally{setArticleListBusy(false);}
  }
  async function loadAudit(){
    const data=await apiRequest("/api/admin/editorial/audit");
    setAudit(Array.isArray(data.logs)?data.logs:[]);
  }

  async function loadVideos() {
    const data = await apiRequest("/api/admin/videos");
    setVideos(Array.isArray(data.videos) ? data.videos : []);
    if (!videoForm.articleId && Array.isArray(data.articles) && data.articles[0]) {
      setVideoForm((current) => ({ ...current, articleId: data.articles[0].id }));
    }
  }

  async function loadMedia() {
    const data = await apiRequest("/api/admin/media");
    setMedia(Array.isArray(data.media) ? data.media : []);
  }

  async function loadAuthors() {
    const data = await apiRequest("/api/admin/authors");
    setAuthors(Array.isArray(data.authors) ? data.authors : []);
  }

  async function loadUsers() {
    const data = await apiRequest("/api/admin/team");
    setTeamUsers(Array.isArray(data.users) ? data.users : []);
    setTeamRoles(Array.isArray(data.roles) ? data.roles : []);
  }

  async function loadFacebook() {
    const [data, history] = await Promise.all([
      apiRequest("/api/admin/integrations/facebook/status"),
      apiRequest("/api/admin/integrations/facebook/imports")
    ]);
    setFacebook(data);
    setFacebookAppId(data.appId || "");
    setFacebookImports(Array.isArray(history.imports) ? history.imports : []);
    setFacebookSummary(history.summary||null);
  }

  const primary = ["overview","articles","ads"];
  function tabButton(item) {
    const Icon = item.icon;
    return <button key={item.id} className={tab === item.id ? "is-active" : ""}
      aria-current={tab === item.id ? "page" : undefined}
      onClick={() => {setMore(false); setTab(item.id);}}>
      <Icon size={18}/>{item.label}
    </button>;
  }
  useEffect(() => {
    if (tab !== "overview") document.querySelector(".cms-tabs")?.scrollIntoView({block:"nearest"});
  }, [tab]);

  async function refreshAll() {
    setLoading(true);
    setError("");
    const requests = [loadArticles()];
    if (canManageVideos) requests.push(loadVideos());
    if (canManageMedia || canManageAuthors) requests.push(loadMedia());
    if (canManageAuthors) requests.push(loadAuthors());
    if (isSuperAdmin) {
      requests.push(loadUsers());
      requests.push(loadFacebook());
      requests.push(loadAudit());
    }
    const results = await Promise.allSettled(requests);
    const failed = results.find((result) => result.status === "rejected");
    if (failed) setError(explainError(failed.reason));
    setLoading(false);
  }

  useEffect(() => { refreshAll(); }, []);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fb = params.get("facebook");
    if (fb === "connected") setNotice("تم ربط صفحة فيسبوك. يجري استيراد المنشورات الجديدة تلقائيًا بعد تفعيل Webhook في إعدادات Meta.");
    else if (fb) setError("تعذر إكمال ربط فيسبوك: " + fb);
    if (fb) window.history.replaceState(null, "", "/admin");
  }, []);

  const dirty=JSON.stringify(articleForm)!==baseline;
  useEffect(()=>{
    if(!user?.id)return;
    try{const data=JSON.parse(sessionStorage.getItem(draftKey)||"null");if(data&&data.form&&typeof data.baseline==="string")setRecovery(data);}catch{}
  },[draftKey,user?.id]);
  useEffect(()=>{
    if(!dirty||!user?.id)return;
    const store=()=>{try{const time=new Date().toISOString();sessionStorage.setItem(draftKey,JSON.stringify({form:articleForm,id:articleId,baseline,time}));setSavedAt(time);}catch{setSavedAt("");}};
    const timer=setTimeout(store,350);
    const unload=e=>{store();e.preventDefault();e.returnValue="";};
    window.addEventListener("beforeunload",unload);
    return()=>{clearTimeout(timer);window.removeEventListener("beforeunload",unload);};
  },[dirty,articleForm,articleId,baseline,draftKey,user?.id]);
  function clearRecovery(){
    try{sessionStorage.removeItem(draftKey);}catch{}
    setRecovery(null);setSavedAt("");
  }
  function confirmDiscard(){
    if(dirty&&!window.confirm("هناك تعديلات لم تُحفظ على الخادم. هل تريد تجاهلها؟"))return false;
    return true;
  }
  function restoreDraft(){
    if(!recovery)return;
    setArticleForm({...EMPTY_ARTICLE,...recovery.form});setArticleId(recovery.id||"");setBaseline(recovery.baseline);setSavedAt(recovery.time||"");setRecovery(null);setTab("articles");
  }
  function updateArticleField(field, value) {
    setArticleForm((current) => ({ ...current, [field]: value }));
  }

  async function editArticle(id) {
    if (busy || openingArticle || !confirmDiscard()) return;
    setOpeningArticle(id);
    setError("");
    setNotice("");
    try {
      const data = await apiRequest("/api/admin/article?id=" + encodeURIComponent(id));
      const ar = (data.translations || []).find((item) => item.language === "ar") || {};
      const fr = (data.translations || []).find((item) => item.language === "fr") || {};
      setArticleId(id);
      const next={
        titleAr: ar.title || "", excerptAr: ar.excerpt || "", bodyAr: ar.body || "",
        titleFr: fr.title || "", excerptFr: fr.excerpt || "", bodyFr: fr.body || "",
        slug: data.article.slug || "", categoryId: data.article.category_id || "", coverMediaId: data.article.cover_media_id || "",
        isBreaking: Boolean(data.article.is_breaking), isFeatured: Boolean(data.article.is_featured)
      };
      setArticleForm(next);setBaseline(JSON.stringify(next));setPreview("");clearRecovery();
      setTab("articles");
      document.getElementById("article-editor")?.scrollIntoView({block: "start"});
    } catch (requestError) { setError(explainError(requestError)); }
    finally { setOpeningArticle(""); }
  }

  function resetArticle() {
    setArticleId("");
    const next={...EMPTY_ARTICLE, categoryId:categories[0]?.id||""};
    setArticleForm(next);setBaseline(JSON.stringify(next));setPreview("");clearRecovery();
  }

  async function saveArticle(event) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      if(articleForm.isBreaking && !window.confirm("هذه المادة موسومة كعاجلة. قد يصل إشعار للمتابعين عند نشرها. حفظ؟"))return;
      const payload = {
        ...articleForm,
        categoryId: articleForm.categoryId || null, coverMediaId: articleForm.coverMediaId || null
      };
      const result = await apiRequest(articleId ? "/api/admin/articles/" + encodeURIComponent(articleId) : "/api/admin/articles", {
        method: articleId ? "PATCH" : "POST", body: JSON.stringify(payload)
      });
      setNotice(articleId ? "تم حفظ تعديلات المقال." : "تم إنشاء المقال كمسودة.");
      resetArticle();
      await loadArticles();
      if (result.id && !articleId) setNotice("تم إنشاء المسودة. يمكنك الآن فتحها لإكمال التحرير ثم إرسالها للمراجعة أو نشرها.");
    } catch (requestError) { setError(explainError(requestError)); }
    finally { setBusy(false); }
  }

  async function changeArticleStatus(id, status) {
    setBusy(true); setError(""); setNotice("");
    try {
      await apiRequest("/api/admin/articles/" + encodeURIComponent(id) + "/status", {
        method: "POST", body: JSON.stringify({ status })
      });
      setNotice("تم تحديث حالة المقال: " + (STATUS_LABELS[status] || status));
      await loadArticles();
    } catch (requestError) { setError(explainError(requestError)); }
    finally { setBusy(false); }
  }

  async function deleteArticle(article) {
    if (!window.confirm("نقل الخبر إلى سلة المحذوفات وإخفاؤه عن القرّاء؟")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await apiRequest("/api/admin/articles/" + encodeURIComponent(article.id), { method: "DELETE" });
      if (articleId === article.id) resetArticle();
      setNotice("نُقل الخبر إلى سلة المحذوفات.");
      await loadArticles();
    } catch (requestError) { setError(explainError(requestError)); }
    finally { setBusy(false); }
  }

  async function uploadMedia(event) {
    event.preventDefault();
    if (!mediaFile) { setError("اختر صورة أولاً."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const uploadForm = event.currentTarget;
      const file = compressPhoto ? await optimizePhoto(mediaFile) : mediaFile;
      const form = new FormData();
      form.append("file", file);
      form.append("altAr", mediaAltAr);
      form.append("altFr", mediaAltFr);
      await apiRequest("/api/admin/media", { method: "POST", body: form });
      setMediaFile(null); setMediaAltAr(""); setMediaAltFr("");
      uploadForm.reset();
      setCompressPhoto(false);
      setNotice(file === mediaFile ? "تم رفع الصورة وحفظها في مكتبة الوسائط." : "تم رفع نسخة WebP مضغوطة إلى مكتبة الوسائط.");
      await loadMedia();
    } catch (requestError) { setError(explainError(requestError)); }
    finally { setBusy(false); }
  }

  async function deleteMedia(item) {
    if (!window.confirm("حذف الملف «" + item.original_name + "»؟")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await apiRequest("/api/admin/media/" + encodeURIComponent(item.id), { method: "DELETE" });
      setNotice("تم حذف الملف.");
      await loadMedia();
    } catch (requestError) { setError(explainError(requestError)); }
    finally { setBusy(false); }
  }

  async function saveVideo(event) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      await apiRequest(videoId ? "/api/admin/videos/" + encodeURIComponent(videoId) : "/api/admin/videos", {
        method: videoId ? "PATCH" : "POST", body: JSON.stringify(videoForm)
      });
      setVideoId("");
      setVideoForm({ articleId: articles[0]?.id || "", externalUrl: "", title: "" });
      setNotice(videoId ? "تم تحديث الفيديو." : "تم ربط الفيديو بالمقال.");
      await loadVideos();
    } catch (requestError) { setError(explainError(requestError)); }
    finally { setBusy(false); }
  }

  function editVideo(video) {
    setVideoId(video.id);
    setVideoForm({ articleId: video.article_id, externalUrl: video.external_url || "", title: video.title || "" });
  }

  async function deleteVideo(video) {
    if (!window.confirm("هل تريد إزالة هذا الفيديو؟")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await apiRequest("/api/admin/videos/" + encodeURIComponent(video.id), { method: "DELETE" });
      setNotice("تمت إزالة الفيديو.");
      await loadVideos();
    } catch (requestError) { setError(explainError(requestError)); }
    finally { setBusy(false); }
  }

  async function saveAuthor(event) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      await apiRequest(authorId ? "/api/admin/authors/" + encodeURIComponent(authorId) : "/api/admin/authors", {
        method: authorId ? "PATCH" : "POST", body: JSON.stringify(authorForm)
      });
      setAuthorId(""); setAuthorForm({ ...EMPTY_AUTHOR });
      setNotice(authorId ? "تم تحديث بيانات عضو الطاقم." : "تمت إضافة عضو إلى الطاقم.");
      await loadAuthors();
    } catch (requestError) { setError(explainError(requestError)); }
    finally { setBusy(false); }
  }

  function editAuthor(author) {
    setAuthorId(author.id);
    setAuthorForm({
      displayName: author.display_name || "", positionAr: author.position_ar || "",
      positionFr: author.position_fr || "", bio: author.bio || "",
      avatarMediaId: author.avatar_media_id || "", sortOrder: String(author.sort_order ?? 10),
      isActive: Boolean(author.is_active)
    });
  }

  async function saveTeamUser(event) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice(""); setNewCredential(null);
    const temporaryPassword = makeTemporaryPassword();
    try {
      const data = await apiRequest("/api/admin/team/users", {
        method: "POST",
        body: JSON.stringify({ ...teamForm, temporaryPassword })
      });
      setNewCredential({ email: data.user.email, password: temporaryPassword, displayName: data.user.display_name });
      setTeamForm({ email: "", displayName: "", roleCode: "journalist" });
      setNotice("تم إنشاء الحساب. انسخ كلمة المرور المؤقتة وسلّمها للعضو بطريقة آمنة.");
      await loadUsers();
    } catch (requestError) { setError(explainError(requestError)); }
    finally { setBusy(false); }
  }

  async function updateUserStatus(member, status) {
    setBusy(true); setError(""); setNotice("");
    try {
      await apiRequest("/api/admin/team/users/" + encodeURIComponent(member.id), {
        method: "PATCH", body: JSON.stringify({ status })
      });
      setNotice("تم تحديث حالة الحساب.");
      await loadUsers();
    } catch (requestError) { setError(explainError(requestError)); }
    finally { setBusy(false); }
  }

  async function updateUserRole(member, roleCode, enabled) {
    setBusy(true); setError(""); setNotice("");
    try {
      await apiRequest("/api/admin/team/users/" + encodeURIComponent(member.id) + "/roles", {
        method: "POST", body: JSON.stringify({ roleCode, enabled })
      });
      setNotice("تم تحديث صلاحيات المستخدم.");
      await loadUsers();
    } catch (requestError) { setError(explainError(requestError)); }
    finally { setBusy(false); }
  }

  async function configureFacebook(event) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      await apiRequest("/api/admin/integrations/facebook/configure", {
        method: "POST", body: JSON.stringify({ appId: facebookAppId, appSecret: facebookAppSecret })
      });
      setFacebookAppSecret("");
      await loadFacebook();
      setNotice("تم حفظ بيانات تطبيق Meta بصورة مشفّرة. أكمل الآن خطوة ربط الصفحة.");
    } catch (requestError) { setError(explainError(requestError)); }
    finally { setBusy(false); }
  }

  async function connectFacebook() {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await apiRequest("/api/admin/integrations/facebook/connect", { method: "POST", body: "{}" });
      if (!result.url) throw new Error("facebook_connect_url_missing");
      window.location.assign(result.url);
    } catch (requestError) { setError(explainError(requestError)); setBusy(false); }
  }

  async function copyValue(value) {
    try { await navigator.clipboard.writeText(value); setNotice("تم نسخ القيمة."); }
    catch { setError("لم يتمكن المتصفح من النسخ تلقائيًا. حدد النص وانسخه يدويًا."); }
  }

  const stats = [
    { label: "كل المقالات", value: counts?.total??"—", icon: Newspaper },
    { label: "منشورة", value: counts?.published??"—", icon: Check },
    { label: "مسودات", value: counts?.drafts??"—", icon: BookOpen },
    { label: "قيد المراجعة", value: counts?.review??"—", icon: FileImage }
  ];

  return (
    <section className="cms-shell" dir="rtl">
      <header className="cms-topbar">
        <div className="cms-brand"><span className="admin-logo" role="img" aria-label="التوفيق ميديا" /><div><strong>مركز التحرير</strong></div></div>
        <div className="cms-user"><span>{user?.display_name || user?.email}</span><small>{(roles.map((role) => ROLE_LABELS[role] || role)).join(" · ")}</small><button onClick={()=>{if(confirmDiscard()){clearRecovery();onLogout();}}} disabled={busy}><LogOut size={15} /> خروج</button></div>
      </header>

      {mustChangePassword && <div className="cms-alert cms-alert--warning"><AlertCircle size={18} /><span>يجب تغيير كلمة المرور قبل مواصلة استخدام لوحة الإدارة.</span><button onClick={onChangePassword}>تغيير كلمة المرور</button></div>}

      <nav className="cms-tabs editor-nav" aria-label="أقسام الإدارة">
        {tabs.filter(t=>primary.includes(t.id)).map(tabButton)}
        <button className={!primary.includes(tab) || more ? "is-active" : ""} aria-expanded={more}
          aria-controls="editor-more" onClick={()=>setMore(!more)}><Menu size={18}/>المزيد</button>
        <div id="editor-more" hidden={!more}>{tabs.filter(t=>!primary.includes(t.id)).map(tabButton)}</div>
      </nav>
      {!primary.includes(tab) && !more && <h2 className="editor-title">{tabs.find(t=>t.id===tab)?.label}</h2>}
      {canPublish && <div hidden={tab !== "overview"}>
        <QuickPost userId={user.id} categories={categories} busy={busy} setBusy={setBusy}
          onPublished={() => { setArticleQuery(""); setArticleStatus(""); setArticleOffset(0);
            Promise.allSettled([loadArticles(0,"",""), loadMedia(), loadVideos(), ...(isSuperAdmin ? [loadAudit()] : [])]);
          }} />
      </div>}
      {tab === "overview" && <>
        <div className="cms-shortcuts">
          {isSuperAdmin && <button className="cms-ghost-button" disabled={loading || busy} onClick={()=>setTab("users")}><UserPlus size={17}/> إضافة حساب</button>}
          {canPublish && <button className="cms-ghost-button" disabled={loading || busy} onClick={()=>setTab("ads")}><Megaphone size={17}/> إضافة إعلان</button>}
          {isPublisher && <button className="cms-ghost-button" disabled={busy} onClick={onChangePassword}>تغيير كلمة المرور</button>}
        </div>
        <details className="editor-report"><summary>ملخص النشر والتخزين</summary>
      <div className="cms-stats">{stats.map((item) => { const Icon = item.icon; return <div className="cms-stat" key={item.label}><span><Icon size={17} /></span><strong>{item.value}</strong><small>{item.label}</small></div>; })}</div>
          {canPublish && <Storage bytes={counts?.bytes}/>}
          <button className="cms-ghost-button" onClick={refreshAll} disabled={busy || loading}><RefreshCw size={16}/> تحديث البيانات</button>
        </details>
      </>}
      {error && <div className="cms-alert cms-alert--error" role="alert"><AlertCircle size={17} /> {error}<button onClick={() => setError("")}><X size={15} /></button></div>}
      {notice && <div className="cms-alert cms-alert--success" role="status"><Check size={17} /> {notice}<button onClick={() => setNotice("")}><X size={15} /></button></div>}
      {loading ? <div className="cms-loading"><span className="admin-spinner" /> جارٍ تحميل بيانات لوحة الإدارة…</div> : null}

      {recovery&&<div className="cms-alert cms-alert--warning" role="status">توجد مسودة محلية غير محفوظة على الخادم.<button onClick={restoreDraft}>استعادة</button><button onClick={clearRecovery}>تجاهل</button></div>}
      {!loading&&tab==="overview"&&<details className="editor-report"><summary>أدوات التحرير والتكامل</summary><div className="cms-content-grid">
        <section className="cms-panel"><div className="cms-panel-heading"><h2>التحرير والنشر</h2></div><p className="cms-hint">لإضافة ترجمة فرنسية أو تعديل خبر منشور، افتح المقالات.</p><div className="cms-form-actions"><button className="cms-primary-button" onClick={()=>setTab("articles")}><Plus size={17}/> إنشاء أو تحرير خبر</button><button className="cms-ghost-button" onClick={()=>setTab("categories")}>الأقسام</button></div></section>
        {isSuperAdmin&&<section className="cms-panel"><div className="cms-panel-heading"><h2>تكامل Facebook</h2></div><p>{facebook?facebook.connected?"متصل":"غير متصل":"لم تُحمّل حالة الاتصال"}</p><p>المنشورات المستوردة: {facebookSummary?.imported??"—"} · فشل: {facebookSummary?.failed??"—"}</p><p>آخر استيراد ناجح: {facebookSummary?.last_success||"لم يسجل بعد"}</p><button className="cms-ghost-button" onClick={()=>setTab("facebook")}>سجل الاستيراد</button></section>}
      </div></details>}
      {!loading&&tab==="categories"&&<section className="cms-panel"><div className="cms-panel-heading"><h2>الأقسام الحالية ({categories.length})</h2></div>{categories.length?categories.map(c=><div className="cms-audit-row" key={c.id}><strong>{c.name_ar}</strong><span lang="fr" dir="ltr">{c.name_fr}</span><code dir="ltr">{c.slug}</code></div>):<p className="cms-empty">لا توجد أقسام متاحة.</p>}</section>}
      {!loading&&tab==="audit"&&isSuperAdmin&&<section className="cms-panel"><div className="cms-panel-heading"><h2>آخر 50 عملية</h2><button className="cms-ghost-button" onClick={()=>loadAudit().catch(e=>setError(explainError(e)))}>تحديث</button></div>{audit.length?audit.map((log,i)=><div className="cms-audit-row" key={i}><strong dir="ltr">{log.action}</strong><span>{log.entity_type}</span><small dir="ltr">{log.created_at}</small></div>):<p className="cms-empty">لا توجد عمليات مسجلة.</p>}</section>}
      {!loading && tab === "articles" && (
        <div className="cms-content-grid">
          <section id="article-editor" className="cms-panel" aria-busy={!!openingArticle}>
            {openingArticle ? <div className="cms-loading" role="status"><span className="admin-spinner"/>جارٍ فتح المقال…</div> : <>
            <div className="cms-panel-heading"><div><span className="cms-eyebrow">التحرير والنشر</span><h2>{articleId ? "تعديل المقال" : "إنشاء مقال جديد"}</h2></div>{articleId && <button className="cms-ghost-button" onClick={()=>{if(confirmDiscard())resetArticle()}}><X size={15} /> إلغاء التعديل</button>}</div>
            <form className="cms-form" onSubmit={saveArticle}>
              {articleId&&<RestorePanel key={articleId} article={articleId} request={apiRequest} restore={data=>{
                if(!confirmDiscard())return false;
                setArticleForm({...EMPTY_ARTICLE,...data,isFeatured:Boolean(data.isFeatured),isBreaking:Boolean(data.isBreaking)});return true;
              }}/>}
              <label>العنوان بالعربية<input value={articleForm.titleAr} onChange={(e) => updateArticleField("titleAr", e.target.value)} maxLength={240} required /></label>
              <label>مقدمة مختصرة بالعربية<textarea rows="2" value={articleForm.excerptAr} onChange={(e) => updateArticleField("excerptAr", e.target.value)} maxLength={500} /></label>
              <label>نص المقال بالعربية<textarea rows="7" value={articleForm.bodyAr} onChange={(e) => updateArticleField("bodyAr", e.target.value)} required /></label>
              {canManageAuthors&&articleForm.bodyAr&&<Assistant key={articleId} text={articleForm.bodyAr} disabled={busy} categories={categories} apply={(d,fr)=>{
                setArticleForm(prev=>({...prev,titleAr:d.title,excerptAr:d.excerpt,bodyAr:d.text,categoryId:categories.find(c=>c.slug===d.category)?.id||prev.categoryId,...(fr?{titleFr:d.titleFr,bodyFr:d.bodyFr,excerptFr:d.excerptFr}:{})}))
              }}/>}
              <details className="cms-translation"><summary>النسخة الفرنسية (اختياري)</summary>
                <label lang="fr" dir="ltr">Titre en français<input value={articleForm.titleFr} onChange={(e) => updateArticleField("titleFr", e.target.value)} maxLength={240} /></label>
                <label lang="fr" dir="ltr">Résumé<textarea rows="2" value={articleForm.excerptFr} onChange={(e) => updateArticleField("excerptFr", e.target.value)} maxLength={500} /></label>
                <label lang="fr" dir="ltr">Texte<textarea rows="6" value={articleForm.bodyFr} onChange={(e) => updateArticleField("bodyFr", e.target.value)} /></label>
              </details>
              <div className="cms-form-row">
                <label>رابط المقال (Slug)<input dir="ltr" value={articleForm.slug} onChange={(e) => updateArticleField("slug", e.target.value)} placeholder="news-title-in-english" /></label>
                <label>صورة الغلاف<select value={articleForm.coverMediaId} onChange={(e) => updateArticleField("coverMediaId", e.target.value)}><option value="">من دون صورة غلاف</option>{media.filter((item) => item.content_type?.startsWith("image/")).map((item) => <option value={item.id} key={item.id}>{item.original_name}</option>)}</select></label>
                <label>القسم<select value={articleForm.categoryId} onChange={(e) => updateArticleField("categoryId", e.target.value)}><option value="">من دون قسم</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.name_ar}</option>)}</select></label>
              </div>
              <div className="cms-check-row"><label><input type="checkbox" checked={articleForm.isBreaking} onChange={(e) => updateArticleField("isBreaking", e.target.checked)} /> خبر عاجل</label><label><input type="checkbox" checked={articleForm.isFeatured} onChange={(e) => updateArticleField("isFeatured", e.target.checked)} /> خبر مميز</label></div>
              <div className="cms-form-actions"><button className="cms-primary-button" disabled={busy}><Save size={16} /> {busy ? "جارٍ الحفظ…" : articleId ? "حفظ التعديلات" : "حفظ كمسودة"}</button><button type="button" className="cms-ghost-button" onClick={()=>setPreview(preview?"":"ar")}><Eye size={16}/>{preview?"إغلاق المعاينة":"معاينة الخبر"}</button></div>
              {dirty&&<p className="cms-hint" role="status">{savedAt?"حُفظت نسخة في هذه الجلسة فقط. لم تُحفظ على الخادم.":"تعديلات غير محفوظة على الخادم."}</p>}
              {preview&&<div className="cms-preview" dir={preview==="ar"?"rtl":"ltr"} lang={preview}><button type="button" className="cms-ghost-button" onClick={()=>setPreview(preview==="ar"?"fr":"ar")}>{preview==="ar"?"Français":"العربية"}</button><h3>{preview==="ar"?articleForm.titleAr:articleForm.titleFr}</h3><p>{preview==="ar"?articleForm.excerptAr:articleForm.excerptFr}</p>{articleForm.coverMediaId&&<img src={API_BASE+"/api/media/"+encodeURIComponent(articleForm.coverMediaId)} alt={media.find(m=>m.id===articleForm.coverMediaId)?.alt_ar||""}/>}<p>{preview==="ar"?articleForm.bodyAr:articleForm.bodyFr}</p></div>}
              <p className="cms-hint">يجب إدخال العنوان والنص العربي. يمكنك إضافة الترجمة الفرنسية عند توفرها.</p>
            </form>
            </>}
          </section>

          <section className="cms-panel">
            <div className="cms-panel-heading"><div><span className="cms-eyebrow">سجل المحتوى</span><h2>المقالات ({counts?.total??"—"})</h2></div><button className="cms-ghost-button" onClick={loadArticles}><RefreshCw size={14} /> تحديث</button></div>
            {isSuperAdmin&&<RestorePanel request={apiRequest} refresh={()=>loadArticles(0)}/>}
            <form className="cms-search" onSubmit={e=>{e.preventDefault();loadArticles(0);}}><input aria-label="بحث في المقالات" value={articleQuery} onChange={e=>setArticleQuery(e.target.value)} placeholder="بحث في العنوان"/><select aria-label="حالة النشر" value={articleStatus} onChange={e=>{setArticleStatus(e.target.value);loadArticles(0,articleQuery,e.target.value);}}><option value="">كل الحالات</option>{Object.entries(STATUS_LABELS).map(([key,value])=><option key={key} value={key}>{value}</option>)}</select><button className="cms-ghost-button" disabled={articleListBusy}>بحث</button></form>
            {!articles.length ? <div className="cms-empty">لا توجد مقالات حتى الآن. ابدأ بإنشاء أول مقال من النموذج.</div> :
              <div className="cms-article-list">{articles.map((article) => (
                <article className="cms-article-row" key={article.id}>
                  <div className="cms-article-main"><strong>{article.title_ar || article.title_fr || article.slug}</strong><span>{article.slug} · {STATUS_LABELS[article.status] || article.status}</span></div>
                  <div className="cms-article-actions">
                    <button disabled={busy || !!openingArticle} onClick={() => editArticle(article.id)} aria-label="تعديل المقال">{openingArticle === article.id ? "جارٍ الفتح…" : "تحرير"}</button>
                    {article.status !== "in_review" && article.status !== "published" && <button onClick={() => changeArticleStatus(article.id, "in_review")} disabled={busy}>للمراجعة</button>}
                    {canPublish && article.status !== "published" && <button className="is-publish" onClick={() => changeArticleStatus(article.id, "published")} disabled={busy}>نشر</button>}
                    {article.status === "published" && <button onClick={() => changeArticleStatus(article.id, "draft")} disabled={busy}>إلغاء النشر</button>}
                    {(isSuperAdmin || isPublisher) && <button className="is-danger" aria-label="نقل إلى سلة المحذوفات" onClick={() => deleteArticle(article)} disabled={busy}><Trash2 size={14} /></button>}
                  </div>
                </article>
              ))}</div>}
            {(articleOffset>0||articleHasMore)&&<div className="cms-form-actions"><button className="cms-ghost-button" disabled={articleOffset===0||articleListBusy} onClick={()=>loadArticles(Math.max(0,articleOffset-100))}>السابق</button><span>صفحة {Math.floor(articleOffset/100)+1}</span><button className="cms-ghost-button" disabled={!articleHasMore||articleListBusy} onClick={()=>loadArticles(articleOffset+100)}>التالي</button></div>}
          </section>
        </div>
      )}

      {!loading && tab === "videos" && (
        <div className="cms-content-grid">
          <section className="cms-panel"><div className="cms-panel-heading"><div><span className="cms-eyebrow">المحتوى المرئي</span><h2>{videoId ? "تعديل فيديو" : "إضافة فيديو"}</h2></div></div>
            <form className="cms-form" onSubmit={saveVideo}>
              <label>المقال المرتبط<select value={videoForm.articleId} onChange={(e) => setVideoForm({ ...videoForm, articleId: e.target.value })} required><option value="">اختر مقالًا</option>{articles.map((article) => <option key={article.id} value={article.id}>{article.title_ar || article.title_fr || article.slug} · {STATUS_LABELS[article.status] || article.status}</option>)}</select></label>
              <label>عنوان الفيديو<input value={videoForm.title} onChange={(e) => setVideoForm({ ...videoForm, title: e.target.value })} maxLength={240} /></label>
              <label>رابط الفيديو<input dir="ltr" type={videoForm.externalUrl.startsWith("/api/media/") ? "text" : "url"} value={videoForm.externalUrl} onChange={(e) => setVideoForm({ ...videoForm, externalUrl: e.target.value })} placeholder="https://www.youtube.com/watch?v=..." required /></label>
              <p className="cms-hint">يدعم النظام روابط YouTube وVimeo وFacebook. يظهر الفيديو للزوار عندما يكون المقال المرتبط منشورًا.</p>
              <button className="cms-primary-button" disabled={busy || !articles.length}><Save size={16} /> {videoId ? "حفظ الفيديو" : "ربط الفيديو بالمقال"}</button>
              {videoId && <button type="button" className="cms-ghost-button" onClick={() => { setVideoId(""); setVideoForm({ articleId: articles[0]?.id || "", externalUrl: "", title: "" }); }}>إلغاء</button>}
            </form>
          </section>
          <section className="cms-panel"><div className="cms-panel-heading"><div><span className="cms-eyebrow">مكتبة النشر</span><h2>الفيديوهات المرتبطة</h2></div></div>
            {!videos.length ? <div className="cms-empty">لا توجد فيديوهات مرتبطة بالمقالات بعد.</div> : <div className="cms-article-list">{videos.map((video) => <article className="cms-article-row" key={video.id}><div className="cms-article-main"><strong>{video.title || video.article_title || "فيديو"}</strong><span>{video.external_url?.startsWith("/api/media/") ? "فيديو مرفوع" : video.provider} · {video.article_title || video.article_slug}</span><a href={video.external_url?.startsWith("/api/media/") ? API_BASE + video.external_url : video.external_url} target="_blank" rel="noreferrer">فتح الرابط</a></div><div className="cms-article-actions"><button onClick={() => editVideo(video)}>تعديل</button>{canManageAuthors && <button className="is-danger" onClick={() => deleteVideo(video)} disabled={busy}><Trash2 size={14} /></button>}</div></article>)}</div>}
          </section>
        </div>
      )}

      {!loading && tab === "media" && (
        <div className="cms-content-grid">
          <section className="cms-panel"><div className="cms-panel-heading"><div><span className="cms-eyebrow">رفع الصور</span><h2>إضافة ملف إلى المكتبة</h2></div><UploadCloud size={22} /></div>
            <form className="cms-form" onSubmit={uploadMedia}>
              <label className="cms-file-picker"><input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" onChange={(e) => {setMediaFile(e.target.files?.[0] || null);setCompressPhoto(false)}} required /><ImagePlus size={20} /><span>{mediaFile ? mediaFile.name : "اختر صورة من جهازك"}</span><small>JPG / PNG / WebP / AVIF / GIF · حتى 12 MB</small></label>
              {mediaFile?.type === "image/jpeg" && <label className="flex items-center gap-2">
                <input type="checkbox" checked={compressPhoto} onChange={e => setCompressPhoto(e.target.checked)} />
                رفع نسخة WebP بعرض أو ارتفاع أقصى 1440 بكسل إذا كانت أصغر من الأصل
              </label>}
              <label>النص البديل بالعربية<input value={mediaAltAr} onChange={(e) => setMediaAltAr(e.target.value)} maxLength={240} /></label>
              <label>Texte alternatif en français<input value={mediaAltFr} onChange={(e) => setMediaAltFr(e.target.value)} maxLength={240} /></label>
              <button className="cms-primary-button" disabled={busy || !mediaFile}><UploadCloud size={16} /> رفع الصورة</button>
            </form>
          </section>
          <section className="cms-panel"><div className="cms-panel-heading"><div><span className="cms-eyebrow">R2 Storage</span><h2>الملفات المحفوظة ({media.length})</h2></div></div>
            {!media.length ? <div className="cms-empty">مكتبة الوسائط فارغة. ارفع أول صورة لاستخدامها في الأخبار أو صور الطاقم.</div> : <div className="cms-media-grid">{media.map((item) => <article className="cms-media-card" key={item.id}>{item.content_type?.startsWith("video/") ? <video src={API_BASE + item.url} controls preload="none" playsInline aria-label={item.original_name} /> : <img src={API_BASE + item.url} alt={item.alt_ar || item.original_name} loading="lazy" />}<div><strong>{item.original_name}</strong><small>{formatBytes(item.size_bytes)} · {item.content_type}</small><div><button onClick={() => copyValue(API_BASE + item.url)}><Copy size={13} /> نسخ الرابط</button>{!isPublisher && <button className="is-danger" onClick={() => deleteMedia(item)}><Trash2 size={13} /> حذف</button>}</div></div></article>)}</div>}
          </section>
        </div>
      )}

      {!loading && tab === "authors" && (
        <div className="cms-content-grid">
          <section className="cms-panel"><div className="cms-panel-heading"><div><span className="cms-eyebrow">إدارة هيئة التحرير</span><h2>{authorId ? "تعديل عضو الطاقم" : "إضافة عضو جديد"}</h2></div></div>
            <form className="cms-form" onSubmit={saveAuthor}>
              <label>الاسم الكامل<input value={authorForm.displayName} onChange={(e) => setAuthorForm({ ...authorForm, displayName: e.target.value })} required maxLength={180} /></label>
              <div className="cms-form-row"><label>الصفة بالعربية<input value={authorForm.positionAr} onChange={(e) => setAuthorForm({ ...authorForm, positionAr: e.target.value })} maxLength={180} /></label><label>Fonction en français<input value={authorForm.positionFr} onChange={(e) => setAuthorForm({ ...authorForm, positionFr: e.target.value })} maxLength={180} /></label></div>
              <label>نبذة مختصرة<textarea rows="3" value={authorForm.bio} onChange={(e) => setAuthorForm({ ...authorForm, bio: e.target.value })} maxLength={1000} /></label>
              <div className="cms-form-row"><label>صورة العضو<select value={authorForm.avatarMediaId} onChange={(e) => setAuthorForm({ ...authorForm, avatarMediaId: e.target.value })}><option value="">الصورة الرمزية الافتراضية</option>{media.filter((item) => item.content_type?.startsWith("image/")).map((item) => <option key={item.id} value={item.id}>{item.original_name}</option>)}</select></label><label>ترتيب الظهور<input type="number" min="0" max="999" value={authorForm.sortOrder} onChange={(e) => setAuthorForm({ ...authorForm, sortOrder: e.target.value })} /></label></div>
              <label className="cms-inline-check"><input type="checkbox" checked={authorForm.isActive} onChange={(e) => setAuthorForm({ ...authorForm, isActive: e.target.checked })} /> عرض العضو في صفحة الطاقم</label>
              <button className="cms-primary-button" disabled={busy}><Save size={16} /> حفظ بيانات العضو</button>
              {authorId && <button type="button" className="cms-ghost-button" onClick={() => { setAuthorId(""); setAuthorForm({ ...EMPTY_AUTHOR }); }}>إلغاء</button>}
            </form>
          </section>
          <section className="cms-panel"><div className="cms-panel-heading"><div><span className="cms-eyebrow">الفريق الصحفي</span><h2>أعضاء الطاقم ({authors.length})</h2></div></div>
            {!authors.length ? <div className="cms-empty">لم يتم تسجيل أعضاء بعد.</div> : <div className="cms-article-list">{authors.map((author) => <article className="cms-article-row" key={author.id}><div className="cms-article-main"><strong>{author.display_name}</strong><span>{author.position_ar || "دون صفة"} · {author.is_active ? "ظاهر للزوار" : "مخفي"}</span></div><div className="cms-article-actions"><button onClick={() => editAuthor(author)}>تعديل</button></div></article>)}</div>}
          </section>
        </div>
      )}

      {!loading && tab === "users" && isSuperAdmin && (
        <div className="cms-content-grid">
          <section className="cms-panel"><div className="cms-panel-heading"><div><span className="cms-eyebrow">حسابات الفريق</span><h2>إضافة حساب ناشر</h2></div><UserPlus size={21}/></div>
            <PublisherForm reload={loadUsers}/>
            <details className="cms-email-invite"><summary>خيارات متقدمة · إنشاء حساب بالبريد</summary>
            <form className="cms-form" onSubmit={saveTeamUser}>
              <label>الاسم<input value={teamForm.displayName} onChange={(e) => setTeamForm({ ...teamForm, displayName: e.target.value })} required maxLength={120} /></label>
              <label>البريد الإلكتروني<input type="email" dir="ltr" value={teamForm.email} onChange={(e) => setTeamForm({ ...teamForm, email: e.target.value })} required /></label>
              <label>الصلاحية الأولى<select value={teamForm.roleCode} onChange={(e) => setTeamForm({ ...teamForm, roleCode: e.target.value })}>{teamRoles.filter((role) => !["publisher","super_admin"].includes(role.code)).map((role) => <option key={role.code} value={role.code}>{ROLE_LABELS[role.code] || role.name || role.code}</option>)}</select></label>
              <p className="cms-hint">سيُنشأ الحساب بكلمة مرور مؤقتة عشوائية. انسخها بعد الإنشاء وسلمها للموظف عبر قناة آمنة؛ سيُطلب منه تغييرها عند أول دخول.</p>
              <button className="cms-primary-button" disabled={busy}><Plus size={16} /> إنشاء الحساب</button>
            </form>
            {newCredential && <div className="cms-credential"><strong>كلمة المرور المؤقتة — تظهر هنا بعد الإنشاء فقط</strong><p>{newCredential.displayName} · {newCredential.email}</p><code dir="ltr">••••••••••••</code><button onClick={() => copyValue(newCredential.password)}><Copy size={14} /> نسخ كلمة المرور</button></div>}
            </details>
          </section>
          <section className="cms-panel"><div className="cms-panel-heading"><div><span className="cms-eyebrow">إدارة الصلاحيات</span><h2>حسابات الفريق ({teamUsers.length})</h2></div></div>
            <div className="cms-user-list">{teamUsers.map((member) => {
              const assigned = String(member.role_codes || "").split(",").filter(Boolean);
              return <article className="cms-user-card" key={member.id}>
                <div className="cms-user-card-top"><div><strong>{member.display_name}</strong><span dir="ltr">{member.number || member.email}</span></div><span className={member.status === "active" ? "cms-user-state is-active" : "cms-user-state"}>{member.status === "active" ? "نشط" : "موقوف"}</span></div>
                {member.number ? <p className="cms-hint">ناشر · الأخبار وإعلاناته الخاصة</p> : <div className="cms-role-checks">{teamRoles.filter(role => role.code !== "publisher").map((role) => <label key={role.code}><input type="checkbox" checked={assigned.includes(role.code)} disabled={busy || member.id === user.id} onChange={(e) => updateUserRole(member, role.code, e.target.checked)} />{ROLE_LABELS[role.code] || role.name || role.code}</label>)}</div>}
                {member.id !== user.id && <button className="cms-ghost-button" onClick={() => updateUserStatus(member, member.status === "active" ? "suspended" : "active")} disabled={busy}>{member.status === "active" ? "إيقاف الحساب" : "إعادة تفعيل الحساب"}</button>}
              </article>;
            })}</div>
          </section>
        </div>
      )}

      {!loading && tab === "facebook" && isSuperAdmin && (
        <div className="cms-content-grid">
          <section className="cms-panel"><div className="cms-panel-heading"><div><span className="cms-eyebrow">Meta Graph API</span><h2>ربط صفحة فيسبوك</h2></div><Facebook size={23} /></div>
            <div className="cms-fb-status"><span className={facebook?.connected ? "cms-status-dot is-connected" : "cms-status-dot"} />{facebook?.connected ? "الصفحة متصلة: " + (facebook.page?.name || "Facebook Page") : facebook?.configured ? "بيانات التطبيق محفوظة — لم يتم ربط الصفحة بعد." : "لم تتم تهيئة تكامل فيسبوك بعد."}</div>
            <form className="cms-form" onSubmit={configureFacebook}>
              <label>Meta App ID<input dir="ltr" value={facebookAppId} onChange={(e) => setFacebookAppId(e.target.value)} required /></label>
              <label>Meta App Secret<input dir="ltr" type="password" autoComplete="new-password" value={facebookAppSecret} onChange={(e) => setFacebookAppSecret(e.target.value)} placeholder="أدخل المفتاح السري من Meta Developers" required /></label>
              <p className="cms-hint">يُشفّر الخادم المفتاح السري قبل تخزينه. لن يظهر مرة أخرى في لوحة الإدارة.</p>
              <button className="cms-primary-button" disabled={busy}><Save size={16} /> حفظ بيانات التطبيق</button>
            </form>
            <button className="cms-secondary-button" onClick={connectFacebook} disabled={busy || !facebook?.configured}><Facebook size={16} /> ربط صفحة التوفيق ميديا عبر Facebook</button>
          </section>
          <section className="cms-panel"><div className="cms-panel-heading"><div><span className="cms-eyebrow">Webhook Settings</span><h2>إعدادات Meta Webhook</h2></div></div>
            <p className="cms-fb-instructions">بعد ربط الصفحة، أضف Webhook من لوحة تطبيق Meta، واختر كائن Page ثم اشترك في حقل feed حتى تُستورد المنشورات الجديدة تلقائيًا إلى أخبار الموقع.</p>
            <div className="cms-copy-field"><label>رابط Webhook</label><code dir="ltr">{facebook?.callbackUrl || "https://api.tawfiq-media.net/api/integrations/facebook/webhook"}</code><button onClick={() => copyValue(facebook?.callbackUrl || "https://api.tawfiq-media.net/api/integrations/facebook/webhook")}><Copy size={14} /> نسخ</button></div>
            <div className="cms-copy-field"><label>Verify Token</label><code dir="ltr">{facebook?.verificationToken ? "••••••••••••" : "يظهر بعد تهيئة مفتاح التشفير على الخادم"}</code>{facebook?.verificationToken && <button onClick={() => copyValue(facebook.verificationToken)}><Copy size={14} /> نسخ</button>}</div>
            <div className="cms-copy-field"><label>OAuth Redirect URI</label><code dir="ltr">https://api.tawfiq-media.net/api/integrations/facebook/callback</code><button onClick={() => copyValue("https://api.tawfiq-media.net/api/integrations/facebook/callback")}><Copy size={14} /> نسخ</button></div>
            <div className="cms-fb-note"><strong>مهم:</strong> يتطلب التفعيل تطبيق Meta بصلاحيات قراءة منشورات الصفحة وإدارة Webhook، ثم إكمال موافقة مدير الصفحة. لن يتم تفعيل الاستيراد قبل نجاح هذه الخطوات.</div>
            <div className="cms-import-history"><div className="cms-panel-heading"><div><span className="cms-eyebrow">سجل الربط</span><h2>آخر المنشورات المستوردة</h2><p>الإجمالي المستورد: {facebookSummary?.imported??"—"} · آخر نجاح: {facebookSummary?.last_success||"لم يسجل بعد"}</p></div><RefreshCw size={18}/></div>
              {!facebookImports.length ? <p className="cms-hint">لا توجد منشورات مستوردة حتى الآن.</p> : facebookImports.map((item) => <div className="cms-import-row" key={item.id}><div><strong>{item.article_title || item.external_post_id}</strong><small>{item.created_at}</small>{item.status==="failed"&&<small>تعذر استيراد المنشور.</small>}</div><span className={"cms-import-state is-" + item.status}>{({imported:"تم الاستيراد",skipped:"تم التجاهل",failed:"فشل",processing:"قيد المعالجة"})[item.status] || item.status}</span>{item.external_url && <a href={item.external_url} target="_blank" rel="noreferrer">فتح المصدر</a>}</div>)}
            </div>
            {facebook?.connected && <p className="cms-fb-last-sync">آخر مزامنة: {facebook.page?.lastSyncAt || "لم تسجل مزامنة بعد"}</p>}
          </section>
        </div>
      )}
      {!loading && tab === "ads" && canPublish && <AdsManager request={apiRequest} media={media} setMedia={setMedia} />}
      {!loading && tab === "analytics" && isSuperAdmin && <AnalyticsPanel />}
    </section>
  );
}
