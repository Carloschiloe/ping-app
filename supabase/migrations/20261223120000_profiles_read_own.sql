-- Cada persona lee en la base solo su propia ficha.
--
-- Antes, quien compartía un chat con otra persona podía leer su ficha completa
-- directo de la base, saltándose la app: la última conexión aunque la hubiera
-- ocultado, el teléfono, el correo. La app nunca lo necesita: lo de los demás
-- lo pide al servidor, que ya respeta lo que cada persona eligió.
--
-- «restrictive»: se suma a las reglas que ya existan, se llamen como se llamen,
-- y siempre manda. No borra ni cambia datos; el servidor sigue leyendo todo.
-- Para deshacerlo: drop policy profiles_read_own_only on public.profiles;

alter table public.profiles enable row level security;

drop policy if exists profiles_read_own_only on public.profiles;
create policy profiles_read_own_only
    on public.profiles
    as restrictive
    for select
    to anon, authenticated
    using (id = (select auth.uid()));
