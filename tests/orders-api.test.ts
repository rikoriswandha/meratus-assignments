import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import { Pool } from 'pg'
import { createApp } from '../src/app.js'
import { migrate } from '../src/database.js'
import type { Express } from 'express'

const DATABASE_URL =
  process.env.TEST_DATABASE_URL ||
  'postgres://logistics:logistics@localhost:5433/logistics'

const pool = new Pool({ connectionString: DATABASE_URL })
let app: Express

beforeAll(async () => {
  await migrate(pool)
  const result = await createApp({ pool })
  app = result.app
})

beforeEach(async () => {
  await pool.query('TRUNCATE TABLE orders RESTART IDENTITY')
})

afterAll(async () => {
  await pool.end()
})

async function createOrder(app: Express, overrides: Record<string, string> = {}) {
  const body = {
    senderName: 'Alice',
    recipientName: 'Bob',
    origin: 'Jakarta',
    destination: 'Surabaya',
    ...overrides,
  }
  const res = await request(app).post('/api/orders').send(body).expect(201)
  return res.body
}

describe('POST /api/orders', () => {
  it('creates an order with a generated tracking number and Pending status', async () => {
    const order = await createOrder(app)

    expect(order.id).toBe(1)
    expect(order.trackingNumber).toMatch(/^TRK-\d{4}-[A-F0-9]{8}$/)
    expect(order.senderName).toBe('Alice')
    expect(order.recipientName).toBe('Bob')
    expect(order.origin).toBe('Jakarta')
    expect(order.destination).toBe('Surabaya')
    expect(order.status).toBe('Pending')
    expect(order.createdAt).toBeTruthy()
    expect(order.updatedAt).toBeTruthy()
  })

  it('returns 400 with field-level details when required fields are missing or blank', async () => {
    const res = await request(app)
      .post('/api/orders')
      .send({ senderName: '', recipientName: 'Bob', origin: '', destination: 'Surabaya' })
      .expect(400)

    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect(res.body.error.details).toBeDefined()
    const fieldErrors = JSON.stringify(res.body.error.details)
    expect(fieldErrors).toContain('senderName')
    expect(fieldErrors).toContain('origin')
  })
})

describe('GET /api/orders', () => {
  it('returns created orders with tracking number, sender, recipient, and status', async () => {
    await createOrder(app, { senderName: 'Alice', recipientName: 'Bob' })
    await createOrder(app, { senderName: 'Carol', recipientName: 'Dave' })

    const res = await request(app).get('/api/orders').expect(200)

    expect(res.body.data).toHaveLength(2)
    const first = res.body.data[0]
    expect(first.trackingNumber).toMatch(/^TRK-\d{4}-[A-F0-9]{8}$/)
    expect(first.senderName).toBeTruthy()
    expect(first.recipientName).toBeTruthy()
    expect(first.status).toBe('Pending')
  })

  it('filters by status', async () => {
    const o1 = await createOrder(app, { senderName: 'Alice' })
    await request(app).patch(`/api/orders/${o1.id}/status`).send({ status: 'In Transit' }).expect(200)
    await createOrder(app, { senderName: 'Carol' })

    const res = await request(app).get('/api/orders?status=In Transit').expect(200)

    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0].status).toBe('In Transit')
  })

  it('filters by sender (case-insensitive substring)', async () => {
    await createOrder(app, { senderName: 'Alice Tan' })
    await createOrder(app, { senderName: 'Bob Smith' })

    const res = await request(app).get('/api/orders?sender=ali').expect(200)

    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0].senderName).toBe('Alice Tan')
  })

  it('filters by recipient (case-insensitive substring)', async () => {
    await createOrder(app, { recipientName: 'Charlie Brown' })
    await createOrder(app, { recipientName: 'Dave Jones' })

    const res = await request(app).get('/api/orders?recipient=charlie').expect(200)

    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0].recipientName).toBe('Charlie Brown')
  })

  it('filters by misspelled receipent alias', async () => {
    await createOrder(app, { recipientName: 'Charlie Brown' })
    await createOrder(app, { recipientName: 'Dave Jones' })

    const res = await request(app).get('/api/orders?receipent=charlie').expect(200)

    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0].recipientName).toBe('Charlie Brown')
  })

  it('rejects invalid status filter with 400', async () => {
    await request(app).get('/api/orders?status=Invalid').expect(400)
  })
})

