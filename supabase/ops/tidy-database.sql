-- Orden de la base de Vorian. Se puede correr más de una vez.
-- No borra ni cambia datos de nadie.

-- 1. Búsquedas que hoy recorren la tabla entera y crecerían con los usuarios.
create index if not exists conversation_participants_user_idx on public.conversation_participants (user_id);
create index if not exists messages_reply_to_idx on public.messages (reply_to_id) where reply_to_id is not null;
create index if not exists calls_conversation_idx on public.calls (conversation_id, created_at desc);
create index if not exists commitments_message_idx on public.commitments (message_id) where message_id is not null;
create index if not exists commitments_open_due_idx on public.commitments (due_at) where archived_at is null;

-- 2. Un índice repetido: el mismo trabajo dos veces en cada escritura.
drop index if exists public.agent_turn_admissions_scope_sequence_idx;

-- 3. El historial de las tareas automáticas se guarda solo 3 días.
select cron.unschedule(jobid) from cron.job where jobname = 'vorian-tidy-cron-history';
select cron.schedule(
  'vorian-tidy-cron-history',
  '15 9 * * *',
  $$ delete from cron.job_run_details where end_time < now() - interval '3 days' $$
);
