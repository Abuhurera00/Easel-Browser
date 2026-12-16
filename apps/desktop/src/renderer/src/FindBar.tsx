import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { FindResult } from '../../shared/ipc';
import { Icon } from './Icons';

interface FindBarProps {
  result: FindResult | undefined;
  onSearch(text: string, options: { forward: boolean; findNext: boolean }): void;
  onClose(): void;
}

/** Find-in-page controls; replaces the address bar while open. */
export function FindBar({ result, onSearch, onClose }: FindBarProps) {
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (text) onSearch(text, { forward: !event.shiftKey, findNext: true });
    }
  }

  const count = text && result ? `${result.activeMatch}/${result.matches}` : '';

  return (
    <div className="find-bar" role="search">
      <input
        ref={inputRef}
        data-interactive
        className="tile__input find-bar__input"
        value={text}
        placeholder="Find in page"
        aria-label="Find in page"
        spellCheck={false}
        onChange={(event) => {
          setText(event.target.value);
          onSearch(event.target.value, { forward: true, findNext: false });
        }}
        onKeyDown={handleKeyDown}
      />
      <span className="find-bar__count" aria-live="polite">
        {count}
      </span>
      <button
        type="button"
        className="tile__nav"
        data-interactive
        disabled={!text}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onSearch(text, { forward: false, findNext: true })}
        aria-label="Previous match"
        title="Previous (Shift+Enter)"
      >
        <Icon name="chevronUp" />
      </button>
      <button
        type="button"
        className="tile__nav"
        data-interactive
        disabled={!text}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onSearch(text, { forward: true, findNext: true })}
        aria-label="Next match"
        title="Next (Enter)"
      >
        <Icon name="chevronDown" />
      </button>
      <button
        type="button"
        className="tile__nav"
        data-interactive
        onMouseDown={(event) => event.preventDefault()}
        onClick={onClose}
        aria-label="Close find"
        title="Close (Esc)"
      >
        <Icon name="close" />
      </button>
    </div>
  );
}
