/**
 * Security Rule Verification Suite — SAGA WMS Authorized Google Emails
 * Verifies the "Dirty Dozen" attack payloads documented in security_spec.md.
 */

export interface SecurityTestCase {
  name: string;
  actor: {
    uid: string | null;
    email: string | null;
    email_verified: boolean;
  };
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    name: '1. Unauthenticated Write',
    actor: { uid: null, email: null, email_verified: false },
    operation: 'create',
    path: '/authorized_emails/test_gmail_com',
    payload: { email: 'test@gmail.com', name: 'Test', role: 'operador', active: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '2. Unverified Email Spoof',
    actor: { uid: 'spoof_uid', email: 'panenosistemab13@gmail.com', email_verified: false },
    operation: 'list',
    path: '/authorized_emails',
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '3. Self-Registration Attack by Unregistered User',
    actor: { uid: 'attacker123', email: 'attacker@gmail.com', email_verified: true },
    operation: 'create',
    path: '/authorized_emails/attacker_gmail_com',
    payload: {
      email: 'attacker@gmail.com',
      name: 'Attacker',
      role: 'operador',
      active: true,
      createdByUid: 'attacker123',
      createdByEmail: 'attacker@gmail.com'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '4. Shadow Field Injection',
    actor: { uid: 'admin_uid', email: 'panenosistemab13@gmail.com', email_verified: true },
    operation: 'create',
    path: '/authorized_emails/user_gmail_com',
    payload: {
      email: 'user@gmail.com',
      name: 'User',
      role: 'operador',
      active: true,
      createdByUid: 'admin_uid',
      createdByEmail: 'panenosistemab13@gmail.com',
      isSuperAdmin: true
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '5. ID Poisoning (Invalid Characters)',
    actor: { uid: 'admin_uid', email: 'panenosistemab13@gmail.com', email_verified: true },
    operation: 'create',
    path: '/authorized_emails/invalid@id!',
    payload: { email: 'user@gmail.com', name: 'User', role: 'operador', active: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '6. Mismatched Document ID vs Email',
    actor: { uid: 'admin_uid', email: 'panenosistemab13@gmail.com', email_verified: true },
    operation: 'create',
    path: '/authorized_emails/wrong_id',
    payload: {
      email: 'real@gmail.com',
      name: 'Real',
      role: 'operador',
      active: true,
      createdByUid: 'admin_uid',
      createdByEmail: 'panenosistemab13@gmail.com'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '7. Invalid Email Format',
    actor: { uid: 'admin_uid', email: 'panenosistemab13@gmail.com', email_verified: true },
    operation: 'create',
    path: '/authorized_emails/not_an_email',
    payload: {
      email: 'not-an-email',
      name: 'Invalid',
      role: 'operador',
      active: true,
      createdByUid: 'admin_uid',
      createdByEmail: 'panenosistemab13@gmail.com'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '8. Invalid Role Escalation',
    actor: { uid: 'admin_uid', email: 'panenosistemab13@gmail.com', email_verified: true },
    operation: 'create',
    path: '/authorized_emails/user_gmail_com',
    payload: {
      email: 'user@gmail.com',
      name: 'User',
      role: 'superroot',
      active: true,
      createdByUid: 'admin_uid',
      createdByEmail: 'panenosistemab13@gmail.com'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '9. Spoofed Creator UID',
    actor: { uid: 'member_uid', email: 'member@gmail.com', email_verified: true },
    operation: 'create',
    path: '/authorized_emails/other_gmail_com',
    payload: {
      email: 'other@gmail.com',
      name: 'Other',
      role: 'operador',
      active: true,
      createdByUid: 'admin_uid',
      createdByEmail: 'member@gmail.com'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '10. Client-Forged Timestamp',
    actor: { uid: 'admin_uid', email: 'panenosistemab13@gmail.com', email_verified: true },
    operation: 'create',
    path: '/authorized_emails/user_gmail_com',
    payload: {
      email: 'user@gmail.com',
      name: 'User',
      role: 'operador',
      active: true,
      createdByUid: 'admin_uid',
      createdByEmail: 'panenosistemab13@gmail.com',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '11. Immutable Email Field Tampering',
    actor: { uid: 'admin_uid', email: 'panenosistemab13@gmail.com', email_verified: true },
    operation: 'update',
    path: '/authorized_emails/user_gmail_com',
    payload: { email: 'changed@gmail.com' },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '12. Blanket List Scraping by Non-Admin',
    actor: { uid: 'member_uid', email: 'member@gmail.com', email_verified: true },
    operation: 'list',
    path: '/authorized_emails',
    expected: 'PERMISSION_DENIED'
  }
];
