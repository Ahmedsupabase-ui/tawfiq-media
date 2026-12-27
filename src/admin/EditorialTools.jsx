import { useState } from "react";
import { HardDrive, Undo2, History, Trash2 } from "lucide-react";
export function Storage({ bytes }) {
  if (!Number.isFinite(bytes)) return null;
  const budget = 10_000_000_000;
  const display = (v) =>
    v >= 1e9 ? (v / 1e9).toFixed(2) + " GB" : (v / 1e6).toFixed(1) + " MB";
  return (
    <section className="storage-panel">
      <div>
        <HardDrive size={18} />
        <strong>تخزين الوسائط</strong>
        <bdi dir="ltr">{display(bytes)} / 10 GB</bdi>
      </div>
      <progress max={budget} value={bytes} aria-label="المساحة المستخدمة" />
      <small>
        {bytes >= budget * 0.8 && (
          <strong role="alert">
            تنبيه · استُهلك 80% أو أكثر من الميزانية.{" "}
          </strong>
        )}
        المتبقي التقديري <bdi>{display(Math.max(0, budget - bytes))}</bdi> من
        ميزانية الموقع. يشمل المرفقات المؤقتة ولا يشمل استخدام المشاريع الأخرى
        أو عدد العمليات.
      </small>
    </section>
  );
}

export function RestorePanel({ article, request, restore, refresh }) {
  const [items, setItems] = useState(null),
    [message, setMessage] = useState(""),
    [loading, setLoading] = useState(false);
  const path = article
    ? "/api/admin/versions?article=" + encodeURIComponent(article)
    : "/api/admin/trash";
  async function action(row) {
    setLoading(true);
    setMessage("");
    try {
      if (!row) {
        const data = await request(path);
        setItems(data.versions || data.items || []);
      } else if (article) {
        const { document } = await request(path + "&version=" + row.id);
        if (
          restore(
            Object.fromEntries(
              Object.entries(document).map(([k, v]) => [k, v ?? ""]),
            ),
          )
        )
          setMessage("استُعيدت النسخة في المحرر. راجع التغييرات ثم احفظها.");
      } else {
        await request(path, {
          method: "POST",
          body: JSON.stringify({ id: row.id }),
        });
        setItems(items.filter((x) => x.id !== row.id));
        setMessage("تمت الاستعادة كمسودة.");
        await refresh();
      }
    } catch {
      setMessage("تعذر إتمام العملية، أعد المحاولة.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="restore-panel">
      <button
        type="button"
        className="cms-ghost-button"
        disabled={loading}
        onClick={() => (items ? setItems(null) : action())}
      >
        {article ? <History size={16} /> : <Trash2 size={16} />}
        {article ? "النسخ السابقة" : "سلة المحذوفات"}
      </button>
      {loading && <span> جارٍ التحميل…</span>}
      {items?.map((row) => (
        <div key={row.id}>
          <span>
            {row.title}
            <small>
              {row.saved_at || row.removed_at} ·{" "}
              {article ? row.display_name || "المحرر" : "محذوف"}
            </small>
          </span>
          <button disabled={loading} type="button" onClick={() => action(row)}>
            <Undo2 size={16} />
            {article ? "استعادة للتحرير" : "استعادة كمسودة"}
          </button>
        </div>
      ))}
      {items?.length === 0 && !message && <p>لا توجد عناصر محفوظة.</p>}
      <p role="status">{message}</p>
    </div>
  );
}
