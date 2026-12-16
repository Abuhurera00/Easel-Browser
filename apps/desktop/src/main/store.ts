import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_BOARD_ID,
  isSpaceColor,
  spaceIconOr,
  type SpaceColor,
  type SpaceIcon,
  type SpaceInfo,
  type StoredBoard,
  type StoredTile,
} from '../shared/board';
import type { HistoryEntry } from '../shared/ipc';
import { sanitizeHistory, type TileHistory } from '../shared/tab-history';

/** Schema versions, applied in order. Never edit a shipped migration; add a new one. */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE boards (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    camera_x    REAL NOT NULL DEFAULT 0,
    camera_y    REAL NOT NULL DEFAULT 0,
    camera_zoom REAL NOT NULL DEFAULT 1,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
  );
  CREATE TABLE tiles (
    id          TEXT PRIMARY KEY,
    board_id    TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    position    INTEGER NOT NULL,
    title       TEXT NOT NULL,
    url         TEXT,
    parent_id   TEXT,
    favicon_url TEXT,
    x           REAL NOT NULL,
    y           REAL NOT NULL,
    width       REAL NOT NULL,
    height      REAL NOT NULL,
    updated_at  INTEGER NOT NULL
  );
  CREATE INDEX tiles_by_board ON tiles(board_id, position);
  CREATE TABLE page_state (
    tile_id     TEXT PRIMARY KEY,
    scroll_x    REAL NOT NULL DEFAULT 0,
    scroll_y    REAL NOT NULL DEFAULT 0,
    updated_at  INTEGER NOT NULL
  );
  CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
  `
  CREATE TABLE history (
    url             TEXT PRIMARY KEY,
    title           TEXT NOT NULL DEFAULT '',
    visit_count     INTEGER NOT NULL DEFAULT 1,
    last_visited_at INTEGER NOT NULL
  );
  CREATE INDEX history_by_recency ON history(last_visited_at DESC);
  `,
  `
  ALTER TABLE page_state ADD COLUMN history TEXT;
  `,
  `
  ALTER TABLE boards ADD COLUMN color TEXT NOT NULL DEFAULT 'cobalt';
  ALTER TABLE boards ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
  `,
  `
  ALTER TABLE tiles ADD COLUMN view TEXT NOT NULL DEFAULT 'desktop';
  `,
  `
  ALTER TABLE boards ADD COLUMN icon TEXT NOT NULL DEFAULT '';
  `,
];

/** Escape LIKE wildcards in user input. */
function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

interface TileRow {
  id: string;
  title: string;
  url: string | null;
  parent_id: string | null;
  favicon_url: string | null;
  view: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ScrollPosition {
  x: number;
  y: number;
}

/**
 * Local database for boards, tiles and page state. Synchronous on purpose: writes are small,
 * and a sync API keeps ordering obvious. Everything runs in the main process.
 */
export class Store {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(
      'PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL;',
    );
    this.migrate();
  }

  close(): void {
    if (this.db.isOpen) this.db.close();
  }

  private migrate(): void {
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as {
      user_version: number;
    };
    for (let next = version; next < MIGRATIONS.length; next += 1) {
      this.transaction(() => {
        this.db.exec(MIGRATIONS[next] ?? '');
        this.db.exec(`PRAGMA user_version = ${next + 1}`);
      });
    }
  }

  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  loadBoard(id = DEFAULT_BOARD_ID): StoredBoard {
    const board = this.db
      .prepare('SELECT id, name, camera_x, camera_y, camera_zoom FROM boards WHERE id = ?')
      .get(id) as
      | { id: string; name: string; camera_x: number; camera_y: number; camera_zoom: number }
      | undefined;
    if (!board) return { id, name: 'Home', camera: { x: 0, y: 0, zoom: 1 }, tiles: [] };

    const rows = this.db
      .prepare(
        `SELECT id, title, url, parent_id, favicon_url, view, x, y, width, height
         FROM tiles WHERE board_id = ? ORDER BY position`,
      )
      .all(id) as unknown as TileRow[];
    return {
      id: board.id,
      name: board.name,
      camera: { x: board.camera_x, y: board.camera_y, zoom: board.camera_zoom },
      tiles: rows.map((row): StoredTile => ({
        id: row.id,
        title: row.title,
        url: row.url,
        parentId: row.parent_id,
        faviconUrl: row.favicon_url,
        view: row.view === 'mobile' ? 'mobile' : 'desktop',
        x: row.x,
        y: row.y,
        width: row.width,
        height: row.height,
      })),
    };
  }

