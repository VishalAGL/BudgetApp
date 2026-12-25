# Private AirLife Budget Portal

The portal runs separately from MIS. The backend uses Python 3.11+ and SQLite, and the
browser uses the bundled chart and workbook libraries. This release is a pre-deployment
build. The pilot uses synthetic data and simulated identities.

## Run and verify locally

Run from the project root:

```sh
python3 tests/test_private_portal.py
python3 tools/run_private_pilot.py
```

| Pilot URL | Role |
| --- | --- |
| http://127.0.0.1:8766/#upload | Contributor A |
| http://127.0.0.1:8767/#upload | Contributor B |
| http://127.0.0.1:8768/#review | Division approver |
| http://127.0.0.1:8769/#review | Finance admin |

Use `samples/sample_upload_valid.xlsx` with Contributor A. Contributor B is assigned a
different owner in the same division. Open the approver's page, review the submission,
then approve it. The owner will see the saved approval. The finance admin can edit a
division date in **Approvals → Due dates**. The pilot DB is temporary and the listener is
bound to loopback. Keep this command for synthetic tests.

## Deploy behind AirLife sign-in

1. Host the WSGI entry point `server.wsgi:application` on a private upstream listener
   behind AirLife's HTTPS authentication gateway. Use AirLife's existing company
   sign-in and server-side session handling. Configure the gateway and WSGI host
   together so a verified company identity is passed as WSGI `REMOTE_USER` for
   every request. Use a stable identity, such as the tenant ID and object ID joined
   by a colon. A browser-supplied header or query parameter must never set
   `REMOTE_USER`. Restrict direct access to the WSGI listener and strip untrusted
   identity headers at the gateway. The app returns 401 without an identity and
   403 for a signed-in identity outside the account map.
2. Route all portal URLs through the WSGI app, including HTML, assets and
   `/data.json`. The app serves a minimal asset allowlist and filters data by
   authenticated scope. Serving the repository root with a separate static server
   would bypass this design. The inherited Dockerfile is for synthetic preview only.
3. Set these environment variables in the service configuration.

   | Setting | Value |
   | --- | --- |
   | `AIRLIFE_BUDGET_ORIGIN` | Exact HTTPS origin of the portal, with no route or trailing path |
   | `AIRLIFE_BUDGET_DATA` | Absolute path to Finance's validated baseline JSON outside the repository |
   | `AIRLIFE_BUDGET_ACCOUNTS` | Absolute path to the account map outside the repository |
   | `AIRLIFE_BUDGET_DB` | Absolute path to the SQLite file on a private, persistent local volume |

   Example account map with placeholders:

   ```json
   {
     "<verified-identity-1>": {"name":"Assigned contributor","role":"contributor","pairs":[["India Helium","Owner name in baseline"]]},
     "<verified-identity-2>": {"name":"Division approver","role":"approver","divisions":["India Helium"]},
     "<verified-identity-3>": {"name":"Budget administrator","role":"admin"}
   }
   ```

   Each division/owner pair is assigned to one contributor account. Approvers can
   view and decide submissions in assigned divisions. Viewers can read assigned
   divisions and cannot submit. Admins have group visibility and can edit due dates.
   Reviews of pending submissions are revision-checked and transactionally
   write both the approved scope and the decision with audit history.
4. Start with the synthetic baseline and pilot identities mapped to actual AirLife
   accounts. Verify authentication at the gateway, scope across two contributors,
   division-limited review, account removal, backups and restores, and that a browser
   cannot reach the upstream directly. Keep the database and its backups in private
   storage with operating-system access limited to the service and authorized
   operators. Use SQLite's backup API or a consistent storage snapshot. This
   deployment uses one host and one database. Plan a shared database if multiple
   application hosts are required.
5. Have Finance check the real baseline against the approved source model and the
   group-share view before import. Check that status, evidence and comments attached
   to any line contain only information the assigned role may read. Verify the
   owners and division mapping and record the approved due dates and source. When
   importing a deal such as Corning, use the relevant line's
   `commercialStatus: "Offer pending"`. It still counts as allocated where the
   real customer and accountable owner are present. Use `"Confirmed"` only when
   Finance has evidence of acceptance. The example data contains no live deals.
6. Test with an approved employee workbook and confirm the backend reads the correct
   approved data after restart. Use dependency versions cleared by AirLife IT before
   enabling uploads for employees. The export originally bundled SheetJS 0.18.5.
   Protect the portal with AirLife's authorized network access and HTTPS.

## Feature boundaries

- The private portal supports scoped baseline reads, owner uploads and online
  entry, approval and requests for changes, audit entries, and division due dates.
  The database holds validated row values and the submitted filename. It does
  not store the original workbook.
- FY28 actuals are read from the Finance baseline under optional `act28`, using the
  same row format as `act27`. The first month is index 0 (April 2027). Keep it empty
  until figures are ready. Restart the service after an approved baseline refresh.
- The scenario calculator remains available as a preview. Saving scenario proposals
  and approving changes to top-down targets are not enabled in this private build.
- One contributor account can have multiple assigned pairs. Each submission covers
  one pair, and one submission per account can await review at a time.
- Approvals replace all existing lines for the submitted division/owner pair.
  Review the workbook preview for removals before approving.
- Audit events are append-only through the portal. Server and database administrators
  can access the database directly. Store backups and retain them under AirLife's
  finance and IT procedures.
