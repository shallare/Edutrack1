-- Add mascotte_id column to utilisateurs table
-- This allows each student to choose their preferred 3D mascot

alter table public.utilisateurs
add column if not exists mascotte_id text not null default 'default-robot'
check (mascotte_id in ('default-robot', 'pochita', 'paimon', 'slime-rimuru', 'neko', 'fox-spirit'));

-- Update the profile update policy to allow mascotte_id
-- The existing policy already allows updating specific fields, we need to add mascotte_id

-- Grant update permission on mascotte_id
grant update (mascotte_id) on public.utilisateurs to authenticated;

-- Add comment
comment on column public.utilisateurs.mascotte_id is 'ID of the selected 3D mascot for MAHOU assistant';