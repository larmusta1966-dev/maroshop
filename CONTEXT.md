# Commerce Context

This context defines the shared terms for catalog, inventory, checkout, and order handling in the physical-goods store.

## Language

**Product**:
A catalog item that describes a food product and can have one or more sellable variants.
_Avoid_: Item when referring to the catalog record.

**Variant**:
A specific sellable pack of a product with its own SKU, package size, and price.
_Avoid_: Option, SKU (SKU is an identifier, not the sellable thing).

**Inventory lot**:
A received batch of one variant at one stock location, with its own lot code and best-before date when supplied.
_Avoid_: Batch when referring to stock balance.

**On-hand quantity**:
The physical units currently present in a lot, including units reserved or allocated to orders.
_Avoid_: Stock when the distinction from available quantity matters.

**Available quantity**:
The on-hand quantity remaining after active reservations and fulfillment allocations are subtracted.
_Avoid_: On-hand.

**Reservation**:
A temporary hold of specific lot quantities for an order while payment is pending.
_Avoid_: Allocation (allocation is the later commitment to fulfillment).

**Allocation**:
Paid-order stock committed to picking and packing.
_Avoid_: Reservation.

**Order**:
The durable customer purchase record, including snapshots of the items, prices, and delivery address accepted at checkout.
_Avoid_: Cart, payment.

**Payment attempt**:
One attempt to collect payment for an order through a payment provider.
_Avoid_: Order, checkout.

**Checkout**:
The process that validates a cart, creates an order, reserves inventory, and starts a payment attempt.
_Avoid_: Payment (payment is one part of checkout).

## Inventory transaction rules

- Available stock is `on-hand - reserved - allocated`; lot balance updates and their stock-movement rows commit in the same PostgreSQL transaction.
- Reservation selection follows first-expiring-first-out (FEFO), skips quarantined and past-best-before lots, and locks candidate lots by stable lot ID before planning allocations.
- The reservation lifecycle is `active → committed → allocated`; release and expiry are terminal outcomes. Expiry applies only to unpaid orders so an in-flight payment cannot lose its stock hold.
- Inventory service methods that accept a transaction are composed with order and payment state changes by the caller, so those state transitions can commit atomically with stock changes.
