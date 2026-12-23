\set ON_ERROR_STOP on

-- Two people who share a chat: each reads their own profile and nobody
-- else's, still writes their own presence, and the server reads both.
begin;

insert into auth.users (id, email) values
    ('a0000000-0000-4000-8000-000000000001', 'own-a@example.test'),
    ('a0000000-0000-4000-8000-000000000002', 'own-b@example.test')
on conflict do nothing;
insert into public.profiles (id, email) values
    ('a0000000-0000-4000-8000-000000000001', 'own-a@example.test'),
    ('a0000000-0000-4000-8000-000000000002', 'own-b@example.test')
on conflict do nothing;
insert into public.conversations (id, conversation_type) values ('a0000000-0000-4000-8000-0000000000c1', 'direct');
insert into public.conversation_participants (conversation_id, user_id) values
    ('a0000000-0000-4000-8000-0000000000c1', 'a0000000-0000-4000-8000-000000000001'),
    ('a0000000-0000-4000-8000-0000000000c1', 'a0000000-0000-4000-8000-000000000002');
update public.profiles set last_seen = now(), privacy_last_seen = false
where id = 'a0000000-0000-4000-8000-000000000002';

-- A legacy permissive rule, as production may have: it must not reopen the door.
create policy legacy_everyone_reads on public.profiles for select to authenticated using (true);

select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
do $$
declare
    v_rows integer;
begin
    if (select array_agg(id) from public.profiles) is distinct from array['a0000000-0000-4000-8000-000000000001'::uuid] then
        raise exception 'a person must read their own profile and no other';
    end if;
    update public.profiles set last_seen = now() where id = 'a0000000-0000-4000-8000-000000000001';
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then raise exception 'a person must still write their own presence'; end if;
    -- The other person's chat and membership are still theirs to see.
    if (select count(*) from public.conversation_participants
        where conversation_id = 'a0000000-0000-4000-8000-0000000000c1') <> 2 then
        raise exception 'chat members must stay readable';
    end if;
end
$$;
reset role;

set local role service_role;
do $$
begin
    if (select count(*) from public.profiles where id in
        ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002')) <> 2 then
        raise exception 'the server must keep reading every profile';
    end if;
end
$$;
reset role;
rollback;

select 'profiles read own ok' as result;
