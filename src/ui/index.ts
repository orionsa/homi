// The shared UI library (spec 001). Screens import UI only from "@/ui".
export {
  APP_ICONS,
  APPLE_TOUCH_ICON,
  iconUrl,
  MANIFEST_ICONS,
  pngSize,
  type AppIcon,
} from "./app-icons";
export { AmountInput, type AmountInputProps } from "./components/AmountInput";
export {
  Avatar,
  AvatarStack,
  type AvatarProps,
  type AvatarSize,
  type AvatarStackProps,
} from "./components/Avatar";
export { BottomSheet, type BottomSheetProps } from "./components/BottomSheet";
export { Button, type ButtonProps, type ButtonSize, type ButtonVariant } from "./components/Button";
export {
  CalendarMonth,
  type CalendarMonthDay,
  type CalendarMonthProps,
  type CalendarMonthWeek,
} from "./components/CalendarMonth";
export {
  CalendarWeek,
  type CalendarWeekDay,
  type CalendarWeekProps,
} from "./components/CalendarWeek";
export { type CalendarBar, type CalendarEntry } from "./components/calendar-entry";
export { Card, type CardPadding, type CardProps } from "./components/Card";
export {
  ChartTable,
  type ChartTableCell,
  type ChartTableProps,
  type ChartTableRow,
} from "./components/ChartTable";
export { chartColor, sharesOf, type ChartColor } from "./components/chart-parts";
export { CenteredCard, type CenteredCardProps } from "./components/CenteredCard";
export {
  ChecklistCard,
  type ChecklistCardProps,
  type ChecklistStep,
} from "./components/ChecklistCard";
export {
  CategoryPicker,
  type CategoryChoice,
  type CategoryPickerProps,
} from "./components/CategoryPicker";
export { Checkbox, type CheckboxProps, type CheckboxSize } from "./components/Checkbox";
export { ColorPicker, type ColorPickerProps } from "./components/ColorPicker";
export { Chip, type ChipProps, type ChipTone } from "./components/Chip";
export { Combobox, type ComboboxChoice, type ComboboxProps } from "./components/Combobox";
export {
  ComparisonBars,
  type ComparisonBarsProps,
  type ComparisonRow,
} from "./components/ComparisonBars";
export { CoverPhoto } from "./components/CoverPhoto";
export { Dialog, type DialogProps, type DialogTone } from "./components/Dialog";
export { EmojiPicker, type EmojiPickerProps } from "./components/EmojiPicker";
export { EmptyState, type EmptyStateProps } from "./components/EmptyState";
export { HomiLogo } from "./components/HomiLogo";
export {
  IconButton,
  type IconButtonProps,
  type IconButtonSize,
  type IconButtonVariant,
} from "./components/IconButton";
export { Input, type InputProps } from "./components/Input";
export { Loader, type LoaderProps } from "./components/Loader";
export { MemberRow, type MemberRowProps } from "./components/MemberRow";
export { MoneyRow, type MoneyRowProps, type MoneyRowStatus } from "./components/MoneyRow";
export { MonthSwitcher, type MonthSwitcherProps } from "./components/MonthSwitcher";
export { NavDrawer, type NavDrawerProps } from "./components/NavDrawer";
export { NavList, type NavListItem, type NavListProps } from "./components/NavList";
export { NotificationRow, type NotificationRowProps } from "./components/NotificationRow";
export {
  bellCount,
  NotificationBell,
  type NotificationBellProps,
} from "./components/NotificationBell";
export { Columns, FormWidth, PageBody, type ColumnsProps } from "./components/PageBody";
export { LookPicker, type LookPickerProps } from "./components/LookPicker";
export { PalettePicker, type PalettePickerProps } from "./components/PalettePicker";
export { PeriodSwitcher, type PeriodSwitcherProps } from "./components/PeriodSwitcher";
export { PhotoGrid, type GridPhoto, type PhotoGridProps } from "./components/PhotoGrid";
export { PieChart, type PieChartProps, type PieSlice } from "./components/PieChart";
export { PhotoPicker, type PhotoPickerProps } from "./components/PhotoPicker";
export {
  ProgressBar,
  type ProgressBarLabels,
  type ProgressBarProps,
  type ProgressBarTone,
} from "./components/ProgressBar";
export {
  QuickAddButton,
  type QuickAddButtonProps,
  type QuickAddKind,
} from "./components/QuickAddButton";
export { ListSection, SectionTitle, type ListSectionProps } from "./components/ListSection";
export { TotalRow } from "./components/TotalRow";
export { RowEmoji } from "./components/RowEmoji";
export { RowList, type RowListProps } from "./components/RowList";
export { HeroPanel } from "./components/HeroPanel";
export { SummaryCard, type SummaryCardProps, type SummaryPerson } from "./components/SummaryCard";
export {
  shareBars,
  SummaryBars,
  type SummaryBarsProps,
  type SummaryColumn,
  type TimelineSlot,
} from "./components/SummaryBars";
export { SectionTabs, type SectionTab, type SectionTabsProps } from "./components/SectionTabs";
export {
  SegmentedControl,
  type SegmentedControlProps,
  type SegmentedOption,
} from "./components/SegmentedControl";
export { QrCode, type QrCodeProps } from "./components/QrCode";
export { Select, type SelectOption, type SelectProps } from "./components/Select";
export {
  ShoppingItemRow,
  type ShoppingItemPerson,
  type ShoppingItemRowProps,
} from "./components/ShoppingItemRow";
export { ShareBar, type ShareBarPart, type ShareBarProps } from "./components/ShareBar";
export { SideNav, type SideNavProps } from "./components/SideNav";
export { Steps, type StepsProps } from "./components/Steps";
export { SummaryTiles, type SummaryTilesProps } from "./components/SummaryTiles";
export { EventRow, type EventRowProps } from "./components/EventRow";
export { FileRow, type FileRowProps } from "./components/FileRow";
export {
  DocumentRow,
  type DocumentRowOwner,
  type DocumentRowProps,
} from "./components/DocumentRow";
export { TaskRow, type TaskRowMark, type TaskRowProps } from "./components/TaskRow";
export { SuggestingTextArea, type SuggestingTextAreaProps } from "./components/SuggestingTextArea";
export { TextArea, type TextAreaProps } from "./components/TextArea";
export {
  TrendChart,
  type TrendChartProps,
  type TrendMonth,
  type TrendSeriesMonth,
  type TrendTotals,
  type TrendValue,
} from "./components/TrendChart";
export {
  Toaster,
  toast,
  updateToast,
  type ToastAction,
  type ToastChanges,
  type ToasterProps,
  type ToastOptions,
  type ToastTone,
} from "./components/Toast";
export {
  Text,
  type TextElement,
  type TextProps,
  type TextTone,
  type TextVariant,
  type TextWeight,
} from "./components/Text";
export { NavMenuProvider, TopBar, type TopBarProps } from "./components/TopBar";
export { TextLink, type TextLinkProps } from "./components/TextLink";
export { UserText, type UserTextProps } from "./components/UserText";
export { DesignProvider, useDesign } from "./DesignProvider";
export { DirectionProvider } from "./direction";
export { fontVariables } from "./fonts";
export { hatchBackground } from "./hatch";
export {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Bell,
  CheckCheck,
  CalendarClock,
  CalendarDays,
  Car,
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
  navIcons,
  Pencil,
  Plus,
  RefreshCw,
  Settings,
  Share2,
  Spinner,
  Trash2,
  Unlink,
  Users,
  Wallet,
  X,
  type Icon,
  type NavIcon,
} from "./icons";
export {
  categoryColorBackground,
  categoryColors,
  isCategoryColor,
  type CategoryColor,
} from "./category-colors";
export { defaultLook, isLook, looks, parseLook, type Design, type LookId } from "./looks";
export { firstWord, memberLabels, type LabelledMember } from "./member-labels";
export {
  isMemberColor,
  memberColorBackground,
  memberColors,
  type MemberColor,
} from "./member-colors";
export { defaultPalette, isPalette, palettes, parsePalette, type PaletteId } from "./palettes";
export {
  defaultTheme,
  htmlDesignAttributes,
  htmlThemeAttributes,
  isTheme,
  lookBackgrounds,
  parseTheme,
  themeBackgrounds,
  themeColors,
  themes,
  type Theme,
} from "./theme";
