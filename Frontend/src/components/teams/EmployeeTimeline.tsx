import { useEffect, useState } from "react";
import { getEmployeeTimeline, type EmployeeTimelineEvent } from "@/api/employees";
import TimelineHistory from "@/components/common/TimelineHistory";

export default function EmployeeTimeline({ employeeId }: { employeeId: string }) {
  const [events, setEvents] = useState<EmployeeTimelineEvent[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void getEmployeeTimeline(employeeId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setEvents(result);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : "Unable to load employee timeline.");
        }
      });
    return () => controller.abort();
  }, [employeeId]);

  if (error) return <p role="alert" className="text-sm text-error-600 dark:text-error-400">{error}</p>;
  if (!events) return <p role="status" className="text-sm text-gray-500 dark:text-gray-400">Loading employee timeline…</p>;

  return <TimelineHistory events={events.map((event) => {
    if (event.kind === "joined") {
      return {
        id: event.id,
        title: "Joined the company",
        date: event.date,
        detail: event.designation
          ? `Starting designation: ${event.designation}`
          : "Starting designation unavailable.",
      };
    }
    return {
      id: event.id,
      title: "Designation changed",
      date: event.date,
      detail: `${event.previous_designation || "No designation"} → ${event.designation || "No designation"}`,
    };
  })} />;
}
