-- Gestor Financeiro Familiar — esquema inicial
-- Execute no SQL Editor do Supabase (ou via `supabase db push`).
-- Valores monetários em centavos (bigint).

-- gen_random_uuid() já vem no Postgres; nenhuma extensão é necessária.

-- ───────────────────────────── Famílias ─────────────────────────────
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  currency text not null default 'BRL' check (currency in ('BRL','USD','EUR')),
  monthly_savings_goal_cents bigint not null default 0 check (monthly_savings_goal_cents >= 0),
  reserve_goal_cents bigint not null default 0 check (reserve_goal_cents >= 0),
  reserve_goal_date date,
  invite_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'member' check (role in ('owner','member')),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index on public.household_members(user_id);

-- Função auxiliar usada pelas políticas (security definer evita recursão de RLS)
create or replace function public.is_household_member(hid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.household_members m
                 where m.household_id = hid and m.user_id = auth.uid());
$$;

-- ───────────────────────────── Contas ─────────────────────────────
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  type text not null check (type in ('checking','savings','digital','cash','other')),
  institution text,
  initial_balance_cents bigint not null default 0,
  color text not null default '#6d28d9',
  archived boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.accounts(household_id);

-- ───────────────────────────── Categorias ─────────────────────────────
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  kind text not null check (kind in ('income','expense')),
  color text not null default '#78716c',
  icon text not null default 'tag',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (household_id, kind, name)
);

-- ───────────────────────────── Livro-caixa ─────────────────────────────
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  kind text not null check (kind in ('income','expense','transfer','reserve_deposit','reserve_withdrawal')),
  description text not null check (char_length(description) between 1 and 120),
  amount_cents bigint not null check (amount_cents > 0),
  date date not null,
  category_id uuid references public.categories(id) on delete set null,
  account_id uuid references public.accounts(id) on delete restrict,
  to_account_id uuid references public.accounts(id) on delete restrict,
  payment_method text,
  expense_type text check (expense_type in ('fixed','variable')),
  status text not null default 'paid' check (status in ('paid','pending')),
  recurrence text not null default 'none' check (recurrence in ('none','weekly','monthly','yearly')),
  recurrence_end date,
  recurrence_parent_id uuid references public.transactions(id) on delete set null,
  occurrence_date date,
  installment_group uuid,
  installment_number int,
  installment_total int,
  notes text check (notes is null or char_length(notes) <= 500),
  is_demo boolean not null default false,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Coerência entre tipo e campos
  constraint transfer_accounts check (
    kind <> 'transfer' or (account_id is not null and to_account_id is not null and account_id <> to_account_id)),
  constraint reserve_account check (
    kind not in ('reserve_deposit','reserve_withdrawal') or account_id is not null),
  constraint no_recurring_movements check (
    kind in ('income','expense') or recurrence = 'none'),
  constraint installment_consistency check (
    (installment_group is null and installment_number is null and installment_total is null) or
    (installment_group is not null and installment_number between 1 and installment_total and installment_total between 2 and 120))
);
create index on public.transactions(household_id, date);
create index on public.transactions(account_id);
-- Impede lançar duas vezes a mesma ocorrência de um recorrente
create unique index transactions_unique_occurrence
  on public.transactions(recurrence_parent_id, occurrence_date)
  where recurrence_parent_id is not null;

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;
create trigger transactions_touch before update on public.transactions
  for each row execute function public.touch_updated_at();

-- ───────────────────────────── Orçamentos ─────────────────────────────
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  limit_cents bigint not null check (limit_cents >= 0),
  unique (household_id, category_id)
);

-- ───────────────────────────── Aposentadoria ─────────────────────────────
create table public.retirement_scenarios (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  params jsonb not null,
  created_at timestamptz not null default now()
);

-- ───────────────────────────── RLS ─────────────────────────────
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.budgets enable row level security;
alter table public.retirement_scenarios enable row level security;

create policy "membros leem a família" on public.households
  for select using (public.is_household_member(id));
create policy "membros atualizam a família" on public.households
  for update using (public.is_household_member(id)) with check (public.is_household_member(id));

create policy "membros veem membros" on public.household_members
  for select using (public.is_household_member(household_id));
