import { useEffect, useState } from "react";
import { KeyRound, LockKeyhole, LogOut, ShieldCheck, UserRound } from "lucide-react";

const API_BASE = "https://api.tawfiq-media.net";
const ROLE_LABELS = {
  super_admin: "مدير أعلى",
  admin: "مدير",
  chief_editor: "رئيس تحرير",
  editor: "محرر",
  journalist: "صحفي",
  media_manager: "مدير الوسائط",
};

async function apiRequest(path, options = {}) {
  const response = await fetch(API_BASE + path, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || "request_failed");
    error.status = response.status;
    throw error;
  }
  return payload;
}

function errorMessage(error) {
  const messages = {
    invalid_credentials: "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    too_many_attempts: "تم تجاوز عدد محاولات الدخول. حاول بعد 15 دقيقة.",
    invalid_activation_code: "رمز التفعيل غير صحيح.",
    activation_unavailable: "تفعيل الحساب غير متاح حاليًا. تحقق من إعدادات الخادم.",
    admin_activation_not_available: "الحساب الإداري مفعّل مسبقًا أو يحتاج إلى مراجعة.",
    password_too_weak: "يجب أن تتكون كلمة المرور من 12 حرفًا على الأقل.",
    current_password_incorrect: "كلمة المرور الحالية غير صحيحة.",
    unauthorized: "انتهت الجلسة. سجّل الدخول مجددًا.",
    origin_not_allowed: "تعذر التحقق من مصدر الطلب.",
  };
  return messages[error?.message] || "تعذر إتمام العملية. حاول مجددًا.";
}

