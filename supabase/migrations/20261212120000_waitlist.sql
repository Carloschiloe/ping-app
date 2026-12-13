-- Lista de espera de vorian.app ("Avísame cuando salga"). Solo el correo y
-- de qué red llegó la persona. Solo el servidor la lee y escribe.

create table if not exists public.waitlist (
    id uuid primary key default gen_random_uuid(),
    email text not null unique check (char_length(email) between 3 and 254),
    origin text check (origin is null or origin ~ '^[a-z0-9_-]{1,30}$'),
    created_at timestamptz not null default now()
);

alter table public.waitlist enable row level security;
-- Sin políticas: nadie desde la app ni desde el navegador puede leerla o escribirla.
revoke all on public.waitlist from anon, authenticated;
