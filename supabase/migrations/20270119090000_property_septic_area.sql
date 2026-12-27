-- My Property: a Septic area (pump-outs, inspections, repairs). Only the lists of
-- allowed areas change; saved rows are untouched. Apply this before releasing
-- the web and app: saving property areas writes a row for every area.
begin;

alter table public.property_network_areas drop constraint property_network_areas_area_check;
alter table public.property_network_areas add constraint property_network_areas_area_check
 check (area in ('water','septic','land','fencing','livestock','access','upkeep','trees','machinery','spraying','feed','sitting'));
alter table public.property_network_services drop constraint property_network_services_area_check;
alter table public.property_network_services add constraint property_network_services_area_check
 check (area in ('water','septic','land','fencing','livestock','access','upkeep','trees','machinery','spraying','feed','sitting'));
alter table public.property_network_suggestion_dismissals drop constraint property_network_suggestion_dismissals_area_check;
alter table public.property_network_suggestion_dismissals add constraint property_network_suggestion_dismissals_area_check
 check (area in ('water','septic','land','fencing','livestock','access','upkeep','trees','machinery','spraying','feed','sitting'));

commit;
