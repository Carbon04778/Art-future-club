-- Undo 043: ai_event_publish exactly as 036 left it (the gallery's pin
-- whenever the venue is the gallery's name). Pins already saved stay as they are.
begin;

create or replace function public.ai_event_publish(p_draft uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  d public.ai_event_draft;
  l public.collector_profile;
  tz text;
  s timestamptz; e timestamptz;
  target uuid;
  same_place boolean;
begin
  select * into d from public.ai_event_draft where id = p_draft for update;
  select * into l from public.collector_profile where id = d.listing_id;
  tz := coalesce(nullif(d.timezone, ''), 'UTC');
  -- No time on the page: midday UTC keeps the same calendar date for nearly
  -- every visitor, and date_only hides the time.
  if d.start_time is null then
    s := (d.start_date + time '12:00') at time zone 'UTC';
    e := (d.end_date + time '12:00') at time zone 'UTC';
  else
    s := (d.start_date + d.start_time) at time zone tz;
    if d.end_date is not null or d.end_time is not null then
      e := (coalesce(d.end_date, d.start_date) + coalesce(d.end_time, time '23:59')) at time zone tz;
    end if;
  end if;
  same_place := l.id is not null and lower(trim(coalesce(d.venue, ''))) = lower(trim(l.display_name));

  target := d.update_of;
  if target is not null then
    update public.event set
      title = d.title, start_date = s, end_date = e,
      date_only = (d.start_time is null),
      timezone = case when d.start_time is null then null else tz end,
      description = coalesce(d.description, description),
      venue = coalesce(d.venue, venue), address = coalesce(d.address, address),
      chapter = coalesce(d.chapter, chapter),
      external_link = coalesce(d.booking_url, external_link), source_url = d.source_url,
      image_url = coalesce(d.photo_url, image_url),
      image_focal_x = case when d.photo_url is null then image_focal_x else d.photo_focal_x end,
      image_focal_y = case when d.photo_url is null then image_focal_y else d.photo_focal_y end
     where id = target;
    if not found then target := null; end if;
  end if;
  if target is null then
    insert into public.event (title, description, event_type, chapter, venue, address, start_date, end_date,
        image_url, image_focal_x, image_focal_y, external_link, organizer_id, organizer_name, is_free, date_only, timezone, source_url, geo_lat, geo_lng)
    values (d.title, d.description, d.event_type, coalesce(d.chapter, 'Other'), d.venue, d.address, s, e,
        -- Only a photo the admin added. The gallery's own image is never used.
        d.photo_url, d.photo_focal_x, d.photo_focal_y, coalesce(d.booking_url, d.source_url), l.user_id,
        -- The listing's own name: a gallery page finds its events by it.
        coalesce(l.display_name, d.organiser),
        -- Whether it is free is not read from the page, so do not claim it is.
        false, d.start_time is null, case when d.start_time is null then null else tz end, d.source_url,
        case when same_place then l.geo_lat end, case when same_place then l.geo_lng end)
    returning id into target;
  end if;
  update public.ai_event_draft set state = 'published', event_id = target, updated_date = now() where id = p_draft;
  return target;
end $$;

revoke all on function public.ai_event_publish(uuid) from public, anon, authenticated;

commit;

select (position('J1' in pg_get_functiondef('public.ai_event_publish(uuid)'::regprocedure)) > 0)::int as own_address_rule;
