# My Business

Providers open **My Work → Manage my business**. Private diary entries belong to the signed-in provider. A customer link identifies who the work is for and does not give that customer access to the diary.

## Today

**Today** prioritises the next timed visit in New Zealand time, then flexible work. Earlier visits stay available until closed. Expand private notes as needed. For today's private visits, use **Reschedule** to change the time or **Rain delay** to move to another day. Confirm changes directly with the customer. Rural Connections jobs and bookings open their existing agreement screens.

**Needs attention** lists due follow-ups, billing counts, services and renewals due now and earlier open work. Expand **To arrange** for unscheduled work. Use **Schedule** for week, month, map, rain delays and completed work, **Customers** for customer records and follow-ups, **Billing** for financial details and **More** for operations and business settings.

## Rural scheduling

Open **Schedule → Rain delay** to move up to 100 unstarted private visits from one date to a later day. The shortcut on Today preselects that visit. Check existing appointments, shared equipment, identical starts and overlapping time windows. Allow for travel and visit duration yourself. Review each customer draft and edit, copy or share it before leaving. Messages are temporary and never sent automatically. Confirming moves the diary entries and keeps their times. Confirm agreements directly with customers.

Batch confirmation needs a connection and a synced diary. The app checks the latest schedule, then the database moves every selected visit in one transaction. A changed revision cancels the batch. Offline, Today still supports moving a single private visit. Marketplace jobs, linked records and bookings stay outside the batch. Use the original job or booking to agree changes.

**Schedule → Map** shows a week of visits and work to arrange. Filter by day or tap a marker to see all visits at that point. Add a private pin when editing work by tapping the map or entering latitude and longitude. Private pins stay with the work and its repeats. Changing the customer, property or address clears the pin. Exact marketplace pins are fetched separately with a fresh permission check and stay out of the offline diary. **Locate town centres** looks up the displayed area names in groups of up to 30. Approximate markers are for planning only. Visits without pins remain in the list.

**Combine trips** suggests a date when an unscheduled private visit matches a planned area or has a pin within 15 km of a scheduled pin in a straight line. Review before saving. Directions use a pin or saved address and open an external maps app. Check the route and road conditions before setting out.

Choose **Timing** on private work to keep an exact appointment, use a morning or afternoon window, or leave work waiting for ground conditions, an area visit, customer confirmation or materials. **Any time this week** puts a one-off visit under **To arrange** for the chosen week without creating a Monday appointment. Set a specific date when ready.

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
2. Open **Billing → New quote** or **Customers → New quote**. Review the proposed number, issue date and 30-day validity. Enter a fixed price or add labour, materials, machinery and travel at a unit or hourly rate. To reuse one of the five most recent quotes, start with a blank price. Review copied conditions for customer-specific details. The customer, location and reference are separate.
3. Choose no GST, GST included or add 15% GST. Each line rounds to cents before tax. Add business contact details, GST number if applicable and an optional logo. Review the customer preview. **Save draft** keeps the quote private. **Finalise quote** saves a version for sharing. **Mark sent** records a manual action. Record a decline or select the agreed date and **Accept & schedule**. This uses the same private work entry. Revise an expired quote before accepting it.
4. After work, use **Finish visit → Prepare invoice** to bring across work details, agreed price and any matching accepted quote items. **Billing → New invoice** also works for standalone charges. Review the suggested number, date, 14-day payment due date and instructions. Invoice drafts are excluded from reported revenue and balances.
5. **Issue invoice** saves a version. Share after sync. Web supports downloading PDFs, file sharing where supported, and copying text. The app supports sharing text or PDFs. Older Android builds without Expo Sharing use the system folder picker to save PDFs for attachment. Older iOS builds use the system URL share action. A new native build includes the Expo Sharing module.
6. Record each payment with its date, or choose **Use balance** and confirm **Record payment**. Previously recorded cumulative receipts remain separate. Overdue includes any positive balance after its New Zealand due date. Outstanding includes overdue. Payment arrangements and transfers remain directly between the parties.
7. **Revise** creates a new version when issued. Review the saved versions and verify that subsequent payments, contact edits and job changes leave earlier copies unchanged. Existing invoices from before this release have no archived copy until reviewed and issued. Repeat visits start without billing details.

