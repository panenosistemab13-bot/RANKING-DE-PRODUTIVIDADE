# Security Specification — SAGA WMS Authorized Google Emails

## 1. Data Invariants
1. **Strict Allowlist Access**: Only Google accounts with `email_verified == true` whose normalized email exists in `/authorized_emails/{emailId}` with `active == true` (or the bootstrapped admin `panenosistemab13@gmail.com`) may enter the application.
2. **No Self-Registration**: An unauthenticated user or a signed-in Google user whose email is NOT already in `/authorized_emails` (and is not the bootstrapped admin) CANNOT create, update, or delete any document in `/authorized_emails`.
3. **Deterministic Document IDs**: Every document ID in `/authorized_emails/{emailId}` MUST match `^[a-zA-Z0-9_\-]+$`, `size() <= 128`, and correspond deterministically to `email.lower().replace('[^a-z0-9_-]', '_')`.
4. **PII Isolation**: Non-admin users may only `get` their own email record (`isOwnEmailDoc(emailId)`), and may only `list` records they created (`createdByUid == request.auth.uid`) or their own email (`email == request.auth.token.email.lower()`). Only the bootstrapped admin can `list` all records.
5. **Immutable Audit Fields & Server Timestamps**: `email`, `createdByUid`, `createdByEmail`, and `createdAt` are immutable after creation. `createdAt` and `updatedAt` must equal `request.time`.
6. **Master Admin Protection**: The bootstrapped admin document cannot be deactivated or deleted to prevent lockout.

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Write**: `request.auth == null` trying to create `/authorized_emails/test_gmail_com`.
2. **Unverified Email Spoof**: `request.auth.token.email = "panenosistemab13@gmail.com"`, `email_verified = false` trying to list or write.
3. **Self-Registration Attack**: Signed-in verified user `attacker@gmail.com` (not in `authorized_emails`) trying to create `/authorized_emails/attacker_gmail_com`.
4. **Shadow Field Injection**: Admin creating a doc with an extra ghost field `{ ..., isSuperAdmin: true }`.
5. **ID Poisoning**: Admin trying to create `/authorized_emails/invalid@id!` or a 200-char ID.
6. **Mismatched Doc ID**: Admin creating `/authorized_emails/wrong_id` with `email: "real@gmail.com"`.
7. **Invalid Email Format**: Admin creating a doc with `email: "not-an-email"` or uppercase `"User@Gmail.com"`.
8. **Invalid Role Escalation**: Admin creating a doc with `role: "superroot"` (not in `['admin', 'operador']`).
9. **Spoofed Creator UID**: Authorized user trying to create a doc with `createdByUid: "someone_else"`.
10. **Client-Forged Timestamp**: Admin trying to create/update with `createdAt: "2026-01-01T00:00:00Z"` instead of `request.time`.
11. **Immutable Field Tampering**: Trying to update `email` or `createdByUid` or `createdAt` on an existing doc.
12. **Blanket List Scraping**: Non-admin user calling `list` on `/authorized_emails` without matching `createdByUid` or own `email`.
