import { optimizePhoto } from "./optimizePhoto";
import {useEffect,useMemo,useState} from "react";
import {Megaphone,Save,RefreshCw,Trash2,Pencil,Pause,Play,Eye,MousePointerClick,CalendarDays,ExternalLink,ImagePlus,X} from "lucide-react";
const API="https://api.tawfiq-media.net";
const PLACEMENTS=[["home_top","أعلى الصفحة الرئيسية"],["home_mid","الداعمون · وسط الصفحة الرئيسية"],["news_top","أعلى صفحات الأخبار والأقسام"],["article_bottom","أسفل المقال"],["footer","قبل تذييل الموقع"]];
const EMPTY={name:"",mediaId:"",targetUrl:"",placement:"home_mid",altAr:"",altFr:"",status:"paused",startsAt:"",endsAt:"",sortOrder:"100"};
async function api(path,options={}){const r=await fetch(API+path,{...options,credentials:"include",headers:{...(typeof options.body==="string"?{"Content-Type":"application/json"}:{}),...(options.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"request_failed");return d;}
const toLocal=v=>v?String(v).replace(" ","T").slice(0,16):"";
const dateLabel=v=>{if(!v)return "دون تاريخ";const d=new Date(String(v).replace(" ","T")+(String(v).endsWith("Z")?"":"Z"));return Number.isNaN(d.getTime())?v:new Intl.DateTimeFormat("ar-MR",{dateStyle:"medium"}).format(d);};
export default function AdsManager(){
 const [ads,setAds]=useState([]),[media,setMedia]=useState([]),[form,setForm]=useState(EMPTY),[editId,setEditId]=useState("");
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 async function load(){setLoading(true);setError("");try{const [a,m]=await Promise.all([api("/api/admin/ads"),api("/api/admin/media")]);setAds(Array.isArray(a.ads)?a.ads:[]);setMedia(Array.isArray(m.media)?m.media:[]);}catch{setError("تعذر تحميل الإعلانات أو مكتبة الصور. تحقق من الجلسة والصلاحيات.");}finally{setLoading(false);}}
 useEffect(()=>{load();},[]);
 const stats=useMemo(()=>ads.reduce((s,a)=>({active:s.active+(a.status==="active"?1:0),views:s.views+Number(a.impressions_count||0),clicks:s.clicks+Number(a.clicks_count||0)}),{active:0,views:0,clicks:0}),[ads]);
 function reset(){setEditId("");setForm({...EMPTY});}
 function edit(a){setEditId(a.id);setForm({name:a.name||"",mediaId:a.media_id||"",targetUrl:a.target_url||"",placement:a.placement||"home_mid",altAr:a.alt_ar||"",altFr:a.alt_fr||"",status:a.status||"paused",startsAt:toLocal(a.starts_at),endsAt:toLocal(a.ends_at),sortOrder:String(a.sort_order??100)});document.querySelector(".ads-layout")?.scrollIntoView();}
 async function save(e){e.preventDefault();setBusy(true);setError("");setNotice("");try{await api(editId?"/api/admin/ads/"+encodeURIComponent(editId):"/api/admin/ads",{method:editId?"PATCH":"POST",body:JSON.stringify({...form,sortOrder:Number(form.sortOrder||100),startsAt:form.startsAt||null,endsAt:form.endsAt||null})});setNotice(form.status==="paused"?"حُفظ الإعلان متوقفًا. اضغط على زر التشغيل لعرضه.":"حُفظ الإعلان، وسيظهر خلال فترة العرض المحددة.");reset();await load();}catch(e){const m={ad_media_required:"اختر صورة من مكتبة الوسائط أولاً.",ad_target_invalid:"أدخل رابط HTTPS صحيحًا.",ad_dates_invalid:"تحقق من تاريخ بداية الإعلان ونهايته."};setError(m[e.message]||"تعذر حفظ الإعلان. تحقق من البيانات.");}finally{setBusy(false);}}
 async function toggle(a){setBusy(true);setError("");setNotice("");try{await api("/api/admin/ads/"+encodeURIComponent(a.id),{method:"PATCH",body:JSON.stringify({name:a.name,mediaId:a.media_id,targetUrl:a.target_url,placement:a.placement,altAr:a.alt_ar||"",altFr:a.alt_fr||"",status:a.status==="active"?"paused":"active",startsAt:a.starts_at||null,endsAt:a.ends_at||null,sortOrder:a.sort_order})});setNotice(a.status==="active"?"تم إيقاف الإعلان.":"تم تشغيل الإعلان.");await load();}catch{setError("تعذر تغيير حالة الإعلان.");}finally{setBusy(false);}}
 async function remove(a){if(!window.confirm("حذف الإعلان «"+a.name+"» نهائيًا؟"))return;setBusy(true);setError("");setNotice("");try{await api("/api/admin/ads/"+encodeURIComponent(a.id),{method:"DELETE"});if(editId===a.id)reset();setNotice("تم حذف الإعلان.");await load();}catch{setError("تعذر حذف الإعلان.");}finally{setBusy(false);}}
 const [uploading,setUploading]=useState(false);
 async function upload(event) {
   const file = event.target.files?.[0];
   if (!file) return;
   event.target.value = "";
   setUploading(true);
   setError("");
   setNotice("");
   try {
     const data = new FormData();
     data.append("file", await optimizePhoto(file));
     const {media: image} = await api("/api/admin/media", {method:"POST",body:data});
     setMedia(old => [image,...old.filter(item=>item.id!==image.id)]);
     setForm(old => ({...old,mediaId:image.id}));
   } catch {
     setError("تعذّر رفع الصورة. اختر صورة JPEG أو PNG أو WebP بحجم لا يتجاوز 12 ميغابايت بعد الضغط.");
   } finally {
     setUploading(false);
   }
 }
 const chosen=media.find(m=>m.id===form.mediaId);
 return <div className="ads-manager">
  <div className="ads-manager-intro"><div className="ads-manager-icon"><Megaphone size={24}/></div><div><span className="cms-eyebrow">الإعلانات والرعايات</span><h2>إدارة المساحات الإعلانية</h2><p>تصلك طلبات الحجز عبر واتساب من زر «أعلن معنا». بعد الاتفاق مع المعلن، ارفع الصورة وأدخل الرابط واختر «نشط» لبدء العرض.</p></div><button className="cms-ghost-button" onClick={load} disabled={loading||busy||uploading}><RefreshCw size={15}/> تحديث</button></div>
  <div className="ads-stat-grid"><div className="ads-stat-card"><span><Megaphone size={17}/> إعلانات نشطة</span><strong>{stats.active}</strong><small>من أصل {ads.length}</small></div><div className="ads-stat-card"><span><Eye size={17}/> مرات الظهور</span><strong>{stats.views.toLocaleString("ar-MR")}</strong><small>مشاهدات المساحات الإعلانية</small></div><div className="ads-stat-card"><span><MousePointerClick size={17}/> النقرات</span><strong>{stats.clicks.toLocaleString("ar-MR")}</strong><small>الزيارات المسجلة للإعلانات</small></div></div>

  <div className="ads-layout">
   <section className="cms-panel"><div className="cms-panel-heading"><div><span className="cms-eyebrow">{editId?"تعديل إعلان":"إعلان جديد"}</span><h2>{editId?"تحديث بيانات الإعلان":"إضافة إعلان إلى الموقع"}</h2></div><ImagePlus size={22}/></div>
    <form className="cms-form" onSubmit={save}>
     <label>اسم الإعلان أو المعلن<input value={form.name} onChange={e=>setForm({...form,name:e.target.value})} required maxLength={180} placeholder="اسم الشركة أو الحملة"/></label>
     <label>{uploading ? "جارٍ تجهيز الصورة ورفعها…" : "رفع صورة من الجهاز"}
       <input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} disabled={busy||loading||uploading}/>
     </label>
     <label>الصورة من مكتبة الوسائط<select value={form.mediaId} onChange={e=>setForm({...form,mediaId:e.target.value})} required><option value="">اختر صورة الإعلان</option>{media.filter(m=>m.content_type?.startsWith("image/")).map(m=><option key={m.id} value={m.id}>{m.original_name}</option>)}</select></label>
     {chosen&&<div className="ads-preview"><img src={API+chosen.url} alt="معاينة الإعلان"/><span>معاينة الإعلان</span></div>}
     <label>رابط الوجهة (HTTPS)<input dir="ltr" type="url" value={form.targetUrl} onChange={e=>setForm({...form,targetUrl:e.target.value})} required placeholder="https://example.com"/></label>
     <label>مكان الظهور<select value={form.placement} onChange={e=>setForm({...form,placement:e.target.value})}>{PLACEMENTS.map(p=><option key={p[0]} value={p[0]}>{p[1]}</option>)}</select></label>
     <div className="cms-form-row"><label>بداية العرض (نواكشوط)<input type="datetime-local" value={form.startsAt} onChange={e=>setForm({...form,startsAt:e.target.value})}/></label><label>نهاية العرض (نواكشوط)<input type="datetime-local" value={form.endsAt} onChange={e=>setForm({...form,endsAt:e.target.value})}/></label></div>
     <div className="cms-form-row"><label>النص البديل بالعربية<input value={form.altAr} onChange={e=>setForm({...form,altAr:e.target.value})} maxLength={240}/></label><label>Texte alternatif<input value={form.altFr} onChange={e=>setForm({...form,altFr:e.target.value})} maxLength={240}/></label></div>
     <div className="cms-form-row"><label>ترتيب العرض<input type="number" min="0" max="9999" value={form.sortOrder} onChange={e=>setForm({...form,sortOrder:e.target.value})}/></label><label>الحالة<select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}><option value="paused">متوقف</option><option value="active">نشط</option></select></label></div>
     {error&&<p role="alert" className="ads-feedback is-error">{error}</p>}
     {notice&&<p role="status" className="ads-feedback is-success">{notice}</p>}
     <button className="cms-primary-button" disabled={busy||uploading||!media.some(m=>m.id===form.mediaId)}><Save size={16}/>{busy?"جارٍ الحفظ…":editId?"حفظ التعديلات":"إضافة الإعلان"}</button>
     {editId&&<button type="button" className="cms-ghost-button" onClick={reset}><X size={15}/> إلغاء التعديل</button>}{!media.length&&<p className="cms-hint">يمكنك رفع الصورة مباشرة هنا.</p>}
    </form>
   </section>
   <section className="cms-panel"><div className="cms-panel-heading"><div><span className="cms-eyebrow">الحملات الإعلانية</span><h2>الإعلانات المسجلة ({ads.length})</h2></div><Megaphone size={22}/></div>
    {loading?<div className="cms-empty">جارٍ تحميل الإعلانات…</div>:!ads.length?<div className="ads-empty"><Megaphone size={28}/><strong>لم تضف إعلانات بعد</strong><span>ستظهر حملات العملاء هنا بعد إضافتها.</span></div>:
    <div className="ads-list">{ads.map(a=><article className="ads-item" key={a.id}>{a.image_url?<img src={API+a.image_url} alt={a.alt_ar||a.name} loading="lazy"/>:<div className="ads-image-empty"><ImagePlus size={22}/></div>}
     <div className="ads-item-content"><div className="ads-item-title"><strong>{a.name}</strong><span className={a.status==="active"?"ads-state is-active":"ads-state"}>{a.status==="active"?"نشط":"متوقف"}</span></div><small>{PLACEMENTS.find(p=>p[0]===a.placement)?.[1]||a.placement}</small>
      <div className="ads-metrics"><span><Eye size={13}/>{Number(a.impressions_count||0).toLocaleString("ar-MR")}</span><span><MousePointerClick size={13}/>{Number(a.clicks_count||0).toLocaleString("ar-MR")}</span><span><CalendarDays size={13}/>{dateLabel(a.starts_at)} – {dateLabel(a.ends_at)}</span></div>
      <a className="ads-target-link" href={a.target_url} target="_blank" rel="noreferrer"><ExternalLink size={13}/> فتح الوجهة</a>
     </div><div className="ads-item-actions"><button onClick={()=>toggle(a)} disabled={busy||uploading} aria-label={a.status==="active"?"إيقاف الإعلان":"تشغيل الإعلان"}>{a.status==="active"?<Pause size={15}/>:<Play size={15}/>}</button><button onClick={()=>edit(a)} disabled={busy||uploading} aria-label="تعديل"><Pencil size={15}/></button><button className="is-danger" onClick={()=>remove(a)} disabled={busy||uploading} aria-label="حذف"><Trash2 size={15}/></button></div>
    </article>)}</div>}
   </section>
  </div>
 </div>;
}
