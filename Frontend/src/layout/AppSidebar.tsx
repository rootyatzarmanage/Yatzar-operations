import { useSidebar } from "@/context/SidebarContext";
import { useWorkspace } from "@/context/WorkspaceContext";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router";
import {
  ChevronDownIcon,
  GridIcon,
  HorizontaLDots,
} from "../icons";
import {
  Bell, Calendar1, CalendarDays, ChevronLeft, Clock, Image, Landmark, Megaphone,
  MessageSquare, Receipt, Settings2, Trash2, User, Volume1, WalletCards,
} from "lucide-react";
import { menuIcons } from "./menuIcons";
import { cn } from "../utils";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { listNotifications, NOTIFICATIONS_UPDATED_EVENT } from "@/api/notifications";

type NavItem = {
  name: string;
  key?: string;
  icon: React.ReactNode;
  path?: string;
  new?: boolean;
  target?: string;
  subItems?: {
    name: string;
    key?: string;
    path: string;
    icon?: React.ReactNode;
    pro?: boolean;
    new?: boolean;
    target?: string;
  }[];
};

function permissionMenuForPath(path: string): string | null {
  const workspacePath = path.replace(/^\/workspace\/[^/]+/, "");
  const menuByPath: Record<string, string> = {
    "/teams": "Teams",
    "/others": "Teams",
    "/app-permission": "App Permission",
    "/workspace": "Workspace",
    "/team": "Workspace Team",
    "/activity-logs": "Activity Logs",
    "/contacts": "Contacts",
    "/tags": "Tags",
    "/leads": "Leads",
    "/customers": "Customers",
    "/task": "Tasks",
    "/meetings": "Meetings",
    "/calendar": "Meetings",
    "/calls": "Calls",
    "/campaigns": "Campaigns",
    "/inventory/products": "Products",
    "/inventory/templates": "Templates",
    "/email-marketing": "Email Marketing",
    "/email-marketing/images": "Email Marketing",
    "/event-webinar": "Event Webinar",
  };
  return menuByPath[workspacePath] ?? menuByPath[path] ?? null;
}

function canViewPath(user: Parameters<typeof hasPermission>[0], path: string) {
  const workspacePath = path.replace(/^\/workspace\/[^/]+/, "");
  if (workspacePath === "/analytics" || path === "/analytics") {
    return hasPermission(user, "Analytics", "view");
  }
  if (workspacePath === "/trash" || path === "/trash") {
    return ["Contacts", "Leads", "Customers"].some((menu) => hasPermission(user, menu, "delete"));
  }
  if (workspacePath === "/calendar" || path === "/calendar") {
    return ["Tasks", "Meetings", "Calls", "Event Webinar"].some((menu) =>
      hasPermission(user, menu),
    );
  }
  const menu = permissionMenuForPath(path);
  return menu ? hasPermission(user, menu) : true;
}

const { "App Permission": PermissionIcon, "Activity Logs": ActivityLogsIcon, "Email Marketing": EmailMarketingIcon, "Event Webinar": EventWebinarIcon, "Workspace Team": WorkspaceTeamIcon } = menuIcons;

const navItems: NavItem[] = [
  {
    icon: <menuIcons.Teams fontSize={24} />,
    name: "Teams",
    key: "ecommerceHome",
    path: "/teams",
  },
  {
    icon: <PermissionIcon fontSize={24} />,
    name: "App Permission",
    key: "appPermission",
    path: "/app-permission",
  },
  {
    icon: <menuIcons.Workspace fontSize={24} />,
    name: "Workspace",
    key: "workspace",
    path: "/workspace",
  },
  {
    icon: <Clock size={24} />,
    name: "Attendance",
    path: "/attendance",
  },
  {
    icon: <User fontSize={24} />,
    name: "Profile",
    path: "/profile",
  },
  {
    icon: <Settings2 size={24} />,
    name: "Control Panel",
    path: "/control-panel",
  },
  { icon: <Megaphone size={24} />, name: "Announcements", path: "/announcements" },
  { icon: <ActivityLogsIcon size={24} />, name: "Activity Logs", path: "/activity-logs" },
  {
    icon: <GridIcon fontSize={24} />,
    name: "Others",
    path: "/others",
  },
  { icon: <Bell size={24} />, name: "Notifications", path: "/notifications" },
  { icon: <CalendarDays size={24} />, name: "Calendar", path: "/calendar-overview" },
];

