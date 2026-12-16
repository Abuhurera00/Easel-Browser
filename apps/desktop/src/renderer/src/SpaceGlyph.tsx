import {
  BookOpen,
  Briefcase,
  Camera,
  ChartLine,
  Clapperboard,
  Code,
  Coffee,
  Dumbbell,
  FlaskConical,
  Gamepad2,
  Globe,
  GraduationCap,
  Headphones,
  Heart,
  House,
  Leaf,
  MapPin,
  Music,
  Palette,
  PenTool,
  ShoppingBag,
  SquareTerminal,
  Utensils,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { SpaceColor, SpaceIcon } from '../../shared/board';

const GLYPHS: Record<SpaceIcon, LucideIcon> = {
  home: House,
  briefcase: Briefcase,
  book: BookOpen,
  school: GraduationCap,
  palette: Palette,
  pen: PenTool,
  code: Code,
  terminal: SquareTerminal,
  music: Music,
  headphones: Headphones,
  camera: Camera,
  film: Clapperboard,
  gamepad: Gamepad2,
  dumbbell: Dumbbell,
  utensils: Utensils,
  coffee: Coffee,
  bag: ShoppingBag,
  wallet: Wallet,
  chart: ChartLine,
  globe: Globe,
  pin: MapPin,
  heart: Heart,
  leaf: Leaf,
  flask: FlaskConical,
};

/** Names read out for each icon (menus, tooltips). */
export const SPACE_ICON_LABELS: Record<SpaceIcon, string> = {
  home: 'Home',
  briefcase: 'Work',
  book: 'Reading',
  school: 'Study',
  palette: 'Design',
  pen: 'Writing',
  code: 'Code',
  terminal: 'Terminal',
  music: 'Music',
  headphones: 'Listening',
  camera: 'Photos',
  film: 'Video',
  gamepad: 'Games',
  dumbbell: 'Fitness',
  utensils: 'Food',
  coffee: 'Café',
  bag: 'Shopping',
  wallet: 'Money',
  chart: 'Finance',
  globe: 'Travel',
  pin: 'Places',
  heart: 'Personal',
  leaf: 'Nature',
  flask: 'Research',
};

/**
 * A space's mark: its line glyph, white, on a small rounded tile in the space's colour. One
 * look for every space, the way app icons share a shape.
 */
export function SpaceBadge({
  icon,
  color,
  size = 20,
}: {
  icon: SpaceIcon;
  color: SpaceColor;
  size?: number;
}) {
  const Glyph = GLYPHS[icon];
  return (
    <span
      className={`space-badge space-badge--${color}`}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <Glyph size={Math.round(size * 0.62)} strokeWidth={2} absoluteStrokeWidth />
    </span>
  );
}
