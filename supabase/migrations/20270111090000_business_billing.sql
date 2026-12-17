begin;
-- Inherit owner-only access and the restrictive assistant policy. The diary
-- exposes full rows only to their owner, never in the compact Home response.
-- New recurring visits deliberately start without amounts or invoice details.
-- Phase 2 limited connection-linked entries to follow-ups. Keep its
-- existing-connection policies and the single-customer constraint.
do $$
declare previous_check name;
begin
 select c.conname into strict previous_check
 from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey)
 where c.conrelid='public.business_work'::regclass and c.contype='c' and a.attname='connection_id';
 execute format('alter table public.business_work drop constraint %I',previous_check);
end $$;
alter table public.business_work
 add constraint business_one_customer check(connection_id is null or customer_id is null),
 add column work_done text check(length(work_done)<=1200),
 add column work_date date check(work_date between '1900-01-01' and '9900-12-31'),
 add column quote_details text check(length(quote_details)<=1200),
 add column quote_ref text check(length(quote_ref)<=80),
 add column quote_date date check(quote_date between '1900-01-01' and '9900-12-31'),
 add column invoice_date date check(invoice_date between '1900-01-01' and '9900-12-31'),
 add column invoice_terms text check(length(invoice_terms)<=600),
 add column quote_amount numeric(10,2) check(quote_amount > 0 and quote_amount <= 10000000),
 add column agreed_amount numeric(10,2) check(agreed_amount > 0 and agreed_amount <= 10000000),
 add column invoice_amount numeric(10,2) check(invoice_amount > 0 and invoice_amount <= 10000000),
 add column invoice_ref text check(length(invoice_ref) between 1 and 80),
 add column invoice_due date check(invoice_due between '1900-01-01' and '9900-12-31'),
 add column received_amount numeric(10,2) check(received_amount >= 0 and received_amount <= invoice_amount),
 add constraint business_invoice_details check(invoice_amount is not null or
   (invoice_date is null and invoice_terms is null and invoice_ref is null and invoice_due is null and received_amount is null)),
 add constraint business_due_order check(invoice_due>=invoice_date),
 add constraint business_quote_details check(quote_amount is not null or
   (quote_date is null and quote_ref is null and quote_details is null)),
 add constraint business_work_billing check(entry_type='work' or
   (work_done is null and work_date is null and quote_amount is null and agreed_amount is null and invoice_amount is null));

create unique index business_invoice_number on public.business_work(owner_id,lower(trim(invoice_ref)))
 where invoice_ref is not null;
commit;
