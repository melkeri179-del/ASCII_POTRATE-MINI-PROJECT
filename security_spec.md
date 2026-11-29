# Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **Identity & Ownership**: A `Subscription` at `/subscriptions/{userId}` can only be read or written by the verified Firebase user whose `request.auth.uid == userId`, with `request.auth.token.email_verified == true` enforced for all mutations.
2. **Canonical Pricing Integrity**: `priceCents`, `currency`, and `periodMonths` on `/subscriptions/{userId}` must strictly match the canonical tariff table for `(planId, billingCycle)` (`free`: $0 USD, `rupee`: ₹1/mo or ₹10/yr INR [100/1000 paise], `pro`: $12/mo or $115/yr USD, `ultra`: $29/mo or $278/yr USD).
3. **Immutable Audit Trail**: `SubscriptionInvoice` records at `/subscriptions/{userId}/invoices/{invoiceId}` cannot be modified or deleted once created, and must be written atomically with a valid parent `/subscriptions/{userId}` state (`existsAfter` + `getAfter` plan/currency consistency).
4. **Tiered Entitlement Gate**: `StudioPreset` records at `/subscriptions/{userId}/presets/{presetId}` require an active parent `Subscription` with `planId in ['rupee', 'pro', 'ultra']` and `status == 'active'` verified via `get()`.
5. **Temporal & Structural Integrity**: `createdAt` and `updatedAt` must equal `request.time`; `userId` and `createdAt` are immutable on updates; strict `keys().hasAll` + `keys().hasOnly` and `affectedKeys().hasOnly` prevent shadow fields; all strings and IDs enforce `^[a-zA-Z0-9_\-]+$` and bounded `.size()`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on Create**: User A tries to create `/subscriptions/userB` with `userId: 'userA'` -> `PERMISSION_DENIED`.
2. **Unverified Email Mutation**: User with `email_verified: false` tries to create `/subscriptions/{uid}` -> `PERMISSION_DENIED`.
3. **Price Tampering**: User tries to create `{ planId: 'ultra', billingCycle: 'monthly', priceCents: 0 }` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: User includes `isAdmin: true` or `freeCredits: 9999` alongside valid `Subscription` fields -> `PERMISSION_DENIED`.
5. **Client Timestamp Forgery**: User sends `createdAt: Timestamp(2099-01-01)` instead of `serverTimestamp()` (`request.time`) -> `PERMISSION_DENIED`.
6. **Immutable `userId` / `createdAt` Mutation**: User updates `/subscriptions/{uid}` attempting to change `userId` or `createdAt` -> `PERMISSION_DENIED`.
7. **Invoice Forgery Without Subscription**: User creates `/subscriptions/{uid}/invoices/inv1` without a matching `/subscriptions/{uid}` write (`getAfter` mismatch) -> `PERMISSION_DENIED`.
8. **Invoice Tampering**: User attempts `update` or `delete` on an existing `/subscriptions/{uid}/invoices/inv1` -> `PERMISSION_DENIED`.
9. **Free Tier Cloud Preset Bypass**: User on `planId: 'free'` or `status: 'canceled'` tries to write `/subscriptions/{uid}/presets/p1` -> `PERMISSION_DENIED`.
10. **ID Poisoning**: User targets `/subscriptions/{'a'.repeat(500)}` or path with invalid characters (`../foo`) -> `PERMISSION_DENIED`.
11. **Preset Value Poisoning**: Pro user tries to save a preset with `name: 'x'.repeat(200)` or `cellSize: 999` -> `PERMISSION_DENIED`.
12. **Cross-Tenant List Scraping**: User A tries `list` on `/subscriptions` or `/subscriptions/userB/invoices` -> `PERMISSION_DENIED`.
