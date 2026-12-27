import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Images, X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogClose } from "./ui";

export default function PhotoAlbum({ photos, title, lang }) {
  const ar = lang === "ar";
  const [active, setActive] = useState(null);
  const touch = useRef(null);
  const opener = useRef(null);
  const Next = ar ? ChevronLeft : ChevronRight;
  const Previous = ar ? ChevronRight : ChevronLeft;
  const move = (step) => setActive((index) => Math.max(0, Math.min(photos.length - 1, index + step)));
  const photoLabel = (i) =>
    ar ? `الصورة ${i + 1} من ${photos.length}` : `Photo ${i + 1} sur ${photos.length}`;
  function tile(url, index) {
    return (
      <button
        type="button"
        className="album-tile"
        key={url}
        aria-label={photoLabel(index)}
        onClick={(event) => {
          opener.current = event.currentTarget;
          setActive(index);
        }}
      >
        <img
          src={url}
          alt={index === 0 ? title : ""}
          decoding="async"
          fetchPriority={index === 0 ? "high" : "auto"}
        />
        {index === 0 && (
          <span className="album-count">
            <Images size={16} />
            {photos.length} {ar ? "صورة" : "photos"}
          </span>
        )}
        {index === 3 && photos.length > 4 && (
          <span className="album-more" dir="ltr">
            +{photos.length - 4}
          </span>
        )}
      </button>
    );
  }
  return (
    <section className="photo-album" aria-label={ar ? "ألبوم الصور" : "Album photo"}>
      {tile(photos[0], 0)}
      {photos.length > 1 && <div>{photos.slice(1, 4).map((url, i) => tile(url, i + 1))}</div>}
      <Dialog
        open={active !== null}
        onOpenChange={(open) => {
          if (!open) setActive(null);
        }}
      >
        <DialogContent
          className="album-lightbox"
          dir={ar ? "rtl" : "ltr"}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus({ preventScroll: true });
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              move((e.key === "ArrowLeft") === ar ? 1 : -1);
            }
          }}
        >
          <header>
            <DialogTitle>{ar ? "معرض الصور" : "Galerie"}</DialogTitle>
            <DialogClose aria-label={ar ? "إغلاق" : "Fermer"}>
              <X />
            </DialogClose>
          </header>
          <div
            className="album-stage"
            onTouchStart={(e) => {
              touch.current = e.touches.length === 1 ? e.touches[0] : null;
            }}
            onTouchEnd={(e) => {
              if (!touch.current) return;
              const dx = e.changedTouches[0].clientX - touch.current.clientX;
              const dy = e.changedTouches[0].clientY - touch.current.clientY;
              if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) move(dx > 0 === ar ? 1 : -1);
              touch.current = null;
            }}
          >
            {active !== null && (
              <img key={photos[active]} src={photos[active]} alt={title + " · " + photoLabel(active)} />
            )}
          </div>
          <footer>
            <button
              type="button"
              disabled={!active}
              aria-label={ar ? "السابق" : "Précédente"}
              onClick={() => move(-1)}
            >
              <Previous />
            </button>
            <span aria-live="polite">{active !== null && photoLabel(active)}</span>
            <button
              type="button"
              disabled={active === photos.length - 1}
              aria-label={ar ? "التالي" : "Suivante"}
              onClick={() => move(1)}
            >
              <Next />
            </button>
          </footer>
        </DialogContent>
      </Dialog>
    </section>
  );
}
