# Why DynamoDB Transactions Are Required for Concurrency-Safe Inventory

## The Concurrency Problem

In a naive read-modify-write implementation:
1. Volunteer A reads `availableQuantity = 50`.
2. Volunteer B reads `availableQuantity = 50`.
3. Volunteer A writes `availableQuantity = 10` (claiming 40).
4. Volunteer B writes `availableQuantity = 10` (also claiming 40!).

Result: **80 blankets promised out of 50 available**, duplicate delivery assignments, and corrupted shelter demand tracking.

## WarmReach's Solution: `TransactWriteItems` + Optimistic Concurrency Control

In `backend/src/transactions/claimInventory.ts`, every volunteer claim executes as a single atomic `TransactWriteCommand` across multiple DynamoDB tables:

1. **DeliveryTask**: `ConditionExpression: '#st = :open AND #ver = :tver'` -> transitions `OPEN` to `CLAIMED` and increments `version`.
2. **Inventory**: `ConditionExpression: 'availableQuantity >= :qty AND #ver = :iver'` -> decrements `availableQuantity`, increments `reservedQuantity`, and increments `version`.
3. **Requirements**: `ConditionExpression: '#ver = :rver AND #st <> :cancelled AND #st <> :fulfilled'` -> increments `reservedQuantity` and increments `version`.
4. **Reservations**: `Put` with `ConditionExpression: 'attribute_not_exists(reservationId)'`.
5. **Deliveries**: `Put` with `ConditionExpression: 'attribute_not_exists(deliveryId)'`.
6. **VerificationTokens**: Single-use hashed pickup & delivery tokens.
7. **DeliveryEvents & AuditLogs**: Immutable audit trail.
8. **IdempotencyKeys**: `Put` with `ConditionExpression: 'attribute_not_exists(idempotencyKey)'`.

If **any** condition fails (because another volunteer claimed the task milliseconds earlier), DynamoDB aborts the entire transaction with `TransactionCanceledException`, and WarmReach returns **HTTP 409 Conflict** with zero partial writes.