  /**
   * Replace a board's contents with `board`. Returns the ids of tiles that no longer exist,
   * so the caller can clean up their files.
   */
  saveBoard(board: StoredBoard): string[] {
    const now = Date.now();
    return this.transaction(() => {
      // Only the default board is created by saving; other spaces must exist (createSpace), so a
      // late save can never bring back a space that was just deleted.
      const exists = this.db.prepare('SELECT 1 FROM boards WHERE id = ?').get(board.id);
      if (!exists && (board.id !== DEFAULT_BOARD_ID || this.hasSpaces())) return [];
      this.db
        .prepare(
          `INSERT INTO boards (id, name, camera_x, camera_y, camera_zoom, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET camera_x = excluded.camera_x,
             camera_y = excluded.camera_y, camera_zoom = excluded.camera_zoom,
             updated_at = excluded.updated_at`,
        )
        .run(board.id, board.name, board.camera.x, board.camera.y, board.camera.zoom, now, now);

      const existing = (
        this.db.prepare('SELECT id FROM tiles WHERE board_id = ?').all(board.id) as {
          id: string;
        }[]
      ).map((row) => row.id);
      const keep = new Set(board.tiles.map((tile) => tile.id));
      const removed = existing.filter((id) => !keep.has(id));

      const remove = this.db.prepare('DELETE FROM tiles WHERE id = ?');
      const removeState = this.db.prepare('DELETE FROM page_state WHERE tile_id = ?');
      for (const id of removed) {
        remove.run(id);
        removeState.run(id);
      }

      const upsert = this.db.prepare(
        `INSERT INTO tiles (id, board_id, position, title, url, parent_id, favicon_url, view,
                            x, y, width, height, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET board_id = excluded.board_id,
           position = excluded.position, title = excluded.title, url = excluded.url,
           parent_id = excluded.parent_id, favicon_url = excluded.favicon_url,
           view = excluded.view, x = excluded.x, y = excluded.y, width = excluded.width, height = excluded.height,
           updated_at = excluded.updated_at`,
      );
      board.tiles.forEach((tile, position) => {
        upsert.run(
          tile.id,
          board.id,
          position,
          tile.title,
          tile.url,
          tile.parentId,
          tile.faviconUrl,
          tile.view,
          tile.x,
          tile.y,
          tile.width,
          tile.height,
          now,
        );
      });
      return removed;
    });
  }

  getScroll(tileId: string): ScrollPosition | undefined {
    const row = this.db
      .prepare('SELECT scroll_x, scroll_y FROM page_state WHERE tile_id = ?')
      .get(tileId) as { scroll_x: number; scroll_y: number } | undefined;
    return row ? { x: row.scroll_x, y: row.scroll_y } : undefined;
  }

  setScroll(tileId: string, scroll: ScrollPosition): void {
    this.db
      .prepare(
        `INSERT INTO page_state (tile_id, scroll_x, scroll_y, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(tile_id) DO UPDATE SET scroll_x = excluded.scroll_x,
           scroll_y = excluded.scroll_y, updated_at = excluded.updated_at`,
      )
      .run(tileId, scroll.x, scroll.y, Date.now());
  }

  /** All spaces in order. There is always at least one (the default "Home"). */
  listSpaces(): SpaceInfo[] {
    if (!this.hasSpaces()) {
      const now = Date.now();
      this.db
        .prepare(`INSERT INTO boards (id, name, created_at, updated_at) VALUES (?, 'Home', ?, ?)`)
        .run(DEFAULT_BOARD_ID, now, now);
    }
    const rows = this.db
      .prepare('SELECT id, name, color, icon FROM boards ORDER BY position, created_at, id')
      .all() as { id: string; name: string; color: string; icon: string }[];
    return rows.map((row, position) => ({
      id: row.id,
      name: row.name,
      color: isSpaceColor(row.color) ? row.color : 'cobalt',
      icon: spaceIconOr(row.icon, position),
    }));
  }

  private hasSpaces(): boolean {
    return this.db.prepare('SELECT 1 FROM boards LIMIT 1').get() !== undefined;
  }

