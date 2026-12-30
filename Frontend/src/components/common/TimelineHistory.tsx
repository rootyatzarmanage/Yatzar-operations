export type TimelineEvent = {
  id?: string;
  title: string;
  detail?: string;
  date?: string;
};

function formatEventDate(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T00:00:00Z`).toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }
  return new Date(value).toLocaleString();
}

export default function TimelineHistory({ events }: { events: TimelineEvent[] }) {
  return (
    <>
      <h3 className="border-b border-[#e5f2f9] pb-3 text-base font-semibold text-[#183b50] dark:border-gray-800 dark:text-white/90">
        Timeline History
      </h3>
      {events.length ? (
        <ol className="relative mt-5 space-y-6 pl-7 before:absolute before:bottom-1 before:left-[5px] before:top-1 before:w-0.5 before:bg-brand-500/35">
          {events.map((event, index) => (
            <li key={event.id ?? `${event.title}-${index}`} className="relative">
              <span aria-hidden="true" className="absolute -left-7 top-1 size-3 rounded-full border-2 border-white bg-brand-500 ring-1 ring-brand-500 dark:border-gray-900" />
              <p className="text-sm font-medium text-[#24485d] dark:text-white/90">{event.title}</p>
              {event.detail && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{event.detail}</p>}
              {event.date && (
                <time dateTime={event.date} className="mt-1 block text-xs text-gray-400">
                  {formatEventDate(event.date)}
                </time>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-5 text-sm text-gray-500 dark:text-gray-400">No timeline activity found.</p>
      )}
    </>
  );
}
