import { RouterProvider } from "react-router/dom";
import { Route, createBrowserRouter, createRoutesFromElements, Outlet, useLocation, useNavigate, useParams, Navigate } from "react-router";
import { useEffect, useState, type ReactNode } from "react";
import { ScrollToTop } from "./components/common/ScrollToTop";
import AppLayout from "./layout/AppLayout";
import AppPermission from "./pages/AppPermission";
import Inventory from "./pages/Inventory";
import Contacts from "./pages/Contacts";
import Customers from "./pages/Customers";
import Leads from "./pages/Leads";
import NotFound from "./pages/OtherPage/NotFound";
import Others from "./pages/Others";
import Tags from "./pages/Tags";
import Teams from "./pages/Teams";
import Workspace from "./pages/Workspace";
import WorkspaceTeam from "./pages/WorkspaceTeam";
import Login from "./pages/Login";
import Profile from "./pages/Profile";
import EmployeeDocumentPreview from "./pages/EmployeeDocumentPreview";
import Task from "./pages/Task";
import Meetings from "./pages/Meetings";
import Calls from "./pages/Calls";
import Calendar from "./pages/Calendar";
import EmailMarketing from "./pages/EmailMarketing";
import EmailImages from "./pages/EmailImages";
import Campaign from "./pages/Campaigns";
import EventWebinar from "./pages/EventWebinar";
import ControlPanel from "./pages/ControlPanel";
import Notifications from "./pages/Notifications";
import GlobalCalendar from "./pages/GlobalCalendar";
import Announcements from "./pages/Announcements";
import ActivityLogs from "./pages/ActivityLogs";
import Analytics from "./pages/Analytics";
import Trash from "./pages/Trash";
import Attendance from "./pages/Attendance";
import Payroll from "./pages/Payroll";
import MyPayrolls from "./pages/MyPayrolls";
import Expenses from "./pages/Expenses";
import EmployeeAttendanceView from "./components/attendance/EmployeeAttendanceView";
import { hasPermission, useAuth } from "./context/AuthContext";
import { useWorkspace } from "./context/WorkspaceContext";
import { getWorkspace } from "@/api/workspaces";

function ProtectedApp() {
  const { user, isLoading } = useAuth();
  const { pathname, search, hash } = useLocation();
  if (isLoading) return null;
  if (!user) return <Navigate to="/login" replace state={{ from: pathname + search + hash }} />;
  return <AppLayout />;
}

function PermissionRoute({ menu, children, role }: { menu: string | string[]; children: ReactNode; role?: string }) {
  const { user } = useAuth();
  const allowed = Array.isArray(menu)
    ? menu.some((permissionMenu) => hasPermission(user, permissionMenu))
    : hasPermission(user, menu);
  return allowed && (!role || user?.role === role) ? children : <Navigate to="/" replace />;
}

function ContactsScopeRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { currentWorkspace } = useWorkspace();
  const isSuperAdmin = user?.role === "Super Admin";

  if (!isSuperAdmin && !currentWorkspace) {
    return (
      <Navigate
        to={hasPermission(user, "Workspace") ? "/workspace" : "/"}
        replace
      />
    );
  }

  return hasPermission(user, "Contacts") ? (
    children
  ) : (
    <Navigate to="/" replace />
  );
}

function WorkspaceScopeRoute() {
  const { workspaceId } = useParams();
  const { currentWorkspace, enterWorkspace } = useWorkspace();
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    if (!workspaceId) {
      navigate("/workspace", { replace: true });
      return;
    }
    setReady(false);
    void getWorkspace(workspaceId)
      .then((workspace) => {
        if (!active) return;
        enterWorkspace({ id: workspace.id, name: workspace.name });
        setReady(true);
      })
      .catch(() => {
        if (active) navigate("/workspace", { replace: true });
      });
    return () => { active = false; };
  }, [workspaceId, enterWorkspace, navigate]);

  return ready && currentWorkspace?.id === workspaceId ? <Outlet /> : null;
}

function LegacyWorkspaceRedirect({ section }: { section: string }) {
  const { currentWorkspace } = useWorkspace();
  const { workspaceId } = useParams();
  const targetWorkspaceId = workspaceId ?? currentWorkspace?.id;
  const { search, hash } = useLocation();
  return <Navigate to={targetWorkspaceId ? { pathname: `/workspace/${targetWorkspaceId}/${section}`, search, hash } : "/workspace"} replace />;
}

function WorkspaceLandingRoute() {
  const { user } = useAuth();
  const section = hasPermission(user, "Contacts") ? "contacts"
    : hasPermission(user, "Analytics") ? "analytics"
    : hasPermission(user, "Workspace Team") ? "team"
    : "contacts";
  return <LegacyWorkspaceRedirect section={section} />;
}

function TrashPermissionRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const canDeleteAnyStage = ["Contacts", "Leads", "Customers"].some((menu) =>
    hasPermission(user, menu, "delete"),
  );
  return canDeleteAnyStage ? children : <Navigate to="/" replace />;
}

function AnalyticsPermissionRoute() {
  const { user } = useAuth();
  return hasPermission(user, "Analytics", "view") ? <Analytics /> : <Navigate to="/" replace />;
}

function AttendanceRoute() {
  const { user } = useAuth();
  if (user?.role === "Super Admin") return <Attendance />;
  if (hasPermission(user, "Attendance")) return <EmployeeAttendanceView />;
  return <Navigate to="/" replace />;
}

function PayrollRoute({ screen }: { screen?: "payroll" | "payments" }) {
  const { user } = useAuth();
  return user?.role === "Super Admin" ? (
    <Payroll key={screen ?? "payroll"} screen={screen} />
  ) : (
    <Navigate to="/" replace />
  );
}

function MyPayrollsRoute() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === "Super Admin") return <Navigate to="/payroll" replace />;
  return <MyPayrolls />;
}

function ExpensesRoute() {
  const { user } = useAuth();
  return user?.role === "Super Admin" || user?.role === "Employee" ? (
    <Expenses />
  ) : (
    <Navigate to="/" replace />
  );
}

function MenuPermissionRoute({ menu, children, requireWorkspace = false }: { menu: string; children: ReactNode; requireWorkspace?: boolean }) {
  const { user } = useAuth();
  const { currentWorkspace } = useWorkspace();
  const isSuperAdmin = user?.role === "Super Admin";

  if (requireWorkspace && !currentWorkspace) {
    return <Navigate to="/workspace" replace />;
  }

  if (!isSuperAdmin && !currentWorkspace) {
    return (
      <Navigate
        to={hasPermission(user, "Workspace") ? "/workspace" : "/"}
        replace
      />
    );
  }

  return hasPermission(user, menu) ? children : <Navigate to="/" replace />;
}

function DefaultAppRoute() {
  const { user } = useAuth();
  const { currentWorkspace } = useWorkspace();
  const canOpenContactsGlobally = user?.role === "Super Admin";
  const workspacePath = (section: string) => currentWorkspace?.id
    ? `/workspace/${currentWorkspace.id}/${section}`
    : "/workspace";
  const firstAllowedPath = [
    ["Teams", "/teams"],
    ["Workspace", "/workspace"],
    ...(canOpenContactsGlobally || currentWorkspace
      ? [["Contacts", workspacePath("contacts")]]
      : []),
    ...(canOpenContactsGlobally || currentWorkspace
      ? [["Leads", workspacePath("leads")], ["Customers", workspacePath("customers")]]
      : []),
    ["Tasks", workspacePath("task")],
    ["Meetings", workspacePath("meetings")],
    ["Calls", workspacePath("calls")],
    ["Campaigns", workspacePath("campaigns")],
    ["Email Marketing", workspacePath("email-marketing")],
    ["Event Webinar", workspacePath("event-webinar")],
    ["App Permission", "/app-permission"],
  ].find(([menu]) => hasPermission(user, menu));

  return <Navigate to={firstAllowedPath?.[1] ?? "/profile"} replace />;
}

