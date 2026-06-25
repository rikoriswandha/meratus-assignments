export const openapiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Meratus Logistics API',
    version: '1.0.0',
    description: 'Minimal logistics shipment order tracking API. Create orders with auto-generated tracking numbers, list/filter orders, track by tracking number, update status, and cancel pending orders.',
  },
  servers: [
    {
      url: '/',
      description: 'Local server',
    },
  ],
  components: {
    schemas: {
      Order: {
        type: 'object',
        required: ['id', 'trackingNumber', 'senderName', 'recipientName', 'origin', 'destination', 'status', 'createdAt', 'updatedAt'],
        properties: {
          id: { type: 'integer', format: 'int64', example: 1 },
          trackingNumber: { type: 'string', example: 'TRK-2026-A1B2C3D4' },
          senderName: { type: 'string', example: 'Alice' },
          recipientName: { type: 'string', example: 'Bob' },
          origin: { type: 'string', example: 'Jakarta' },
          destination: { type: 'string', example: 'Surabaya' },
          status: {
            type: 'string',
            enum: ['Pending', 'In Transit', 'Delivered', 'Canceled'],
            example: 'Pending',
          },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      CreateOrderRequest: {
        type: 'object',
        required: ['senderName', 'recipientName', 'origin', 'destination'],
        properties: {
          senderName: { type: 'string', maxLength: 120, example: 'Alice' },
          recipientName: { type: 'string', maxLength: 120, example: 'Bob' },
          origin: { type: 'string', maxLength: 120, example: 'Jakarta' },
          destination: { type: 'string', maxLength: 120, example: 'Surabaya' },
        },
      },
      UpdateStatusRequest: {
        type: 'object',
        required: ['status'],
        properties: {
          status: {
            type: 'string',
            enum: ['Pending', 'In Transit', 'Delivered'],
            example: 'In Transit',
          },
        },
      },
      OrdersList: {
        type: 'object',
        required: ['data'],
        properties: {
          data: {
            type: 'array',
            items: { $ref: '#/components/schemas/Order' },
          },
        },
      },
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string', example: 'NOT_FOUND' },
              message: { type: 'string', example: 'Order not found' },
              details: {},
            },
          },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        summary: 'Health check',
        responses: {
          '200': {
            description: 'Service is healthy',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { ok: { type: 'boolean', example: true } },
                },
              },
            },
          },
        },
      },
    },
    '/api/orders': {
      post: {
        summary: 'Create a shipment order',
        description: 'Creates a new order with a system-generated unique tracking number and default status "Pending".',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateOrderRequest' },
            },
          },
        },
        responses: {
          '201': {
            description: 'Order created',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Order' },
              },
            },
          },
          '400': {
            description: 'Validation error',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
          '500': {
            description: 'Tracking number generation failed',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
        },
      },
      get: {
        summary: 'List orders',
        description: 'Returns all orders newest first. Supports optional filters by status, sender (case-insensitive substring), and recipient (case-insensitive substring). The misspelled query key `receipent` is accepted as an alias for `recipient`.',
        parameters: [
          {
            name: 'status',
            in: 'query',
            required: false,
            schema: {
              type: 'string',
              enum: ['Pending', 'In Transit', 'Delivered', 'Canceled'],
            },
          },
          { name: 'sender', in: 'query', required: false, schema: { type: 'string' } },
          { name: 'recipient', in: 'query', required: false, schema: { type: 'string' } },
          { name: 'receipent', in: 'query', required: false, schema: { type: 'string' }, description: 'Alias for recipient' },
        ],
        responses: {
          '200': {
            description: 'List of orders',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/OrdersList' },
              },
            },
          },
          '400': {
            description: 'Invalid filter value',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
        },
      },
    },
    '/api/orders/track/{trackingNumber}': {
      get: {
        summary: 'Track an order by tracking number',
        parameters: [
          {
            name: 'trackingNumber',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: {
          '200': {
            description: 'Order found',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Order' } } },
          },
          '404': {
            description: 'Order not found',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
        },
      },
    },
    '/api/orders/{id}/status': {
      patch: {
        summary: 'Update order status',
        description: 'Updates the status of an order. "Canceled" is not accepted here; use the cancel endpoint instead. A canceled order cannot be updated.',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', format: 'int64' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpdateStatusRequest' },
            },
          },
        },
        responses: {
          '200': {
            description: 'Order status updated',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Order' } } },
          },
          '400': {
            description: 'Invalid status value',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
          '404': {
            description: 'Order not found',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
          '409': {
            description: 'Order is canceled and cannot be updated',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
        },
      },
    },
    '/api/orders/{id}/cancel': {
      patch: {
        summary: 'Cancel a pending order',
        description: 'Cancels an order. Only orders with status "Pending" can be canceled.',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', format: 'int64' },
          },
        ],
        responses: {
          '200': {
            description: 'Order canceled',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Order' } } },
          },
          '404': {
            description: 'Order not found',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
          '409': {
            description: 'Only pending orders can be canceled',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
        },
      },
    },
  },
}
