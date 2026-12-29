import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import CalendarMonthYear from "@/components/common/CalendarMonthYear";
import { useClickOutside } from "@/hooks/useClickOutside";
import { teamInputClass } from "@/components/teams/employeeFormConfig";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const iconButtonClass = "rounded-md p-1.5 text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10";

function dateValue(date: Date) {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function EmployeeDateInput({ label, value, onChange, hasError }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hasError: boolean;
}) {
  const id = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const calendarRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => new Date());
  const [position, setPosition] = useState<CSSProperties>({});
  useClickOutside(wrapperRef, () => setOpen(false), open, calendarRef);

  const moveMonth = (offset: number) => {
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  };

  useEffect(() => {
    if (!open) return;
    const calendar = calendarRef.current;
    if (!calendar) return;
    const placeCalendar = () => {
      const rect = wrapperRef.current?.getBoundingClientRect();
      if (!rect) return;
      const padding = 8;
      const width = Math.min(320, window.innerWidth - padding * 2);
      const height = Math.min(calendar.scrollHeight, window.innerHeight - padding * 2);
      const top = rect.bottom + height + 4 <= window.innerHeight - padding
        ? rect.bottom + 4
        : Math.max(padding, Math.min(rect.top - height - 4, window.innerHeight - height - padding));
      setPosition({
        width,
        left: Math.max(padding, Math.min(rect.left, window.innerWidth - width - padding)),
        top,
        maxHeight: window.innerHeight - padding * 2,
      });
    };
    let lastMonthChange = -Infinity;
    const scrollCalendar = (event: WheelEvent) => {
      if (!event.deltaY || event.ctrlKey || calendar.scrollHeight > calendar.clientHeight) return;
      event.preventDefault();
      const now = performance.now();
      if (now - lastMonthChange < 100) return;
      lastMonthChange = now;
      moveMonth(Math.sign(event.deltaY));
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    placeCalendar();
    calendar.querySelector("select")?.focus({ preventScroll: true });
    calendar.addEventListener("wheel", scrollCalendar, { passive: false });
    document.addEventListener("keydown", dismissOnEscape);
    window.addEventListener("resize", placeCalendar);
    window.addEventListener("scroll", placeCalendar, true);
    return () => {
      calendar.removeEventListener("wheel", scrollCalendar);
      document.removeEventListener("keydown", dismissOnEscape);
      window.removeEventListener("resize", placeCalendar);
      window.removeEventListener("scroll", placeCalendar, true);
    };
  }, [open]);

  const chooseDay = (nextValue: string) => {
    onChange(nextValue);
    setOpen(false);
    triggerRef.current?.focus();
  };
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const days = new Date(year, monthIndex + 1, 0).getDate();
  const today = dateValue(new Date());

  return (
    <div ref={wrapperRef} className="relative">
      <input
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        aria-invalid={hasError}
        className={`${teamInputClass} pe-11 [&::-webkit-calendar-picker-indicator]:hidden ${hasError ? "border-error-500" : ""}`}
      />
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Open calendar for ${label}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          if (!open) {
            const selectedDate = new Date(`${value}T00:00:00`);
            setMonth(Number.isNaN(selectedDate.getTime()) ? new Date() : selectedDate);
          }
          setOpen(!open);
        }}
        className="absolute inset-y-0 end-0 flex items-center px-3 text-gray-500 hover:text-brand-600"
      >
        <CalendarDays size={17} aria-hidden="true" />
      </button>
      {open && createPortal(
        <div
          ref={calendarRef}
          id={id}
          role="dialog"
          aria-label={`${label} calendar`}
          style={position}
          className="fixed z-9999 overflow-y-auto rounded-xl border border-gray-200 bg-white p-3 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark"
        >
          <div className="mb-2 flex items-center justify-between gap-1">
            <button type="button" aria-label="Previous month" className={iconButtonClass} onClick={() => moveMonth(-1)}>
              <ChevronLeft size={18} />
            </button>
            <CalendarMonthYear date={month} onChange={setMonth} />
            <button type="button" aria-label="Next month" className={iconButtonClass} onClick={() => moveMonth(1)}>
              <ChevronRight size={18} />
            </button>
          </div>
          <div className="grid grid-cols-7 text-center text-xs text-gray-500 dark:text-gray-400">
            {weekdays.map((day) => <span key={day} className="py-1">{day}</span>)}
            {Array.from({ length: firstWeekday }, (_, index) => <span key={`empty-${index}`} />)}
            {Array.from({ length: days }, (_, index) => {
              const date = new Date(year, monthIndex, index + 1);
              const day = dateValue(date);
              return (
                <button
                  key={day}
                  type="button"
                  aria-label={date.toLocaleDateString(undefined, { dateStyle: "long" })}
                  aria-pressed={day === value}
                  aria-current={day === today ? "date" : undefined}
                  onClick={() => chooseDay(day)}
                  className={`h-8 rounded-md text-sm ${day === value ? "bg-brand-500 text-white" : "text-gray-700 hover:bg-brand-50 dark:text-gray-200 dark:hover:bg-white/10"} ${day === today ? "font-bold" : ""}`}
                >
                  {index + 1}
                </button>
              );
            })}
            {Array.from({ length: 42 - firstWeekday - days }, (_, index) => (
              <span key={`trailing-${index}`} className="h-8" />
            ))}
          </div>
          <div className="mt-2 flex justify-between border-t border-gray-100 pt-2 text-xs font-medium text-brand-600 dark:border-gray-800 dark:text-brand-400">
            <button type="button" onClick={() => chooseDay("")}>Clear</button>
            <button type="button" onClick={() => chooseDay(today)}>Today</button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
