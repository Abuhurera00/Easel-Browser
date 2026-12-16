import { useEffect, useRef } from 'react';
import {
  SPACE_COLORS,
  SPACE_ICONS,
  type SpaceColor,
  type SpaceIcon,
  type SpaceInfo,
} from '../../shared/board';
import { Icon } from './Icons';
import { SPACE_ICON_LABELS, SpaceBadge } from './SpaceGlyph';

export interface SpaceMenuAnchor {
  id: string;
  /** Screen box of the space's button; the menu opens below it. */
  left: number;
  bottom: number;
}

interface SpaceMenuProps {
  space: SpaceInfo;
  anchor: SpaceMenuAnchor;
  canDelete: boolean;
  onIcon(icon: SpaceIcon): void;
  onColor(color: SpaceColor): void;
  onRename(): void;
  onDelete(): void;
  onClose(): void;
}

const MENU_WIDTH = 248;

const COLOR_NAMES: Record<SpaceColor, string> = {
  cobalt: 'Blue',
  green: 'Green',
  amber: 'Amber',
  red: 'Red',
  teal: 'Teal',
  slate: 'Grey',
};

/** A space's menu: pick its colour and icon, rename it, delete it. Escape or a click outside closes it. */
export function SpaceMenu({ space, anchor, canDelete, ...props }: SpaceMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { onClose } = props;

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    const away = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);

  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - MENU_WIDTH - 8));

  return (
    <div
      ref={ref}
      className="popover space-menu"
      role="dialog"
      aria-label={`${space.name} options`}
      style={{ left, top: anchor.bottom + 8, width: MENU_WIDTH }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <div className="popover__label">Colour</div>
      <div className="space-menu__colors" role="radiogroup" aria-label="Space colour">
        {SPACE_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={space.color === color}
            aria-label={COLOR_NAMES[color]}
            title={COLOR_NAMES[color]}
            className={`space-menu__color space-badge--${color}`}
            onClick={() => props.onColor(color)}
          />
        ))}
      </div>
      <div className="popover__label">Icon</div>
      <div className="space-menu__icons" role="radiogroup" aria-label="Space icon">
        {SPACE_ICONS.map((icon) => (
          <button
            key={icon}
            type="button"
            role="radio"
            aria-checked={space.icon === icon}
            aria-label={SPACE_ICON_LABELS[icon]}
            title={SPACE_ICON_LABELS[icon]}
            className="space-menu__icon"
            onClick={() => props.onIcon(icon)}
          >
            <SpaceBadge icon={icon} color={space.color} size={26} />
          </button>
        ))}
      </div>
      <div className="popover__divider" />
      <button type="button" className="popover__item" onClick={props.onRename}>
        <Icon name="edit" size={15} />
        Rename
      </button>
      <button
        type="button"
        className="popover__item popover__item--danger"
        onClick={props.onDelete}
        disabled={!canDelete}
        title={canDelete ? undefined : 'The last space cannot be deleted'}
      >
        <Icon name="trash" size={15} />
        Delete space
      </button>
    </div>
  );
}
