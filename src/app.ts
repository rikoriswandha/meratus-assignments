import express, { type Express, type Request, type Response, type NextFunction } from 'express'
import swaggerUi from 'swagger-ui-express'
import { z } from 'zod'
import type { Pool } from 'pg'
import { createPool, migrate } from './database.js'
import { createOrderStore, MUTABLE_STATUSES, ALL_STATUSES } from './orders.js'
import type { OrderStore, OrderStatus, MutableStatus } from './orders.js'
import { AppError, toErrorResponse } from './errors.js'
import { createViewRenderer } from './view.js'
import { openapiSpec } from './openapi.js'

const createOrderSchema = z.object({
  senderName: z.string().trim().min(1, 'senderName is required').max(120, 'senderName must be at most 120 characters'),
  recipientName: z.string().trim().min(1, 'recipientName is required').max(120, 'recipientName must be at most 120 characters'),
  origin: z.string().trim().min(1, 'origin is required').max(120, 'origin must be at most 120 characters'),
  destination: z.string().trim().min(1, 'destination is required').max(120, 'destination must be at most 120 characters'),
})

const updateStatusSchema = z.object({
  status: z.enum(MUTABLE_STATUSES as unknown as [MutableStatus, ...MutableStatus[]], {
    errorMap: () => ({ message: 'status must be one of: Pending, In Transit, Delivered' }),
  }),
})

const listQuerySchema = z.object({
  status: z
    .enum(ALL_STATUSES as unknown as [OrderStatus, ...OrderStatus[]])
    .optional(),
  sender: z.string().optional(),
  recipient: z.string().optional(),
  receipent: z.string().optional(),
})

export interface CreateAppResult {
  app: Express
  pool: Pool
  store: OrderStore
}

export async function createApp({
  pool = createPool(),
}: { pool?: Pool } = {}): Promise<CreateAppResult> {
  await migrate(pool)
  const store = createOrderStore(pool)
  const edge = createViewRenderer()
  const app = express()

  app.use(express.json())
  app.use(express.urlencoded({ extended: false }))

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ ok: true })
  })

  app.get('/openapi.json', (_req: Request, res: Response) => {
    res.json(openapiSpec)
  })

  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openapiSpec))

  app.get('/', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const html = await edge.render('index', {
        statuses: MUTABLE_STATUSES,
        allStatuses: ALL_STATUSES,
      })
      res.type('text/html').send(html)
    } catch (err) {
      next(err)
    }
  })

  app.post('/api/orders', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createOrderSchema.safeParse(req.body)
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', parsed.error.flatten())
      }
      const order = await store.create(parsed.data)
      res.status(201).json(order)
    } catch (err) {
      next(err)
    }
  })

  app.get('/api/orders', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = listQuerySchema.safeParse(req.query)
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid filter value', parsed.error.flatten())
      }
      const orders = await store.list(parsed.data)
      res.json({ data: orders })
    } catch (err) {
      next(err)
    }
  })

  app.get('/api/orders/track/:trackingNumber', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const order = await store.findByTrackingNumber(String(req.params.trackingNumber))
      if (!order) {
        throw new AppError(404, 'NOT_FOUND', 'Order not found')
      }
      res.json(order)
    } catch (err) {
      next(err)
    }
  })

  app.patch('/api/orders/:id/status', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = updateStatusSchema.safeParse(req.body)
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid status', parsed.error.flatten())
      }
      const id = parseIdParam(String(req.params.id))
      const result = await store.updateStatus(id, parsed.data.status)
      if (result === null) {
        throw new AppError(404, 'NOT_FOUND', 'Order not found')
      }
      if ('conflict' in result && result.conflict === 'ORDER_CANCELED') {
        throw new AppError(409, 'ORDER_CANCELED', 'Canceled orders cannot be updated')
      }
      res.json(result)
    } catch (err) {
      next(err)
    }
  })

  app.patch('/api/orders/:id/cancel', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = parseIdParam(String(req.params.id))
      const result = await store.cancel(id)
      if (result === null) {
        throw new AppError(404, 'NOT_FOUND', 'Order not found')
      }
      if ('conflict' in result && result.conflict === 'ORDER_NOT_PENDING') {
        throw new AppError(409, 'ORDER_NOT_PENDING', 'Only pending orders can be canceled')
      }
      res.json(result)
    } catch (err) {
      next(err)
    }
  })

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json(toErrorResponse(err))
      return
    }
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
      },
    })
  })

  return { app, pool, store }
}

function parseIdParam(raw: string): number {
  const id = Number(raw)
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'id must be a positive integer')
  }
  return id
}
