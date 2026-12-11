-- Private evidence storage. Existing performance data and grants are unchanged.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('performance-evidence','performance-evidence',false,20971520,array['application/pdf','image/png','image/jpeg']);

create table public.record_attachments (
 id uuid primary key,
 record_id uuid not null references public.performance_records(id),
 file_name text not null check (char_length(file_name) between 1 and 240),
 object_path text not null unique,
 byte_size bigint not null check (byte_size between 1 and 20971520),
 content_type text not null check (content_type in ('application/pdf','image/png','image/jpeg')),
 uploaded_by_user_id uuid not null default auth.uid(),
 uploaded_by_name text not null default '',
 created_at timestamptz not null default now(),
 archived boolean not null default false,
 check (object_path = record_id::text || '/' || id::text || '.' || case content_type when 'application/pdf' then 'pdf' when 'image/png' then 'png' else 'jpg' end
     or (content_type='image/jpeg' and object_path=record_id::text || '/' || id::text || '.jpeg'))
);
create index record_attachments_record_id_idx on public.record_attachments(record_id);
alter table public.record_attachments enable row level security;
revoke all on public.record_attachments from anon, authenticated;
grant select,insert on public.record_attachments to authenticated;
grant update(archived) on public.record_attachments to authenticated;
grant all on public.record_attachments to service_role;

create policy attachments_read on public.record_attachments for select to authenticated
using ((select private.is_approved_user()) and exists(select 1 from public.performance_records p where p.id=record_id and not p.archived));
create policy attachments_add on public.record_attachments for insert to authenticated
with check ((select private.is_approved_user()) and uploaded_by_user_id=(select auth.uid()) and not archived
 and exists(select 1 from public.performance_records p where p.id=record_id and not p.archived));
create policy attachments_archive on public.record_attachments for update to authenticated
using ((select private.is_approved_user()) and not archived and exists(select 1 from public.performance_records p where p.id=record_id and not p.archived))
with check ((select private.is_approved_user()) and archived and exists(select 1 from public.performance_records p where p.id=record_id and not p.archived));

create policy evidence_upload on storage.objects for insert to authenticated
with check (bucket_id='performance-evidence' and (select private.is_approved_user())
 and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|jpg|jpeg)$'
 and exists(select 1 from public.performance_records p where p.id::text=split_part(name,'/',1) and not p.archived));
create policy evidence_download on storage.objects for select to authenticated
using (bucket_id='performance-evidence' and (select private.is_approved_user())
 and exists(select 1 from public.performance_records p where p.id::text=split_part(name,'/',1) and not p.archived)
 and not exists(select 1 from public.record_attachments a where a.object_path=name and a.archived)
 and (owner_id=(select auth.uid())::text or exists(select 1 from public.record_attachments a where a.object_path=name and not a.archived)));
-- Only an unlinked upload can be physically cleaned up. Archived evidence is retained privately.
create policy evidence_cleanup on storage.objects for delete to authenticated
using (bucket_id='performance-evidence' and (select private.is_approved_user()) and owner_id=(select auth.uid())::text
 and not exists(select 1 from public.record_attachments a where a.object_path=name));

create function private.validate_record_attachment() returns trigger language plpgsql set search_path='' as $$
begin
 if auth.uid() is null or not private.is_approved_user() then raise exception 'approval required' using errcode='42501'; end if;
 if tg_op='INSERT' then
   -- Serialize attachment additions for the same parent, including concurrent uploads.
   perform 1 from public.performance_records where id=new.record_id and not archived for update;
   if not found then raise exception 'active record required'; end if;
   if (select count(*) from public.record_attachments where record_id=new.record_id and not archived)>=10 then raise exception '성과당 최대 10개까지 첨부할 수 있습니다.'; end if;
   if not exists(select 1 from storage.objects o where o.bucket_id='performance-evidence' and o.name=new.object_path
      and o.owner_id=auth.uid()::text and (o.metadata->>'size')::bigint=new.byte_size and o.metadata->>'mimetype'=new.content_type) then
      raise exception 'uploaded file does not match attachment';
   end if;
   new.uploaded_by_user_id:=auth.uid();
   new.uploaded_by_name:=coalesce((select display_name from public.access_requests where email=private.current_email()),split_part(private.current_email(),'@',1));
   new.created_at:=now(); new.archived:=false;
 else
   if (to_jsonb(new)-'archived') is distinct from (to_jsonb(old)-'archived') or old.archived or not new.archived then
     raise exception 'only attachment archival is allowed' using errcode='42501';
   end if;
 end if;
 return new;
end $$;
revoke all on function private.validate_record_attachment() from public,anon,authenticated;
create trigger validate_record_attachment before insert or update on public.record_attachments for each row execute function private.validate_record_attachment();

-- Narrow trigger privilege: only append an audit event; no public RPC is exposed.
create function private.audit_record_attachment() returns trigger language plpgsql security definer set search_path='' as $$
declare actor_name text;
begin
 if auth.uid() is null or not private.is_approved_user() then raise exception 'approval required' using errcode='42501'; end if;
 actor_name:=coalesce((select display_name from public.access_requests where email=private.current_email()),split_part(private.current_email(),'@',1));
 insert into public.audit_logs(record_id,entity_type,action,summary,changed_by_user_id,changed_by_email,changed_by_name,snapshot)
 values(new.record_id,'performance','updated',format('증빙 파일 %s: %s',case when tg_op='INSERT' then '첨부' else '삭제' end,new.file_name),auth.uid(),private.current_email(),actor_name,to_jsonb(new));
 return null;
end $$;
revoke all on function private.audit_record_attachment() from public,anon,authenticated;
create trigger audit_record_attachment after insert or update on public.record_attachments for each row execute function private.audit_record_attachment();
