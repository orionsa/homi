import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Bell,
  CalendarClock,
  CalendarDays,
  Car,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleUser,
  Eye,
  EyeOff,
  ExternalLink,
  FileImage,
  FileText,
  House,
  ImagePlus,
  Link2,
  ListChecks,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  Settings,
  Share2,
  ShoppingCart,
  Trash2,
  Unlink,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";

import { cn } from "./lib/utils";

/**
 * Icons (Lucide). Screens pass these to components such as Button and
 * IconButton; they import them from "@/ui", like everything else.
 */
export type Icon = LucideIcon;
export {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Bell,
  CalendarClock,
  CalendarDays,
  Car,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleUser,
  Eye,
  EyeOff,
  ExternalLink,
  FileImage,
  FileText,
  House,
  ImagePlus,
  Link2,
  ListChecks,
  LogIn,
  LogOut,
  Menu,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  Settings,
  Share2,
  Trash2,
  Unlink,
  Users,
  Wallet,
  X,
};

/**
 * The navigation's icons by name (spec 006, contracts/navigation.md). The
 * frame's lists are built on the server, which can't hand icon components
 * to the browser, so they name an icon instead.
 */
export const navIcons = {
  today: House,
  tasks: ListChecks,
  money: Wallet,
  shopping: ShoppingCart,
  events: CalendarDays,
  documents: FileText,
  houseSettings: Settings,
  members: Users,
  profile: CircleUser,
} as const satisfies Record<string, Icon>;

export type NavIcon = keyof typeof navIcons;

/**
 * Icons that point a way along the line of reading. They are mirrored in
 * right-to-left, so "back" points right in Hebrew and left in English
 * (AC-3.2). Add new directional icons here.
 */
const directionalIcons = new Set<Icon>([
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  LogIn,
  LogOut,
]);

export function isDirectional(icon: Icon): boolean {
  return directionalIcons.has(icon);
}

/** Draws an icon, mirrored in right-to-left when it's directional. Decorative only. */
export function IconGlyph({ icon: IconComponent }: { icon: Icon }) {
  return (
    <IconComponent
      aria-hidden="true"
      focusable="false"
      className={cn(isDirectional(IconComponent) && "rtl:-scale-x-100")}
    />
  );
}

/** The spinning wheel shown while a button is busy. */
export function Spinner() {
  return <Loader2 aria-hidden="true" focusable="false" className="motion-safe:animate-spin" />;
}
