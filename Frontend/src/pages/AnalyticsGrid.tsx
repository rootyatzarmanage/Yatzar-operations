import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { GripVertical } from "lucide-react";

export type Tile = { id: string; label: string; content: ReactNode };

export default function AnalyticsGrid({
  cards,
  editable,
  onMove,
  compact = false,
}: {
  cards: Tile[];
  editable: boolean;
  onMove: (from: string, to: string) => void;
  compact?: boolean;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const before = useRef<Map<Element, DOMRect> | null>(null);
  const drag = useRef<{
    source: HTMLElement;
    pointer: number;
    x: number;
    y: number;
    scroll: number;
    target: HTMLElement | null;
    frame: number;
  } | null>(null);
  const [message, setMessage] = useState("");

  function finish() {
    const active = drag.current;
    if (!active) return;
    cancelAnimationFrame(active.frame);
    active.source.style.transform = "";
    delete active.source.dataset.dragging;
    if (active.target) delete active.target.dataset.over;
    drag.current = null;
  }

  useLayoutEffect(() => finish, []);
  useLayoutEffect(() => {
    const positions = before.current;
    if (!positions || !grid.current) return;
    before.current = null;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const item of Array.from(grid.current.children)) {
      const old = positions.get(item);
      if (!old) continue;
      const rect = item.getBoundingClientRect();
      item.animate(
        [{ transform: `translate(${old.left - rect.left}px,${old.top - rect.top}px)` }, { transform: "none" }],
        { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" },
      );
    }
  });

  function move(source: HTMLElement, target: HTMLElement) {
    const items = Array.from(grid.current!.children);
    before.current = new Map(items.map((item) => [item, item.getBoundingClientRect()]));
    const index = items.indexOf(target);
    onMove(source.dataset.tile!, target.dataset.tile!);
    setMessage(`${cards[items.indexOf(source)].label} moved to position ${index + 1}`);
    source.animate([{ outline: "2px solid var(--color-emerald-400)" }, { outline: "2px solid transparent" }], {
      duration: 850,
    });
  }

  function start(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    const source = event.currentTarget.parentElement!;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      source,
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      scroll: window.scrollY,
      target: null,
      frame: 0,
    };
  }

  function track(event: PointerEvent<HTMLButtonElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const { clientX: x, clientY: y } = event;
    if (!active.source.dataset.dragging && Math.hypot(x - active.x, y - active.y) < 4) return;
    active.source.dataset.dragging = "true";
    cancelAnimationFrame(active.frame);
    function update() {
      if (!active || !grid.current) return;
      const speed = y < 105 ? -12 : y > window.innerHeight - 85 ? 12 : 0;
      if (speed) window.scrollBy(0, speed);
      const items = Array.from(grid.current.children) as HTMLElement[];
      const target =
        items.find((item) => {
          if (item === active.source) return false;
          const rect = item.getBoundingClientRect();
          return x >= rect.left - 6 && x <= rect.right + 6 && y >= rect.top - 6 && y <= rect.bottom + 6;
        }) ?? null;
      if (active.target !== target) {
        if (active.target) delete active.target.dataset.over;
        active.target = target;
        if (target) target.dataset.over = "true";
      }
      active.source.style.transform = `translate3d(${x - active.x}px,${y - active.y + window.scrollY - active.scroll}px,0)`;
      if (speed) active.frame = requestAnimationFrame(update);
    }
    update();
  }

  return (
    <>
      <div ref={grid} className="flex flex-wrap gap-3">
        {cards.map(({ id, label, content }, index) => (
          <div
            key={id}
            data-tile={id}
            className={`relative min-w-0 grow rounded-xl outline-offset-2 data-[dragging]:z-40 data-[dragging]:opacity-70 data-[dragging]:shadow-xl data-[dragging]:ring-2 data-[dragging]:ring-brand-400 data-[over]:ring-2 data-[over]:ring-brand-400 data-[over]:after:absolute data-[over]:after:inset-0 data-[over]:after:rounded-xl data-[over]:after:bg-brand-500/10 [&>article]:h-full [&>article:not(:has(header))]:pl-10 [&>article>header]:pl-10 ${compact ? "basis-[280px] xl:basis-[22%]" : "basis-[400px] 2xl:basis-[30%]"}`}
          >
            {editable && (
              <button
                type="button"
                aria-label={`Move ${label}`}
                title="Drag or use arrow keys to move"
                className="absolute top-3 left-1.5 z-10 flex h-8 w-7 cursor-grab touch-none items-center justify-center rounded-md text-gray-400 hover:bg-brand-50 hover:text-brand-600 focus-visible:ring-2 focus-visible:ring-brand-400 active:cursor-grabbing dark:hover:bg-brand-500/10"
                onPointerDown={start}
                onPointerMove={track}
                onPointerCancel={finish}
                onLostPointerCapture={finish}
                onPointerUp={(event) => {
                  const active = drag.current;
                  if (active && active.pointer === event.pointerId && active.target) move(active.source, active.target);
                  finish();
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") finish();
                  const step = ["ArrowLeft", "ArrowUp"].includes(event.key)
                    ? -1
                    : ["ArrowRight", "ArrowDown"].includes(event.key)
                      ? 1
                      : 0;
                  if (!step || drag.current) return;
                  event.preventDefault();
                  const target = grid.current?.children[index + step];
                  if (target instanceof HTMLElement) move(event.currentTarget.parentElement!, target);
                }}
              >
                <GripVertical size={19} />
              </button>
            )}
            {content}
          </div>
        ))}
      </div>
      <span className="sr-only" aria-live="polite">
        {message}
      </span>
    </>
  );
}
