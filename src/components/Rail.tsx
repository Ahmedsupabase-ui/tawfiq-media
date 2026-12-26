import { Children, useEffect, useState, type ReactNode } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Language } from "./news";
import { Button } from "./ui";

export default function Rail({
  lang,
  children,
  label,
}: {
  lang: Language;
  children: ReactNode;
  label: string;
}) {
  const rtl = lang === "ar";
  const [viewport, api] = useEmblaCarousel({
    direction: rtl ? "rtl" : "ltr",
    align: "start",
    watchDrag: (_, event) => !(event.target instanceof Element && event.target.closest("video,iframe")),
  });
  const [state, change] = useState({ prev: false, next: false, index: 0, count: 1 });
  useEffect(() => {
    if (!api) return;
    const update = () =>
      change({
        prev: api.canScrollPrev(),
        next: api.canScrollNext(),
        index: api.selectedScrollSnap(),
        count: api.scrollSnapList().length,
      });
    update();
    api.on("select", update).on("reInit", update);
    return () => {
      api.off("select", update).off("reInit", update);
    };
  }, [api]);
  const Prev = rtl ? ChevronRight : ChevronLeft,
    Next = rtl ? ChevronLeft : ChevronRight;
  const jump = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  return (
    <div className="rail" role="region" aria-label={label}>
      <div className="overflow-hidden" ref={viewport}>
        <div className="rail-track">
          {Children.map(children, (child) => (
            <div className="slide">{child}</div>
          ))}
        </div>
      </div>
      {state.count > 1 && (
        <div className="rail-tools">
          <Button
            disabled={!state.prev}
            aria-label={rtl ? "السابق" : "Précédent"}
            onClick={() => api?.scrollPrev(jump())}
          >
            <Prev />
          </Button>
          <span dir="ltr" aria-live="polite">
            {state.index + 1} / {state.count}
          </span>
          <Button
            disabled={!state.next}
            aria-label={rtl ? "التالي" : "Suivant"}
            onClick={() => api?.scrollNext(jump())}
          >
            <Next />
          </Button>
        </div>
      )}
    </div>
  );
}