The owner-only work entry stores the current quote, invoice and dated payments, with append-only snapshots of issued text, logo and layout data rendered by the versioned PDF generator. Deleting the work entry deletes its history. Internal notes, job photos, hazards, locations and access instructions stay out of generated copies. The PDF supports Western European text and Māori macrons. Other unsupported characters must be removed before issuing. No automatic dispatch or payment processing occurs. Apply the database migration before releasing either client.

## Phase 4 walkthrough

Open **My Work → Manage my business → More**. Use **Today** to return to Today.

- **Equipment** records a vehicle, machine or tool, its reference, next service date and private notes. Select **Add work** from the equipment row to preselect it on a private job. One machine can be linked per entry. A same-day warning allows back-to-back visits. Repeat visits keep the area and equipment. The equipment diary lists linked visits and renewals. Remove those links before deleting the machine.
- **Compliance** records provider-entered renewal dates for licences, inspections or insurance. A renewal can optionally be linked to equipment. After servicing or renewing, update the date and notes. These records do not verify compliance.
- **By area** groups open visits for the selected Monday–Sunday week with work still awaiting a date. Enter a town or area on private work. Accepted marketplace jobs use the available general area. Bookings without a known job site appear under **Area not set**. Matching ignores case and extra spaces. **Plan for** proposes the earliest remaining visit date in the same named area that week. Review and save the private job to accept it. There is no routing service or automatic change to customer arrangements.
- **Reports** uses private diary entries. Completed jobs use the date worked, falling back to the scheduled date. Customer counts use distinct linked customers. Invoice totals are in NZD for invoices dated in the selected month. Received and outstanding reflect current balances on those invoices, including later payments. Undated entries are flagged separately. Open individual entries to correct dates.

Services and renewals appear on their dates in the schedule and calendar. Today also surfaces overdue items and the next 30 days. Enable **Renewal reminders** in business settings to receive a generic morning notification in New Zealand time 30 days before, seven days before and on the due date. The existing daily dispatch combines reminders into at most one notification per day. Phone notifications require device permission.

Apply the operations migration before updating clients. The new private tables exclude assistant tokens, and equipment links require matching owners. Customer documents, compact Home summaries and lock-screen notifications omit equipment references and compliance details.

## Connected equipment

Apply the connected equipment migration before releasing either client. Linking is optional. Machines can stay business-only.

1. Open **My Business → More → Equipment → Link My Property asset** or **My Property → Assets → a saved asset → My Business equipment**. Map-only items need a saved asset first. Select an existing machine or create one using the asset name and model. Confirm the one-to-one link. Names stay independently editable.
2. Set the service target and meter check interval on the saved asset in My Property. In **Usage & servicing**, check the meter, remaining hours, service dates and business renewals. Existing business dates stay independent. Clear any duplicate service date manually.
3. Assign the machine to a visit. **Finish visit** accepts optional machine hours and an end reading separately from labour. A 286 h reading against a 500 h target leaves 214 h. Hours used alone never change the meter. Only new readings advance active linked meter tasks, and older or lower readings stay in history. Check readings carefully. Entries are permanent and equipment with history cannot be deleted.
4. **Record use or cost** logs private or business use, fuel, repairs and service expenses. Monthly totals count only logged costs. Property maintenance costs appear separately in history. Record each expense once. An expense does not complete a maintenance task.
5. **Unavailable through** warns when scheduling or rain-delaying work through that date. It does not cancel work.

Link changes, shared history and manual entries require a connection. Visit readings queue offline with the visit. If the link changes before sync, review the conflict, save the visit without the reading and record it against the correct machine.

Unlinking preserves the records and stops future meter updates. The owner-only overview excludes job titles, private notes and customer details. Assistant tokens cannot use the equipment functions or access the log.

## Business reports

