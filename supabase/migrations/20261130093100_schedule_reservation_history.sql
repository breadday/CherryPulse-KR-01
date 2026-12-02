create function cherrypulse_private.poll_reservation_history()
returns void language sql security definer set search_path='' as $$
  select net.http_post(url:='https://cherryplus-ui-preview.vercel.app/api/reservation-history',
    body:=jsonb_build_object('key',observation_key),timeout_milliseconds:=55000)
  from cherrypulse_private.reservation_paper_orders
  where trade_day=(now() at time zone 'Asia/Seoul')::date and broker_number is not null
    and state in ('unknown','accepted','unfilled','partial');
$$;
revoke all on function cherrypulse_private.poll_reservation_history() from public,anon,authenticated;
select cron.schedule('cherryplus-reservation-history','40 2,6 * * *','select cherrypulse_private.poll_reservation_history()');