export default function AdminPage() {
  const [mode, setMode] = useState("loading");
  const [user, setUser] = useState(null);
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
          if (active) {
            setError(errorMessage(authError));
            setMode("login");
          }
          return;
        }
      }
      try {
        const status = await apiRequest("/api/admin/status");
        if (active) setMode(status.passwordSetupRequired ? "activate" : "login");
      } catch (statusError) {
        if (active) {
          setError(errorMessage(statusError));
          setMode("login");
        }
      }
    }
    load();
    return () => { active = false; };
  }, []);

  async function handleLogin(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setUser(result.user);
      setMustChangePassword(result.mustChangePassword === true);
      setPassword("");
      setMode("dashboard");
    } catch (loginError) {
      setError(errorMessage(loginError));
    } finally {
      setBusy(false);
    }
  }

  async function handleActivation(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (newPassword.length < 12) {
      setError("اختر كلمة مرور لا تقل عن 12 حرفًا.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("تأكيد كلمة المرور غير مطابق.");
      return;
    }
    setBusy(true);
    try {
      const result = await apiRequest("/api/auth/activate", {
        method: "POST",
        body: JSON.stringify({ setupSecret, newPassword }),
      });
      setUser(result.user);
      setMustChangePassword(false);
      setSetupSecret("");
      setNewPassword("");
      setConfirmPassword("");
      setMode("dashboard");
      setNotice("تم تفعيل حساب المدير وتأمينه بكلمة المرور الجديدة.");
    } catch (activationError) {
      setError(errorMessage(activationError));
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordChange(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (newPassword.length < 12) {
      setError("اختر كلمة مرور لا تقل عن 12 حرفًا.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("تأكيد كلمة المرور غير مطابق.");
      return;
    }
    setBusy(true);
    try {
      await apiRequest("/api/auth/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMustChangePassword(false);
      setShowPasswordForm(false);
      setNotice("تم تحديث كلمة المرور بنجاح.");
    } catch (passwordError) {
      setError(errorMessage(passwordError));
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    try {
      await apiRequest("/api/auth/logout", { method: "POST", body: "{}" });
    } catch {
      // Clear the local view even if the session has already expired.
    } finally {
      setUser(null);
      setPassword("");
      setMode("login");
      setBusy(false);
      setNotice("تم تسجيل الخروج.");
    }
  }

  return (
    <main className="admin-page" dir="rtl">
      <div className="admin-page-top">
        <a className="admin-back-link" href="/">العودة إلى الموقع</a>
        <span><ShieldCheck size={16} /> بوابة الإدارة الآمنة</span>
      </div>

      <section className="admin-auth-card">
        <div className="admin-brand">
          <img src="/tawfiq-logo.webp" alt="التوفيق ميديا" />
          <div>
            <strong>التوفيق ميديا</strong>
            <span>TAWFIQ MEDIA · ADMIN</span>
          </div>
        </div>

        {mode === "loading" && (
          <div className="admin-loading">
            <span className="admin-spinner" />
            <p>جارٍ التحقق من جلسة الدخول…</p>
          </div>
        )}

        {mode === "activate" && (
          <div className="admin-form-wrap">
            <span className="admin-eyebrow">الخطوة الأولى · تفعيل آمن</span>
            <h1>تأمين حساب المدير</h1>
            <p className="admin-description">أدخل رمز التفعيل المؤقت، ثم اختر كلمة مرور خاصة بك. لن يُطلب منك استخدام Clerk.</p>
            <form onSubmit={handleActivation}>
              <label htmlFor="setup-secret">رمز التفعيل</label>
              <input id="setup-secret" autoComplete="off" value={setupSecret} onChange={(e) => setSetupSecret(e.target.value)} required />
              <label htmlFor="new-password">كلمة المرور الجديدة</label>
              <input id="new-password" type="password" autoComplete="new-password" minLength={12} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
              <label htmlFor="confirm-password">تأكيد كلمة المرور</label>
              <input id="confirm-password" type="password" autoComplete="new-password" minLength={12} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
              <p className="admin-hint">استخدم 12 حرفًا على الأقل، ولا تشارك كلمة المرور مع أي شخص.</p>
              <button className="admin-submit" disabled={busy}>{busy ? "جارٍ التفعيل…" : "تفعيل الحساب"}</button>
            </form>
          </div>
        )}

        {mode === "login" && (
          <div className="admin-form-wrap">
            <span className="admin-eyebrow">مساحة فريق التحرير</span>
            <h1>تسجيل الدخول</h1>
            <p className="admin-description">أدخل بيانات حسابك الإداري للوصول إلى خدمات التحرير والنشر.</p>
            <form onSubmit={handleLogin}>
              <label htmlFor="admin-email">البريد الإلكتروني</label>
              <input id="admin-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
              <label htmlFor="admin-password">كلمة المرور</label>
              <input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button className="admin-submit" disabled={busy}>{busy ? "جارٍ تسجيل الدخول…" : "دخول إلى لوحة الإدارة"}</button>
            </form>
            <div className="admin-security-note"><LockKeyhole size={16} /> جلسات محمية وملفات ارتباط آمنة عبر Cloudflare.</div>
          </div>
        )}

        {mode === "dashboard" && user && (
          <div className="admin-form-wrap">
            <span className="admin-eyebrow">تم التحقق من الهوية</span>
            <h1>مرحبًا، {user.display_name}</h1>
            <p className="admin-description">تم تسجيل الدخول بنجاح إلى مساحة الإدارة.</p>
            <div className="admin-profile">
              <span className="admin-profile-icon"><UserRound size={22} /></span>
              <div><strong>{user.email}</strong><small>حساب إداري نشط</small></div>
            </div>
            <div className="admin-role-list">
              {(user.roles || []).map((role) => <span key={role}>{ROLE_LABELS[role] || role}</span>)}
            </div>
            {notice && <p className="admin-notice">{notice}</p>}
            {mustChangePassword && <p className="admin-hint">ينبغي تغيير كلمة المرور قبل متابعة العمل.</p>}
            {showPasswordForm ? (
              <form onSubmit={handlePasswordChange} className="admin-password-form">
                <label htmlFor="current-password">كلمة المرور الحالية</label>
                <input id="current-password" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
                <label htmlFor="change-new-password">كلمة المرور الجديدة</label>
                <input id="change-new-password" type="password" autoComplete="new-password" minLength={12} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
                <label htmlFor="change-confirm-password">تأكيد كلمة المرور</label>
                <input id="change-confirm-password" type="password" autoComplete="new-password" minLength={12} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
                <button className="admin-submit" disabled={busy}>{busy ? "جارٍ التحديث…" : "حفظ كلمة المرور"}</button>
              </form>
            ) : (
              <button className="admin-secondary" onClick={() => setShowPasswordForm(true)}><KeyRound size={17} /> تغيير كلمة المرور</button>
            )}
            <button className="admin-logout" onClick={handleLogout} disabled={busy}><LogOut size={17} /> تسجيل الخروج</button>
          </div>
        )}

        {error && <p className="admin-error" role="alert">{error}</p>}
        {notice && mode !== "dashboard" && <p className="admin-notice">{notice}</p>}
      </section>

      <p className="admin-footnote">يتم التحقق من الصلاحيات على الخادم، ولا تُخزَّن كلمات المرور كنص صريح.</p>
    </main>
  );
}
