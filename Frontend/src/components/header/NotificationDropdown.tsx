import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Dropdown } from "../ui/dropdown/Dropdown";
import { listNotifications, markNotificationRead, NOTIFICATIONS_UPDATED_EVENT, notificationTargetPath, type NotificationItem } from "@/api/notifications";

export default function NotificationDropdown() {
  const [isOpen, setIsOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const navigate = useNavigate();
  useEffect(() => {
    const refresh = () => {
      void listNotifications(false, 1, 6)
        .then((result) => { setItems(result.items); setUnreadCount(result.unread_count); })
        .catch((error: unknown) => console.error("Unable to load notifications.", error));
    };
    refresh();
    const timer = window.setInterval(refresh, 20000);
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, refresh);
    };
  }, []);

  const toggleDropdown = () => {
    setIsOpen(!isOpen);
  };

  const closeDropdown = () => {
    setIsOpen(false);
  };

  const handleClick = () => {
    toggleDropdown();
  };
  const openNotification = (item: NotificationItem) => {
    setIsOpen(false);
    navigate(notificationTargetPath(item));
    if (!item.read_at) {
      void markNotificationRead(item.id).catch((error: unknown) => {
        console.error("Unable to mark notification as read.", error);
      });
    }
  };

  return (
    <div className="relative">
      <button
        className="dropdown-toggle relative flex h-11 w-11 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:border-gray-800 dark:bg-[#000000] dark:text-gray-400 dark:hover:text-white"
        onClick={handleClick}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
      >
        {unreadCount > 0 && (
          <span aria-hidden="true" className="absolute inset-e-0 top-0.5 z-10 flex h-5 min-w-5 items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-semibold leading-none text-white shadow-sm">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
        <svg
          className="fill-current"
          width="20"
          height="20"
          viewBox="0 0 20 20"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M10.75 2.29248C10.75 1.87827 10.4143 1.54248 10 1.54248C9.58583 1.54248 9.25004 1.87827 9.25004 2.29248V2.83613C6.08266 3.20733 3.62504 5.9004 3.62504 9.16748V14.4591H3.33337C2.91916 14.4591 2.58337 14.7949 2.58337 15.2091C2.58337 15.6234 2.91916 15.9591 3.33337 15.9591H4.37504H15.625H16.6667C17.0809 15.9591 17.4167 15.6234 17.4167 15.2091C17.4167 14.7949 17.0809 14.4591 16.6667 14.4591H16.375V9.16748C16.375 5.9004 13.9174 3.20733 10.75 2.83613V2.29248ZM14.875 14.4591V9.16748C14.875 6.47509 12.6924 4.29248 10 4.29248C7.30765 4.29248 5.12504 6.47509 5.12504 9.16748V14.4591H14.875ZM8.00004 17.7085C8.00004 18.1228 8.33583 18.4585 8.75004 18.4585H11.25C11.6643 18.4585 12 18.1228 12 17.7085C12 17.2943 11.6643 16.9585 11.25 16.9585H8.75004C8.33583 16.9585 8.00004 17.2943 8.00004 17.7085Z"
            fill="currentColor"
          />
        </svg>
      </button>

      <Dropdown
        isOpen={isOpen}
        onClose={closeDropdown}
        className="absolute -inset-s-13.5 mt-4.25 flex h-auto min-w-[280px] sm:w-87.5 flex-col rounded-2xl border border-gray-200 bg-white p-4 shadow-theme-lg xl:inset-s-auto xl:inset-e-0 dark:border-gray-800 dark:bg-[#000000]"
      >
        <div className="mb-3 flex items-center justify-between border-b border-gray-100 pb-3 dark:border-gray-700">
          <h5 className="text-base font-semibold text-gray-800 dark:text-gray-200">
            Notifications
          </h5>
          <button
            onClick={toggleDropdown}
            className="rounded-md p-1 text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-gray-400 dark:hover:bg-red-500/15 dark:hover:text-red-300"
            aria-label="Close"
          >
            <svg
              className="fill-current"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M6.21967 7.28131C5.92678 6.98841 5.92678 6.51354 6.21967 6.22065C6.51256 5.92775 6.98744 5.92775 7.28033 6.22065L11.999 10.9393L16.7176 6.22078C17.0105 5.92789 17.4854 5.92788 17.7782 6.22078C18.0711 6.51367 18.0711 6.98855 17.7782 7.28144L13.0597 12L17.7782 16.7186C18.0711 17.0115 18.0711 17.4863 17.7782 17.7792C17.4854 18.0721 17.0105 18.0721 16.7176 17.7792L11.999 13.0607L7.28033 17.7794C6.98744 18.0722 6.51256 18.0722 6.21967 17.7794C5.92678 17.4865 5.92678 17.0116 6.21967 16.7187L10.9384 12L6.21967 7.28131Z"
                fill="currentColor"
              />
            </svg>
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto">
          {items.map((item) => {
            const isRead = Boolean(item.read_at);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => void openNotification(item)}
                className="block w-full rounded-lg px-3 py-2 text-left transition-colors"
              >
                <span className={`block text-sm font-medium ${isRead ? "text-gray-500 dark:text-gray-400" : "text-gray-900 dark:text-white"}`}>
                  {item.title}
                </span>
                <span className={`mt-1 block text-xs ${isRead ? "text-gray-500 dark:text-gray-400" : "text-gray-900 dark:text-gray-200"}`}>
                  {item.message}
                </span>
              </button>
            );
          })}
          {items.length === 0 && <div className="py-6 text-center"><p className="text-sm font-medium text-gray-800 dark:text-gray-200">No notifications</p><p className="mt-1 text-xs text-gray-500">You’re all caught up.</p></div>}
        </div>
        <button type="button" onClick={() => { setIsOpen(false); navigate("/notifications"); }} className="mt-2 w-full border-t border-gray-100 pt-3 text-sm font-medium text-brand-600 dark:border-gray-700">View all</button>
      </Dropdown>
    </div>
  );
}
