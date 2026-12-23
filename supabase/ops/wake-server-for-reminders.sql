-- De noche el servidor gratis de Render duerme (ver keep-server-awake.sql).
-- Esta tarea lo despierta entre la 1:00 y las 7:00 (hora de Chile en verano)
-- solo si algún compromiso vence en los próximos 35 minutos, para que su
-- recordatorio salga a tiempo. Las noches sin compromisos no gasta horas.
-- Necesita pg_cron y pg_net, que ya activó keep-server-awake.sql.

select cron.unschedule(jobid) from cron.job where jobname = 'vorian-wake-for-reminders';

select cron.schedule(
  'vorian-wake-for-reminders',
  '*/5 4-9 * * *',
  $$ select net.http_get('https://ping-app-con3.onrender.com/health', timeout_milliseconds := 60000)
     where exists (
       select 1 from public.commitments
       where status in ('accepted', 'in_progress')
         and archived_at is null
         and due_at between now() and now() + interval '35 minutes'
     ) $$
);

-- Para quitarla:
-- select cron.unschedule(jobid) from cron.job where jobname = 'vorian-wake-for-reminders';
