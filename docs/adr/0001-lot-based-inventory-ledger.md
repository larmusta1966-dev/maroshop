# Lot-based inventory balances and movements

Inventory is tracked per product variant, location, and received lot so checkout can reserve by best-before date and staff can trace adjustments. The lot row holds mutable on-hand, reserved, and allocated balances for atomic availability checks; an append-only movement table records every delta for reconciliation and audit. This keeps reservation queries small while preserving a traceable stock history, instead of relying on a full ledger projection for every checkout read.
