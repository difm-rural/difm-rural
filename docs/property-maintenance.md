# My Property and maintenance

Open **My Property** from Home in property mode or the web console menu. The mobile destination is `Home > MyProperty`. The console route is `/my-property`.

## Release

1. Apply [maintenance](../supabase/migrations/20261230090000_property_maintenance.sql) followed by [standalone assets](../supabase/migrations/20261231090000_standalone_property_assets.sql) before publishing either client. No existing member gets demo records. A primary property ID is created on the first save.
2. In a test environment, sign in as a property owner with a named Property Map and a service marked Sorted. Verify the name and asset choices, including a service with a private contact. The calendar also works with no map or network.
3. Open **Set maintenance reminder** from that service or a completed requester job or booking. Review the suggested task, person and date before saving. Opening a shortcut for an existing active source shows that task. Scheduling never posts a job or contacts a provider.
4. Try a one-off task and a repeating task on both platforms. Check day selection, whole-month timing, rescheduling, reminder snooze and overdue filtering. Complete a task with a cost, then refresh the second device. Check the work history, the new due date and the unchanged Property Network status.
5. Try to complete a stale copy. Confirm that the client asks for a refresh and that only one history entry was added. Check a different account sees none of the first member's data.
6. For a client rollback, restore the previous app and web versions. Leave the additive tables in place to retain member records.

## Behaviour

- **My Property → Add asset** creates private equipment without a pin or task. Only a name is required. The area defaults to Machinery. Make and model and private notes stay on the asset. Reopen it to edit it or remove it when no tasks or completed work are linked.
- Each saved asset has its own ID. Two tractors with the same name keep separate histories. A typed name or mapped feature with the same label stays separate.
- Dates are Auckland calendar dates. Due soon covers today through 14 days ahead. Flexible months use the last day of the month. A scheduled recurrence skips missed cycles and keeps the original day where it exists. A completion-based recurrence starts at the actual completion date.
- Reminders appear in the app and console when the member returns. Snooze hides the reminder for seven days without moving the due date. The reminder setting does not enrol anyone in push, email or seasonal campaigns.
- History is a private snapshot with optional NZD cost and notes. Completing a task writes the snapshot and advances or removes the active task in one transaction. Removing an active task keeps previous work. Costs are user records, never payment instructions.
- **My Property → Property assets** lists saved map features and named equipment from maintenance. Open one to review upcoming tasks, completed work and recorded costs. Add maintenance or log past work there to preselect that asset. On the map, expand a saved feature under **Mapped features** and choose **View maintenance and history**.
- New links use the feature ID. The calendar shows renamed features under their current names. Completed records retain their saved labels. Removing a map feature keeps its maintenance records. Identically named features remain separate. Entries with only a typed name are grouped by that name, ignoring case and surrounding spaces. To connect an existing upcoming task, edit it and select a saved asset. Older completed records stay unchanged.
- Asset links use the existing private maintenance details field. Map coordinates and contact phone numbers are not copied into tasks. Provider and contact links use existing profile and contact records.
- The first release uses one primary property per owner. Multiple property selection, sharing, file uploads, calendar sync and background alerts are outside this release.

## Verification

Run [standalone asset checks](../tests/standalone-assets.sql) in a disposable migrated database. They cover first save without a map, renaming, stale edits, account separation and protecting linked history.

The shared calendar and model tests are in [maintenance.test.mjs](../tests/maintenance.test.mjs). Run the root test suite with `npm test`. Run [property-maintenance.sql](../tests/property-maintenance.sql) only on a disposable database with Supabase auth roles after the migration. It uses synthetic users inside a rolled-back transaction.

The separate [interactive design prototype](prototypes/my-property.html) uses fictional data and browser storage. No prototype records are imported.
