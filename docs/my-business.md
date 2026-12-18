# My Business

Providers open **My Work → Manage my business**. Private diary entries belong to the signed-in provider. A customer link identifies who the work is for and does not give that customer access to the diary.

## Today

**Today** prioritises the next timed visit in New Zealand time, then flexible work. Earlier visits stay available until closed. Expand private notes as needed. For today's private visits, **Finish visit** records the work date and optional work note. **Rain delay** moves the visit to a later date. Confirm changes directly with the customer. Neither shortcut messages anyone. Rural Connections jobs and bookings open their existing agreement screens.

**Needs attention** lists due follow-ups, billing counts, services and renewals due now and earlier open work. Expand **To arrange** for unscheduled work. Use **Schedule** for week, month and completed work, **Customers** for customer records and follow-ups, **Billing** for financial details and **More** for operations and business settings.

## Roadmap

| Phase | Scope |
| --- | --- |
| 1 · Business foundation | Home, setup, customers, today, week and external jobs |
| 2 · Repeat business | Recurring work, follow-ups, calendar, reminders and customer records |
| 3 · Business administration | Quotes, work records, invoices and payment tracking |
| 4 · Business operations | Equipment, compliance, geographical scheduling and reporting |

## Phase 3 walkthrough

1. Set the business name. In **My Customers**, add work for a private customer or someone you previously worked for through Rural Connections. This creates a separate private entry. It leaves marketplace jobs, bookings and payment status unchanged.
2. Open **Quote**. Enter the amount, date, reference and customer-facing scope. Review the preview. Save the entry. Once agreed directly with the customer, use the quoted amount or enter the agreed price separately.
3. Enter the actual date and work carried out under **Work record**. Keep access instructions and internal comments in **Private notes**. Mark the work complete. A completed entry with an agreed price and no invoice appears under **To invoice**.
4. In **Invoice**, enter the invoice total, unique number, issue date, payment instructions and optional due date. Work carried out appears on the invoice. Use **Print / Save PDF** or **Copy text** on web, or **Share text** in the app. Sharing uses the current preview. Save edits separately. Documents are generated from current details and are not archived snapshots.
5. Record the cumulative amount received directly from the customer. **Paid in full** fills in the total. Save to update **Billing**. Overdue means a positive balance past its due date in New Zealand. The overdue amount is already included in outstanding. Received includes partial payments. Totals cover all private work in NZD, regardless of filters.
6. Check that repeating work starts without the last visit’s billing details. Verify that the customer, another provider and an assistant token cannot read the private record.

Billing uses one quote and invoice per entry. There is no automatic dispatch, payment processing or tax calculation. Apply the database migration before releasing either client.

## Phase 4 walkthrough

Open **My Work → Manage my business → More**. Use **Today** to return to Today.

- **Equipment** records a vehicle, machine or tool, its reference, next service date and private notes. Select **Add work** from the equipment row to preselect it on a private job. One machine can be linked per entry. A same-day warning allows back-to-back visits. Repeat visits keep the area and equipment. The equipment diary lists linked visits and renewals. Remove those links before deleting the machine.
- **Compliance** records provider-entered renewal dates for licences, inspections or insurance. A renewal can optionally be linked to equipment. After servicing or renewing, update the date and notes. These records do not verify compliance.
- **By area** groups open visits for the selected Monday–Sunday week with work still awaiting a date. Enter a town or area on private work. Accepted marketplace jobs use the available general area. Bookings without a known job site appear under **Area not set**. Matching ignores case and extra spaces. **Plan for** proposes the earliest remaining visit date in the same named area that week. Review and save the private job to accept it. There is no routing service or automatic change to customer arrangements.
- **Reports** uses private diary entries. Completed jobs use the date worked, falling back to the scheduled date. Customer counts use distinct linked customers. Invoice totals are in NZD for invoices dated in the selected month. Received and outstanding reflect current balances on those invoices, including later payments. Undated entries are flagged separately. Open individual entries to correct dates.

Services and renewals appear on their dates in the schedule and calendar. Today also surfaces overdue items and the next 30 days. Enable **Renewal reminders** in business settings to receive a generic morning notification in New Zealand time 30 days before, seven days before and on the due date. The existing daily dispatch combines reminders into at most one notification per day. Phone notifications require device permission.

Apply the operations migration before updating clients. The new private tables exclude assistant tokens, and equipment links require matching owners. Customer documents, compact Home summaries and lock-screen notifications omit equipment references and compliance details.
