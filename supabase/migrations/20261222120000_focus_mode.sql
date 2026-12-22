-- Modo foco: hasta qué hora esta persona no quiere avisos de mensajes.
-- Solo agrega una columna vacía. La escribe el servidor, no la app.
alter table public.profiles
    add column if not exists focus_until timestamptz;
