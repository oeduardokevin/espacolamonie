-- Histórico persistente do Assistente IA (memória da conversa).
-- Cada usuário só enxerga e grava as próprias mensagens (RLS).
-- A coluna `action` (jsonb) guarda a intenção/ação interpretada pela IA
-- (Etapa 4+), permitindo rastrear o que foi proposto/executado.

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  action jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_messages_user_created
  on public.ai_messages (user_id, created_at);

alter table public.ai_messages enable row level security;

drop policy if exists "ai_messages_select_own" on public.ai_messages;
create policy "ai_messages_select_own" on public.ai_messages
  for select using (auth.uid() = user_id);

drop policy if exists "ai_messages_insert_own" on public.ai_messages;
create policy "ai_messages_insert_own" on public.ai_messages
  for insert with check (auth.uid() = user_id);

drop policy if exists "ai_messages_delete_own" on public.ai_messages;
create policy "ai_messages_delete_own" on public.ai_messages
  for delete using (auth.uid() = user_id);
