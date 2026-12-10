# Backup, Restore & Operational Readiness

This document describes the local validation procedure and the recommended operating procedure for a future controlled pilot. It does **not** authorize pilot or production deployment.

## Backup architecture

- Engine: PostgreSQL-native logical backup using `pg_dump -Fc` (custom format).
- Backup tooling runs **inside the disposable PostgreSQL container** via `docker exec`.
- Credentials are never placed in `docker` arguments or logs. The password is read from stdin into `PGPASSWORD` inside the container.
- Backups are copied to `BACKUP_DIR` (default `backups/`) with mode `0600` where supported.
- Each backup produces three files: `<name>.dump`, `<name>.sha256`, `<name>.meta.json`.
- The script refuses to overwrite any existing output file.
- Backup integrity is checked with `pg_restore -l` before the file is copied out, and the SHA-256 checksum is recorded.

## Required environment

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Source database; must be explicitly supplied and non-local |
| `PG_CONTAINER` | Name of the already-running disposable PostgreSQL container |
| `PG_DISPOSABLE_DBS` | Comma-separated allow-list of disposable database names |
| `ALLOW_NONLOCAL_DB=1` | Required confirmation for non-local database access |
| `NODE_ENV` | Must not be `production` for these local scripts |
| `BACKUP_DIR` | Optional backup destination (default `backups/`) |
| `BACKUP_NAME` | Optional backup name (default timestamped) |
| `BACKUP_FILE` | Restore input (`.dump`) |
| `RESTORE_DATABASE_URL` | Empty disposable restore target |

Production execution is unconditionally blocked by `scripts/db-safety.mjs`. These scripts must never be pointed at production or shared databases.

## Backup procedure

```powershell
$env:DATABASE_URL = '<disposable postgresql:// URL>'
$env:PG_CONTAINER = '<container name>'
$env:PG_DISPOSABLE_DBS = '<source-db>,<restore-db>'
$env:ALLOW_NONLOCAL_DB = '1'
$env:NODE_ENV = 'test'
npm run db:backup
```

The command verifies the container, database allow-list, guard, backup file creation, dump listing, and checksum. It prints the backup path, SHA-256, and byte count.

## Restore rehearsal

Never restore over an existing database. Create a separate empty disposable database first.

```powershell
$env:RESTORE_DATABASE_URL = '<empty disposable postgresql:// URL>'
$env:BACKUP_FILE = '<path to .dump>'
npm run db:restore
```

Restore steps:
1. Verify backup checksum sidecar.
2. Verify target database is on the disposable allow-list.
3. Verify the target has zero public tables; otherwise abort.
4. Copy the backup into the disposable container.
5. Run `pg_restore --no-owner --no-privileges`.
6. Remove the container-side temporary file.

## Backup verification

- `pg_restore -l <backup>` must list dump contents.
- SHA-256 sidecar must match the backup file.
- After restore, run:
  - `npm run db:verify`
  - `npm run db:rehearsal:verify`
- `db:rehearsal:verify` checks tenant count, tenant scoping of all rows, billed/collected totals, audit records, and required indexes.

## Representative rehearsal data

`npm run db:rehearsal:seed` populates two tenants, two tables, one menu item, one served order worth Rp 24.000, one PAID cash payment, and one audit record. It refuses to run on a non-empty database.

## Retention recommendation (proposed, not tested guarantee)

- Keep at least 7 daily backups and 4 weekly backups in a separate storage account or bucket.
- Retain monthly backups for 12 months if storage cost permits.
- Delete backups according to a documented schedule; never delete the newest verified backup.
- Rehearse restore at least monthly and after every migration toolchain change.

## Encryption recommendation

- Encrypt backup files at rest with a key managed outside the application repository.
- Use TLS for transport to backup storage.
- Do not commit backup files, checksums with sensitive metadata, or credentials.
- Restrict backup directory access to the operator account.

## Recovery checklist

1. Confirm incident scope and declare the database disposable target for rehearsal.
2. Select the newest verified backup and confirm its SHA-256.
3. Create a fresh empty database; never overwrite an existing one.
4. Restore with `npm run db:restore`.
5. Run `npm run db:verify` and `npm run db:rehearsal:verify`.
6. Run the PostgreSQL concurrency suite against the restored target if it is a validation database.
7. Record timings and discrepancies.
8. Only after approval, switch application configuration to a restored environment.

## Failure scenarios

- **Application deployment failure:** roll back application code; database migrations are additive in this stage.
- **Failed migration:** do not edit an applied migration; restore from the most recent verified backup into a fresh database and reapply migrations in order.
- **Corrupted backup:** verify checksum; fall back to the previous verified backup.
- **Database connectivity loss:** `/health` returns HTTP 503 with `database: down` and logs a redacted error with the request ID.
- **Partial restore:** discard the disposable target and restart from a fresh empty database; never reuse a partially restored target.

## Monitoring

- `GET /health` reports process uptime and database connectivity only.
- Structured request logs include method, redacted path, status, latency, request ID, and service name.
- Public capability tokens are redacted from logged paths.
- Health responses contain no credentials, database URLs, table names, payment details, or internal errors.
- No external monitoring service or paid subscription is introduced.

## Proposed targets (not tested guarantees)

| Target | Proposed value |
|---|---|
| RPO | 24 hours for early pilot; 1 hour if WAL/archiving is added later |
| RTO | 4 hours for a rehearsed logical restore |
| Restore rehearsal | Monthly, and before any pilot |
| Backup verification | Every backup |

These are planning targets, not measured service-level guarantees.

## Explicit prohibition

These scripts are local validation tools. Do not use them against production, real customer data, shared databases, `dev.db`, `test.db`, `warkop_validation`, or any existing database.
