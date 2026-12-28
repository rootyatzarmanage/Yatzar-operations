import {
  Activity, Boxes, CalendarClock, CalendarDays, ChartNoAxesColumn, ClipboardList, Clock,
  FileCode2, Mail, Megaphone, Package, Phone, Tag, UserRoundCheck, UserRoundPlus, UsersRound,
} from "lucide-react";
import { ShieldIcon, UsersIcon, WorkspaceIcon } from "@/icons";

export const menuIcons = {
  Teams: UsersIcon,
  Attendance: Clock,
  "App Permission": ShieldIcon,
  Workspace: WorkspaceIcon,
  "Activity Logs": Activity,
  Analytics: ChartNoAxesColumn,
  "Workspace Team": UsersIcon,
  Contacts: UsersRound,
  Leads: UserRoundPlus,
  Customers: UserRoundCheck,
  Tasks: ClipboardList,
  Meetings: CalendarClock,
  Calls: Phone,
  Inventory: Package,
  Templates: FileCode2,
  Products: Boxes,
  Campaigns: Megaphone,
  "Email Marketing": Mail,
  "Event Webinar": CalendarDays,
  Tags: Tag,
};