const router = createBrowserRouter(createRoutesFromElements(
  <Route element={<><ScrollToTop /><Outlet /></>}>
    {/* Dashboard Layout */}
    <Route path="/login" element={<Login />} />
    <Route element={<ProtectedApp />}>
      <Route index path="/" element={<DefaultAppRoute />} />
      <Route path="/teams" element={<PermissionRoute menu="Teams"><Teams /></PermissionRoute>} />
      <Route path="/others" element={<PermissionRoute menu="Teams"><Others /></PermissionRoute>} />
      <Route path="/control-panel" element={<PermissionRoute menu="Teams" role="Super Admin"><ControlPanel /></PermissionRoute>} />
      <Route path="/attendance" element={<AttendanceRoute />} />
      <Route path="/payroll" element={<PayrollRoute />} />
      <Route path="/payments" element={<PayrollRoute screen="payments" />} />
      <Route path="/my-payrolls" element={<MyPayrollsRoute />} />
      <Route path="/expenses" element={<ExpensesRoute />} />
      <Route path="/announcements" element={<PermissionRoute menu="Teams" role="Super Admin"><Announcements /></PermissionRoute>} />
      <Route path="/activity-logs" element={<PermissionRoute menu="Activity Logs"><ActivityLogs /></PermissionRoute>} />
      <Route path="/notifications" element={<Notifications />} />
      <Route path="/calendar-overview" element={<GlobalCalendar />} />

      {/* App Permission */}
      <Route path="/app-permission" element={<PermissionRoute menu="App Permission"><AppPermission /></PermissionRoute>} />

      {/* Workspace */}
      <Route path="/workspace" element={<PermissionRoute menu="Workspace"><Workspace /></PermissionRoute>} />

      {/* Contacts */}
      <Route path="/contacts" element={<LegacyWorkspaceRedirect section="contacts" />} />
      <Route path="/leads" element={<LegacyWorkspaceRedirect section="leads" />} />
      <Route path="/customers" element={<LegacyWorkspaceRedirect section="customers" />} />
      <Route path="/task" element={<LegacyWorkspaceRedirect section="task" />} />
      <Route path="/meetings" element={<LegacyWorkspaceRedirect section="meetings" />} />
      <Route path="/calls" element={<LegacyWorkspaceRedirect section="calls" />} />
      <Route path="/calendar" element={<LegacyWorkspaceRedirect section="calendar" />} />
      <Route path="/email-marketing" element={<LegacyWorkspaceRedirect section="email-marketing" />} />
      <Route path="/campaigns" element={<LegacyWorkspaceRedirect section="campaigns" />} />
      <Route path="/event-webinar" element={<LegacyWorkspaceRedirect section="event-webinar" />} />
      <Route path="/tags" element={<LegacyWorkspaceRedirect section="tags" />} />
      <Route path="/profile" element={<Profile />} />
      <Route path="/profile/documents/:employeeId/:documentType" element={<EmployeeDocumentPreview />} />

      {/* Workspace menu */}
      <Route path="/workspace/:workspaceId" element={<WorkspaceScopeRoute />}>
        <Route index element={<WorkspaceLandingRoute />} />
        <Route path="analytics" element={<AnalyticsPermissionRoute />} />
        <Route path="team" element={<MenuPermissionRoute menu="Workspace Team" requireWorkspace><WorkspaceTeam /></MenuPermissionRoute>} />
        <Route path="contacts" element={<ContactsScopeRoute><Contacts /></ContactsScopeRoute>} />
        <Route path="contacts/:recordId" element={<ContactsScopeRoute><Contacts /></ContactsScopeRoute>} />
        <Route path="contacts/:recordId/:recordAction" element={<ContactsScopeRoute><Contacts /></ContactsScopeRoute>} />
        <Route path="leads" element={<MenuPermissionRoute menu="Leads"><Leads /></MenuPermissionRoute>} />
        <Route path="leads/:recordId" element={<MenuPermissionRoute menu="Leads"><Leads /></MenuPermissionRoute>} />
        <Route path="leads/:recordId/:recordAction" element={<MenuPermissionRoute menu="Leads"><Leads /></MenuPermissionRoute>} />
        <Route path="customers" element={<MenuPermissionRoute menu="Customers"><Customers /></MenuPermissionRoute>} />
        <Route path="customers/:recordId" element={<MenuPermissionRoute menu="Customers"><Customers /></MenuPermissionRoute>} />
        <Route path="customers/:recordId/:recordAction" element={<MenuPermissionRoute menu="Customers"><Customers /></MenuPermissionRoute>} />
        <Route path="inventory/products" element={<MenuPermissionRoute menu="Products" requireWorkspace><Inventory key="products" section="products" /></MenuPermissionRoute>} />
        <Route path="inventory/templates" element={<MenuPermissionRoute menu="Templates" requireWorkspace><Inventory key="templates" section="templates" /></MenuPermissionRoute>} />
        <Route path="task" element={<PermissionRoute menu="Tasks"><Task /></PermissionRoute>} />
        <Route path="meetings" element={<PermissionRoute menu="Meetings"><Meetings /></PermissionRoute>} />
        <Route path="calls" element={<PermissionRoute menu="Calls"><Calls /></PermissionRoute>} />
        <Route path="calendar" element={<PermissionRoute menu={["Tasks", "Meetings", "Calls", "Event Webinar"]}><Calendar /></PermissionRoute>} />
        <Route path="email-marketing" element={<PermissionRoute menu="Email Marketing"><EmailMarketing /></PermissionRoute>} />
        <Route path="email-marketing/images" element={<PermissionRoute menu="Email Marketing"><EmailImages /></PermissionRoute>} />
        <Route path="campaigns" element={<PermissionRoute menu="Campaigns"><Campaign /></PermissionRoute>} />
        <Route path="event-webinar" element={<PermissionRoute menu="Event Webinar"><EventWebinar /></PermissionRoute>} />
        <Route path="tags" element={<MenuPermissionRoute menu="Tags" requireWorkspace><Tags /></MenuPermissionRoute>} />
        <Route path="trash" element={<TrashPermissionRoute><Trash /></TrashPermissionRoute>} />
      </Route>
    </Route>

    {/* Fallback Route */}
    <Route path="*" element={<NotFound />} />
  </Route>,
));

export default function App() {
  return <RouterProvider router={router} />;
}
