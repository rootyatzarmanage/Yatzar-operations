import { useEffect, useRef, useState } from "react";
import { Clock, X } from "lucide-react";

const HOURS_12 = [
  "01",
  "02",
  "03",
  "04",
  "05",
  "06",
  "07",
  "08",
  "09",
  "10",
  "11",
  "12",
] as const;

const MINUTES_60 = Array.from({ length: 60 }, (_, idx) =>
  String(idx).padStart(2, "0"),
);

function parseParts(hhmm: string): {
  hour12: string;
  minute: string;
  period: "AM" | "PM";
  isValid: boolean;
} {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) {
    return { hour12: "09", minute: "00", period: "AM", isValid: false };
  }
  const h24 = Number(match[1]);
  const period: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return {
    hour12: String(h12).padStart(2, "0"),
    minute: match[2],
    period,
    isValid: true,
  };
}

function toHHMM(hour12: string, minute: string, period: "AM" | "PM"): string {
  let h24 = Number(hour12) % 12;
  if (period === "PM") h24 += 12;
  return `${String(h24).padStart(2, "0")}:${minute}`;
}

type Props = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  emptyLabel?: string;
};

export default function TimeSelect({
  id,
  value,
  onChange,
  className,
  emptyLabel,
}: Props) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const hourListRef = useRef<HTMLDivElement | null>(null);
  const minuteListRef = useRef<HTMLDivElement | null>(null);

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  const parts = parseParts(value);
  const displayValue = parts.isValid
    ? `${parts.hour12}:${parts.minute} ${parts.period}`
    : emptyLabel ?? "09:00 AM";

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      hourListRef.current
        ?.querySelector<HTMLElement>('[data-selected="true"]')
        ?.scrollIntoView({ block: "nearest" });
      minuteListRef.current
        ?.querySelector<HTMLElement>('[data-selected="true"]')
        ?.scrollIntoView({ block: "nearest" });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  const handleToggle = () => {
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const popHeight = 252;
      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow >= popHeight || spaceBelow >= rect.top
          ? Math.min(window.innerHeight - popHeight - 8, rect.bottom + 4)
          : Math.max(8, rect.top - popHeight - 4);
      const left = Math.min(rect.left, Math.max(8, window.innerWidth - 216));
      setCoords({ top, left });
    }
    setOpen((prev) => !prev);
  };

  const updatePart = (
    nextHour: string,
    nextMinute: string,
    nextPeriod: "AM" | "PM",
  ) => {
    onChange(toHHMM(nextHour, nextMinute, nextPeriod));
  };

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={handleToggle}
        className={
          className
            ? `${className} flex items-center justify-between gap-2 text-left`
            : "flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-gray-200 bg-transparent px-3 text-left text-sm font-medium text-gray-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
        }
      >
        <span
          className={
            parts.isValid
              ? "truncate font-medium text-gray-800 dark:text-white/90"
              : "truncate text-gray-400 dark:text-gray-500"
          }
        >
          {displayValue}
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-gray-500 dark:text-gray-400">
          {emptyLabel !== undefined && parts.isValid && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear time"
              title="Clear time"
              onClick={(event) => {
                event.stopPropagation();
                onChange("");
                setOpen(false);
              }}
              className="rounded p-0.5 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/10 dark:hover:text-gray-200"
            >
              <X size={13} />
            </span>
          )}
          <Clock size={15} />
        </span>
      </button>

      {open && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="Select time"
          style={{ top: coords.top, left: coords.left }}
          className="fixed z-[100020] rounded-xl border border-gray-200 bg-white p-1.5 shadow-2xl dark:border-gray-700 dark:bg-gray-900"
        >
          <div className="flex gap-1">
            {/* Hours 01..12 */}
            <div
              ref={hourListRef}
              className="max-h-60 w-14 overflow-y-auto pr-0.5"
              aria-label="Hour"
            >
              {HOURS_12.map((hh) => {
                const selected = parts.isValid
                  ? parts.hour12 === hh
                  : hh === "09";
                return (
                  <button
                    key={hh}
                    type="button"
                    data-selected={selected}
                    onClick={() => updatePart(hh, parts.minute, parts.period)}
                    className={`mb-0.5 block w-full rounded px-2 py-1.5 text-center text-sm font-medium transition ${
                      selected
                        ? "bg-[#0d6efd] font-semibold text-white ring-1 ring-gray-900/70 dark:ring-white/60"
                        : "text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/10"
                    }`}
                  >
                    {hh}
                  </button>
                );
              })}
            </div>

            {/* Minutes 00..59 */}
            <div
              ref={minuteListRef}
              className="max-h-60 w-14 overflow-y-auto border-l border-gray-100 pl-1 pr-0.5 dark:border-gray-800"
              aria-label="Minute"
            >
              {MINUTES_60.map((mm) => {
                const selected = parts.isValid
                  ? parts.minute === mm
                  : mm === "00";
                return (
                  <button
                    key={mm}
                    type="button"
                    data-selected={selected}
                    onClick={() => updatePart(parts.hour12, mm, parts.period)}
                    className={`mb-0.5 block w-full rounded px-2 py-1.5 text-center text-sm font-medium transition ${
                      selected
                        ? "bg-[#0d6efd] font-semibold text-white"
                        : "text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/10"
                    }`}
                  >
                    {mm}
                  </button>
                );
              })}
            </div>

            {/* AM / PM */}
            <div
              className="w-14 border-l border-gray-100 pl-1 dark:border-gray-800"
              aria-label="AM or PM"
            >
              {(["AM", "PM"] as const).map((per) => {
                const selected = parts.isValid
                  ? parts.period === per
                  : per === "AM";
                return (
                  <button
                    key={per}
                    type="button"
                    onClick={() => updatePart(parts.hour12, parts.minute, per)}
                    className={`mb-0.5 block w-full rounded px-2 py-1.5 text-center text-sm font-medium transition ${
                      selected
                        ? "bg-[#0d6efd] font-semibold text-white"
                        : "text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/10"
                    }`}
                  >
                    {per}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
