import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, CircleAlert, FilePlus2, LoaderCircle, Pencil, Plus, RefreshCw, Search, Send, Save, X, Trash2, ShieldCheck } from "lucide-react";

const API = (import.meta.env.VITE_TAWFIQ_API_URL || "https://tawfiq-media-api.tawfiq-media-news.workers.dev").replace(/\/$/, "");
const LABELS = { draft:"مسودة", in_review:"قيد المراجعة", published:"منشور", approved:"معتمد", scheduled:"مجدول", archived:"مؤرشف" };
const EMPTY = { titleAr:"", titleFr:"", excerptAr:"", excerptFr:"", bodyAr:"", bodyFr:"", slug:"", categoryId:"", isBreaking:false, isFeatured:false };

async function parseResponse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const messages = {
      unauthorized:"انتهت جلسة الدخول، سجّل الدخول مجددًا.",
      staff_access_required:"هذا الحساب غير مخوّل لإدارة الأخبار.",
      editorial_permission_required:"لا تملك صلاحية إدارة الأخبار.",
      arabic_title_and_body_required:"أدخل عنوان الخبر ونصه بالعربية على الأقل.",
      french_title_and_body_required_together:"أدخل العنوان والنص الفرنسيين معًا، أو اتركهما فارغين.",
      invalid_slug:"الرابط المختصر يجب أن يستخدم أحرفًا إنجليزية صغيرة وأرقامًا وشرطات فقط.",
      invalid_category:"القسم المحدد غير صالح.",
      senior_editor_permission_required:"النشر متاح للمدير ورئيس التحرير فقط.",
      article_not_found:"لم نعثر على الخبر المطلوب."
    };
    throw new Error(messages[data.error] || "تعذر إكمال العملية. حاول مرة أخرى.");
  }
  return data;
}

function NewsField({label,hint,children}) {
  return <label className="news-field"><span className="news-field-label">{label}</span>{children}{hint&&<small>{hint}</small>}</label>;
}
function dateLabel(value) {
  if(!value)return "—";
  const date=new Date(value.includes("T")?value:value.replace(" ","T")+"Z");
  return Number.isNaN(date.getTime())?value:new Intl.DateTimeFormat("ar-MR",{dateStyle:"medium"}).format(date);
}

