import { useEffect, useRef, useState } from "react";
import { ImagePlus, Images, Pencil, Trash2, Pause, Play, X } from "lucide-react";
import { optimizePhoto } from "./optimizePhoto";

const API = "https://api.tawfiq-media.net";
const places = {
  home_mid: "الصفحة الرئيسية", home_top: "بعد آخر الأخبار",
  news_top: "الأخبار والأقسام", article_bottom: "تحت الخبر", footer: "أسفل الموقع"
};
const empty = {
  name:"", mediaId:"", targetUrl:"", placement:"home_mid", status:"active",
  startsAt:"", endsAt:"", altAr:"", altFr:"", sortOrder:100
};
const local = value => value?.replace(" ", "T").slice(0,16) || "";
const fromAd = ad => ({
  name:ad.name, mediaId:ad.media_id, targetUrl:ad.target_url, placement:ad.placement,
  status:ad.status, startsAt:local(ad.starts_at), endsAt:local(ad.ends_at),
  altAr:ad.alt_ar || "", altFr:ad.alt_fr || "", sortOrder:ad.sort_order
});
function state(ad) {
  if (ad.status !== "active") return "متوقف";
  const now = new Date().toISOString().slice(0,19).replace("T"," ");
  if (ad.ends_at && ad.ends_at < now) return "انتهى";
  return ad.starts_at && ad.starts_at > now ? "مجدول" : "نشط";
}

