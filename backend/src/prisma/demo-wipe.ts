/**
 * Removes the demo organizations, and nothing else, so they can be rebuilt on a
 * database that also holds real ones.
 *
 * The tables are read from the database rather than listed here: a hand-kept
 * list is how a new module's rows get left behind.
 */
import * as fsp from 'fs/promises';
import * as path from 'path';
import { Client } from 'pg';

export async function wipeDemoOrganizations(
  connectionString: string,
): Promise<number> {
  const db = new Client({ connectionString });
  await db.connect();
  try {
    await db.query('BEGIN');
    const ids = (
      await db.query<{ id: string }>(
        'SELECT id FROM organizations WHERE "isDemo" FOR UPDATE',
      )
    ).rows.map((row) => row.id);
    if (ids.length === 0) {
      await db.query('COMMIT');
      return 0;
    }

    // A platform admin who was placed in a demo organization is kept.
    await db.query(
      `UPDATE users SET "organizationId" = NULL
        WHERE "organizationId" = ANY($1) AND role = 'SUPER_ADMIN'`,
      [ids],
    );

    const tables = (
      await db.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.columns
          WHERE table_schema = current_schema() AND column_name = 'organizationId'`,
      )
    ).rows.map((row) => row.table_name);

    // Foreign keys decide the order. Rather than encode it, delete what can be
    // deleted and come back for the rest until a pass makes no progress.
    let pending = tables;
    while (pending.length > 0) {
      const blocked: string[] = [];
      let reason = '';
      for (const table of pending) {
        await db.query('SAVEPOINT wipe');
        try {
          await db.query(
            `DELETE FROM "${table}" WHERE "organizationId" = ANY($1)`,
            [ids],
          );
        } catch (error) {
          // A foreign key still points at the row: 23503, or 23001 where the
          // key is declared ON DELETE RESTRICT.
          const { code } = error as { code?: string };
          if (code !== '23503' && code !== '23001') throw error;
          reason = (error as Error).message;
          blocked.push(table);
          await db.query('ROLLBACK TO SAVEPOINT wipe');
        }
        await db.query('RELEASE SAVEPOINT wipe');
      }
      if (blocked.length === pending.length) {
        throw new Error(`Demo wipe could not clear ${blocked[0]}: ${reason}`);
      }
      pending = blocked;
    }

    await db.query('DELETE FROM organizations WHERE id = ANY($1)', [ids]);
    await db.query('COMMIT');

    // Uploaded files live under uploads/<organization id>/.
    for (const id of ids) {
      await fsp.rm(path.join(process.cwd(), 'uploads', id), {
        recursive: true,
        force: true,
      });
    }
    return ids.length;
  } catch (error) {
    await db.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await db.end();
  }
}
