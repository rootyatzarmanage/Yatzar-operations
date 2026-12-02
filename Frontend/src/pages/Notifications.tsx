import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import {
  Bell,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  RefreshCw,
} from "lucide-react";
import {
  listNotifications,
  markNotificationRead,
  notificationTargetPath,
  type NotificationList,
  type NotificationItem,
} from "@/api/notifications";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import { getVisiblePageNumbers } from "@/utils/pagination";

type NotificationFilter = "all" | "unread";

function getNotificationType(sourceType: string) {
  const type = sourceType.toLowerCase();
  if (type === "task") return { label: "Task", icon: CheckCircle2 };
  if (type === "calendar" || type === "meeting" || type === "call") {
    return {
      label: type.charAt(0).toUpperCase() + type.slice(1),
      icon: CalendarDays,
    };
  }
  return {
    label: sourceType.replace(/[_-]/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
    icon: Bell,
  };
}

function formatNotificationDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function Notifications() {
  const [notificationList, setNotificationList] = useState<NotificationList | null>(null);
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const requestId = useRef(0);
  const navigate = useNavigate();

  const refresh = useCallback(async (background = false) => {
    const activeRequestId = ++requestId.current;
    if (background) setIsRefreshing(true);
    else setIsLoading(true);

    try {
      const result = await listNotifications(filter === "unread", page, perPage);
      if (activeRequestId !== requestId.current) return;
      setNotificationList(result);
      setError("");
      setLastUpdated(new Date());
    } catch (reason) {
      if (activeRequestId === requestId.current) {
        setError(reason instanceof Error ? reason.message : "Unable to load notifications.");
      }
    } finally {
      if (activeRequestId === requestId.current) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [filter, page, perPage]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(true), 30000);
    return () => {
      window.clearInterval(timer);
      requestId.current += 1;
    };
  }, [refresh]);

  const open = async (item: NotificationItem) => {
    if (!item.read_at) {
      try {
        await markNotificationRead(item.id);
      } catch {
        // Keep navigation available if marking as read fails.
      }
    }
    navigate(notificationTargetPath(item));
  };

  const total = notificationList?.total ?? 0;
  const unreadCount = notificationList?.unread_count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const currentPage = Math.min(page, totalPages);
  const pageNumbers = getVisiblePageNumbers(currentPage, totalPages);
  const items = notificationList?.items ?? [];

  return (
    <>
      <PageMeta
        title="Notifications | Yatzar Operations"
        description="Activity and reminder notifications"
      />
      <PageBreadcrumb pageTitle="Notifications" />

      <div className="mb-6 flex flex-col gap-4 rounded-2xl border border-brand-100 bg-linear-to-br from-brand-25 via-white to-blue-light-25 p-5 shadow-theme-sm sm:flex-row sm:items-center sm:justify-between sm:p-6 dark:border-brand-500/20 dark:from-brand-950/40 dark:via-gray-dark dark:to-gray-dark">
        <div className="flex items-start gap-4">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
            <Bell className="size-6" />
          </span>
          <div>
            <h1 className="text-xl font-semibold text-gray-900 dark:text-white">
              Your notifications
            </h1>
            <p className="mt-1 max-w-xl text-sm text-gray-600 dark:text-gray-300">
              Stay up to date with task reminders and activity across your workspaces.
            </p>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
              <Clock3 className="size-3.5" />
              {lastUpdated
                ? `Updated ${lastUpdated.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
                : "Updates automatically every 30 seconds"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refresh(true)}
          disabled={isRefreshing}
          className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-lg border border-gray-200 bg-white px-4 text-sm font-medium text-gray-700 transition hover:border-brand-200 hover:bg-brand-50 disabled:cursor-wait disabled:opacity-60 sm:self-center dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-white/5"
        >
          <RefreshCw className={`size-4 ${isRefreshing ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-gray-dark">
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Unread notifications</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-gray-900 dark:text-white">
            {isLoading && !notificationList ? "—" : unreadCount}
          </p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Items waiting for you</p>
        </section>
        <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-gray-dark">
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400">
            {filter === "unread" ? "Unread in this view" : "Total notifications"}
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-gray-900 dark:text-white">
            {isLoading && !notificationList ? "—" : total}
          </p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {filter === "unread" ? "Switch to All to see your full activity" : "Across your workspaces"}
          </p>
        </section>
      </div>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
        <header className="flex flex-col gap-4 border-b border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:border-gray-800">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Activity feed</h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Select a notification to open the related activity.
            </p>
          </div>
          <div role="group" aria-label="Notification filter" className="flex w-fit rounded-lg bg-gray-100 p-1 dark:bg-white/5">
            {(["all", "unread"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => {
                  setFilter(value);
                  setPage(1);
                }}
                className={`rounded-md px-3 py-2 text-sm font-medium transition ${
                  filter === value
                    ? "bg-white text-brand-600 shadow-theme-xs dark:bg-gray-800 dark:text-brand-300"
                    : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white"
                }`}
              >
                {value === "all" ? "All" : "Unread"}
                {value === "unread" && unreadCount > 0 && (
                  <span className="ms-2 rounded-full bg-brand-100 px-2 py-0.5 text-xs text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                    {unreadCount}
                  </span>
                )}
              </button>
            ))}
          </div>
        </header>

        {error && (
          <div role="alert" className="m-5 flex flex-col gap-3 rounded-xl border border-error-200 bg-error-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-error-500/30 dark:bg-error-500/10">
            <p className="text-sm text-error-700 dark:text-error-300">{error}</p>
            <button type="button" onClick={() => void refresh()} className="text-sm font-medium text-error-700 underline underline-offset-2 dark:text-error-300">
              Try again
            </button>
          </div>
        )}

        <div className="divide-y divide-gray-100 dark:divide-gray-800">
          {isLoading ? (
            <div className="space-y-3 p-5">
              {[1, 2, 3].map((row) => (
                <div key={row} className="flex animate-pulse gap-4 rounded-xl border border-gray-100 p-4 dark:border-gray-800">
                  <span className="size-10 rounded-xl bg-gray-100 dark:bg-white/5" />
                  <div className="flex-1 space-y-2 py-1">
                    <span className="block h-3 w-1/3 rounded bg-gray-100 dark:bg-white/5" />
                    <span className="block h-3 w-2/3 rounded bg-gray-100 dark:bg-white/5" />
                  </div>
                </div>
              ))}
            </div>
          ) : items.map((item) => {
            const { label, icon: TypeIcon } = getNotificationType(item.source_type);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => void open(item)}
                className={`group flex w-full items-start gap-4 p-4 text-left transition hover:bg-gray-50 sm:px-6 dark:hover:bg-white/[0.03] ${
                  item.read_at ? "" : "bg-brand-25/70 dark:bg-brand-500/[0.06]"
                }`}
              >
                <span className={`relative flex size-11 shrink-0 items-center justify-center rounded-xl ${
                  item.read_at
                    ? "bg-gray-100 text-gray-500 dark:bg-white/5 dark:text-gray-400"
                    : "bg-brand-100 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"
                }`}>
                  <TypeIcon className="size-5" />
                  {!item.read_at && <span className="absolute -end-1 -top-1 size-3 rounded-full border-2 border-white bg-brand-500 dark:border-gray-dark" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold text-gray-900 group-hover:text-brand-600 dark:text-white dark:group-hover:text-brand-300">
                      {item.title}
                    </span>
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600 dark:bg-white/5 dark:text-gray-400">
                      {label}
                    </span>
                    {!item.read_at && (
                      <span className="text-[11px] font-semibold text-brand-600 dark:text-brand-300">New</span>
                    )}
                  </span>
                  <span className="mt-1 block text-sm leading-5 text-gray-600 dark:text-gray-300">
                    {item.message}
                  </span>
                  <span className="mt-2 flex items-center gap-1.5 text-xs text-gray-400 dark:text-gray-500">
                    <Clock3 className="size-3.5" />
                    <time dateTime={item.created_at}>{formatNotificationDate(item.created_at)}</time>
                  </span>
                </span>
                <ChevronRight className="mt-3 size-4 shrink-0 text-gray-300 transition group-hover:translate-x-0.5 group-hover:text-brand-500 dark:text-gray-600" />
              </button>
            );
          })}

          {!isLoading && !error && items.length === 0 && (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-500 dark:bg-brand-500/10 dark:text-brand-300">
                <CheckCircle2 className="size-7" />
              </span>
              <h3 className="mt-4 text-base font-semibold text-gray-900 dark:text-white">
                {filter === "unread" ? "You’re all caught up" : "No notifications yet"}
              </h3>
              <p className="mt-1 max-w-sm text-sm text-gray-500 dark:text-gray-400">
                {filter === "unread"
                  ? "There are no unread notifications. New activity will appear here."
                  : "Task and activity reminders will show up here when they arrive."}
              </p>
            </div>
          )}
        </div>

        {total > 0 && (
          <footer className="flex flex-col gap-3 border-t border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:border-gray-800">
            <span className="text-sm text-gray-500 dark:text-gray-400">
              Showing <b className="text-gray-800 dark:text-white/90">{(currentPage - 1) * perPage + 1}–{Math.min(currentPage * perPage, total)}</b> of{" "}
              <b className="text-gray-800 dark:text-white/90">{total}</b>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                Show
                <select
                  value={perPage}
                  onChange={(event) => {
                    setPerPage(Number(event.target.value));
                    setPage(1);
                  }}
                  className="h-9 rounded-lg border border-gray-200 bg-transparent px-2 text-gray-700 dark:border-gray-800 dark:text-gray-300"
                >
                  {[10, 20, 50].map((size) => <option key={size} value={size}>{size}</option>)}
                </select>
              </label>
              <button
                type="button"
                aria-label="Previous page"
                disabled={currentPage === 1}
                onClick={() => setPage(currentPage - 1)}
                className="flex size-9 items-center justify-center rounded-lg border border-gray-200 text-gray-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-800 dark:text-gray-300"
              >
                <ChevronLeft className="size-4" />
              </button>
              {pageNumbers.map((pageNumber) => (
                <button
                  key={pageNumber}
                  type="button"
                  onClick={() => setPage(pageNumber)}
                  aria-current={currentPage === pageNumber ? "page" : undefined}
                  className={`size-9 rounded-lg border text-sm ${
                    currentPage === pageNumber
                      ? "border-brand-500 bg-brand-500 text-white"
                      : "border-gray-200 text-gray-600 dark:border-gray-800 dark:text-gray-300"
                  }`}
                >
                  {pageNumber}
                </button>
              ))}
              <button
                type="button"
                aria-label="Next page"
                disabled={currentPage === totalPages}
                onClick={() => setPage(currentPage + 1)}
                className="flex size-9 items-center justify-center rounded-lg border border-gray-200 text-gray-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-800 dark:text-gray-300"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
          </footer>
        )}
      </section>
    </>
  );
}
