import { useState, type CSSProperties } from "react";
import { MapPin, Plus } from "lucide-react";
import type { AttendanceDaySummary, AttendanceSlot } from "@/api/attendance";

type AttendanceMonthCalendarProps = {
  month: string; // YYYY-MM
  days: AttendanceDaySummary[];
  dateOfJoining?: string | null;
  showPayrollMarks?: boolean;
  onRequestDay?: (isoDate: string) => void;
};

function getDayPayrollBreakdown(
  day: AttendanceDaySummary,
  dateOfJoining?: string | null,
): { beforeJoining: boolean; payable: number; lop: number } {
  const beforeJoining = Boolean(
    dateOfJoining && day.attendance_date < dateOfJoining,
  );
  if (beforeJoining) {
    return { beforeJoining: true, payable: 0, lop: 0 };
  }
  const lop =
    (day.morning.status === "absent" ? 0.5 : 0) +
    (day.afternoon.status === "absent" ? 0.5 : 0);
  return {
    beforeJoining: false,
    payable: Math.max(0, 1 - lop),
    lop,
  };
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function slotStyle(pending: boolean): CSSProperties | undefined {
  if (!pending) return undefined;
  return {
    backgroundImage:
      "repeating-linear-gradient(135deg, transparent 0 5px, color-mix(in srgb, currentColor 16%, transparent) 5px 10px)",
  };
}

function slotBadgeClasses(
  status: AttendanceSlot["status"],
  pending: boolean,
): string {
  const map: Record<AttendanceSlot["status"], string> = {
    present:
      "bg-success-100 text-success-700 border-success-300 dark:bg-success-500/20 dark:text-success-300 dark:border-success-500/40",
    duty:
      "bg-[#ebe7fd] text-[#6b4de0] border-[#c5b8fa] dark:bg-[#271f4d] dark:text-[#a78bfa] dark:border-[#6b4de0]/50",
    leave:
      "bg-[#fdeed2] text-[#b86a00] border-[#f3c97c] dark:bg-[#38290b] dark:text-[#fbbf24] dark:border-[#b86a00]/50",
    absent:
      "bg-error-100 text-error-700 border-error-300 dark:bg-error-500/20 dark:text-error-300 dark:border-error-500/40",
    weekend:
      "bg-[#fbf3d6] text-[#8a6d00] border-[#e6d58f] dark:bg-[#2b2712] dark:text-[#e5c75a] dark:border-[#8a6d00]/40",
    holiday:
      "bg-[#fbf3d6] text-[#8a6d00] border-[#e6d58f] dark:bg-[#2b2712] dark:text-[#e5c75a] dark:border-[#8a6d00]/40",
    none: "bg-gray-100 text-gray-500 border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700",
  };
  const stripe = pending ? " border-dashed" : "";
  return `${map[status]}${stripe}`;
}

function slotShortLabel(slot: AttendanceSlot): string {
  const map: Record<AttendanceSlot["status"], string> = {
    present: "Present",
    duty: "On Duty",
    leave: slot.label || "Leave",
    absent: "Absent",
    weekend: "Weekend",
    holiday: slot.label || "Holiday",
    none: "—",
  };
  const base = map[slot.status];
  return slot.pending && slot.status !== "none" ? `${base} (P)` : base;
}

function slotDotColor(status: AttendanceSlot["status"]): string {
  switch (status) {
    case "present":
      return "bg-success-500";
    case "duty":
      return "bg-[#6b4de0]";
    case "leave":
      return "bg-[#d98200]";
    case "absent":
      return "bg-error-500";
    case "weekend":
    case "holiday":
      return "bg-[#c4a11b]";
    default:
      return "bg-gray-300 dark:bg-gray-600";
  }
}

export function AttendanceMonthCalendar({
  month,
  days,
  dateOfJoining,
  showPayrollMarks = false,
  onRequestDay,
}: AttendanceMonthCalendarProps) {
  const [selectedDate, setSelectedDate] = useState<string | null>(
    () => days.find((d) => d.is_today)?.attendance_date ?? days[0]?.attendance_date ?? null,
  );

  const [yearNum, monthNum] = month.split("-").map(Number);
  const firstWeekday =
    yearNum && monthNum
      ? new Date(Date.UTC(yearNum, monthNum - 1, 1)).getUTCDay()
      : 0;

  const trailingDays = (7 - ((firstWeekday + days.length) % 7)) % 7;

  const selectedDay =
    days.find((d) => d.attendance_date === selectedDate) ??
    days.find((d) => d.is_today) ??
    days[0] ??
    null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-gray-200 bg-gray-50/70 px-3.5 py-2.5 text-[11px] text-gray-600 dark:border-gray-800 dark:bg-white/[0.02] dark:text-gray-300">
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block size-2.5 rounded-full bg-success-500" />
          Present
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block size-2.5 rounded-full bg-[#6b4de0]" />
          On Duty
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block size-2.5 rounded-full bg-[#d98200]" />
          Leave (Paid)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block size-2.5 rounded-full bg-error-500" />
          Absent (LOP)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block size-2.5 rounded-full bg-[#c4a11b]" />
          Holiday / Weekend
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block size-2.5 rounded-full border border-dashed border-gray-500 bg-gray-200 dark:bg-gray-700" />
          Pending / Regularization
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block size-2.5 rounded-full bg-gray-300 dark:bg-gray-600" />
          Upcoming / Outside period
        </span>
        {showPayrollMarks ? (
          <>
            <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
              PAY
            </span>
            <span>Payable day</span>
            <span className="inline-flex items-center gap-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-500/20 dark:text-red-300">
              LOP
            </span>
            <span>Loss of Pay day</span>
          </>
        ) : null}
      </div>

      {showPayrollMarks ? (
        <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/30 dark:text-sky-200">
          <b>Payable vs LOP rule:</b> Within the eligible employment period,{" "}
          <b>Present</b>, <b>On Duty</b>, <b>Approved Leave</b>,{" "}
          <b>Holiday</b>, <b>Weekend</b>, and <b>Upcoming</b> slots count as{" "}
          <b>Payable</b> (0.5d each). <b>Absent</b> slots count as <b>LOP</b>{" "}
          (0.5d each). Any manual Unpaid Leave / Unpaid Absence adjustments in
          the form also add to LOP.
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <div className={showPayrollMarks
          ? "min-w-[600px]"
          : "min-w-[660px] overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800"
        }>
          <div className={`grid grid-cols-7 text-xs font-semibold text-gray-500 dark:text-gray-400 ${
            showPayrollMarks ? "gap-1.5 pb-1.5 text-center" : "gap-px border-b border-gray-200 bg-gray-200 dark:border-gray-800 dark:bg-gray-800"
          }`}>
            {WEEKDAYS.map((wd) => (
              <div key={wd} className={showPayrollMarks ? "py-1" : "bg-gray-50 px-3 py-2.5 dark:bg-gray-900"}>
                {wd}
              </div>
            ))}
          </div>

          <div className={`grid grid-cols-7 ${
            showPayrollMarks ? "gap-1.5" : "gap-px bg-gray-200 dark:bg-gray-800"
          }`}>
            {Array.from({ length: firstWeekday }).map((_, idx) => (
              <div
                key={`empty-${idx}`}
                aria-hidden="true"
                className={showPayrollMarks
                  ? "min-h-[82px] rounded-xl bg-gray-50/40 dark:bg-white/[0.01]"
                  : "bg-gray-50 dark:bg-gray-900"
                }
              />
            ))}

            {days.map((day) => {
              const payrollInfo = getDayPayrollBreakdown(day, dateOfJoining);
              const beforeJoining = payrollInfo.beforeJoining;
              const isSelected = selectedDay?.attendance_date === day.attendance_date;
              const isSameFull =
                day.morning.status === day.afternoon.status &&
                day.morning.pending === day.afternoon.pending &&
                day.morning.label === day.afternoon.label;

              const isDayOff = day.is_weekend || day.is_holiday;
              const requestable = onRequestDay && day.can_request && !beforeJoining;

              return (
                <div
                  key={day.attendance_date}
                  className={`group relative min-w-0 p-2 ${
                    showPayrollMarks
                      ? "flex min-h-[86px] flex-col justify-between rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
                      : `min-h-[112px] space-y-1.5 sm:min-h-[132px] ${isDayOff && !beforeJoining
                          ? "bg-amber-50 dark:bg-[#252113]"
                          : "bg-white dark:bg-gray-900"}`
                  }`}
                >
                  <button
                    type="button"
                    aria-label={`${day.attendance_date}, ${day.caption}`}
                    aria-pressed={isSelected}
                    aria-current={day.is_today ? "date" : undefined}
                    onClick={() => setSelectedDate(day.attendance_date)}
                    className={`absolute inset-0 z-10 rounded-[inherit] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 ${
                      isSelected ? "ring-2 ring-brand-500 ring-inset" : "hover:bg-brand-500/5"
                    }`}
                  />
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-xs font-bold ${
                        day.is_today
                          ? "rounded bg-brand-500 px-1.5 py-0.5 text-white"
                          : beforeJoining
                            ? "text-gray-400 dark:text-gray-600"
                            : "text-gray-800 dark:text-gray-100"
                      }`}
                    >
                      {day.day_number}
                    </span>

                    <div className="flex items-center gap-1">
                      {showPayrollMarks ? (
                        payrollInfo.beforeJoining ? (
                          <span className="rounded bg-gray-100 px-1 py-0.5 text-[9px] font-semibold text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                            N/A
                          </span>
                        ) : payrollInfo.lop === 1 ? (
                          <span className="rounded bg-red-100 px-1.5 py-0.5 text-[9px] font-bold text-red-700 dark:bg-red-500/20 dark:text-red-300">
                            LOP 1d
                          </span>
                        ) : payrollInfo.lop === 0.5 ? (
                          <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                            0.5P·0.5L
                          </span>
                        ) : (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                            PAY 1d
                          </span>
                        )
                      ) : null}
                      {(day.reg_pending || day.morning.pending || day.afternoon.pending) && (
                        <span
                          title="Waiting for approval"
                          className="inline-block size-2 rounded-full bg-amber-500"
                        />
                      )}
                      {day.is_flagged && !day.reg_pending && (
                        <span
                          title={day.flag_reason || "Flagged"}
                          className="inline-block size-2 rounded-full bg-error-500"
                        />
                      )}
                      {requestable && (
                        <button
                          type="button"
                          onClick={() => onRequestDay(day.attendance_date)}
                          title={`Request for ${day.attendance_date}`}
                          aria-label={`Request for ${day.attendance_date}`}
                          className="relative z-20 inline-flex size-5 items-center justify-center rounded border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800 action-icon"
                        >
                          <Plus className="size-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {beforeJoining ? (
                    <span className="rounded border border-gray-200 bg-gray-100 px-1.5 py-0.5 text-center text-[10px] text-gray-400 dark:border-gray-800 dark:bg-gray-800 dark:text-gray-500">
                      Not joined
                    </span>
                  ) : (
                    <div className="space-y-1">
                      {(isSameFull ? [day.morning] : [day.morning, day.afternoon]).map((slot, index) => {
                        if (!showPayrollMarks && (
                          slot.status === "none" || (isSameFull && slot.status === "weekend")
                        )) return null;

                        return (
                          <div
                            key={index}
                            style={slotStyle(slot.pending)}
                            className={`flex items-center gap-1 rounded border px-1.5 font-medium ${slotBadgeClasses(
                              slot.status,
                              slot.pending,
                            )} ${showPayrollMarks ? "py-0.5 text-[10px]" : "border-l-2 py-1 text-xs"}`}
                          >
                            {showPayrollMarks && isSameFull && (
                              <span className={`size-1.5 shrink-0 rounded-full ${slotDotColor(slot.status)}`} />
                            )}
                            {!isSameFull && (
                              <span className="shrink-0 text-[10px] opacity-75">
                                {showPayrollMarks ? (index === 0 ? "AM" : "PM") : "0.5 day"}
                              </span>
                            )}
                            <span className="truncate">{slotShortLabel(slot)}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {day.worked_minutes > 0 ? (
                    <div className="mt-1 text-[10px] font-medium tabular-nums text-gray-500 dark:text-gray-400">
                      {day.worked_display} h
                    </div>
                  ) : showPayrollMarks ? (
                    <div className="mt-1 h-[14px]" />
                  ) : null}
                </div>
              );
            })}
            {!showPayrollMarks && Array.from({ length: trailingDays }, (_, index) => (
              <div key={`trailing-${index}`} aria-hidden="true" className="bg-gray-50 dark:bg-gray-900" />
            ))}
          </div>
        </div>
      </div>

      {selectedDay ? (() => {
        const selectedPayroll = getDayPayrollBreakdown(
          selectedDay,
          dateOfJoining,
        );
        return (
        <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3.5 text-xs dark:border-gray-800 dark:bg-white/[0.02]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 font-semibold text-gray-900 dark:text-white">
              <span>
                {selectedDay.day_name}, {selectedDay.attendance_date} —{" "}
                {selectedDay.caption}
              </span>
              {showPayrollMarks ? (
                selectedPayroll.beforeJoining ? (
                  <span className="rounded bg-gray-200 px-2 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                    Outside employment period
                  </span>
                ) : (
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                      selectedPayroll.lop > 0
                        ? "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300"
                        : "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                    }`}
                  >
                    Payable: {selectedPayroll.payable}d · LOP: {selectedPayroll.lop}d
                  </span>
                )
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-gray-600 dark:text-gray-300">
              {selectedDay.in_display ? (
                <span>
                  In: <b>{selectedDay.in_display}</b>
                </span>
              ) : null}
              {selectedDay.out_display ? (
                <span>
                  Out: <b>{selectedDay.out_display}</b>
                </span>
              ) : null}
              {selectedDay.worked_minutes > 0 ? (
                <span>
                  Worked: <b>{selectedDay.worked_display} h</b>
                </span>
              ) : null}
            </div>
          </div>
          {(selectedDay.location_name ||
            selectedDay.check_in_note ||
            selectedDay.check_out_note ||
            selectedDay.flag_reason) ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-gray-600 dark:text-gray-400">
              {selectedDay.location_name ? (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5 text-brand-500" />
                  {selectedDay.location_name}
                </span>
              ) : null}
              {selectedDay.check_in_note ? (
                <span>In note: {selectedDay.check_in_note}</span>
              ) : null}
              {selectedDay.check_out_note ? (
                <span>Out note: {selectedDay.check_out_note}</span>
              ) : null}
              {selectedDay.flag_reason ? (
                <span className="text-error-600 dark:text-error-400">
                  Flag: {selectedDay.flag_reason}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        );
      })() : null}
    </div>
  );
}
