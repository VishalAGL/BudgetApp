# AirLife Budget FY2027–28 — private-server release candidate
**Status:** Local build, not deployed; no company identity or real financial baseline verified. Start with synthetic data on an isolated staging URL, then commission the production URL after owner/Finance approval.

## Ask AirLife IT to provide
- A persistent single-host VM/server (Linux or equivalent), Python 3.11+ WSGI service under a dedicated non-admin account.
- HTTPS DNS, e.g. `budget.<company-domain>` (example only), company's TLS certificate and existing Microsoft Entra ID authenticated gateway. VPN/internal routing if staff only require private access.
- Company tenant, enterprise application, assignment required, approved pilot users/groups and MFA/Conditional Access under company policy. No personal logins or public access. IT retains credentials.
- Auth gateway must validate sign-in/token issuer, tenant, audience and expiry, enforce session and logout, then provide a verified stable identity (tenant ID + object ID recommended) as WSGI `REMOTE_USER` on EVERY request. Strip incoming identity headers and disallow direct upstream access. Use an IT-approved WSGI integration (e.g. Apache mod_wsgi with authenticated REMOTE_USER) — a plain reverse proxy or public gunicorn listener is insufficient. Never add a client-controlled identity header or expose the demo server. Confirm timeout and logout behavior.
- Local filesystem private service data directory and secure backups. No network share or SharePoint sync folder for a live SQLite database. Set OS ACLs/permissions, encrypted disk and encrypted secure backup destinations; don't expose database, baseline or account map in web root or logs.
- Maintain reviewed owner/approver assignments and disable leavers promptly.

## Configure and stage
1. Extract this ZIP as application code, not the web document root. Use `server.wsgi:application` as WSGI entry point. No dependency on GitHub, Claude Code or third-party cloud database. The server uses Python standard library; browser libraries are bundled. The original Dockerfile, npm preview and tools/run_private_pilot.py are **local synthetic demonstrations only**.
2. Copy a Finance-approved baseline JSON into a private directory. The included web/data.json is synthetic; it must not be presented as actual FY28 budget. Finance should set up approved owner names/divisions and validate targets, currency, units, customer mappings, group shares, and dates. FY28 actuals are not available before the year starts; never label unapproved data as approved actuals.
3. Create the private accounts JSON with stable verified identity keys and appropriate roles. Example only:
   ```json
   {
     "TENANT_ID:MAHESH_OBJECT_ID": {"name":"Mahesh","role":"contributor","pairs":[["Packaged Gases (IN)","Mahesh"]],"sales_intake":true},
     "TENANT_ID:REVIEWER_OBJECT_ID": {"name":"India reviewer","role":"approver","divisions":["Packaged Gases (IN)"]},
     "TENANT_ID:BUDGET_ADMIN_OBJECT_ID": {"name":"Budget admin","role":"admin"}
   }
   ```
   Names and division strings must exactly match the approved baseline; one assignment per transfill contributor. Only designate transfill-sales employees here; other BU formats and Sourcing are NOT supported by this intake. Approver/viewer accounts see division-level legacy financial data; grant only to authorized people. Admin sees group-wide data. Privileged reviewers use the separate Transfill sales intake link to review plans.
4. Set values from `settings.env.example` in IT's process service config; approval flag is explicit acknowledgement, not a security safeguard by itself. Bind the upstream to private service socket or private interface protected by the verified gateway. All URLs must go through WSGI. Do not serve web/ as a static document root. IT must configure HTTPS, HSTS, cookie protections, request limits, monitoring, and security updates in its gateway.
5. Run local tests from application root: `python3 -m unittest discover -s tests -p 'test*.py'`. Start staging only through IT-approved identity integration. No actual Entra app configured by this release.
6. Staging acceptance: verify real company login/MFA and logout; unauthorized/disabled user denied, identity spoof denied, upstream cannot be reached, cross-owner and cross-division requests denied. Use disposable synthetic workbook; check GHe and LHe upload, missing/invalid row behavior, management approval and reload; test full integration with the actual browsers and rates/concurrent submissions. Review legacy dashboard separately against the approved Finance baseline. Do not open to employees until data and permissions pass. 
7. Schedule daily online backups using the command below and test quarterly restore (and before launch). Define retention, access policy, RPO/RTO and alerts with IT. Restore to a new private path and compare records and audit trail before swapping the service configuration during a maintenance window.
   ```sh
   python3 tools/backup_db.py /private/budget/budget.sqlite3 /private/backups/budget-YYYY-MM-DD.sqlite3
   ```
   Also back up baseline JSON, account map and exact deployed application version securely.
8. Pilot with a small allowed group: one transfill contributor (Mahesh) and authorized management after sign-off. Management transfers reviewed monthly physical demand and sales totals manually to Sourcing and management workbook. Shailesh's Sourcing template stays separate; no automatic SharePoint pickup, sourcing integration, master calculations or SCM pricing sync. Expand after testing and validating other business-unit templates.

## What is distinct
- Cost-bearing legacy portal is for authorized management only in production; the employee mode is a standalone, revenue-only intake. It recalculates monthly GHe Sm3, LHe litres and INR sales from workbook inputs, never sums unlike physical units, and retains blanks. The review page and the legacy dashboard are distinct; approval here does not replace approved legacy budget rows. No assigned target is imported from the workbook. The template has no customer sales history.
- Only row values, filename, and review record are saved; original workbook contents are not uploaded/stored. Audit history includes submitted values; access is restricted at the service/DB level. Resubmissions overwrite the current plan after review, and history remains in audit; export/approved-version reporting is not yet built.
- Backend synthetic test coverage includes scoped auth, decision revisions, audit, DB backup/restore, revenue/volume and missing or invalid input. The actual blank workbook was read with the bundled SheetJS parser; a disposable in-memory GHe/LHe example produced separate volumes and INR 35,000, with May blank. Full browser file-selection/upload and UI acceptance, actual gateway, deployment, representative Finance reconciliation, load testing and a security review remain necessary.

## SQLite vs PostgreSQL
SQLite is deliberately retained for initial one-host pilot. Low-write budget collection and approvals can serialize; no independent database engine or database credentials are necessary. Do not use SQLite for multiple independent app servers, or configure multiple hosts to write the same network filesystem. If concurrent write contention, multiple app hosts, high availability or an IT policy requires PostgreSQL, use PostgreSQL sooner.
SQL operations and transactions are isolated in server/store.py. Both generic docs and audit store JSON payloads; migration includes defining PostgreSQL tables and identity/sequence, adapting placeholders/transactions and replacing SQLite-specific BEGIN IMMEDIATE with appropriate concurrent write locking and revision checks. There is no automatic migration yet. Establish a tested exporter/importer, stop writes, back up, copy validated records and audit IDs, compare scope totals and approvals, test concurrency/auth and rollback on staging, then cut over. Baseline and accounts files stay separate.