const paymentsNavItems: NavItem[] = [
  {
    icon: <WalletCards size={24} />,
    name: "Payrolls",
    path: "/payroll",
  },
  {
    icon: <Landmark size={24} />,
    name: "Payments",
    path: "/payments",
  },
  {
    icon: <Receipt size={24} />,
    name: "Expenses",
    path: "/expenses",
  },
];

const employeePaymentsNavItems: NavItem[] = [
  {
    icon: <WalletCards size={24} />,
    name: "My Payrolls",
    path: "/my-payrolls",
  },
  {
    icon: <Receipt size={24} />,
    name: "My Expenses",
    path: "/expenses",
  },
];

const workspaceNavItems: NavItem[] = [
  {
    icon: <GridIcon fontSize={24} />,
    name: "Overview",
    subItems: [
      { name: "Analytics", path: "/analytics", icon: <menuIcons.Analytics size={18} /> },
      { name: "Team", path: "/team", icon: <WorkspaceTeamIcon width={18} height={18} /> },
    ],
  },
  {
    icon: <MessageSquare size={24} />,
    name: "Engagement",
    subItems: [
      { name: "Contacts", path: "/contacts" },
      { name: "Leads", path: "/leads" },
      { name: "Customer", path: "/customers" },
      { name: "Trash", path: "/trash" },
    ],
  },
  {
    icon: <CalendarDays size={24} />,
    name: "Activities",
    subItems: [
      { name: "Task", path: "/task" },
      { name: "Meetings", path: "/meetings" },
      { name: "Calls", path: "/calls" },
    ],
  },
  {
    icon: <menuIcons.Inventory size={24} />,
    name: "Inventory",
    subItems: [
      { name: "Templates", path: "/inventory/templates", icon: <menuIcons.Templates size={18} /> },
      { name: "Products", path: "/inventory/products", icon: <menuIcons.Products size={18} /> },
    ],
  },
  {
    icon: <Volume1 size={24} />,
    name: "Marketing",
    subItems: [
      { name: "Campaigns", path: "/campaigns" },
      { name: "Email Marketing", path: "/email-marketing" },
      { name: "Image Upload", path: "/email-marketing/images" },
      { name: "Event Webinar", path: "/event-webinar" },
    ],
  },
  {
    icon: <Calendar1 size={24} />,
    name: "Calendar",
    path: "/calendar"
  },
  {
    icon: <menuIcons.Tags size={24} />,
    name: "Tags",
    path: "/tags",
  },
];

const submenuIcons: Record<string, React.ReactNode> = {
  Contacts: <menuIcons.Contacts size={18} />,
  Leads: <menuIcons.Leads size={18} />,
  Customer: <menuIcons.Customers size={18} />,
  Trash: <Trash2 size={18} />,
  Task: <menuIcons.Tasks size={18} />,
  Meetings: <menuIcons.Meetings size={18} />,
  Calls: <menuIcons.Calls size={18} />,
  Campaigns: <menuIcons.Campaigns size={18} />,
  "Email Marketing": <EmailMarketingIcon size={18} />,
  "Image Upload": <Image size={18} />,
  "Event Webinar": <EventWebinarIcon size={18} />,
};

