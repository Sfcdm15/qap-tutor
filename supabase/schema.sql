-- ============================================================
-- QAP TUTOR — SCHEMA DE SINCRONIZAÇÃO EM TEMPO REAL (SUPABASE)
-- Execute este script uma única vez no SQL Editor do Supabase
-- ============================================================

create table if not exists public.qap_sync_workspaces (
  sync_code text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

-- Índice para consultas rápidas por atualização
create index if not exists idx_qap_sync_updated_at
  on public.qap_sync_workspaces (updated_at desc);

-- Habilita Row Level Security (RLS)
alter table public.qap_sync_workspaces enable row level security;

-- Política de acesso por código de sincronização (ideal para uso pessoal PC <-> Celular)
drop policy if exists "qap_sync_read_write" on public.qap_sync_workspaces;
create policy "qap_sync_read_write"
  on public.qap_sync_workspaces
  for all
  using (true)
  with check (true);

-- Habilita Supabase Realtime para sincronização simultânea instantânea
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'qap_sync_workspaces'
  ) then
    alter publication supabase_realtime add table public.qap_sync_workspaces;
  end if;
end $$;
