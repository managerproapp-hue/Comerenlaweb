-- Enable Row Level Security
alter table auth.users enable row level security;

-- 1. PROFILES TABLE
create table public.profiles (
  id uuid not null references auth.users(id) on delete cascade primary key,
  email text,
  role text default 'user' check (role in ('admin', 'user')),
  is_approved boolean default false,
  institute_name text,
  full_name text,
  avatar_url text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.profiles enable row level security;

-- Profiles Policies
create policy "Public profiles are viewable by everyone"
  on profiles for select
  using ( true );

create policy "Users can update own profile"
  on profiles for update
  using ( auth.uid() = id );

-- 2. RECIPES TABLE
create table public.recipes (
  id uuid default gen_random_uuid() primary key,
  owner_id uuid references public.profiles(id) not null,
  name text not null,
  category text[] default '{}',
  photo text,
  creator text,
  yield_quantity numeric,
  yield_unit text,
  plating_instructions text,
  service_details jsonb,
  sub_recipes jsonb,
  total_cost numeric,
  is_public boolean default false,
  last_modified timestamptz default now(),
  created_at timestamptz default now()
);

alter table public.recipes enable row level security;

-- Recipes Policies
-- Admin can see all
create policy "Admins can view all recipes"
  on recipes for select
  using ( 
    exists ( select 1 from profiles where id = auth.uid() and role = 'admin' )
  );

-- Users can see their own
create policy "Users can view own recipes"
  on recipes for select
  using ( auth.uid() = owner_id );

-- Users can see public recipes
create policy "Users can view public recipes"
  on recipes for select
  using ( is_public = true );

-- Users can insert own recipes
create policy "Users can create recipes"
  on recipes for insert
  with check ( auth.uid() = owner_id );

-- Users can update own recipes
create policy "Users can update own recipes"
  on recipes for update
  using ( auth.uid() = owner_id );

-- Users can delete own recipes
create policy "Users can delete own recipes"
  on recipes for delete
  using ( auth.uid() = owner_id );


-- 3. MENUS TABLE
create table public.menus (
  id uuid default gen_random_uuid() primary key,
  owner_id uuid references public.profiles(id) not null,
  title text not null,
  date date,
  pax numeric,
  items jsonb, -- Stores the recipe selection and formatting details
  custom_shopping_list jsonb,
  last_modified timestamptz default now(),
  created_at timestamptz default now()
);

alter table public.menus enable row level security;

-- Menu Policies (Private typically)
create policy "Users can CRUD own menus"
  on menus for all
  using ( auth.uid() = owner_id );


-- 4. INGREDIENTS / PRODUCTS DB (Shared)
create table public.products_db (
  id uuid default gen_random_uuid() primary key,
  name text not null unique,
  category text,
  unit text,
  price_per_unit numeric,
  allergens text[],
  created_at timestamptz default now()
);

alter table public.products_db enable row level security;

-- Products Policies
-- Admin can CRUD
create policy "Admins can manage products"
  on products_db for all
  using ( 
    exists ( select 1 from profiles where id = auth.uid() and role = 'admin' )
  );

-- Users can View
create policy "Users can view products"
  on products_db for select
  using ( true );


-- TRIGGERS
-- Handle new user creation -> Profile
create or replace function public.handle_new_user() 
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name, role, is_approved)
  values (new.id, new.email, new.raw_user_meta_data->>'full_name', 'user', false);
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
