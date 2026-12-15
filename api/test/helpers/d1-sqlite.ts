import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

/**
 * Lightweight D1Database adapter backed by Node 24's built-in `node:sqlite`.
 * Enforces `PRAGMA foreign_keys = ON` and executes `batch()` atomically inside
 * `BEGIN IMMEDIATE ... COMMIT` / `ROLLBACK`.
 */
class SqlitePreparedStatement {
  private params: SQLInputValue[] = [];

  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
  ) {}

  bind(...values: unknown[]) {
    this.params = values.map((v) => (v === undefined ? null : (v as SQLInputValue)));
    return this;
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const stmt = this.db.prepare(this.sql);
    const row = stmt.get(...this.params) as Record<string, unknown> | undefined;
    if (!row) return null;
    if (colName !== undefined) return (row[colName] as T) ?? null;
    return row as T;
  }

  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const stmt = this.db.prepare(this.sql);
    const results = stmt.all(...this.params) as T[];
    return {
      results,
      success: true,
      meta: {
        duration: 0,
        size_after: 0,
        rows_read: results.length,
        rows_written: 0,
        last_row_id: 0,
        changed_db: false,
        changes: 0,
      },
    };
  }

  runSync(): D1Result<Record<string, unknown>> {
    const stmt = this.db.prepare(this.sql);
    const info = stmt.run(...this.params);
    return {
      results: [],
      success: true,
      meta: {
        duration: 0,
        size_after: 0,
        rows_read: 0,
        rows_written: Number(info.changes),
        last_row_id: Number(info.lastInsertRowid),
        changed_db: Number(info.changes) > 0,
        changes: Number(info.changes),
      },
    };
  }

  async run(): Promise<D1Result<Record<string, unknown>>> {
    return this.runSync();
  }

  async raw<T = unknown[]>(): Promise<T[]> {
    const stmt = this.db.prepare(this.sql);
    const rows = stmt.all(...this.params) as Array<Record<string, unknown>>;
    return rows.map((r) => Object.values(r) as unknown as T);
  }
}

export class TestD1Database {
  readonly sqlite: DatabaseSync;

  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    this.sqlite.exec('PRAGMA foreign_keys = ON;');
  }

  exec(sql: string) {
    this.sqlite.exec(sql);
  }

  prepare(sql: string): D1PreparedStatement {
    return new SqlitePreparedStatement(this.sqlite, sql) as unknown as D1PreparedStatement;
  }

  async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<Array<D1Result<T>>> {
    this.sqlite.exec('BEGIN IMMEDIATE;');
    try {
      const results: Array<D1Result<T>> = [];
      for (const stmt of statements) {
        const res = (stmt as unknown as SqlitePreparedStatement).runSync();
        results.push(res as unknown as D1Result<T>);
      }
      this.sqlite.exec('COMMIT;');
      return results;
    } catch (err) {
      this.sqlite.exec('ROLLBACK;');
      throw err;
    }
  }

  asD1(): D1Database {
    return this as unknown as D1Database;
  }

  close() {
    this.sqlite.close();
  }
}
