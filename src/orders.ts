import { randomBytes } from 'node:crypto'
import type { Pool, QueryResult, QueryResultRow } from 'pg'
import { AppError } from './errors.js'

export const MUTABLE_STATUSES = ['Pending', 'In Transit', 'Delivered'] as const
export const ALL_STATUSES = ['Pending', 'In Transit', 'Delivered', 'Canceled'] as const
export type MutableStatus = (typeof MUTABLE_STATUSES)[number]
export type OrderStatus = (typeof ALL_STATUSES)[number]

export interface CreateOrderInput {
  senderName: string
  recipientName: string
  origin: string
  destination: string
}

export interface OrderDTO extends CreateOrderInput {
  id: number
  trackingNumber: string
  status: OrderStatus
  createdAt: string
  updatedAt: string
}

export interface OrderFilters {
  status?: OrderStatus
  sender?: string
  recipient?: string
  receipent?: string
}

export type UpdateStatusResult = OrderDTO | null | { conflict: 'ORDER_CANCELED' }
export type CancelResult = OrderDTO | null | { conflict: 'ORDER_NOT_PENDING' }

export interface OrderStore {
  create(input: CreateOrderInput): Promise<OrderDTO>
  list(filters: OrderFilters): Promise<OrderDTO[]>
  findByTrackingNumber(trackingNumber: string): Promise<OrderDTO | null>
  updateStatus(id: number, status: MutableStatus): Promise<UpdateStatusResult>
  cancel(id: number): Promise<CancelResult>
}

export function generateTrackingNumber(now: Date = new Date()): string {
  const year = now.getFullYear()
  const random = randomBytes(4).toString('hex').toUpperCase()
  return `TRK-${year}-${random}`
}

interface OrderRow extends QueryResultRow {
  id: string | number
  tracking_number: string
  sender_name: string
  recipient_name: string
  origin: string
  destination: string
  status: OrderStatus
  created_at: Date | string
  updated_at: Date | string
}

function toDTO(row: OrderRow): OrderDTO {
  return {
    id: Number(row.id),
    trackingNumber: row.tracking_number,
    senderName: row.sender_name,
    recipientName: row.recipient_name,
    origin: row.origin,
    destination: row.destination,
    status: row.status,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  }
}

const INSERT_SQL = `
INSERT INTO orders (tracking_number, sender_name, recipient_name, origin, destination, status)
VALUES ($1, $2, $3, $4, $5, 'Pending')
RETURNING *
`

const MAX_TRACKING_RETRIES = 5

export function createOrderStore(pool: Pool): OrderStore {
  async function create(input: CreateOrderInput): Promise<OrderDTO> {
    for (let attempt = 0; attempt < MAX_TRACKING_RETRIES; attempt++) {
      const trackingNumber = generateTrackingNumber()
      try {
        const result: QueryResult<OrderRow> = await pool.query(INSERT_SQL, [
          trackingNumber,
          input.senderName,
          input.recipientName,
          input.origin,
          input.destination,
        ])
        return toDTO(result.rows[0])
      } catch (err: unknown) {
        if (isUniqueViolation(err)) {
          continue
        }
        throw err
      }
    }
    throw new AppError(500, 'TRACKING_GENERATION_FAILED', 'Failed to generate a unique tracking number after multiple attempts')
  }

  async function list(filters: OrderFilters): Promise<OrderDTO[]> {
    const conditions: string[] = []
    const params: unknown[] = []
    let paramIndex = 1

    if (filters.status) {
      conditions.push(`status = $${paramIndex++}`)
      params.push(filters.status)
    }
    if (filters.sender) {
      conditions.push(`LOWER(sender_name) LIKE LOWER($${paramIndex++})`)
      params.push(`%${filters.sender}%`)
    }
    const recipient = filters.recipient ?? filters.receipent
    if (recipient) {
      conditions.push(`LOWER(recipient_name) LIKE LOWER($${paramIndex++})`)
      params.push(`%${recipient}%`)
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    const sql = `SELECT * FROM orders ${where} ORDER BY created_at DESC, id DESC`
    const result: QueryResult<OrderRow> = await pool.query(sql, params)
    return result.rows.map(toDTO)
  }

  async function findByTrackingNumber(trackingNumber: string): Promise<OrderDTO | null> {
    const result: QueryResult<OrderRow> = await pool.query(
      'SELECT * FROM orders WHERE tracking_number = $1',
      [trackingNumber]
    )
    return result.rows.length > 0 ? toDTO(result.rows[0]) : null
  }

  async function updateStatus(id: number, status: MutableStatus): Promise<UpdateStatusResult> {
    const current: QueryResult<OrderRow> = await pool.query('SELECT * FROM orders WHERE id = $1', [id])
    if (current.rows.length === 0) return null
    const existing = current.rows[0]
    if (existing.status === 'Canceled') return { conflict: 'ORDER_CANCELED' }

    const result: QueryResult<OrderRow> = await pool.query(
      `UPDATE orders SET status = $1, updated_at = now() WHERE id = $2 RETURNING *`,
      [status, id]
    )
    return result.rows.length > 0 ? toDTO(result.rows[0]) : null
  }

  async function cancel(id: number): Promise<CancelResult> {
    const current: QueryResult<OrderRow> = await pool.query('SELECT * FROM orders WHERE id = $1', [id])
    if (current.rows.length === 0) return null
    const existing = current.rows[0]
    if (existing.status !== 'Pending') return { conflict: 'ORDER_NOT_PENDING' }

    const result: QueryResult<OrderRow> = await pool.query(
      `UPDATE orders SET status = 'Canceled', updated_at = now() WHERE id = $1 RETURNING *`,
      [id]
    )
    return result.rows.length > 0 ? toDTO(result.rows[0]) : null
  }

  return { create, list, findByTrackingNumber, updateStatus, cancel }
}

function isUniqueViolation(err: unknown): boolean {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return (err as { code: string }).code === '23505'
  }
  return false
}
