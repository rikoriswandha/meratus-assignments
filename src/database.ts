import { Pool, type PoolClient } from 'pg'

export const DEFAULT_DATABASE_URL = 'postgres://logistics:logistics@localhost:5433/logistics'

export function createPool(
  connectionString: string = process.env.DATABASE_URL || DEFAULT_DATABASE_URL
): Pool {
  return new Pool({ connectionString })
}

const MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS orders (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tracking_number TEXT NOT NULL UNIQUE,
  sender_name TEXT NOT NULL CHECK (length(sender_name) <= 120),
  recipient_name TEXT NOT NULL CHECK (length(recipient_name) <= 120),
  origin TEXT NOT NULL CHECK (length(origin) <= 120),
  destination TEXT NOT NULL CHECK (length(destination) <= 120),
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'In Transit', 'Delivered', 'Canceled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_sender_name_lower ON orders(LOWER(sender_name));
CREATE INDEX IF NOT EXISTS idx_orders_recipient_name_lower ON orders(LOWER(recipient_name));
`

export async function migrate(pool: Pool): Promise<void> {
  let client: PoolClient | undefined
  try {
    client = await pool.connect()
    await client.query('BEGIN')
    await client.query(MIGRATION_SQL)
    await client.query('COMMIT')
  } catch (err) {
    if (client) {
      try {
        await client.query('ROLLBACK')
      } catch {
        /* ignore rollback error */
      }
    }
    throw err
  } finally {
    if (client) client.release()
  }
}

export async function truncateOrders(pool: Pool): Promise<void> {
  await pool.query('TRUNCATE TABLE orders RESTART IDENTITY')
}