create policy "usuário edita o próprio nome" on public.household_members
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['accounts','categories','transactions','budgets','retirement_scenarios'] loop
    execute format('create policy "membros leem" on public.%I for select using (public.is_household_member(household_id))', t);
    execute format('create policy "membros inserem" on public.%I for insert with check (public.is_household_member(household_id))', t);
    execute format('create policy "membros atualizam" on public.%I for update using (public.is_household_member(household_id)) with check (public.is_household_member(household_id))', t);
    execute format('create policy "membros excluem" on public.%I for delete using (public.is_household_member(household_id))', t);
  end loop;
end $$;

-- ───────────────────────────── Funções de onboarding ─────────────────────────────
-- Cria a família, adiciona o usuário como dono e as categorias padrão.
create or replace function public.create_household(p_name text, p_display_name text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'Não autenticado'; end if;
  if exists (select 1 from household_members where user_id = auth.uid()) then
    raise exception 'Você já participa de uma família';
  end if;
  insert into households(name) values (coalesce(nullif(trim(p_name), ''), 'Minha família')) returning id into hid;
  insert into household_members(household_id, user_id, role, display_name) values (hid, auth.uid(), 'owner', p_display_name);
  insert into categories(household_id, name, kind, color, icon, is_default) values
    (hid,'Moradia','expense','#7c3aed','home',true),
    (hid,'Alimentação','expense','#ea580c','utensils',true),
    (hid,'Transporte','expense','#0284c7','car',true),
    (hid,'Saúde','expense','#e11d48','heart-pulse',true),
    (hid,'Educação','expense','#4f46e5','graduation-cap',true),
    (hid,'Lazer','expense','#db2777','party-popper',true),
    (hid,'Assinaturas','expense','#0d9488','repeat',true),
    (hid,'Compras','expense','#ca8a04','shopping-bag',true),
    (hid,'Contas domésticas','expense','#2563eb','zap',true),
    (hid,'Outros','expense','#78716c','tag',true),
    (hid,'Salário','income','#059669','briefcase',true),
    (hid,'Renda extra','income','#16a34a','sparkles',true),
    (hid,'Freelance','income','#0891b2','laptop',true),
    (hid,'Benefícios','income','#65a30d','gift',true),
    (hid,'Outros recebimentos','income','#78716c','tag',true);
  return hid;
end; $$;

-- Entra em uma família existente usando o código de convite.
create or replace function public.join_household(p_code text, p_display_name text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'Não autenticado'; end if;
  if exists (select 1 from household_members where user_id = auth.uid()) then
    raise exception 'Você já participa de uma família';
  end if;
  select id into hid from households where invite_code = upper(trim(p_code));
  if hid is null then raise exception 'Código de convite inválido'; end if;
  insert into household_members(household_id, user_id, role, display_name) values (hid, auth.uid(), 'member', p_display_name);
  return hid;
end; $$;

-- Gera um novo código de convite (invalida o anterior).
create or replace function public.regenerate_invite_code(p_household uuid)
returns text language plpgsql security definer set search_path = public as $$
declare code text;
begin
  if not public.is_household_member(p_household) then raise exception 'Sem permissão'; end if;
  code := upper(substr(md5(gen_random_uuid()::text), 1, 8));
  update households set invite_code = code where id = p_household;
  return code;
end; $$;

revoke all on function public.create_household(text, text) from public, anon;
revoke all on function public.join_household(text, text) from public, anon;
revoke all on function public.regenerate_invite_code(uuid) from public, anon;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.join_household(text, text) to authenticated;
grant execute on function public.regenerate_invite_code(uuid) to authenticated;

-- Acesso às tabelas pela API só para usuários logados; o RLS acima decide quais linhas cada um vê.
-- (Explícito para funcionar mesmo em projetos criados sem "conceder acesso automaticamente".)
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.households, public.household_members, public.accounts, public.categories,
  public.transactions, public.budgets, public.retirement_scenarios
  to authenticated;
revoke all on
  public.households, public.household_members, public.accounts, public.categories,
  public.transactions, public.budgets, public.retirement_scenarios
  from anon;
