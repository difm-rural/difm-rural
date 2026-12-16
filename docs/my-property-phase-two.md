# My Property Phase 2

## Release and rollback

Apply `20270106090000_property_week.sql` before publishing either client. The migration adds default-off preferences to the existing protected maintenance settings and schedules the internal weekly queue. Existing reminder preferences stay unchanged. The existing notification webhook handles delivery. No additional email campaign or assistant permission is required.

To pause Monday summaries independently of the clients, deactivate the cron job named `my-property-weekly`. Keep the preferences and activity records when rolling back a client.

## Verification

- Run `npm test` and `npm run check:assistant-access`. The database suite runs the weekly queue fixture on a disposable PostgreSQL instance. Never replay the fixtures against a member database.
- In My Property → Settings enable Monday summary. Check a second device reflects it on refresh. Verify maintenance phone alerts can be changed independently. A Monday morning notification contains counts only and opens This week. Check a quiet account receives none. This week is also available on demand and covers overdue work and the next seven calendar days including today in New Zealand.
- Add → Quick entry saves a note, purchase or delivery using the owner's manual Inbox and review functions. Leave a possible duplicate pending for review. Confirm that suggestions from assistants still require a separate owner action.
- Open My Suppliers, record a delivery, then check the quantity carried into the next draft. Inspect the email draft without sending. A matching item needs three distinct past or current dates for an estimate. Each supplier, item title and event type is separate. The calculation uses the average number of days between those dates. An estimate does not create a reminder or an order.
- Use Plan reorder reminder to review a suggested date and contact. Check cancel leaves the calendar unchanged.
- History combines completed work and accepted dated activities. Search notes or a supplier, open a result and verify that linked work appears once. Recorded work costs exclude purchases and deliveries.
- Search Assets for a tractor. Update a reading and check the service target, remaining hours and meter check date. The progress bar uses the last eligible work reading as its baseline, or zero if unavailable.
- Check a seasonal suggestion on a configured area. Plan reminder opens an editable draft. Hide this season persists across devices and through New Year for summer.
