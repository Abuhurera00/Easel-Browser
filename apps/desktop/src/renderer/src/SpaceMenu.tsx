import { useEffect, useRef } from 'react';
import { SPACE_ICONS, type SpaceIcon, type SpaceInfo } from '../../shared/board';
import { Icon } from './Icons';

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
  onRename(): void;
  onDelete(): void;
  onClose(): void;
}

const MENU_WIDTH = 248;

/** A space's menu: pick its icon, rename it, delete it. Escape or a click outside closes it. */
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
      <div className="popover__label">Icon</div>
      <div className="space-menu__icons" role="radiogroup" aria-label="Space icon">
        {SPACE_ICONS.map((icon) => (
          <button
            key={icon}
            type="button"
            role="radio"
            aria-checked={space.icon === icon}
            aria-label={icon}
            className="space-menu__icon"
            onClick={() => props.onIcon(icon)}
          >
            {icon}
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
