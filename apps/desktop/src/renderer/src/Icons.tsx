import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Download,
  Ellipsis,
  Maximize2,
  Minimize2,
  Minus,
  Monitor,
  Moon,
  Plus,
  RotateCw,
  Scan,
  Search,
  Smartphone,
  Sun,
  SunMoon,
  X,
  type LucideIcon,
} from 'lucide-react';

/**
 * The shell's icons, from Lucide (ISC licence): one consistent outline family drawn in
 * currentColor, so icons follow the control's colour and theme. Call sites use these names, so
 * the set can change in one place.
 */
const ICONS = {
  back: ArrowLeft,
  forward: ArrowRight,
  reload: RotateCw,
  stop: X,
  expand: Maximize2,
  restore: Minimize2,
  plus: Plus,
  minus: Minus,
  fit: Scan,
  sun: Sun,
  moon: Moon,
  system: SunMoon,
  download: Download,
  close: X,
  chevronUp: ChevronUp,
  chevronDown: ChevronDown,
  alert: CircleAlert,
  moonSmall: Moon,
  desktop: Monitor,
  mobile: Smartphone,
  search: Search,
  more: Ellipsis,
  check: Check,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 16,
  strokeWidth = 1.5,
}: {
  name: IconName;
  size?: number;
  strokeWidth?: number;
}) {
  const Glyph = ICONS[name];
  return (
    <Glyph
      className="icon"
      width={size}
      height={size}
      strokeWidth={strokeWidth}
      absoluteStrokeWidth
      aria-hidden
      focusable={false}
    />
  );
}
