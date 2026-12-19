import { useCallback, useEffect, useState } from "react";
import { SignIn, UserButton, useAuth, useUser } from "@clerk/react";
import { ArrowLeft, CheckCircle2, CircleAlert, Copy, LoaderCircle, ShieldCheck, Newspaper, Image as ImageIcon, Video, Users, Facebook } from "lucide-react";
import ArticlesManager from "./ArticlesManager.jsx";
import { MediaManager, VideosManager, TeamManager, FacebookSyncManager } from "./AdminModules.jsx";
import "./admin.css";

const API_BASE = (import.meta.env.VITE_TAWFIQ_API_URL || "https://tawfiq-media-api.tawfiq-media-news.workers.dev").replace(/\/$/, "");

const ROLE_LABELS = {
  super_admin: "المدير العام",
  admin: "مدير الموقع",
  chief_editor: "رئيس التحرير",
  editor: "محرر",
  journalist: "صحفي",
  media_manager: "مسؤول الوسائط",
};

async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "تعذر إكمال الطلب");
    error.status = response.status;
    throw error;
  }
  return data;
}

function StatusMessage({ kind = "info", children }) {
  const Icon = kind === "success" ? CheckCircle2 : CircleAlert;
  return (
    <div className={`admin-message admin-message--${kind}`}>
      <Icon size={18} />
      <span>{children}</span>
    </div>
  );
}

