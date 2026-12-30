-- ============================================================================
-- ParkTuc — Esquema SQL de Producción para Supabase (Postgres + Auth + RLS)
-- Seguridad estricta:
--   - Mapa público (lectura de curb_overrides)
--   - Reportes comunitarios (inserción pública, lectura/moderación solo Admin)
--   - Edición de veredas (solo correos autorizados en public.admin_users)
-- ============================================================================

-- 1. Lista blanca de administradores autorizados
create table if not exists public.admin_users (
  email text primary key,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;

drop policy if exists "Admin read own row" on public.admin_users;
create policy "Admin read own row"
  on public.admin_users for select
  to authenticated
  using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

-- Función auxiliar (SECURITY INVOKER + search_path fijo) para verificar Admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke execute on function public.is_admin() from anon, public;
grant execute on function public.is_admin() to authenticated;

-- 2. Tabla de tramos de vereda (overrides sobre el mapa base del microcentro)
create table if not exists public.curb_overrides (
  curb_id text primary key,
  base_status text not null check (base_status in ('free', 'restricted', 'paid', 'forbidden', 'unverified')),
  schedules jsonb not null default '[]'::jsonb,
  reason_tag text,
  notes text not null default '',
  verification_status text not null check (verification_status in ('verified', 'normativa', 'community', 'unverified')),
  source text not null default 'Relevamiento Admin',
  last_verified_at text,
  confirmations_count integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 3. Tabla de reportes / sugerencias de usuarios
create table if not exists public.curb_reports (
  id uuid primary key default gen_random_uuid(),
  curb_id text not null,
  street_label text not null,
  reason text not null,
  suggested_status text not null check (suggested_status in ('free', 'restricted', 'paid', 'forbidden')),
  suggested_schedules jsonb not null default '[]'::jsonb,
  comment text not null default '',
  photo_url text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists idx_curb_reports_status on public.curb_reports (status, created_at desc);
create index if not exists idx_curb_reports_curb_id on public.curb_reports (curb_id);

-- 4. Row Level Security (RLS)
alter table public.curb_overrides enable row level security;
alter table public.curb_reports enable row level security;

-- curb_overrides: lectura pública, escritura exclusivamente Admin
drop policy if exists "Public read curb_overrides" on public.curb_overrides;
create policy "Public read curb_overrides"
  on public.curb_overrides for select
  using (true);

drop policy if exists "Admin insert curb_overrides" on public.curb_overrides;
create policy "Admin insert curb_overrides"
  on public.curb_overrides for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admin update curb_overrides" on public.curb_overrides;
create policy "Admin update curb_overrides"
  on public.curb_overrides for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admin delete curb_overrides" on public.curb_overrides;
create policy "Admin delete curb_overrides"
  on public.curb_overrides for delete
  to authenticated
  using (public.is_admin());

-- curb_reports: inserción pública validada; lectura/moderación solo Admin
drop policy if exists "Public insert curb_reports" on public.curb_reports;
create policy "Public insert curb_reports"
  on public.curb_reports for insert
  to anon, authenticated
  with check (
    status = 'pending'
    and char_length(curb_id) > 0
    and char_length(street_label) > 0
    and char_length(comment) <= 1000
  );

drop policy if exists "Admin read curb_reports" on public.curb_reports;
create policy "Admin read curb_reports"
  on public.curb_reports for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admin update curb_reports" on public.curb_reports;
create policy "Admin update curb_reports"
  on public.curb_reports for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admin delete curb_reports" on public.curb_reports;
create policy "Admin delete curb_reports"
  on public.curb_reports for delete
  to authenticated
  using (public.is_admin());

-- 5. Bucket de Storage para fotos de carteles adjuntadas en reportes
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'report-photos',
  'report-photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public read report photos" on storage.objects;
create policy "Public read report photos"
  on storage.objects for select
  using (bucket_id = 'report-photos');

drop policy if exists "Public upload report photos" on storage.objects;
create policy "Public upload report photos"
  on storage.objects for insert
  to anon, authenticated
  with check (bucket_id = 'report-photos');

drop policy if exists "Admin delete report photos" on storage.objects;
create policy "Admin delete report photos"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'report-photos' and public.is_admin());
