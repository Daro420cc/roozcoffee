# Security Specification — Alder Roasters

## 1. Data Invariants
1. **Product Catalog Integrity**: Only verified Admins (`ndaro0761@gmail.com`) or active `Admin`/`Manager` records in `/staff` may create, edit, or delete `/products/{productId}`. Customers may only list or get products where `available == true`.
2. **Order Ownership & Immutability**: Customers must be authenticated with a verified Google email to create an order. `customerId` must equal `request.auth.uid` (unless created by active Staff/Admin), and `customerId` and `createdAt` are immutable after creation.
3. **Order Terminal State Locking**: Once an order reaches `completed` or `cancelled`, non-Admin staff cannot mutate it. Only Admins can delete orders or override terminal states.
4. **PII Isolation (Staff Roster)**: `/staff/{staffId}` contains staff email addresses and wages. Only Admins, active Managers, or the individual staff member matching that email (`email_verified == true`) can read their record. Customers and unauthenticated users receive `PERMISSION_DENIED`.
5. **Temporal Integrity**: `createdAt` and `updatedAt` must strictly equal `request.time` on creation, and `updatedAt` must equal `request.time` on updates.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on Product**: Creating a product with `{ ...validProduct, isFree: true }` -> Rejected by `hasOnly` key whitelist.
2. **Privilege Escalation via Staff Self-Registration**: A signed-in customer creating `/staff/customer_gmail_com` with `role: "Admin"` -> Rejected because `create` requires `isAdminOrManager()`.
3. **Spoofed Order Ownership**: Customer A creating `/orders/ord_1` with `customerId: "customer_B_uid"` -> Rejected by `incoming().customerId == request.auth.uid`.
4. **Cross-Customer Order Scraping**: Customer A listing `/orders` without `where('customerId', '==', uid)` -> Rejected by `allow list: if resource.data.customerId == request.auth.uid || isStaffOrAdmin()`.
5. **Negative Price Poisoning**: Creating a product with `priceCents: -500` or order with `totalCents: -100` -> Rejected by range bounds (`priceCents >= 50`).
6. **ID Poisoning**: Creating `/products/` with a 500-character ID or special characters `$#` -> Rejected by `isValidId()` (`size() <= 128 && matches('^[a-zA-Z0-9_-]+$')`).
7. **Timestamp Forgery**: Creating an order with backdated `createdAt` (`2020-01-01`) to skew historical sales -> Rejected by `incoming().createdAt == request.time` (unless `isAdmin()` seeding historical sales? Wait: admin seeding historical sales uses real `orderDay`/`orderMonth` strings while `createdAt == request.time`, or let's enforce `createdAt == request.time` strictly and use `orderDay`/`orderMonth` for date attribution!).
8. **Unverified Email Spoofing**: Request with matching admin email where `request.auth.token.email_verified == false` -> Rejected by `email_verified == true`.
9. **Terminal Order Tampering**: A barista attempting to change a `completed` order back to `pending` -> Rejected by terminal state guard.
10. **Order Total Manipulation on Update**: A barista trying to change `totalCents` or `items` while updating `status` -> Rejected by `affectedKeys().hasOnly(['status', 'paymentStatus', 'updatedAt'])`.
11. **Unbounded Array Bomb**: Creating an order with 500 line items -> Rejected by `items.size() >= 1 && items.size() <= 20`.
12. **Staff Roster Enumeration**: Customer or cashier listing `/staff` to scrape colleague wages and emails -> Rejected by `isAdminOrManager()`.
