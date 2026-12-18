import { useCallback, useEffect, useState } from "react";
import { SignIn, UserButton, useAuth, useUser } from "@clerk/react";
import { ArrowLeft, CheckCircle2, CircleAlert, LoaderCircle, ShieldCheck } from "lucide-react";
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
  const [setupCode, setSetupCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/api/admin/status`)
      .then(readJson)
      .then((data) => { if (!cancelled) setAdminInitialized(Boolean(data.initialized)); })
      .catch(() => { if (!cancelled) setError("تعذر الاتصال بخادم توفيق ميديا. تحقق من اتصال API."); });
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

  async function claimFirstAdmin(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const token = await getToken();
      const email = user?.primaryEmailAddress?.emailAddress || user?.emailAddresses?.[0]?.emailAddress;
      const displayName = user?.fullName || [user?.firstName, user?.lastName].filter(Boolean).join(" ") || email;
      if (!token || !email) throw new Error("تعذر قراءة البريد الإلكتروني الموثق من حساب Clerk.");

      const response = await fetch(`${API_BASE}/api/admin/claim-first-admin`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ setupCode: setupCode.trim(), email, displayName }),
      });
      const data = await readJson(response);
      setAdminInitialized(true);
      setProfile({ authenticated: true, setupRequired: false, user: data.user });
      setSetupCode("");
    } catch (err) {
      const messages = {
        invalid_setup_code: "رمز التهيئة غير صحيح أو سبق استخدامه.",
        admin_already_initialized: "تم إنشاء المدير العام بالفعل. لا يمكن استخدام التهيئة الأولى مرة أخرى.",
        unauthorized: "انتهت جلسة الدخول. سجل الدخول مجددًا.",
      };
      setError(messages[err.message] || err.message || "تعذر إنشاء حساب المدير العام.");
    } finally {
      setBusy(false);
    }
  }

  if (!isLoaded || adminInitialized === null) {
    return <div className="admin-loading"><LoaderCircle className="admin-spin" /> جارٍ تجهيز لوحة الإدارة…</div>;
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
          <SignIn
            routing="hash"
            forceRedirectUrl="/admin"
            withSignUp={!adminInitialized}
            appearance={{
              elements: {
                rootBox: "admin-clerk-root",
                card: "admin-clerk-card",
                headerTitle: "admin-clerk-title",
                headerSubtitle: "admin-clerk-subtitle",
                formButtonPrimary: "admin-clerk-primary",
              },
            }}
          />
          {adminInitialized && <small className="admin-note">إنشاء الحسابات الجديدة متوقف من هذه الصفحة. يضيف المدير العام أعضاء الفريق من داخل النظام.</small>}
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
    return (
      <main className="admin-auth-page" dir="rtl">
        <section className="admin-auth-card admin-setup-card">
          <div className="admin-brand-mark"><ShieldCheck /></div>
          <span className="admin-kicker">INITIAL SETUP</span>
          <h1>إنشاء المدير العام الأول</h1>
          <p>هذا الإجراء متاح مرة واحدة فقط لتهيئة إدارة توفيق ميديا.</p>
          <StatusMessage kind="info">الحساب الحالي موثق عبر البريد الإلكتروني. أدخل رمز التهيئة الذي تم إنشاؤه لحسابك.</StatusMessage>
          <form onSubmit={claimFirstAdmin} className="admin-setup-form">
            <label htmlFor="setup-code">رمز التهيئة لمرة واحدة</label>
            <input
              id="setup-code"
              autoComplete="off"
              spellCheck="false"
              value={setupCode}
              onChange={(event) => setSetupCode(event.target.value)}
              placeholder="أدخل رمز التهيئة"
              required
              minLength={32}
            />
            {error && <StatusMessage kind="error">{error}</StatusMessage>}
            <button type="submit" disabled={busy || setupCode.trim().length < 32}>
              {busy ? <LoaderCircle className="admin-spin" size={17} /> : <ShieldCheck size={17} />}
              تفعيل حساب المدير العام
            </button>
          </form>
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
          <article><strong>الأخبار</strong><span>إنشاء الأخبار وتحريرها ونشرها</span><small>قيد التجهيز</small></article>
          <article><strong>مكتبة الوسائط</strong><span>إدارة الصور والملفات الصحفية</span><small>قيد التجهيز</small></article>
          <article><strong>الفيديوهات</strong><span>إضافة روابط الفيديو الخارجية</span><small>قيد التجهيز</small></article>
          <article><strong>فريق التحرير</strong><span>المستخدمون والأدوار والصلاحيات</span><small>قيد التجهيز</small></article>
        </div>
        <button className="admin-secondary-button" onClick={() => signOut()}>تسجيل الخروج</button>
      </section>
    </main>
  );
}

export default function AdminPortal() {
  return <AdminPortalContent />;
}
