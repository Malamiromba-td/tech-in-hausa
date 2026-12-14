begin;
create table public.vox_usage (bucket text primary key, used bigint not null default 0 check (used >= 0));
create table public.vox_wallet (member uuid primary key references auth.users(id), balance bigint not null default 0 check (balance >= 0));
create table public.vox_jobs (id uuid primary key, member uuid, cost integer not null, paid boolean not null, state text not null default 'pending', created_at timestamptz default now());
create table public.vox_orders (reference uuid primary key, member uuid not null references auth.users(id), kobo integer not null check(kobo > 0), credits integer not null check(credits > 0), settled boolean not null default false);
alter table public.vox_usage enable row level security;
alter table public.vox_wallet enable row level security;
alter table public.vox_jobs enable row level security;
alter table public.vox_orders enable row level security;
revoke all on public.vox_usage, public.vox_wallet, public.vox_jobs, public.vox_orders from anon, authenticated;
grant select,insert,update on public.vox_usage, public.vox_wallet, public.vox_jobs, public.vox_orders to service_role;

-- A transaction reserves the entire script before contacting the provider.
-- Pool is lifetime across all guests; replenishment is an explicit budget decision.
create function public.vox_reserve(job uuid, network text, visitor text, member_id uuid, units integer, guest_limit integer, pool_limit integer)
returns text language plpgsql set search_path=public,pg_temp as $$
declare bucket_key text; usage_count bigint; can_use_free boolean := true;
begin
 if units < 1 or units > 1500 then raise exception 'invalid units'; end if;
 perform pg_advisory_xact_lock(hashtext('vox-reserve'));
 if exists(select 1 from vox_jobs where id=job) then return 'duplicate'; end if;
 foreach bucket_key in array array['pool','net:'||network,'guest:'||visitor] loop
   select used into usage_count from vox_usage where bucket=bucket_key;
   if coalesce(usage_count,0)+units > (case when bucket_key='pool' then pool_limit else guest_limit end) then can_use_free:=false; end if;
 end loop;
 if can_use_free then
   foreach bucket_key in array array['pool','net:'||network,'guest:'||visitor] loop
     insert into vox_usage values(bucket_key,units) on conflict(bucket) do update set used=vox_usage.used+units;
   end loop;
 elsif member_id is null then return 'signup';
 else
   update vox_wallet set balance=balance-units where member=member_id and balance>=units;
   if not found then return 'payment'; end if;
 end if;
 insert into vox_jobs(id,member,cost,paid) values(job,member_id,units,not can_use_free);
 return case when can_use_free then 'free' else 'paid' end;
end $$;

create function public.vox_finish(job uuid, delivered boolean) returns void language plpgsql set search_path=public,pg_temp as $$
declare j vox_jobs;
begin
 update vox_jobs set state=case when delivered then 'done' else 'failed' end where id=job and state='pending' returning * into j;
 if found and j.paid and not delivered then update vox_wallet set balance=balance+j.cost where member=j.member; end if;
end $$;

create function public.vox_settle(ref uuid, amount integer) returns boolean language plpgsql set search_path=public,pg_temp as $$
declare o vox_orders;
begin
 select * into o from vox_orders where reference=ref for update;
 if not found or amount <> o.kobo then return false; end if;
 if not o.settled then
   insert into vox_wallet values(o.member,o.credits) on conflict(member) do update set balance=vox_wallet.balance+excluded.balance;
   update vox_orders set settled=true where reference=ref;
 end if;
 return true;
end $$;
revoke execute on function public.vox_reserve(uuid,text,text,uuid,integer,integer,integer), public.vox_finish(uuid,boolean), public.vox_settle(uuid,integer) from public,anon,authenticated;
grant execute on function public.vox_reserve(uuid,text,text,uuid,integer,integer,integer), public.vox_finish(uuid,boolean), public.vox_settle(uuid,integer) to service_role;
commit;
