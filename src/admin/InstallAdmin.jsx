import { useRef, useState, useEffect } from "react";
import { Download, Share, X } from "lucide-react";

const standalone = () => navigator.standalone || matchMedia("(display-mode: standalone)").matches;
export default function InstallAdmin() {
  const dialog = useRef(null);
  const [installed, setInstalled] = useState(() => Boolean(standalone()));
  const [ready, setReady] = useState(Boolean(window.adminInstall));
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  useEffect(() => {
    const update = () => setReady(!!window.adminInstall);
    const done = () => { delete window.adminInstall; setInstalled(true); };
    update();
    window.addEventListener("beforeinstallprompt", update);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", update);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  if (installed) return null;

  async function install() {
    const action = window.adminInstall;
    if (!action) return dialog.current?.showModal();
    delete window.adminInstall;
    setReady(false);
    dialog.current?.close();
    try {
      await action.prompt();
      if ((await action.userChoice).outcome === "accepted") setInstalled(true);
    } catch { dialog.current?.showModal(); }
  }

  return <>
    <button className="install-admin" onClick={install}><Download size={17}/>تثبيت كتطبيق</button>
    <dialog className="install-help" ref={dialog} aria-labelledby="install-title"
      onClick={event => { if (event.target === event.currentTarget) dialog.current.close(); }}>
      <div>
        <header><h2 id="install-title">تثبيت مركز التحرير</h2>
          <button aria-label="إغلاق" onClick={() => dialog.current.close()}><X size={21}/></button>
        </header>
        {apple ? <ol>
          <li>افتح هذه الصفحة في Safari على الآيفون.</li>
          <li>اضغط على مشاركة <Share size={17}/> ثم «إضافة إلى الشاشة الرئيسية».</li>
          <li>فعّل «فتح كتطبيق ويب» إن ظهر، ثم اضغط «إضافة».</li>
        </ol> : <ol>
          <li>افتح هذه الصفحة في Chrome.</li>
          <li>افتح قائمة المتصفح ⋮ واختر «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق».</li>
          <li>اضغط «تثبيت» أو «إضافة» للتأكيد.</li>
        </ol>}
        <p>تفتح الأيقونة لوحة الإدارة مباشرة. تحتاج إلى اتصال بالإنترنت.</p>
        {ready && <button className="cms-primary-button" onClick={install}>تثبيت الآن</button>}
      </div>
    </dialog>
  </>;
}