export default function ArticlesManager({getToken,onBack,roles=[]}) {
  const [articles,setArticles]=useState([]);
  const [categories,setCategories]=useState([]);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [view,setView]=useState("list");
  const [editingId,setEditingId]=useState(null);
  const [form,setForm]=useState(EMPTY);
  const [filter,setFilter]=useState("all");
  const [search,setSearch]=useState("");
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [deleting,setDeleting]=useState(null);
  const [deletePhrase,setDeletePhrase]=useState("");
  const canDelete=roles.includes("super_admin");

  const request=useCallback(async(path,options={})=>{
    const token=await getToken();
    if(!token)throw new Error("انتهت جلسة الدخول.");
    const headers={Authorization:"Bearer "+token};
    if(options.body)headers["Content-Type"]="application/json";
    const response=await fetch(API+path,{...options,headers:{...headers,...(options.headers||{})}});
    return parseResponse(response);
  },[getToken]);

  const reload=useCallback(async()=>{
    setLoading(true);setError("");
    try{
      const [news,sections]=await Promise.all([request("/api/admin/articles"),request("/api/admin/categories")]);
      setArticles(news.articles||[]);setCategories(sections.categories||[]);
    }catch(e){setError(e.message||"تعذر تحميل الأخبار.");}
    finally{setLoading(false);}
  },[request]);
  useEffect(()=>{reload();},[reload]);

  const visible=useMemo(()=>{
    const q=search.trim().toLowerCase();
    return articles.filter(a=>(filter==="all"||a.status===filter)&&(!q||
      (a.title_ar||"").toLowerCase().includes(q)||(a.title_fr||"").toLowerCase().includes(q)||(a.slug||"").toLowerCase().includes(q)));
  },[articles,filter,search]);

  const setValue=(key,value)=>setForm(old=>({...old,[key]:value}));
  function newArticle(){setEditingId(null);setForm(EMPTY);setMessage("");setError("");setView("editor");}

  async function editArticle(item){
    setEditingId(item.id);
    setForm({
      ...EMPTY,
      titleAr:item.title_ar||"",
      titleFr:item.title_fr||"",
      slug:item.slug||"",
      categoryId:item.category_id||"",
      isBreaking:Boolean(item.is_breaking),
      isFeatured:Boolean(item.is_featured)
    });
    setMessage("");
    setError("");
    setView("editor");
    setBusy(true);
    try{
      const params=new URLSearchParams({id:item.id});
      const data=await request("/api/admin/article?"+params.toString());
      const t=Object.fromEntries((data.translations||[]).map(x=>[x.language,x]));
      setForm({
        titleAr:t.ar?.title||item.title_ar||"",
        titleFr:t.fr?.title||item.title_fr||"",
        excerptAr:t.ar?.excerpt||"",
        excerptFr:t.fr?.excerpt||"",
        bodyAr:t.ar?.body||"",
        bodyFr:t.fr?.body||"",
        slug:data.article.slug||item.slug||"",
        categoryId:data.article.category_id||item.category_id||"",
        isBreaking:Boolean(data.article.is_breaking),
        isFeatured:Boolean(data.article.is_featured)
      });
    }catch(e){
      setError(e.message||"تعذر تحميل تفاصيل الخبر. يمكنك تعديل الحقول المتاحة ثم المحاولة مجددًا.");
    }finally{
      setBusy(false);
    }
  }

  async function save(event,publish=false){
    event?.preventDefault();setBusy(true);setError("");setMessage("");
    try{
      const payload={...form,categoryId:form.categoryId||null};
      const data=editingId
        ? await request("/api/admin/articles/"+encodeURIComponent(editingId),{method:"PATCH",body:JSON.stringify(payload)})
        : await request("/api/admin/articles",{method:"POST",body:JSON.stringify(payload)});
      const id=editingId||data.id;
      if(publish)await request("/api/admin/articles/"+encodeURIComponent(id)+"/status",{method:"POST",body:JSON.stringify({status:"published"})});
      await reload();setView("list");setMessage(publish?"تم حفظ الخبر ونشره بنجاح.":"تم حفظ الخبر كمسودة.");
    }catch(e){setError(e.message||"تعذر حفظ الخبر.");}
    finally{setBusy(false);}
  }

  async function changeStatus(item,status){
    if(!window.confirm(status==="published"?"هل تريد نشر هذا الخبر الآن؟":"هل تريد إعادة هذا الخبر إلى المسودات؟"))return;
    setBusy(true);setError("");
    try{
      await request("/api/admin/articles/"+encodeURIComponent(item.id)+"/status",{method:"POST",body:JSON.stringify({status})});
      await reload();setMessage(status==="published"?"تم نشر الخبر.":"أعيد الخبر إلى المسودات.");
    }catch(e){setError(e.message||"تعذر تغيير حالة الخبر.");}
    finally{setBusy(false);}
  }

  async function deleteArticle() {
    if (!deleting || deletePhrase.trim() !== "حذف") return;
    setBusy(true); setError(""); setMessage("");
    try {
      const data = await request("/api/admin/articles/" + encodeURIComponent(deleting.id), { method: "DELETE" });
      setArticles((old) => old.filter((article) => article.id !== deleting.id));
      setMessage("تم حذف الخبر «" + (data.title || deleting.title_ar || deleting.slug) + "» نهائيًا مع محتواه المرتبط.");
      setDeleting(null);
      setDeletePhrase("");
    } catch (e) {
      setError(e.message || "تعذر حذف الخبر نهائيًا.");
    } finally {
      setBusy(false);
    }
  }

  if(view==="editor")return(
    <section className="news-manager" dir="rtl">
      <div className="news-manager-top"><button type="button" className="news-ghost-button" onClick={()=>setView("list")}><ArrowRight size={17}/> العودة إلى الأخبار</button><span className="news-kicker">EDITORIAL DESK</span></div>
      <div className="news-page-heading"><div><h1>{editingId?"تحرير الخبر":"إنشاء خبر جديد"}</h1><p>أدخل المحتوى بالعربية، وأضف النسخة الفرنسية عند توفرها.</p></div><span className="news-draft-pill">{busy?"جارٍ تحميل تفاصيل الخبر…":"يحفظ كمسودة أولًا"}</span></div>
      {error&&<div className="news-alert news-alert--error"><CircleAlert size={18}/>{error}</div>}
      <form className="news-editor-form" onSubmit={e=>save(e,false)}>
        <div className="news-editor-section">
          <div className="news-section-title"><span className="news-language-badge">AR</span><div><strong>المحتوى العربي</strong><small>النسخة الأساسية للخبر</small></div></div>
          <NewsField label="عنوان الخبر *"><input required maxLength={240} value={form.titleAr} onChange={e=>setValue("titleAr",e.target.value)} placeholder="اكتب عنوانًا واضحًا ودقيقًا"/></NewsField>
          <NewsField label="ملخص الخبر" hint="ملخص قصير يظهر في بطاقات الأخبار."><textarea rows={2} maxLength={500} value={form.excerptAr} onChange={e=>setValue("excerptAr",e.target.value)} placeholder="ملخص قصير للخبر…"/></NewsField>
          <NewsField label="نص الخبر *"><textarea rows={9} required maxLength={100000} value={form.bodyAr} onChange={e=>setValue("bodyAr",e.target.value)} placeholder="اكتب نص الخبر، مع الفصل بين الفقرات…"/></NewsField>
        </div>
        <div className="news-editor-section">
          <div className="news-section-title"><span className="news-language-badge news-language-badge--fr">FR</span><div><strong>Version française</strong><small>Traduction française — facultative pour le brouillon</small></div></div>
          <NewsField label="Titre de l’article"><input dir="ltr" maxLength={240} value={form.titleFr} onChange={e=>setValue("titleFr",e.target.value)} placeholder="Titre en français"/></NewsField>
          <NewsField label="Résumé"><textarea dir="ltr" rows={2} maxLength={500} value={form.excerptFr} onChange={e=>setValue("excerptFr",e.target.value)} placeholder="Résumé de l’article…"/></NewsField>
          <NewsField label="Corps de l’article"><textarea dir="ltr" rows={9} maxLength={100000} value={form.bodyFr} onChange={e=>setValue("bodyFr",e.target.value)} placeholder="Rédigez la version française…"/></NewsField>
        </div>
        <div className="news-editor-section">
          <div className="news-section-title"><FilePlus2 size={20}/><div><strong>إعدادات الخبر</strong><small>القسم والرابط المختصر</small></div></div>
          <NewsField label="القسم"><select value={form.categoryId} onChange={e=>setValue("categoryId",e.target.value)}><option value="">اختر القسم</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name_ar} — {c.name_fr}</option>)}</select></NewsField>
          <NewsField label="الرابط المختصر (اختياري)" hint="أحرف إنجليزية صغيرة وأرقام وشرطات فقط."><input dir="ltr" maxLength={120} value={form.slug} onChange={e=>setValue("slug",e.target.value)} placeholder="exemple-article-2026"/></NewsField>
          <div className="news-checkbox-row"><label><input type="checkbox" checked={form.isBreaking} onChange={e=>setValue("isBreaking",e.target.checked)}/><span>خبر عاجل</span></label><label><input type="checkbox" checked={form.isFeatured} onChange={e=>setValue("isFeatured",e.target.checked)}/><span>خبر مميز</span></label></div>
        </div>
        <div className="news-form-actions">
          <button className="news-primary-button" type="submit" disabled={busy}>{busy?<LoaderCircle className="admin-spin" size={17}/>:<Save size={17}/>} حفظ كمسودة</button>
          <button className="news-publish-button" type="button" disabled={busy} onClick={e=>save(e,true)}>{busy?<LoaderCircle className="admin-spin" size={17}/>:<Send size={17}/>} حفظ ونشر</button>
          <button className="news-ghost-button" type="button" disabled={busy} onClick={()=>setView("list")}><X size={17}/> إلغاء</button>
        </div>
      </form>
    </section>
  );

  return(
    <section className="news-manager" dir="rtl">
      <div className="news-manager-top"><button className="news-ghost-button" type="button" onClick={onBack}><ArrowRight size={17}/> لوحة التحكم</button><span className="news-kicker">EDITORIAL DESK</span></div>
      <div className="news-page-heading"><div><h1>إدارة الأخبار</h1><p>أنشئ الأخبار وحررها وتابع حالتها قبل النشر.</p></div><button className="news-primary-button" type="button" onClick={newArticle}><Plus size={18}/> خبر جديد</button></div>
      {message&&<div className="news-alert news-alert--success"><CheckCircle2 size={18}/>{message}</div>}
      {error&&<div className="news-alert news-alert--error"><CircleAlert size={18}/>{error}</div>}
      <div className="news-toolbar">
        <label className="news-search"><Search size={18}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="ابحث في عناوين الأخبار…"/></label>
        <select value={filter} onChange={e=>setFilter(e.target.value)} aria-label="تصفية الأخبار"><option value="all">جميع الأخبار</option><option value="draft">المسودات</option><option value="in_review">قيد المراجعة</option><option value="published">المنشورة</option><option value="archived">الأرشيف</option></select>
        <button className="news-icon-button" type="button" onClick={reload} aria-label="تحديث القائمة"><RefreshCw size={18}/></button>
      </div>
      <div className="news-count-row"><span>إجمالي الأخبار: <strong>{articles.length}</strong></span><span>النتائج: <strong>{visible.length}</strong></span></div>
      {loading?<div className="news-empty"><LoaderCircle className="admin-spin" size={24}/> جارٍ تحميل الأخبار…</div>:visible.length===0?
        <div className="news-empty"><FilePlus2 size={34}/><strong>{articles.length===0?"لا توجد أخبار بعد":"لا توجد نتائج مطابقة"}</strong><span>{articles.length===0?"أنشئ أول خبر لتبدأ بناء أرشيف توفيق ميديا.":"غيّر كلمات البحث أو مرشح الحالة."}</span>{articles.length===0&&<button className="news-primary-button" type="button" onClick={newArticle}><Plus size={17}/> إنشاء أول خبر</button>}</div>:
        <div className="news-article-list">{visible.map(item=><article className="news-article-card" key={item.id}>
          <div className="news-article-main"><div className="news-article-meta"><span className={"news-status news-status--"+item.status}>{LABELS[item.status]||item.status}</span>{item.category_ar&&<span>{item.category_ar}</span>}<time>{dateLabel(item.published_at||item.created_at)}</time></div><h2>{item.title_ar||"بدون عنوان"}</h2>{item.title_fr&&<p className="news-french-title" dir="ltr">{item.title_fr}</p>}<small className="news-article-slug" dir="ltr">/{item.slug}</small></div>
          <div className="news-article-actions">
            <button className="news-ghost-button" type="button" onClick={()=>editArticle(item)} disabled={busy}><Pencil size={16}/> تحرير</button>
            {item.status==="published"
              ? <button className="news-soft-button" type="button" onClick={()=>changeStatus(item,"draft")} disabled={busy}>إلغاء النشر</button>
              : <button className="news-publish-button" type="button" onClick={()=>changeStatus(item,"published")} disabled={busy}>نشر</button>}
            {canDelete && <button className="news-delete-button" type="button" onClick={()=>{setDeleting(item);setDeletePhrase("");}} disabled={busy}><Trash2 size={16}/> حذف نهائي</button>}
          </div>
        </article>)}</div>}

      {deleting && <div className="admin-dialog-backdrop" role="presentation" onMouseDown={(event)=>{if(event.target===event.currentTarget&&!busy)setDeleting(null);}}>
        <section className="admin-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-article-title" dir="rtl">
          <button className="admin-dialog-close" type="button" onClick={()=>!busy&&setDeleting(null)} disabled={busy} aria-label="إغلاق"><X size={19}/></button>
          <span className="admin-dialog-danger-icon"><Trash2 size={22}/></span>
          <h2 id="delete-article-title">حذف الخبر نهائيًا؟</h2>
          <p>سيتم حذف «{deleting.title_ar || deleting.slug}» من الموقع وقاعدة البيانات، بما في ذلك الترجمات والتعليقات والفيديوهات وسجل المراجعات المرتبط به. لا يمكن التراجع عن هذه العملية.</p>
          <label className="admin-field"><span>اكتب كلمة حذف للتأكيد</span><input value={deletePhrase} onChange={(e)=>setDeletePhrase(e.target.value)} autoComplete="off" placeholder="حذف"/></label>
          <div className="admin-dialog-actions">
            <button type="button" className="admin-secondary-button" onClick={()=>setDeleting(null)} disabled={busy}>إلغاء</button>
            <button type="button" className="admin-danger-button" onClick={deleteArticle} disabled={busy||deletePhrase.trim()!=="حذف"}>
              {busy?<LoaderCircle className="admin-spin" size={17}/>:<Trash2 size={17}/>} حذف نهائي
            </button>
          </div>
          <small className="admin-delete-permission"><ShieldCheck size={14}/> هذه العملية متاحة للمدير العام فقط.</small>
        </section>
      </div>}
    </section>
  );
}
