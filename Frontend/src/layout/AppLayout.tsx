import { SidebarProvider, useSidebar } from "@/context/SidebarContext";
import { WorkspaceProvider, useWorkspace } from "@/context/WorkspaceContext";
import { cn } from "@/utils";
import { Outlet, useLocation } from "react-router";
import AppHeader from "./AppHeader";
import AppSidebar from "./AppSidebar";
import Backdrop from "./Backdrop";

const LayoutContent: React.FC = () => {
  const { isExpanded, isHovered, isMobileOpen } = useSidebar();
  const { currentWorkspace } = useWorkspace();
  const location = useLocation();
  const workspaceRouteId = location.pathname.match(/^\/workspace\/([^/]+)(?:\/|$)/)?.[1];
  const isWorkspaceRoute = Boolean(
    workspaceRouteId && currentWorkspace?.id === workspaceRouteId,
  );

  return (
    <div className="min-h-screen xl:flex">
      <AppSidebar />
      <Backdrop />

      <div
        className={cn(
          "min-w-0 flex-1 transition-[margin] duration-300 ease-in-out",
          isWorkspaceRoute || isExpanded || isHovered
            ? "xl:ms-72.5"
            : "xl:ms-22.5",
          isMobileOpen ? "ms-0" : "",
        )}
      >
        <AppHeader />
        <main className="mx-auto max-w-(--breakpoint-2xl) p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

const AppLayout: React.FC = () => {
  return (
    <WorkspaceProvider>
      <SidebarProvider>
        <LayoutContent />
      </SidebarProvider>
    </WorkspaceProvider>
  );
};

export default AppLayout;
