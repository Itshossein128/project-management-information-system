▶ sync operation acknowledgements (US3 / T031)
  ✔ posts the versioned collection with a trailing slash (0.734034ms)
  ✔ matches acknowledgements by operation id, not response order (0.71994ms)
  ✔ retains operations when results are missing, duplicated, unknown, or inconsistent (0.168815ms)
  ✔ retains create success without a server target mapping (A.8.02) (0.210212ms)
  ✔ retains success with contradictory client/server mapping (A.8.02) (0.158321ms)
✔ sync operation acknowledgements (US3 / T031) (2.911938ms)
ℹ tests 5
ℹ suites 1
ℹ pass 5
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 111.068101

---

# Phase 7 convergence verification — 2026-12-07

Checkout `40a463f3` (`develop`) + working tree.

1. Focused `syncOperations.test.ts`:

```bash
node --experimental-strip-types --test apps/web/src/app/lib/__tests__/syncOperations.test.ts
```

Result: **6/6 passed** (1 suite, 0 failed, 148.31 ms, exit 0), including:
- `posts the versioned collection with a trailing slash`
- `matches acknowledgements by operation id, not response order`
- `retains operations when results are missing, duplicated, unknown, or inconsistent`
- `retains create success without a server target mapping (A.8.02)`
- `retains success with contradictory client/server mapping (A.8.02)`
- `acknowledges updates and deletes addressed by a local row id`

2. Full 5-file offline frontend unit suite (`syncOperations`, `offlineRowRetry`, `offlineClaims`, `offlineHydration`, `offlineConflictResolution`):

Result: **15/15 passed** (5 suites, 0 failed, 238.58 ms, exit 0).