export default function AdsManager({request, media, setMedia}) {
  const [ads,setAds] = useState([]);
  const [form,setForm] = useState(empty);
  const [editing,setEditing] = useState(null);
  const [gallery,setGallery] = useState(false);
  const [busy,setBusy] = useState("");
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [loadFailed,setLoadFailed] = useState(false);
  const fileInput = useRef(null);
  const editor = useRef(null);
  const options = useRef(null);
  const images = media.filter(m => m.content_type?.startsWith("image/"));
  const chosen = images.find(m => m.id === form.mediaId);
  const preview = chosen?.url || (editing?.media_id === form.mediaId && editing?.image_url);

  async function load() {
    try {
      const result = await request("/api/admin/ads");
      setAds(result.ads || []);
      setLoadFailed(false);
    } catch { setLoadFailed(true); }
  }
  useEffect(() => { load(); }, []);
  function reset(ad = null) {
    setEditing(ad);
    setForm(ad ? fromAd(ad) : empty);
    setGallery(false);
    if (options.current) options.current.open = false;
    setError("");
    setNotice("");
  }
  function select(id) {
    setForm(old => ({...old, mediaId:id}));
    setGallery(false);
    setError("");
    setNotice("");
  }
  function field(key) {
    return {value: form[key], onChange: e => setForm({...form,[key]:e.target.value})};
  }
  async function upload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setError("");
    setNotice("");
    setBusy("جارٍ تجهيز الصورة…");
    try {
      const data = new FormData();
      data.append("file", await optimizePhoto(file));
      setBusy("جارٍ رفع الصورة…");
      const {media:image} = await request("/api/admin/media", {method:"POST", body:data});
      setMedia(old => [image, ...old.filter(m => m.id !== image.id)]);
      select(image.id);
    } catch {
      setError("تعذّر رفع الصورة. جرّب صورة أخرى أصغر من 12 ميغابايت.");
    } finally { setBusy(""); }
  }
  async function save(e) {
    e.preventDefault();
    if (busy || !form.mediaId) return;
    setBusy("جارٍ الحفظ…");
    setError("");
    setNotice("");
    try {
      const path = "/api/admin/ads" + (editing ? "/" + editing.id : "");
      await request(path, {method: editing ? "PATCH" : "POST", body: JSON.stringify(form)});
      const status = state({status:form.status, starts_at:form.startsAt.replace("T"," "), ends_at:form.endsAt.replace("T"," ")});
      reset();
      setNotice(status === "نشط" ? "تم النشر · " + places[form.placement] : "تم الحفظ · " + status);
      await load();
    } catch (err) {
      if (options.current) options.current.open = true;
      setError(({ad_target_invalid:"تحقق من الرابط أو اتركه فارغًا.", ad_dates_invalid:"اختر نهاية بعد بداية العرض."})[err.message] || "تعذّر الحفظ. أعد المحاولة.");
    } finally { setBusy(""); }
  }
  async function change(ad, remove = false) {
    if (remove && !window.confirm("حذف الإعلان من الموقع؟")) return;
    setBusy("جارٍ التحديث…");
    setError("");
    setNotice("");
    try {
      const status = ad.status === "active" ? "paused" : "active";
      await request("/api/admin/ads/" + ad.id, remove ? {method:"DELETE"} : {
        method:"PATCH", body:JSON.stringify({...fromAd(ad), status, startsAt:ad.starts_at, endsAt:ad.ends_at})
      });
      if (editing?.id === ad.id) reset();
      await load();
    } catch { setError("تعذّر تحديث الإعلان. حاول مرة أخرى."); }
    finally { setBusy(""); }
  }

  return <div className="ads-manager ads-layout">
    <section ref={editor} className="cms-panel">
      <div className="cms-panel-heading">
        <h2>{editing ? "تعديل الإعلان" : "إضافة إعلان"}</h2>
        {editing && <button className="cms-ghost-button" disabled={!!busy} onClick={() => reset()}>إلغاء</button>}
      </div>
      <form onSubmit={save} aria-busy={!!busy}>
        <fieldset disabled={!!busy} className="cms-form">
          <input hidden ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={upload}/>
          {preview && <div className="ads-preview">
            <img src={API + preview} alt="معاينة الصورة"/>
            <button type="button" aria-label="إزالة الصورة" onClick={() => select("")}><X size={19}/></button>
          </div>}
          <button type="button" className="ad-pick" onClick={() => fileInput.current.click()}>
            <ImagePlus size={22}/>{preview ? "تغيير الصورة" : "اختر صورة"}
          </button>
          {!!images.length && <button type="button" className="ad-library" aria-expanded={gallery} onClick={() => setGallery(!gallery)}>
            <Images size={17}/>{gallery ? "إغلاق المكتبة" : "اختيار من المكتبة"}
          </button>}
          {gallery && <div className="ad-thumbs">{images.map(m =>
            <button key={m.id} type="button" aria-pressed={m.id === form.mediaId} onClick={() => select(m.id)}>
              <img loading="lazy" alt={m.alt_ar || m.original_name} src={API + m.url}/>
            </button>)}</div>}
          <p className="cms-hint">مكان العرض · {places[form.placement]}</p>
          <details ref={options} className="ad-options">
            <summary>خيارات إضافية</summary>
            <div className="cms-form">
              <label>رابط عند الضغط (اختياري)<input type="text" inputMode="url" dir="ltr" maxLength={1200} placeholder="https://" {...field("targetUrl")}/></label>
              <label>مكان العرض<select {...field("placement")}>{Object.entries(places).map(([id,title]) => <option key={id} value={id}>{title}</option>)}</select></label>
              <label>اسم داخلي (اختياري)<input maxLength={180} {...field("name")}/></label>
              <label>بداية العرض بتوقيت نواكشوط<input type="datetime-local" {...field("startsAt")}/></label>
              <label>نهاية العرض بتوقيت نواكشوط<input type="datetime-local" {...field("endsAt")}/></label>
              <label>وصف الصورة بالعربية<input maxLength={240} {...field("altAr")}/></label>
              <label>وصف الصورة بالفرنسية<input dir="ltr" maxLength={240} {...field("altFr")}/></label>
              <label>ترتيب العرض<input type="number" min="0" max="9999" {...field("sortOrder")}/></label>
              <label>الحالة<select {...field("status")}><option value="active">نشط</option><option value="paused">متوقف</option></select></label>
            </div>
          </details>
          <button type="submit" disabled={!form.mediaId} className="cms-primary-button">
            {busy || (editing ? "حفظ التعديلات" : form.status === "paused" ? "حفظ" : "نشر")}
          </button>
        </fieldset>
        {error && <p className="ads-feedback is-error" role="alert">{error}</p>}
        {notice && <p className="ads-feedback" role="status">{notice}</p>}
      </form>
    </section>
    {(ads.length > 0 || loadFailed) && <section className="cms-panel">
      <div className="cms-panel-heading"><h2>الإعلانات ({ads.length})</h2><button onClick={load} disabled={!!busy} className="cms-ghost-button">تحديث</button></div>
      {loadFailed && <p role="alert">تعذّر تحميل القائمة. اضغط على تحديث.</p>}
      {ads.map(ad => <article className="ads-item" key={ad.id}>
        <div className="ads-item-content">
          {ad.image_url && <img src={API + ad.image_url} alt={ad.name} loading="lazy"/>}
          <div><strong>{ad.name}</strong> · {state(ad)}</div>
          <small>{places[ad.placement]}</small>
          <div className="ads-metrics">{ad.impressions_count} ظهور
            {ad.target_url && <> · {ad.clicks_count} نقرة <a href={ad.target_url} target="_blank" rel="noreferrer">فتح الرابط</a></>}
          </div>
        </div>
        <div className="ads-item-actions">
          <button disabled={!!busy} onClick={() => change(ad)}>{ad.status === "active" ? <><Pause size={15}/> إيقاف</> : <><Play size={15}/> تشغيل</>}</button>
          <button disabled={!!busy} onClick={() => {reset(ad);editor.current.scrollIntoView();}}><Pencil size={15}/> تعديل</button>
          <button disabled={!!busy} aria-label="حذف الإعلان" onClick={() => change(ad,true)}><Trash2 size={16}/></button>
        </div>
      </article>)}
      <details className="ad-options"><summary>الإحصائيات</summary>
        <p>{ads.filter(a=>state(a)==="نشط").length} نشط · {ads.reduce((n,a)=>n+a.impressions_count,0)} ظهور · {ads.reduce((n,a)=>n+a.clicks_count,0)} نقرة</p>
      </details>
    </section>}
  </div>;
}
