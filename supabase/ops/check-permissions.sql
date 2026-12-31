-- Solo lectura: no cambia nada ni muestra datos de personas.
-- Cada fila es una comprobación de permisos; todas deben decir «bien».
select 'Cada persona ve solo su ficha' as revision,
       case when exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles'
                         and policyname = 'profiles_read_own_only' and permissive = 'RESTRICTIVE') then 'bien' else 'FALTA' end as estado
union all
select 'Nadie cambia su propio plan',
       case when has_column_privilege('authenticated', 'public.profiles', 'access_plan', 'UPDATE')
              or has_column_privilege('authenticated', 'public.profiles', 'trial_ends_at', 'UPDATE')
              or has_column_privilege('authenticated', 'public.profiles', 'suspended_at', 'UPDATE') then 'ABIERTO' else 'bien' end
union all
select 'Tablas sin proteccion',
       coalesce('ABIERTAS: ' || string_agg(c.relname, ', '), 'bien')
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
  and has_table_privilege('authenticated', c.oid, 'SELECT')
union all
select 'Tablas que cualquiera con cuenta lee enteras',
       coalesce('ABIERTAS: ' || string_agg(distinct tablename, ', '), 'bien')
from pg_policies
where schemaname = 'public' and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL') and qual = 'true'
  and roles && array['public', 'anon', 'authenticated']::name[]
union all
select 'Funciones internas que cualquiera con cuenta puede usar',
       coalesce('REVISAR: ' || string_agg(p.proname, ', '), 'bien')
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef and p.prorettype <> 'trigger'::regtype
  and has_function_privilege('authenticated', p.oid, 'EXECUTE');
