create table if not exists public.course_documents (
    id uuid primary key default gen_random_uuid(),
    course_id bigint not null references public.mes_cours_personnels(id) on delete cascade,
    student_id bigint not null references public.utilisateurs(id) on delete cascade,
    storage_path text not null unique,
    file_name text not null,
    mime_type text not null check (mime_type in (
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    )),
    file_size bigint not null check (file_size between 1 and 15728640),
    created_at timestamptz not null default now()
);

create index if not exists course_documents_owner_idx
    on public.course_documents(student_id, course_id, created_at desc);

alter table public.course_documents enable row level security;

create policy "students read own course documents" on public.course_documents
    for select to authenticated
    using (student_id = public.current_utilisateur_id());

grant select on public.course_documents to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'course-documents',
    'course-documents',
    false,
    15728640,
    array[
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
)
on conflict (id) do update set
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "students upload documents to own courses" on storage.objects
    for insert to authenticated
    with check (
        bucket_id = 'course-documents'
        and (storage.foldername(name))[1] = (select auth.uid())::text
        and exists (
            select 1
            from public.mes_cours_personnels c
            where c.id::text = (storage.foldername(name))[2]
              and c.etudiant_id = public.current_utilisateur_id()
        )
    );

create policy "students read documents from own courses" on storage.objects
    for select to authenticated
    using (
        bucket_id = 'course-documents'
        and (storage.foldername(name))[1] = (select auth.uid())::text
        and exists (
            select 1
            from public.mes_cours_personnels c
            where c.id::text = (storage.foldername(name))[2]
              and c.etudiant_id = public.current_utilisateur_id()
        )
    );

create policy "students delete documents from own courses" on storage.objects
    for delete to authenticated
    using (
        bucket_id = 'course-documents'
        and (storage.foldername(name))[1] = (select auth.uid())::text
        and exists (
            select 1
            from public.mes_cours_personnels c
            where c.id::text = (storage.foldername(name))[2]
              and c.etudiant_id = public.current_utilisateur_id()
        )
    );
