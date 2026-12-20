# My Business

Providers open **My Work → Manage my business**. Private diary entries belong to the signed-in provider. A customer link identifies who the work is for and does not give that customer access to the diary.

## Today

**Today** prioritises the next timed visit in New Zealand time, then flexible work. Earlier visits stay available until closed. Expand private notes as needed. For today's private visits, use **Reschedule** to change the time or **Rain delay** to move to another day. Confirm changes directly with the customer. Rural Connections jobs and bookings open their existing agreement screens.

**Needs attention** lists due follow-ups, billing counts, services and renewals due now and earlier open work. Expand **To arrange** for unscheduled work. Use **Schedule** for week, month and completed work, **Customers** for customer records and follow-ups, **Billing** for financial details and **More** for operations and business settings.

## Customers

Open **My Business → Customers → My Customers**. Search by name, property name, address, phone or email. Private customers and Rural Connections members share one directory. Their identities stay separate even when names match. Accepted jobs and confirmed bookings can bring a member into the directory before the first completed job.

Open a customer to see their next and last visits, outstanding invoice balance after payments, upcoming and completed work, follow-ups, billing, photos, equipment and private notes. **New quote** creates an unscheduled private work record for that customer. Calling and SMS use private contact details when available. Member messaging opens a job or booking conversation.

Use **Add property** for each site. Store a name, address, entrance, access instructions, hazards, preferred contact and requirements. **Add work here** links the site and fills in the work location. The visit card highlights hazards and keeps other access notes collapsed. Property instructions stay private and out of customer documents. Future repeats retain the site.

### From a Rural Connections job

An accepted provider can select **Create business record** on an accepted, in-progress or completed job. Review the draft and save it. The record uses the authorised title, customer, general area, confirmed appointment or completion date when known, and a fixed agreed amount when available. It does not infer totals from hourly rates, copy restricted coordinates or update the marketplace job. The original job remains linked. Reopening it finds the existing record. A database uniqueness constraint prevents simultaneous imports creating two records. Repeats do not inherit the job link.

Apply the customer management migration before releasing clients. The full owner-only diary includes customer properties, photo record IDs and completed work. Compact Home omits these details. The existing encrypted offline queue handles customer properties and work changes.

## Fieldwork

1. Open a private visit on **Today**. **Directions** opens Google Maps with the work location or the saved customer address. **Call** and **Message** open the phone or SMS app when a suitable private number is available. These links require a compatible device.
2. **Start work** saves the start time. In-progress work stays on Today across midnight. Use **Photos, notes & hours** to record private notes, actual hours in decimal form (e.g. 1.5 for 90 minutes) and materials. Enter actual hours yourself to account for breaks.
3. **Finish work** also works without starting the visit first. Check the work date. Optionally add a customer-facing work description, hours, materials, before and after photos and a final agreed charge. **Save and finish** completes the visit. **Prepare invoice** completes it and opens a separate draft using the agreed price unless an invoice already exists. **Schedule next visit** completes it and opens the existing repeat or a new date and time draft. Cancelling the second form leaves the original visit completed. Nothing is automatically sent or charged.
4. Revisit saved work in **Schedule → Completed**. Hours, materials, private notes and photos stay out of customer document previews. Photos save separately, even if the form is cancelled. Remove photos before deleting the work entry.

Apply the business fieldwork migration before releasing clients. It adds three columns to the protected diary and a private business-work bucket for JPEG, PNG and WebP photos up to 10 MB each. The app supports camera and library photos.

## Working without coverage

Before leaving coverage, sign in and open My Business on each device. Wait for **Up to date**. On the web, bookmark **/my-business** in the same browser. Offline reopening needs a secure browser with service workers, IndexedDB and a restorable signed-in session. On a shared device, sign out before switching users. Reconnect to sign back in if the session expires.

- The last synchronised diary, including scheduled marketplace appointments, is available locally. Opening a live job or booking, deleting server records, viewing uploaded photos and sending messages still need a connection.
- The current form saves as a private device draft as you type. Wait for **Draft saved on this device** before leaving. Reopening restores that draft. Cancelling asks before discarding edits. Drafts never sync until you save.
- Start work, record hours, finish a private visit, save an invoice or add a customer offline. Photos are queued separately. The pending count includes every saved change and queued photo. Server-generated repeats appear after sync.
- Keep My Business open or reopen it when connected. It retries on return, with periodic checks while in use. **Sync now** retries immediately. Keep the device and its site data until **Up to date** appears. Clearing storage or uninstalling can erase unsynced work.
- **Review needed** compares the device and online versions. Replacing online values requires an explicit choice and a fresh revision check. Discarding drops pending edits for that entry. If the server deleted an entry, record any details you need before discarding.
- Local snapshots, the active draft and pending photo bytes are encrypted per account. The app keeps keys in SecureStore and the browser uses a non-exportable Web Crypto key in IndexedDB. The service worker caches only a credential-free shell and its static assets. Data stays local across sign-out for the same account to recover. This does not protect against someone already using an unlocked, signed-in session.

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
