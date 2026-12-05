# Initial Data Model

This is a conceptual model, not a final Prisma schema. Refine after workflow discovery.

## Core entities

### Tenant
- id
- name
- slug
- timezone
- business_day_cutoff (optional/configurable)
- status
- created_at

### User
- id
- name
- email/phone (based on auth decision)
- auth provider identifiers
- status

### TenantMembership
- id
- tenant_id
- user_id
- role
- status
- created_at

### DiningTable
- id
- tenant_id
- table_number
- display_name
- qr_token_hash or secure token reference
- status
- created_at

### TableSession
- id
- tenant_id
- table_id
- status (OPEN/CLOSED)
- opened_at
- opened_by
- closed_at
- closed_by

### MenuCategory
- id
- tenant_id
- name
- sort_order
- is_active

### MenuItem
- id
- tenant_id
- category_id
- name
- description
- current_price
- is_available
- created_at
- updated_at

### Order
- id
- tenant_id
- table_session_id
- order_number
- source (CUSTOMER_QR/WAITER)
- status
- notes
- subtotal
- adjustment_total
- total
- created_by_user_id (nullable for customer QR)
- created_at
- updated_at

### OrderItem
- id
- tenant_id
- order_id
- menu_item_id (nullable if item later archived)
- item_name_snapshot
- unit_price_snapshot
- quantity
- notes
- line_total

### Payment
- id
- tenant_id
- table_session_id or bill_id
- method (CASH/QRIS_STATIC)
- status
- amount
- received_by
- verified_by
- verified_at
- external_reference (optional)
- idempotency_key
- created_at

### Shift
- id
- tenant_id
- cashier_user_id
- status (OPEN/CLOSED)
- opened_at
- opening_cash
- closed_at
- closing_cash
- expected_cash
- variance
- notes

### AuditLog
- id
- tenant_id
- actor_user_id (nullable/system)
- action
- entity_type
- entity_id
- before_snapshot (careful with sensitive data)
- after_snapshot
- reason
- created_at
- request_id

## Relationships
- Tenant has many memberships, tables, menu categories/items, sessions, orders, payments, shifts, audit logs.
- Table has many sessions over time.
- Session has many orders and payments.
- Order has many order items.
- User can have memberships in multiple tenants only if product policy permits.

## Integrity rules
- Store monetary values as integer minor units (IDR whole rupiah can be integer) or a precise decimal type; never use floating point for money.
- Snapshot name and price on order items.
- Recalculate totals on server.
- Do not mutate historical paid order lines when menu price changes.
- Payment confirmation must be atomic and idempotent.
- Payment amount must not exceed outstanding balance unless explicit overpayment handling exists.
- Refunds/voids should be separate audited records or explicit state transitions; never silently delete.
- Add tenant-scoped unique constraints for table numbers, order numbers, and idempotency keys.
- Define whether partial payments/split bills are supported before schema finalization.
- Consider soft deletion/archive for menu items; preserve historical references.