  createSpace(name: string, color: SpaceColor, icon: SpaceIcon): SpaceInfo {
    const id = randomUUID();
    const now = Date.now();
    const { next } = this.db
      .prepare('SELECT COALESCE(MAX(position), 0) + 1 AS next FROM boards')
      .get() as { next: number };
    this.db
      .prepare(
        `INSERT INTO boards (id, name, color, icon, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, name, color, icon, next, now, now);
    return { id, name, color, icon };
  }

  renameSpace(id: string, name: string): void {
    this.db
      .prepare('UPDATE boards SET name = ?, updated_at = ? WHERE id = ?')
      .run(name, Date.now(), id);
  }

  setSpaceIcon(id: string, icon: SpaceIcon): void {
    this.db
      .prepare('UPDATE boards SET icon = ?, updated_at = ? WHERE id = ?')
      .run(icon, Date.now(), id);
  }

  recolorSpace(id: string, color: SpaceColor): void {
    this.db
      .prepare('UPDATE boards SET color = ?, updated_at = ? WHERE id = ?')
      .run(color, Date.now(), id);
  }

  /** Delete a space with its tiles. Returns the removed tile ids (for file cleanup). */
  deleteSpace(id: string): string[] {
    return this.transaction(() => {
      const ids = (
        this.db.prepare('SELECT id FROM tiles WHERE board_id = ?').all(id) as { id: string }[]
      ).map((row) => row.id);
      const removeState = this.db.prepare('DELETE FROM page_state WHERE tile_id = ?');
      for (const tileId of ids) removeState.run(tileId);
      this.db.prepare('DELETE FROM tiles WHERE board_id = ?').run(id);
      this.db.prepare('DELETE FROM boards WHERE id = ?').run(id);
      return ids;
    });
  }

  tileCount(boardId: string): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS n FROM tiles WHERE board_id = ?')
      .get(boardId) as { n: number };
    return row.n;
  }

  /** Ids of tiles on every space (snapshot files of any other id are orphans). */
  allTileIds(): Set<string> {
    const rows = this.db.prepare('SELECT id FROM tiles').all() as { id: string }[];
    return new Set(rows.map((row) => row.id));
  }

  /** A tile's back/forward list, if one was saved. */
  getTileHistory(tileId: string): TileHistory | undefined {
    const row = this.db.prepare('SELECT history FROM page_state WHERE tile_id = ?').get(tileId) as
      { history: string | null } | undefined;
    if (!row?.history) return undefined;
    try {
      return sanitizeHistory(JSON.parse(row.history));
    } catch {
      return undefined;
    }
  }

  setTileHistory(tileId: string, history: TileHistory): void {
    const clean = sanitizeHistory(history);
    if (!clean) return;
    this.db
      .prepare(
        `INSERT INTO page_state (tile_id, history, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(tile_id) DO UPDATE SET history = excluded.history,
           updated_at = excluded.updated_at`,
      )
      .run(tileId, JSON.stringify(clean), Date.now());
  }

  /** Record a visit (main-frame navigation). */
  addVisit(url: string, title: string, at = Date.now()): void {
    this.db
      .prepare(
        `INSERT INTO history (url, title, visit_count, last_visited_at) VALUES (?, ?, 1, ?)
         ON CONFLICT(url) DO UPDATE SET visit_count = visit_count + 1,
           last_visited_at = excluded.last_visited_at,
           title = CASE WHEN excluded.title <> '' THEN excluded.title ELSE title END`,
      )
      .run(url, title, at);
  }

  /** Update the title of a visited page once it is known. */
  setVisitTitle(url: string, title: string): void {
    if (!title) return;
    this.db.prepare('UPDATE history SET title = ? WHERE url = ?').run(title, url);
  }

  /** Most relevant visits whose URL or title contains every word of `query`. */
  searchHistory(query: string, limit = 20): HistoryEntry[] {
    const words = query.trim().split(/\s+/).filter(Boolean).slice(0, 8);
    const where = words.map(() => "(url LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\')");
    const params = words.flatMap((word) => [likePattern(word), likePattern(word)]);
    const rows = this.db
      .prepare(
        `SELECT url, title, visit_count, last_visited_at FROM history
         ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
         ORDER BY last_visited_at DESC LIMIT ?`,
      )
      .all(...params, Math.max(1, Math.min(limit, 100))) as {
      url: string;
      title: string;
      visit_count: number;
      last_visited_at: number;
    }[];
    return rows.map((row) => ({
      url: row.url,
      title: row.title,
      visitCount: row.visit_count,
      lastVisitedAt: row.last_visited_at,
    }));
  }

  getSetting<T>(key: string): T | undefined {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
      { value: string } | undefined;
    if (!row) return undefined;
    try {
      return JSON.parse(row.value) as T;
    } catch {
      return undefined;
    }
  }

  setSetting(key: string, value: unknown): void {
    this.db
      .prepare(
        `INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      )
      .run(key, JSON.stringify(value));
  }
}
