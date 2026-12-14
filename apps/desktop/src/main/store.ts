import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_BOARD_ID, type StoredBoard, type StoredTile } from '../shared/board';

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
];

interface TileRow {
  id: string;
  title: string;
  url: string | null;
  parent_id: string | null;
  favicon_url: string | null;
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
        `SELECT id, title, url, parent_id, favicon_url, x, y, width, height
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
      this.db
        .prepare(
          `INSERT INTO boards (id, name, camera_x, camera_y, camera_zoom, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET name = excluded.name, camera_x = excluded.camera_x,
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
        `INSERT INTO tiles (id, board_id, position, title, url, parent_id, favicon_url,
                            x, y, width, height, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET board_id = excluded.board_id,
           position = excluded.position, title = excluded.title, url = excluded.url,
           parent_id = excluded.parent_id, favicon_url = excluded.favicon_url,
           x = excluded.x, y = excluded.y, width = excluded.width, height = excluded.height,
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