Open **My Business → More → Reports**. On a phone, tap **Choose report**. Select **Month** or **Year** and use Previous and Next to change the period. Years run from January through December. Overview compares a month with the previous month and the same month last year, or a calendar year with the previous year. Current periods include records to date alongside full previous periods.

- **Completed work** uses the date worked or the scheduled date if missing. Follow-ups are excluded. **Customers** counts repeat visits by customer record through the period end. **Areas** groups recorded labour hours by work area.
- **Invoices** groups issued invoices by issue date and shows the current balance. **Payments** groups individual payments by payment date. Older receipts without a recorded payment date are flagged separately and never assigned an assumed month.
- **Machine use** includes business hours and costs from the equipment log. Private property entries are excluded. While offline or awaiting sync, only machine readings recorded on diary visits are available.
- **Outstanding** and **To invoice** cover the whole diary, irrespective of the period. Open a row to record a payment or prepare an invoice. Review jobs without agreed charges before invoicing.
- **Forward work** includes dated diary visits and marketplace work from today through 30 days ahead. **Renewals** includes overdue business servicing and compliance as well as those due in that window.

CSV and PDF export the selected report locally. Choose Payments for a dated receipts list and Invoices for issue-date figures. Exports can include customer names, work titles and amounts. Check the selected report before sharing. Customer contact details, site instructions and private notes are omitted. Sync the diary before using an export for year-end records.

## Weekly planning on Web and field visits on the App

**Web.** Choose **Weekly planner** from Today or open **Schedule → Week**. Use Board view for the full week or List view for a narrower screen. Drag an eligible private visit onto a day, or select **Move**, change weeks if needed and select **Move here**. This also works from To arrange and earlier open work.

Review the proposed date and time. Check for overlapping work, unavailable equipment and equipment assigned twice. **Move visit** saves the change. Cancel leaves the diary unchanged. The planner excludes marketplace bookings, linked jobs, follow-ups and started or completed work from quick moves. Confirm changes directly with the customer. When offline, check the sync status after reconnecting.

**App.** Today highlights the current or next visit. Tap a row under **Other visits** to bring its actions to the top. Directions uses a saved entrance pin first and falls back to the visit or customer address. Call and Message use saved contact details.

- Use **Photos, notes & hours** for private field notes and before or after photographs. Photos save separately from text.
- **Type or dictate** focuses the text box. Use the microphone on your device keyboard if supported. Dictation depends on the keyboard, its privacy settings and language support. Review wording before saving, especially work descriptions shown on invoices.
- Tap the minute or hour buttons to add time to labour or machine hours separately. Enter an actual end meter reading separately.
- Use **Reschedule** for individual visits and **Rain delay** for weather changes. Date shortcuts prepare a proposed date for review.

## Optional AI assistance

Open **Business Inbox** from Today or **More** on Web and App. Connect an assistant in Account first. In Permissions, verify its name, host and client identifier. Review the information shared before selecting **Save permissions**. Access to My Property does not grant access to My Business.

- Enable **Read summaries** to ask which customers have not had a completed visit in six months, which diary work is in Kamo or when a business service date is due. The assistant can see names, dates, job titles, areas, agreed amounts and whether a visit has an invoice. Keep private information out of these fields.
- Enable **Suggest updates** to propose an appointment, completed work record, follow-up, customer, customer change, invoice draft or message draft. Both permissions are needed to reference existing records.
- Open **Pending → Review** and check the source, dates, customer and amounts. Approve or reject one item at a time while online. Refresh to see new suggestions. Use History to review decisions and copy an approved message yourself.

An approved invoice suggestion creates a fixed-price draft for completed, uninvoiced private work. Open Billing to check the invoice number, amount, tax and terms before issuing. No customer is notified, no invoice is issued and no payment is recorded by accepting a suggestion. A follow-up can remind you to check a tractor service date. Linked My Property readings stay separate.

Turn off either permission in the same panel or disconnect the assistant in Account. Reconnecting requires a fresh grant. Existing suggestions remain available for your decision.
