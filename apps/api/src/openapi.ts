/**
 * Minimal OpenAPI 3.0 contract for the MVP surface. Response bodies are also
 * checked at runtime by lib/response-validation.ts for the critical endpoints.
 */
export const openapiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'WarkopOS API',
    version: '0.1.0',
    description: 'MVP contract. Tenant context is always server-derived.',
  },
  servers: [{ url: '/api' }],
  paths: {
    '/auth/login': {
      post: {
        summary: 'Authenticate a staff user',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: { email: { type: 'string', format: 'email' }, password: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Session created; httpOnly cookie and CSRF cookie set' },
          401: { description: 'Invalid credentials (uniform response)' },
          429: { description: 'Rate limited' },
        },
      },
    },
    '/auth/me': { get: { summary: 'Current session and membership', responses: { 200: { description: 'Session context' } } } },
    '/auth/logout': { post: { summary: 'End current session', responses: { 200: { description: 'Logged out' } } } },
    '/auth/change-password': { post: { summary: 'Change password and revoke all sessions', responses: { 200: { description: 'Changed' } } } },
    '/public/tables/{token}/menu': {
      get: {
        summary: 'Public menu for a table token',
        parameters: [{ in: 'path', name: 'token', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Table, business and menu categories' }, 404: { description: 'Invalid token' } },
      },
    },
    '/public/tables/{token}/orders': {
      post: {
        summary: 'Submit an anonymous customer order',
        parameters: [{ in: 'path', name: 'token', required: true, schema: { type: 'string' } }],
        responses: { 201: { description: 'Order created with status capability token' }, 400: { description: 'Validation failed' } },
      },
    },
    '/public/orders/{token}': {
      get: { summary: 'Inspect an order by capability token', responses: { 200: { description: 'Order status' }, 404: { description: 'Unknown token' } } },
    },
    '/public/tables/{token}/call-waiter': {
      post: { summary: 'Request waiter assistance', responses: { 201: { description: 'Request recorded' } } },
    },
    '/staff/orders': {
      get: { summary: 'Staff order queue', responses: { 200: { description: 'Orders' } } },
      post: { summary: 'Waiter-assisted order', responses: { 201: { description: 'Order created' } } },
    },
    '/staff/orders/{id}/status': {
      patch: { summary: 'Validated order state transition', responses: { 200: { description: 'Updated order' }, 409: { description: 'Illegal or raced transition' } } },
    },
    '/cashier/bills': { get: { summary: 'Open table bills', responses: { 200: { description: 'Bills' } } } },
    '/cashier/payments': { post: { summary: 'Record cash or pending static QRIS payment', responses: { 201: { description: 'Payment recorded' } } } },
    '/cashier/payments/{id}/verify': { post: { summary: 'Cashier verification of static QRIS', responses: { 200: { description: 'Verified or idempotent replay' }, 409: { description: 'Bill state changed' } } } },
    '/cashier/shifts/open': { post: { summary: 'Open a shift', responses: { 201: { description: 'Shift opened' } } } },
    '/cashier/shifts/{id}/close': { post: { summary: 'Close a shift with reconciliation', responses: { 200: { description: 'Shift closed' } } } },
    '/owner/reports/sales': { get: { summary: 'Sales report in tenant timezone', responses: { 200: { description: 'Report' } } } },
    '/owner/audit': { get: { summary: 'Tenant audit log', responses: { 200: { description: 'Audit records' } } } },
  },
  components: {
    securitySchemes: {
      sessionCookie: { type: 'apiKey', in: 'cookie', name: 'warkop_session' },
      csrfToken: { type: 'apiKey', in: 'header', name: 'x-csrf-token' },
    },
  },
} as const;
