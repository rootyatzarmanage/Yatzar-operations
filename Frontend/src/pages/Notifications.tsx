import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { listNotifications, markNotificationRead, type NotificationItem } from "@/api/notifications";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";

export default function Notifications() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const refresh = () => void listNotifications(false, 1, 100).then((result) => setItems(result.items)).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load notifications."));
  useEffect(() => { refresh(); const timer = window.setInterval(refresh, 30000); return () => window.clearInterval(timer); }, []);
  const open = async (item: NotificationItem) => {
    try { if (!item.read_at) await markNotificationRead(item.id); } catch { /* keep navigation available */ }
    navigate(item.target_path);
  };
  return <><PageMeta title="Notifications | Yatzar Operations" description="Activity and reminder notifications"/><PageBreadcrumb pageTitle="Notifications"/><section className="rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark"><header className="border-b border-gray-200 p-5 dark:border-gray-800"><h2 className="text-lg font-semibold">Notifications</h2><p className="mt-1 text-sm text-gray-500">Tasks and activity reminders across your workspaces.</p></header>{error && <p role="alert" className="p-4 text-sm text-red-600">{error}</p>}<div className="divide-y divide-gray-100 dark:divide-gray-800">{items.map((item) => <button key={item.id} type="button" onClick={() => void open(item)} className={`block w-full p-4 text-left hover:bg-gray-50 dark:hover:bg-white/5 ${item.read_at ? "" : "bg-blue-50/50 dark:bg-blue-900/10"}`}><span className="flex items-center justify-between gap-3"><b className="text-sm">{item.title}</b><time className="text-xs text-gray-500">{new Date(item.created_at).toLocaleString()}</time></span><span className="mt-1 block text-sm text-gray-600 dark:text-gray-300">{item.message}</span></button>)}{!error && items.length === 0 && <p className="p-8 text-center text-sm text-gray-500">No notifications yet.</p>}</div></section></>;
}