function AdminPortalContent() {
  const { isLoaded, isSignedIn, getToken, signOut } = useAuth();
  const { user } = useUser();
  const [adminInitialized, setAdminInitialized] = useState(null);
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [activeModule, setActiveModule] = useState(() => new URLSearchParams(window.location.search).has("facebook") ? "facebook" : "home");

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/api/admin/status`)
      .then(readJson)
      .then((data) => {
        if (!cancelled) setAdminInitialized(Boolean(data.initialized));
      })
      .catch(() => {
        if (!cancelled) setError("تعذر الاتصال بخادم توفيق ميديا. تحقق من عنوان API وإعدادات CORS.");
      });
    return () => { cancelled = true; };
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!isSignedIn) {
      setProfile(null);
      return;
    }
    setProfileLoading(true);
    setError("");
    try {
      const token = await getToken();
      if (!token) throw new Error("لم يتم الحصول على جلسة دخول صالحة.");
      const response = await fetch(`${API_BASE}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await readJson(response);
      setProfile(data);
    } catch (err) {
      setError(err.message || "تعذر التحقق من صلاحيات الحساب.");
      setProfile(null);
    } finally {
      setProfileLoading(false);
    }
  }, [getToken, isSignedIn]);

  useEffect(() => {
    if (isLoaded && isSignedIn) refreshProfile();
    else setProfile(null);
  }, [isLoaded, isSignedIn, refreshProfile]);

  async function copyAccountId() {
    if (!profile?.authUserId) return;
    try {
      await navigator.clipboard.writeText(profile.authUserId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("تعذر نسخ المعرّف. يمكنك تحديده ونسخه يدويًا.");
    }
  }

  if (!isLoaded || adminInitialized === null) {
    return (
      <div className="admin-loading" dir="rtl">
        <LoaderCircle className="admin-spin" />
        جارٍ تجهيز لوحة الإدارة…
        {error && <StatusMessage kind="error">{error}</StatusMessage>}
        {error && <button className="admin-secondary-button" onClick={() => window.location.reload()}>إعادة المحاولة</button>}
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <main className="admin-auth-page" dir="rtl">
        <a className="admin-back-link" href="/"><ArrowLeft size={16} /> العودة إلى الموقع</a>
        <section className="admin-auth-card">
          <div className="admin-brand-mark">ت</div>
          <span className="admin-kicker">TAWFIQ MEDIA · EDITORIAL</span>
          <h1>دخول فريق التحرير</h1>
          <p>مساحة آمنة لإدارة الأخبار والتقارير والوسائط.</p>
          <div className="admin-clerk-frame" dir="ltr">
            <SignIn
              routing="hash"
              forceRedirectUrl="/admin"
              withSignUp={!adminInitialized}
              appearance={{
                layout: {
                  socialButtonsPlacement: "bottom",
                  socialButtonsVariant: "blockButton",
                },
                variables: {
                  colorPrimary: "#302bd1",
                  colorText: "#101638",
                  colorTextSecondary: "#707791",
                  borderRadius: "14px",
                  fontFamily: "Arial, sans-serif",
                },
                elements: {
                  rootBox: "admin-clerk-root",
                  cardBox: "admin-clerk-cardbox",
                  card: "admin-clerk-card",
                  header: "admin-clerk-header",
                  headerTitle: "admin-clerk-title",
                  headerSubtitle: "admin-clerk-subtitle",
                  main: "admin-clerk-main",
                  form: "admin-clerk-form",
                  formFieldRow: "admin-clerk-field",
                  formFieldLabel: "admin-clerk-label",
                  formFieldInput: "admin-clerk-input",
                  formButtonPrimary: "admin-clerk-primary",
                  socialButtons: "admin-clerk-socials",
                  socialButtonsBlockButton: "admin-clerk-social-button",
                  dividerLine: "admin-clerk-divider",
                  footer: "admin-clerk-footer",
                  footerActionLink: "admin-clerk-link",
                },
              }}
            />
          </div>
          {adminInitialized && <small className="admin-note">تم إنشاء المدير العام. الحسابات الجديدة لا تحصل على صلاحية تلقائية؛ يضيف المدير أعضاء الفريق من داخل النظام.</small>}
        </section>
      </main>
    );
  }

  if (profileLoading || profile === null) {
    return (
      <div className="admin-loading" dir="rtl">
        <LoaderCircle className="admin-spin" />
        جارٍ التحقق من هوية الحساب وصلاحياته…
        {error && <StatusMessage kind="error">{error}</StatusMessage>}
        <button className="admin-secondary-button" onClick={refreshProfile}>إعادة المحاولة</button>
      </div>
    );
  }

  if (profile.setupRequired && !adminInitialized) {
    const email = user?.primaryEmailAddress?.emailAddress || user?.emailAddresses?.[0]?.emailAddress || "—";
    return (
      <main className="admin-auth-page" dir="rtl">
        <section className="admin-auth-card admin-setup-card">
          <div className="admin-brand-mark"><ShieldCheck /></div>
          <span className="admin-kicker">FIRST ADMINISTRATOR</span>
          <h1>تم التحقق من حسابك</h1>
          <p>الخطوة الأولى من المصادقة اكتملت. بقي اعتماد هذا الحساب كمدير عام من جهة إدارة قاعدة البيانات.</p>
          <div className="admin-identity">
            <span>البريد الموثق</span>
            <strong dir="ltr">{email}</strong>
          </div>
          <div className="admin-identity">
            <span>معرّف Clerk للحساب</span>
            <code className="admin-account-id" dir="ltr">{profile.authUserId}</code>
          </div>
          <button className="admin-secondary-button admin-copy-button" onClick={copyAccountId}>
            <Copy size={16} /> {copied ? "تم النسخ" : "نسخ معرّف الحساب"}
          </button>
          <StatusMessage kind="info">أرسل معرّف الحساب والبريد الموثق في محادثة إعداد الموقع حتى نمنح هذا الحساب دور المدير العام. لا ترسل كلمة المرور أو أي رمز تحقق.</StatusMessage>
          <button className="admin-text-button" onClick={() => signOut()}>تسجيل الخروج</button>
        </section>
      </main>
    );
  }

  const staffUser = profile.user;
  const roles = staffUser?.roles || [];
  const authorized = staffUser?.status === "active" && roles.length > 0;

  if (!authorized) {
    return (
      <main className="admin-auth-page" dir="rtl">
        <section className="admin-auth-card">
          <div className="admin-brand-mark"><ShieldCheck /></div>
          <h1>الحساب بانتظار اعتماد الإدارة</h1>
          <p>تم التحقق من هويتك، لكن هذا الحساب لا يملك صلاحية دخول لوحة التحرير بعد.</p>
          <StatusMessage kind="info">لا تمنح هذه الصفحة صلاحيات تحرير تلقائية. يجب أن يضيفك المدير العام إلى فريق التحرير.</StatusMessage>
          <button className="admin-secondary-button" onClick={() => signOut()}>تسجيل الخروج</button>
        </section>
      </main>
    );
  }

  if (activeModule !== "home") {
    const goBack = () => setActiveModule("home");
    return (
      <main className="admin-dashboard" dir="rtl">
        <header className="admin-dashboard-header">
          <a href="/" className="admin-dashboard-brand">
            <span className="admin-brand-mark">ت</span>
            <span><strong>التوفيق ميديا</strong><small>لوحة الإدارة والتحرير</small></span>
          </a>
          <div className="admin-account">
            <div className="admin-account-copy">
              <strong>{staffUser.display_name}</strong>
              <small>{roles.map((role) => ROLE_LABELS[role] || role).join(" · ")}</small>
            </div>
            <UserButton />
          </div>
        </header>
        {activeModule === "articles" && <ArticlesManager getToken={getToken} roles={roles} onBack={goBack} />}
        {activeModule === "media" && <MediaManager getToken={getToken} roles={roles} onBack={goBack} />}
        {activeModule === "videos" && <VideosManager getToken={getToken} onBack={goBack} />}
        {activeModule === "team" && <TeamManager getToken={getToken} currentUserId={staffUser.id} onBack={goBack} />}
        {activeModule === "facebook" && <FacebookSyncManager getToken={getToken} onBack={goBack} />}
      </main>
    );
  }

  return (
    <main className="admin-dashboard" dir="rtl">
      <header className="admin-dashboard-header">
        <a href="/" className="admin-dashboard-brand">
          <span className="admin-brand-mark">ت</span>
          <span><strong>التوفيق ميديا</strong><small>لوحة الإدارة والتحرير</small></span>
        </a>
        <div className="admin-account">
          <div className="admin-account-copy">
            <strong>{staffUser.display_name}</strong>
            <small>{staffUser.email}</small>
          </div>
          <UserButton />
        </div>
      </header>
      <section className="admin-dashboard-content">
        <span className="admin-kicker">EDITORIAL CONTROL CENTER</span>
        <h1>مرحبًا، {staffUser.display_name}</h1>
        <p>تم التحقق من حسابك وصلاحياتك بنجاح. هذه هي نقطة الانطلاق لإدارة محتوى توفيق ميديا.</p>
        <div className="admin-role-list">
          {roles.map((role) => <span key={role}>{ROLE_LABELS[role] || role}</span>)}
        </div>
        <div className="admin-module-grid">
          <button type="button" className="admin-module-card admin-module-card--active" onClick={() => setActiveModule("articles")}>
            <span className="admin-module-icon"><Newspaper size={22}/></span>
            <strong>الأخبار</strong><span>إنشاء الأخبار وتحريرها ونشرها</span>
            <small>فتح إدارة الأخبار <ArrowLeft size={13}/></small>
          </button>
          <button type="button" className="admin-module-card admin-module-card--active" onClick={() => setActiveModule("media")} disabled={!roles.some((role) => ["super_admin","admin","media_manager"].includes(role))}>
            <span className="admin-module-icon"><ImageIcon size={22}/></span>
            <strong>مكتبة الوسائط</strong><span>رفع الصور وإدارة الملفات الصحفية في R2</span>
            <small>{roles.some((role) => ["super_admin","admin","media_manager"].includes(role)) ? "فتح مكتبة الوسائط" : "تتطلب صلاحية مسؤول الوسائط"} <ArrowLeft size={13}/></small>
          </button>
          <button type="button" className="admin-module-card admin-module-card--active" onClick={() => setActiveModule("videos")} disabled={!roles.some((role) => ["super_admin","admin","chief_editor","editor","journalist"].includes(role))}>
            <span className="admin-module-icon"><Video size={22}/></span>
            <strong>الفيديوهات</strong><span>ربط YouTube وFacebook وVimeo بالأخبار</span>
            <small>فتح إدارة الفيديوهات <ArrowLeft size={13}/></small>
          </button>
          <button type="button" className="admin-module-card admin-module-card--active" onClick={() => setActiveModule("facebook")} disabled={!roles.includes("super_admin")}>
            <span className="admin-module-icon"><Facebook size={22}/></span>
            <strong>ربط صفحة فيسبوك</strong><span>مزامنة المنشورات الجديدة تلقائيًا مع الموقع</span>
            <small>{roles.includes("super_admin") ? "إعداد ربط الصفحة" : "للمدير العام فقط"} <ArrowLeft size={13}/></small>
          </button>
          <button type="button" className="admin-module-card admin-module-card--active" onClick={() => setActiveModule("team")} disabled={!roles.includes("super_admin")}>
            <span className="admin-module-icon"><Users size={22}/></span>
            <strong>فريق التحرير</strong><span>إدارة أعضاء الفريق والأدوار والصلاحيات</span>
            <small>{roles.includes("super_admin") ? "فتح إدارة الفريق" : "للمدير العام فقط"} <ArrowLeft size={13}/></small>
          </button>
        </div>
        <button className="admin-secondary-button" onClick={() => signOut()}>تسجيل الخروج</button>
      </section>
    </main>
  );
}

export default function AdminPortal() {
  return <AdminPortalContent />;
}