const AppSidebar: React.FC = () => {
  const { isExpanded, isMobileOpen, setIsMobileOpen } =
    useSidebar();
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { currentWorkspace, leaveWorkspace } = useWorkspace();
  const { user } = useAuth();
  const workspaceRouteId = location.pathname.match(/^\/workspace\/([^/]+)(?:\/|$)/)?.[1];
  const activeWorkspace = workspaceRouteId && currentWorkspace?.id === workspaceRouteId
    ? currentWorkspace
    : null;
  useEffect(() => {
    if (location.pathname === "/workspace" && location.state?.leaveWorkspace) {
      leaveWorkspace();
    }
  }, [location, leaveWorkspace]);
  const sidebarContentVisible = Boolean(
    isExpanded || isMobileOpen,
  );
  const activeNavItems = useMemo(
    () => (activeWorkspace ? workspaceNavItems : navItems)
      .map((item) => item.subItems
        ? { ...item, subItems: item.subItems
          .map((subItem) => activeWorkspace
            ? { ...subItem, path: `/workspace/${activeWorkspace.id}${subItem.path}` }
            : subItem)
          .filter((subItem) => canViewPath(user, subItem.path)) }
        : activeWorkspace && item.path === "/notifications"
          ? item
        : activeWorkspace && item.path?.startsWith("/") && !item.path.startsWith("/workspace/")
          ? { ...item, path: `/workspace/${activeWorkspace.id}${item.path}` }
        : item)
      .filter((item) => {
        if (
          !activeWorkspace &&
          item.path === "/contacts" &&
          user?.role !== "Super Admin"
        ) {
          return false;
        }
        if (
          item.path === "/attendance" &&
          user?.role !== "Super Admin" &&
          user?.role !== "Employee"
        ) return false;
        if (
          item.path === "/payroll" &&
          user?.role !== "Super Admin"
        ) return false;
        if (!activeWorkspace && item.path === "/control-panel" && user?.role !== "Super Admin") return false;
        if (!activeWorkspace && item.path === "/announcements" && user?.role !== "Super Admin") return false;
        return item.subItems
          ? item.subItems.length > 0
          : !item.path || canViewPath(user, item.path);
      }),
    [activeWorkspace, user],
  );
  const [openSubmenus, setOpenSubmenus] = useState<string[]>([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [subMenuHeight, setSubMenuHeight] = useState<Record<string, number>>(
    {},
  );
  const subMenuRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    let active = true;
    const refreshUnreadCount = async () => {
      try {
        const result = await listNotifications(false, 1, 1);
        if (active) setUnreadNotificationCount(result.unread_count);
      } catch (error) {
        if (active) console.error("Unable to load unread notification count.", error);
      }
    };
    const refresh = () => { void refreshUnreadCount(); };
    refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, refresh);
    };
  }, [location.pathname]);

  // Auto-close sidebar on mobile after route change
  useEffect(() => {
    if (isMobileOpen) {
      setIsMobileOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // const isActive = (path: string) => location.pathname === path;
  const isActive = useCallback(
    (path: string) => location.pathname === path || location.pathname.startsWith(`${path}/`),
    [location.pathname],
  );
  const isActiveSubItem = useCallback(
    (path: string) => path.replace(/^\/workspace\/[^/]+/, "") === "/email-marketing"
      ? location.pathname === path
      : isActive(path),
    [isActive, location.pathname],
  );

  useEffect(() => {
    const matched = activeNavItems
      .map((nav, index) => ({
        nav,
        index,
      }))
      .find(({ nav }) =>
        nav.subItems?.some((subItem) => isActive(subItem.path)),
      );

    const matchedKey = matched ? `main-${matched.index}` : null;

    setOpenSubmenus(matchedKey ? [matchedKey] : []);
  }, [location, isActive, activeNavItems]);

  useEffect(() => {
    openSubmenus.forEach((key) => {
      if (subMenuRefs.current[key]) {
        setSubMenuHeight((prevHeights) => ({
          ...prevHeights,
          [key]: subMenuRefs.current[key]?.scrollHeight || 0,
        }));
      }
    });
  }, [openSubmenus, isExpanded, isMobileOpen, activeWorkspace]);

  const handleSubmenuToggle = (
    index: number,
    menuType: "main" | "others" | "payments",
  ) => {
    const key = `${menuType}-${index}`;

    setOpenSubmenus((current) =>
      current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key],
    );
  };

  const renderMenuItems = (
    items: NavItem[],
    menuType: "main" | "others" | "payments",
  ) => (
    <ul className="flex flex-col gap-1">
      {items.map((nav, index) => (
        <li key={nav.name}>
          {activeWorkspace && nav.name === "Calendar" && sidebarContentVisible && (
            <div className="sidebar-section-label">Others</div>
          )}
          {nav.subItems ? (activeWorkspace ? (
            sidebarContentVisible ? (
              <div className="sidebar-section-label">{nav.name}</div>
            ) : (
              null
            )
          ) : (
            <button
              onClick={() => handleSubmenuToggle(index, menuType)}
              className={`group menu-item ${
                openSubmenus.includes(`${menuType}-${index}`)
                  ? "menu-item-active"
                  : "menu-item-inactive"
              } cursor-pointer ${
                !sidebarContentVisible
                  ? "xl:justify-center"
                  : "xl:justify-start"
              }`}
            >
              <span
                className={`menu-item-icon-size ${
                  openSubmenus.includes(`${menuType}-${index}`)
                    ? "menu-item-icon-active"
                    : "menu-item-icon-inactive"
                }`}
              >
                {nav.icon}
              </span>

              {sidebarContentVisible && (
                <span className="menu-item-text">
                  {nav.key ? t(`sidebar.items.${nav.key}`) : nav.name}
                </span>
              )}
              {nav.new && sidebarContentVisible && (
                <span
                  className={`absolute inset-e-10 ms-auto ${
                    openSubmenus.includes(`${menuType}-${index}`)
                      ? "menu-dropdown-badge-active"
                      : "menu-dropdown-badge-inactive"
                  } menu-dropdown-badge`}
                >
                  {t("sidebar.badges.new")}
                </span>
              )}
              {sidebarContentVisible && (
                <ChevronDownIcon
                  className={`ms-auto h-5 w-5 transition-transform duration-200 ${
                    openSubmenus.includes(`${menuType}-${index}`)
                      ? "rotate-180 text-brand-500"
                      : ""
                  }`}
                />
              )}
            </button>
          )) : (
            nav.path && (
              <Link
                to={nav.path}
                target={nav.target}
                title={activeWorkspace && !sidebarContentVisible ? nav.name : undefined}
                aria-label={activeWorkspace && !sidebarContentVisible ? nav.name : undefined}
                onClick={() => {
                  if (nav.path === "/teams") {
                    window.dispatchEvent(
                      new CustomEvent("teams:navigate-list"),
                    );
                  }
                  if (nav.path === "/app-permission") {
                    window.dispatchEvent(
                      new CustomEvent("app-permission:navigate-list"),
                    );
                  }
                }}
                className={activeWorkspace
                  ? `menu-dropdown-item workspace-direct-link ${
                      isActive(nav.path) ? "menu-dropdown-item-active" : "menu-dropdown-item-inactive"
                    } ${!sidebarContentVisible ? "sidebar-collapsed-link" : ""}`
                  : `group menu-item ${
                      isActive(nav.path) ? "menu-item-active" : "menu-item-inactive"
                    }`}
              >
                <span
                  className={activeWorkspace
                    ? "inline-flex shrink-0 items-center text-[#667085]"
                    : `menu-item-icon-size ${
                        isActive(nav.path)
                          ? "menu-item-icon-active"
                          : "menu-item-icon-inactive"
                      } ${nav.path === "/notifications" ? "relative" : ""}`}
                >
                  {nav.icon}
                  {nav.path === "/notifications" && unreadNotificationCount > 0 && (
                    <span
                      role="status"
                      aria-label={`${unreadNotificationCount} unread notifications`}
                      className="absolute -end-3 -top-2 flex min-w-4 items-center justify-center rounded-full bg-error-700 px-1 text-[10px] leading-4 text-white"
                    >
                      {unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}
                    </span>
                  )}
                </span>
                {sidebarContentVisible && (
                  <span className={activeWorkspace ? "" : "menu-item-text"}>
                    {nav.key ? t(`sidebar.items.${nav.key}`) : nav.name}
                  </span>
                )}
              </Link>
            )
          )}
          {nav.subItems && (sidebarContentVisible || activeWorkspace) && (
            <div
              ref={(el) => {
                subMenuRefs.current[`${menuType}-${index}`] = el;
              }}
              className={
                activeWorkspace ? "" : "overflow-hidden transition-all duration-300"
              }
              style={{
                height: activeWorkspace
                  ? "auto"
                  : openSubmenus.includes(`${menuType}-${index}`)
                    ? `${subMenuHeight[`${menuType}-${index}`]}px`
                    : "0px",
              }}
            >
              <ul className="mt-1 space-y-1">
                {nav.subItems.map((subItem) => (
                  <li key={subItem.name}>
                    <Link
                      to={subItem.path}
                      target={subItem.target}
                      title={!sidebarContentVisible ? subItem.name : undefined}
                      aria-label={!sidebarContentVisible ? subItem.name : undefined}
                      className={`menu-dropdown-item ${
                        isActiveSubItem(subItem.path)
                          ? "menu-dropdown-item-active"
                          : "menu-dropdown-item-inactive"
                      } ${!sidebarContentVisible ? "sidebar-collapsed-link" : ""}`}
                    >
                      <span className="inline-flex shrink-0 items-center text-[#667085]">
                        {subItem.icon ?? submenuIcons[subItem.name] ?? <GridIcon className="size-[18px]" />}
                      </span>
                      {sidebarContentVisible && (subItem.key
                        ? t(`sidebar.items.${subItem.key}`)
                        : subItem.name)}
                      <span className="sidebar-link-meta ms-auto flex items-center gap-1">
                        {subItem.new && (
                          <span
                            className={`ms-auto ${
                              isActiveSubItem(subItem.path)
                                ? "menu-dropdown-badge-active"
                                : "menu-dropdown-badge-inactive"
                            } menu-dropdown-badge`}
                          >
                            {t("sidebar.badges.new")}
                          </span>
                        )}
                        {subItem.pro && (
                          <span
                            className={`ms-auto ${
                              isActiveSubItem(subItem.path)
                                ? "menu-dropdown-badge-pro-active"
                                : "menu-dropdown-badge-pro-inactive"
                            } menu-dropdown-badge-pro`}
                          >
                            {t("sidebar.badges.pro")}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <aside
      className={cn(
        "app-sidebar fixed inset-s-0 top-0 z-40 flex h-screen flex-col border-e border-gray-200 bg-white px-4 text-gray-900 transition-all duration-300 ease-in-out xl:translate-x-0 xl:rtl:translate-x-0 dark:border-gray-800 dark:bg-gray-900",
        isExpanded || isMobileOpen ? "w-[250px]" : "w-22.5",
        isMobileOpen
          ? "translate-x-0"
          : "-translate-x-full rtl:translate-x-full",
      )}
    >
      <div
        className={cn(
          "flex items-center py-4",
          !sidebarContentVisible
            ? "justify-between xl:justify-center"
            : "justify-between xl:justify-start",
        )}
      >
        <Link
          to="/"
          onClick={() => isMobileOpen && setIsMobileOpen(false)}
          className="flex items-center gap-2.5"
        >
          <img
            src="/images/logo/yatzar-logo.png"
            alt="Yatzar Operations"
            width={32}
            height={32}
            className="h-8 w-8 shrink-0 object-contain"
          />
          {sidebarContentVisible ? (
            <span className="text-sm leading-5 font-semibold tracking-wide text-gray-900 dark:text-white">
              YATZAR OPERATIONS
            </span>
          ) : null}
        </Link>

        {isMobileOpen && (
          <button
            onClick={() => setIsMobileOpen(false)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 xl:hidden dark:text-gray-400 dark:hover:bg-red-500/15 dark:hover:text-red-300"
            aria-label="Close Sidebar"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M6 18L18 6M6 6l12 12"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}
      </div>

      <div className="sidebar-scroll no-scrollbar min-h-0 flex flex-1 flex-col overflow-y-auto pb-16 duration-300 ease-linear">
        <nav className="mb-6">
          <div className="flex flex-col gap-4">
            <div>
              <h2
                className={`sidebar-menu-heading mb-4 flex ${
                  !sidebarContentVisible
                    ? "xl:justify-center"
                    : "justify-start"
                } ${activeWorkspace && sidebarContentVisible ? "hidden" : ""}`}
              >
                {sidebarContentVisible ? (
                  "Main Menu"
                ) : (
                  <HorizontaLDots className="size-6" />
                )}
              </h2>
              {activeWorkspace && (
                <div className="mb-4 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => navigate("/workspace", { state: { leaveWorkspace: true } })}
                    title="Back to Workspace"
                    className={cn(
                      "sidebar-back-link flex items-center gap-2 rounded-lg px-3 py-2 text-[#00a6f4] hover:bg-[#e0f5ff] dark:text-[#00a6f4] dark:hover:bg-[#00a6f4]/10",
                      !sidebarContentVisible && "xl:justify-center",
                    )}
                  >
                    <ChevronLeft size={20} />
                    {sidebarContentVisible && "Back to Workspace"}
                  </button>
                  {sidebarContentVisible && (
                    <div className="flex items-center gap-2 rounded-lg bg-[#e0f5ff] px-3 py-2 text-sm font-semibold tracking-wide text-[#00a6f4] uppercase dark:bg-[#00a6f4]/10 dark:text-[#00a6f4]">
                      <menuIcons.Workspace className="size-5 shrink-0" />
                      <span className="truncate">{activeWorkspace.name}</span>
                    </div>
                  )}
                </div>
              )}
              {renderMenuItems(activeNavItems, "main")}
              {!activeWorkspace && user && (
                <div className="mt-4">
                  <h2
                    className={`sidebar-menu-heading mb-4 flex ${
                      !sidebarContentVisible
                        ? "xl:justify-center"
                        : "justify-start"
                    }`}
                  >
                    {sidebarContentVisible ? "PAYMENTS" : <HorizontaLDots className="size-6" />}
                  </h2>
                  {renderMenuItems(
                    user.role === "Super Admin"
                      ? paymentsNavItems
                      : employeePaymentsNavItems,
                    "payments",
                  )}
                </div>
              )}
            </div>
          </div>
        </nav>
      </div>
    </aside>
  );
};

export default AppSidebar;
