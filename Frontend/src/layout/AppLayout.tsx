import { SidebarProvider, useSidebar } from "@/context/SidebarContext";
import { WorkspaceProvider } from "@/context/WorkspaceContext";
import { cn } from "@/utils";
import { Outlet } from "react-router";
import UtilityDock from "@/components/common/UtilityDock";
import AppHeader from "./AppHeader";
import AppSidebar from "./AppSidebar";
import Backdrop from "./Backdrop";

const LayoutContent: React.FC = () => {
  const { isExpanded, isMobileOpen } = useSidebar();

  return (
    <div className="min-h-screen xl:flex">
      <AppSidebar />
      <Backdrop />

      <div
        className={cn(
          "app-shell-content min-w-0 flex-1 transition-[margin] duration-300 ease-in-out",
          isExpanded || isMobileOpen
            ? "xl:ms-[250px]"
            : "xl:ms-22.5",
          isMobileOpen ? "ms-0" : "",
        )}
      >
        <AppHeader />
        <main className="app-shell-main mx-auto max-w-(--breakpoint-2xl) p-4 pb-18 md:p-6 md:pb-18">
          <Outlet />
        </main>
      </div>
      <UtilityDock />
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
