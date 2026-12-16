import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { MAX_SPACE_NAME, type SpaceInfo } from '../../shared/board';
import { Icon } from './Icons';

interface SpacesBarProps {
  spaces: readonly SpaceInfo[];
  activeId: string | null;
  renamingId: string | null;
  onSwitch(id: string): void;
  onCreate(): void;
  onMenu(id: string): void;
  onRename(id: string, name: string | null): void;
}

/**
 * The spaces switcher, floating at the top of the window: one icon per space; the active space
 * also shows its name. Plus "+" for a new one.
 */
export function SpacesBar(props: SpacesBarProps) {
  const { spaces, activeId, renamingId } = props;
  return (
    <div className="island spaces" role="tablist" aria-label="Spaces">
      {spaces.map((space, index) =>
        space.id === renamingId ? (
          <RenameField
            key={space.id}
            space={space}
            onDone={(name) => props.onRename(space.id, name)}
          />
        ) : (
          <button
            key={space.id}
            type="button"
            role="tab"
            aria-selected={space.id === activeId}
            className={space.id === activeId ? 'space space--active' : 'space'}
            data-space-id={space.id}
            title={`${index < 9 ? `${space.name} (Ctrl+${index + 1})` : space.name}\nDouble-click to rename, right-click for more`}
            onClick={() => props.onSwitch(space.id)}
            onDoubleClick={() => props.onRename(space.id, '')}
            onContextMenu={(event) => {
              event.preventDefault();
              props.onMenu(space.id);
            }}
          >
            <span className="space__icon" aria-hidden>
              {space.icon}
            </span>
            <span className={space.id === activeId ? 'space__name' : 'space__name sr-only'}>
              {space.name}
            </span>
          </button>
        ),
      )}
      <button
        type="button"
        className="space space--add"
        aria-label="New space"
        title="New space"
        onClick={props.onCreate}
      >
        <Icon name="plus" size={15} />
      </button>
    </div>
  );
}

function RenameField({ space, onDone }: { space: SpaceInfo; onDone(name: string | null): void }) {
  const [value, setValue] = useState(space.name);
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') finish(value);
    else if (event.key === 'Escape') finish(null);
  }

  return (
    <span className="space space--active space--editing">
      <span className="space__icon" aria-hidden>
        {space.icon}
      </span>
      <input
        ref={ref}
        className="space__input"
        value={value}
        maxLength={MAX_SPACE_NAME}
        aria-label="Space name"
        spellCheck={false}
        size={Math.max(4, value.length)}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => finish(value)}
      />
    </span>
  );
}