describe('PATCH /api/orders/:id/status', () => {
  it('updates status to In Transit', async () => {
    const order = await createOrder(app)

    const res = await request(app)
      .patch(`/api/orders/${order.id}/status`)
      .send({ status: 'In Transit' })
      .expect(200)

    expect(res.body.status).toBe('In Transit')
  })

  it('rejects Canceled status with 400', async () => {
    const order = await createOrder(app)

    await request(app)
      .patch(`/api/orders/${order.id}/status`)
      .send({ status: 'Canceled' })
      .expect(400)
  })

  it('returns 404 for missing order id', async () => {
    await request(app)
      .patch('/api/orders/99999/status')
      .send({ status: 'Delivered' })
      .expect(404)
  })

  it('returns 409 when updating an already canceled order', async () => {
    const order = await createOrder(app)
    await request(app).patch(`/api/orders/${order.id}/cancel`).expect(200)

    const res = await request(app)
      .patch(`/api/orders/${order.id}/status`)
      .send({ status: 'Delivered' })
      .expect(409)

    expect(res.body.error.code).toBe('ORDER_CANCELED')
    expect(res.body.error.message).toBe('Canceled orders cannot be updated')
  })
})

describe('GET /api/orders/track/:trackingNumber', () => {
  it('returns the matching order', async () => {
    const order = await createOrder(app)

    const res = await request(app)
      .get(`/api/orders/track/${order.trackingNumber}`)
      .expect(200)

    expect(res.body.id).toBe(order.id)
    expect(res.body.trackingNumber).toBe(order.trackingNumber)
  })

  it('returns 404 for an unknown tracking number', async () => {
    const res = await request(app)
      .get('/api/orders/track/TRK-0000-00000000')
      .expect(404)

    expect(res.body.error.code).toBe('NOT_FOUND')
    expect(res.body.error.message).toBe('Order not found')
  })
})

describe('PATCH /api/orders/:id/cancel', () => {
  it('succeeds for a pending order', async () => {
    const order = await createOrder(app)

    const res = await request(app)
      .patch(`/api/orders/${order.id}/cancel`)
      .expect(200)

    expect(res.body.status).toBe('Canceled')
  })

  it('returns 404 for missing order id', async () => {
    await request(app).patch('/api/orders/99999/cancel').expect(404)
  })

  it('returns 409 for a delivered order', async () => {
    const order = await createOrder(app)
    await request(app).patch(`/api/orders/${order.id}/status`).send({ status: 'Delivered' }).expect(200)

    const res = await request(app)
      .patch(`/api/orders/${order.id}/cancel`)
      .expect(409)

    expect(res.body.error.code).toBe('ORDER_NOT_PENDING')
    expect(res.body.error.message).toBe('Only pending orders can be canceled')
  })
})

describe('GET /', () => {
  it('renders the Edge page with form, tracking search, filters, and status options', async () => {
    const res = await request(app).get('/').expect(200).expect('Content-Type', /text\/html/)

    expect(res.text).toContain('Create Order')
    expect(res.text).toContain('Track Order')
    expect(res.text).toContain('Filter Orders')
    expect(res.text).toContain('name="senderName"')
    expect(res.text).toContain('name="recipientName"')
    expect(res.text).toContain('name="origin"')
    expect(res.text).toContain('name="destination"')
    expect(res.text).toContain('id="track-form"')
    expect(res.text).toContain('id="filter-form"')
    expect(res.text).toContain('Pending')
    expect(res.text).toContain('In Transit')
    expect(res.text).toContain('Delivered')
    expect(res.text).toContain('Canceled')
  })
})

describe('GET /health', () => {
  it('returns ok status', async () => {
    const res = await request(app).get('/health').expect(200)
    expect(res.body.ok).toBe(true)
  })
})
