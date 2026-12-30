import InstallAdmin from "./admin/InstallAdmin";
import "./admin/admin.css";
import { useEffect, useState } from "react";
import { LockKeyhole, Sun, Moon, Eye, EyeOff } from "lucide-react";
import CmsPanel from "./admin/CmsPanel.jsx";

const ADMIN_PASSWORD_MIN = 10;
const API_BASE = "https://api.tawfiq-media.net";

async function apiRequest(path, options = {}) {
  const response = await fetch(API_BASE + path, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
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

function errorMessage(error, minimum = 12) {
  const messages = {
    authentication_unavailable: "تعذر الاتصال بخدمة الدخول. حاول بعد قليل دون تغيير رمز الاستعادة.",
    "Failed to fetch": "تعذّر الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة.",
    invalid_credentials: "رقم الحساب أو البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    too_many_attempts: "تم تجاوز عدد محاولات الدخول. حاول بعد 15 دقيقة.",
    invalid_activation_code: "رمز التفعيل غير صحيح.",
    activation_unavailable: "تفعيل الحساب غير متاح حاليًا. تحقق من إعدادات الخادم.",
    admin_activation_not_available: "تعذّر تفعيل الحساب. إذا سبق لك تعيين كلمة المرور، سجّل الدخول بالبريد وكلمة المرور.",
    password_too_weak: `الحد الأدنى لطول كلمة المرور هو ${minimum}.`,
    current_password_incorrect: "كلمة المرور الحالية غير صحيحة.",
    unauthorized: "انتهت الجلسة. سجّل الدخول مجددًا.",
    origin_not_allowed: "تعذر التحقق من مصدر الطلب."
  };
  return messages[error?.message] || "تعذر إتمام العملية. حاول مجددًا.";
}

function PrivateField({ id, label, ...props }) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return <>
    <label htmlFor={id}>{label}</label>
    <div className="admin-private-field" dir="ltr">
      <input {...props} id={id} type={visible ? "text" : "password"} autoCapitalize="none" spellCheck={false} required />
      <button type="button" aria-controls={id} aria-label={(visible ? "إخفاء " : "إظهار ") + label}
        onClick={() => setVisible(!visible)}><Icon size={20} aria-hidden="true" /></button>
    </div>
  </>;
}

export default function AdminPage({ theme, onThemeChange }) {
  const [mode, setMode] = useState("loading");
  const [setupPending, setSetupPending] = useState(false);
  const [user, setUser] = useState(null);
  const minimum = mode === "activate" || user?.roles?.some(role => ["super_admin", "publisher"].includes(role)) ? ADMIN_PASSWORD_MIN : 12;
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [setupSecret, setSetupSecret] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const profile = await apiRequest("/api/auth/me");
        if (!active) return;
        setUser(profile.user);
        setMustChangePassword(profile.mustChangePassword === true);
        setMode("dashboard");
        return;
      } catch (authError) {
        if (authError.status !== 401) {
          if (active) { setError(errorMessage(authError)); setMode("login"); }
          return;
        }
      }
      try {
        const status = await apiRequest("/api/admin/status");
        if (!active) return;
        const pending = status.passwordSetupRequired === true;
        setSetupPending(pending);
        setMode(pending && window.location.hash === "#activate" ? "activate" : "login");
      } catch (statusError) {
        if (active) { setError(errorMessage(statusError)); setMode("login"); }
      }
    }
    load();
    return () => { active = false; };
  }, []);

  function switchForm(next) {
    if (busy || (next === "activate" && !setupPending)) return;
    setPassword(""); setSetupSecret(""); setNewPassword(""); setConfirmPassword("");
    setError(""); setNotice("");
    setMode(next);
    window.history.replaceState(window.history.state, "", next === "activate" ? "#activate" : window.location.pathname);
  }

  async function handleLogin(event) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const result = await apiRequest("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      setUser(result.user); setMustChangePassword(result.mustChangePassword === true);
      setPassword(""); setMode("dashboard");
    } catch (loginError) { setError(errorMessage(loginError)); }
    finally { setBusy(false); }
  }

  async function handleActivation(event) {
    event.preventDefault(); setError(""); setNotice("");
    if (newPassword.length < minimum) { setError(`الحد الأدنى لطول كلمة المرور هو ${minimum}.`); return; }
    setBusy(true);
    try {
      const result = await apiRequest("/api/auth/activate", { method: "POST", body: JSON.stringify({ setupSecret, newPassword }) });
      setUser(result.user); setMustChangePassword(false);
      setSetupPending(false);
      window.history.replaceState(window.history.state, "", window.location.pathname);
      setSetupSecret(""); setNewPassword(""); setConfirmPassword(""); setMode("dashboard");
      setNotice("تم تفعيل حساب المدير وتأمينه بكلمة المرور الجديدة.");
    } catch (activationError) {
      if (activationError.status === 409) {
        setSetupSecret(""); setNewPassword(""); setConfirmPassword("");
        setMode("login"); setSetupPending(false);
        window.history.replaceState(window.history.state, "", window.location.pathname);
      }
      setError(errorMessage(activationError, minimum));
    }
    finally { setBusy(false); }
  }

  async function handlePasswordChange(event) {
    event.preventDefault(); setError(""); setNotice("");
    if (newPassword.length < minimum) { setError(`الحد الأدنى لطول كلمة المرور هو ${minimum}.`); return; }
    if (newPassword !== confirmPassword) { setError("تأكيد كلمة المرور غير مطابق."); return; }
    setBusy(true);
    try {
      await apiRequest("/api/auth/password", { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) });
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
      setMustChangePassword(false); setShowPasswordForm(false);
      setNotice("تم تحديث كلمة المرور بنجاح.");
    } catch (passwordError) { setError(errorMessage(passwordError, minimum)); }
    finally { setBusy(false); }
  }

  async function handleLogout() {
    setBusy(true);
    try { await apiRequest("/api/auth/logout", { method: "POST", body: "{}" }); } catch {}
    setUser(null); setPassword(""); setMode("login"); setBusy(false); setNotice("تم تسجيل الخروج.");
  }

  return (
    <main className="admin-page" dir="rtl">
      <div className={"admin-page-top" + (mode === "dashboard" ? " is-editor" : "")}><a href="/" className="admin-back-link">الموقع</a><InstallAdmin/><button aria-label={theme === "dark" ? "الوضع الفاتح" : "الوضع الداكن"} className="admin-theme" onClick={onThemeChange}>{theme === "dark" ? <Sun size={17}/> : <Moon size={17}/>}</button></div>
      {mode !== "dashboard" ? (
        <>

          <section className="admin-auth-card">
            <div className="admin-brand"><span className="admin-logo" role="img" aria-label="التوفيق ميديا" /><div><strong>التوفيق ميديا</strong><span>TAWFIQ MEDIA · ADMIN</span></div></div>
            {mode === "loading" && <div className="admin-loading"><span className="admin-spinner" /><p>جارٍ التحقق من جلسة الدخول…</p></div>}
            {mode === "activate" && <div className="admin-form-wrap">
              <span className="admin-eyebrow">الدخول الأول</span><h1>تفعيل حساب المدير</h1>
              <p className="admin-description">أدخل رمز الاستعادة مرة واحدة. بعد التفعيل ستدخل ببريدك وكلمة المرور فقط.</p>
              <form onSubmit={handleActivation}>
                <PrivateField id="setup-secret" label="رمز الاستعادة" autoComplete="one-time-code" value={setupSecret} onChange={(e) => setSetupSecret(e.target.value)} />
                <PrivateField id="new-password" label="كلمة المرور الجديدة" autoComplete="new-password" minLength={minimum} maxLength={128} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} aria-describedby="password-help" />
                <p className="admin-hint" id="password-help">{minimum} أحرف على الأقل. اضغط على العين لمراجعتها.</p>
                <button className="admin-submit" disabled={busy}>{busy ? "جارٍ التفعيل…" : "تفعيل الحساب والدخول"}</button>
              </form>
              <details className="admin-recovery-help">
                <summary>كيف أحصل على رمز الاستعادة؟</summary>
                <p>الرمز محفوظ لدى مسؤول الموقع في إعدادات Cloudflare. إذا فُقد، يستطيع المسؤول استبداله من إعدادات الخادم. لا ترسل الرمز أو كلمة المرور في أي محادثة.</p>
              </details>
              <button type="button" className="admin-secondary" disabled={busy} onClick={() => switchForm("login")}>العودة لتسجيل الدخول</button>
            </div>}
            {mode === "login" && <div className="admin-form-wrap">
              <span className="admin-eyebrow">مساحة فريق التحرير</span><h1>تسجيل الدخول</h1>
              <p className="admin-description">أدخل بيانات حسابك للوصول إلى مركز التحرير والنشر.</p>
              {setupPending && <div className="admin-setup-notice">
                <p>للدخول الأول بحساب المدير، عيّن كلمة المرور باستخدام رمز الاستعادة.</p>
                <button type="button" className="admin-secondary" disabled={busy} onClick={() => switchForm("activate")}>تفعيل حساب المدير</button>
              </div>}
              <form onSubmit={handleLogin}>
                <label htmlFor="admin-email">رقم الحساب أو البريد الإلكتروني</label><input id="admin-email" type="text" dir="ltr" autoCapitalize="none" spellCheck={false} autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
                <PrivateField id="admin-password" label="كلمة المرور" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                <button className="admin-submit" disabled={busy}>{busy ? "جارٍ تسجيل الدخول…" : "دخول إلى لوحة الإدارة"}</button>
              </form>
              <div className="admin-security-note"><LockKeyhole size={16} /> جلسات محمية عبر Cloudflare.</div>
            </div>}
            {error && <p className="admin-error" role="alert">{error}</p>}
            {notice && <p className="admin-notice">{notice}</p>}
          </section>
          <p className="admin-footnote">يتم التحقق من الصلاحيات على الخادم، ولا تُخزَّن كلمات المرور كنص صريح.</p>
        </>
      ) : (
        <>
          {notice && <div className="cms-global-notice">{notice}</div>}
          {(showPasswordForm || mustChangePassword) ? (
            <section className="admin-auth-card admin-password-card">
              <div className="admin-brand"><span className="admin-logo" role="img" aria-label="التوفيق ميديا" /><div><strong>تأمين الحساب</strong><span>TAWFIQ MEDIA · SECURITY</span></div></div>
              <div className="admin-form-wrap"><span className="admin-eyebrow">حماية الحساب</span><h1>تغيير كلمة المرور</h1>
                {mustChangePassword && <p className="admin-hint">يجب تعيين كلمة مرور جديدة قبل الدخول إلى مركز التحرير.</p>}
                <form onSubmit={handlePasswordChange}>
                  <label htmlFor="current-password">كلمة المرور الحالية</label><input id="current-password" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
                  <label htmlFor="change-new-password">كلمة المرور الجديدة</label><input id="change-new-password" type="password" autoComplete="new-password" minLength={minimum} maxLength={128} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
                  <label htmlFor="change-confirm-password">تأكيد كلمة المرور</label><input id="change-confirm-password" type="password" autoComplete="new-password" minLength={minimum} maxLength={128} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
                  <button className="admin-submit" disabled={busy}>{busy ? "جارٍ التحديث…" : "حفظ كلمة المرور"}</button>
                </form>
                {!mustChangePassword && <button className="admin-secondary" onClick={() => setShowPasswordForm(false)}>إلغاء</button>}
                {error && <p className="admin-error" role="alert">{error}</p>}
              </div>
            </section>
          ) : <CmsPanel user={user} onLogout={handleLogout} onChangePassword={() => setShowPasswordForm(true)} />}
          {error && !showPasswordForm && <p className="admin-error admin-floating-error" role="alert">{error}</p>}
        </>
      )}
    </main>
  );
}
