# Local staging checklist

A throwaway copy of the platform on this PC, built from any branch, with made-up data. It cannot reach the live database.

## When to use it

Before merging a pull request that does any of these:

- **Ends access:** removing a member, withdrawing an intern, archiving an institution, expiring a subscription.
- **Changes roles or permissions:** appointments, deputies, coordinators, entitlements, who can see or do what.
- **Touches payments:** prices, balances, instalments, receipts, access unlocked by payment.

Also use it for migrations that change or delete existing data.

## One-time setup

1. Download the MariaDB **ZIP package** for Windows from <https://mariadb.org/download/> and unzip it into `C:\Users\<you>\paeds-staging\`.
2. Node, pnpm and git must already work, as for normal development.

## Start

From any checkout that has `scripts/staging/`:

```powershell
pnpm run staging my-branch-name
```

A pull request number also works (`pnpm run staging 1754`). The command:

1. puts the branch in `paeds-staging\worktrees\<name>`, leaving your own folders alone;
2. installs packages;
3. builds an empty database by replaying the migrations, then fills any gap from `drizzle/schema.ts`;
4. seeds a made-up hospital ("Paeds Resus QA Test Institution"), a second one, three departments, IERS and CPD Portal, and test users;
5. starts the app on <http://localhost:3200> and prints the password.

Allow about 10 minutes. The password is random per PC and is kept in `paeds-staging\staging-password.txt`.

| Sign in as | To act as |
| --- | --- |
| `admin@staging.test`, `admin2@staging.test` | Institution administrators |
| `platform@staging.test` | Platform administrator |
| `qa.department.head@paedsresus.test`, `qa.deputy.department.head@paedsresus.test` | Departmental head and deputy |
| `qa.institutional.erco@paedsresus.test`, `qa.institutional.cpdco@paedsresus.test` | ERCo and CPD Coordinator |
| `qa.duty.nurse@paedsresus.test` | Nurse with a duty awaiting acceptance |
| `paeds.nurse1@staging.test`, `newborn.nurse1@staging.test` | Staff in another ward |

## Reset and stop

| Need | Command |
| --- | --- |
| Fresh database (throws away your test changes) | run `pnpm run staging <branch>` again |
| Restart the app, keep the data | `pnpm run staging <branch> --keep` |
| Stop the app | Ctrl+C |
| Stop the database | `pnpm run staging --stop-db` |
| Port 3200 is busy | add `--port 3201` |

If the app was closed some other way and port 3200 stays busy, find the process with `netstat -ano | findstr :3200` and end it in Task Manager.

## What to report

Put this in the pull request:

- Branch and commit tested.
- Who you signed in as, the pages or actions used, and what happened.
- For access or role changes: what the affected person **can no longer** do, and that others are unaffected.
- What was **not** tested.
- From the build report (`paeds-staging\reports\<name>.json`): any new `replayFailures`, anything in `addedFromSchema` that this branch should have migrated, and any `gapFailures`.

A column or table from your branch appearing in `addedFromSchema` means the pull request changed `drizzle/schema.ts` without a working migration. **Production would not get it.**

## Limits

- MariaDB on Windows, not the production MySQL. It is not proof that a migration runs on production.
- No M-Pesa, email, file storage or AI keys, so those actions fail or do nothing here.
- Scheduled jobs are off.
- The database starts empty apart from the seed, so migrations are not tested against real existing data.

## Known gaps in the migrations (16 December 2026)

- `apply-0154-email-bound-access-codes.mjs` cannot run: it imports `resolveDbConfig`, which does not exist.
- `apply-0049` and `0043_certain_baron_zemo.sql` report "already exists"; this is harmless.
- Some tables and columns, including `users.passwordHash`, exist only in `drizzle/schema.ts`; the build report lists them.
