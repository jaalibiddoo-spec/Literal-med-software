// Security Rules Verification Cases (Dirty Dozen Adversarial Suite)
// Maps directly to security_spec.md invariants and firestore.rules checks.

export const DIRTY_DOZEN_CASES = [
  {
    name: 'Unauthenticated create to private project',
    path: '/users/userA/projects/proj1',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Unverified email write to daily checkpoint rejected',
    path: '/users/userA/daily_checkpoints/2026-12-18',
    auth: { uid: 'userA', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Cross-user write spoof to daily checkpoint rejected',
    path: '/users/userA/daily_checkpoints/2026-12-18',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'OwnerId mismatch inside book chapter subcollection rejected',
    path: '/users/userA/books/book1/chapters/ch_1',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userB' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Orphaned checkpoint chapter without parent document rejected',
    path: '/users/userA/daily_checkpoints/nonexistent-date/chapters/ch_1',
    auth: { uid: 'userA', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Shadow field injection rejected via hasOnly',
    path: '/users/userA/lexicon/lex1',
    auth: { uid: 'userA', email_verified: true },
    payload: { isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Invalid document ID rejected by isValidId',
    path: '/users/userA/daily_checkpoints/bad$id',
    auth: { uid: 'userA', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Oversized title rejected (>240 chars)',
    path: '/users/userA/books/book1',
    auth: { uid: 'userA', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Terminal state mutation on completed daily checkpoint rejected',
    path: '/users/userA/daily_checkpoints/2026-12-18',
    auth: { uid: 'userA', email_verified: true },
    existingData: { status: 'completed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Immutable ownerId/createdAt/parentId mutation rejected on update',
    path: '/users/userA/books/book1/chapters/ch_1',
    auth: { uid: 'userA', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Non-owner update on public share rejected',
    path: '/public_shares/share1',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Private share read by non-owner rejected',
    path: '/public_shares/share_private',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
