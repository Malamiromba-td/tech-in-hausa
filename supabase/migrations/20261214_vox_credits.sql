-- Independent of the old character wallets. Apply once in Supabase SQL Editor.
begin;
create table public.vox_entries (
 ref uuid primary key, owner_id uuid not null references auth.users(id),
 mode text not null check(mode in ('test','live')),
 kind text not null check(kind in ('purchase','voice','trial','gift')),
 units integer not null check(units between 1 and 1000),
 kobo integer not null default 0 check(kobo>=0),
 state text not null check(state in ('pending','done','failed')),
 created_at timestamptz not null default now(), completed_at timestamptz,
 check((kind='purchase')=(kobo>0))
);
create index vox_entries_account on public.vox_entries(owner_id,mode,created_at desc);
alter table public.vox_entries enable row level security;
revoke all on public.vox_entries from public,anon,authenticated;
grant select, insert, update on public.vox_entries to service_role;

create function public.vox_balance(uid uuid, env text) returns bigint
language sql stable set search_path=public,pg_temp as $$
 select coalesce(sum(case when kind='voice' and state<>'failed' then -units
    when kind in ('purchase','gift') and state='done' then units else 0 end),0)
 from public.vox_entries where owner_id=uid and mode=env
$$;

create function public.vox_buy_voice(uid uuid, env text, job uuid, cost integer)
returns text language plpgsql set search_path=public,pg_temp as $$
begin
 if cost not between 1 and 7 then raise exception 'cost'; end if;
 perform pg_advisory_xact_lock(hashtext('vox-credit:'||uid::text));
 if exists(select 1 from vox_entries where ref=job) then return 'duplicate'; end if;
 if vox_balance(uid,env)<cost then return 'payment'; end if;
 insert into vox_entries(ref,owner_id,mode,kind,units,state)
 values(job,uid,env,'voice',cost,'pending');
 return 'paid';
end $$;

-- A trial belongs to the verified account, not a browser session.
-- Count attempted calls against the provider pool even on upstream failure.
create function public.vox_trial_left(uid uuid,env text,budget integer) returns bigint
language sql stable set search_path=public,pg_temp as $$
 select greatest(0,least(2-coalesce(sum(units) filter(where owner_id=uid and state<>'failed'),0),
 least(1000,budget)-coalesce(sum(units),0))) from public.vox_entries where kind='trial' and mode=env
$$;
create function public.vox_trial(uid uuid,env text,job uuid,cost integer,budget integer)
returns text language plpgsql set search_path=public,pg_temp as $$
begin
 perform pg_advisory_xact_lock(hashtext('vox-trial'));
 if exists(select 1 from vox_entries where ref=job) then return 'duplicate'; end if;
 if cost not between 1 and 2 or vox_trial_left(uid,env,budget)<cost then return 'payment'; end if;
 insert into vox_entries(ref,owner_id,mode,kind,units,state) values(job,uid,env,'trial',cost,'pending');
 return 'trial';
end $$;

-- Only the first transition can change the balance. No second refund or double credit.
create function public.vox_complete(entry_id uuid,env text,amount integer,success boolean)
returns boolean language plpgsql set search_path=public,pg_temp as $$
declare e vox_entries; target text:=case when success then 'done' else 'failed' end;
begin
 select * into e from vox_entries where ref=entry_id and mode=env and kobo=amount for update;
 if not found or e.kind='gift' or (e.kind='purchase' and not success) then return false; end if;
 if e.state='pending' then
   update vox_entries set state=target,completed_at=now() where ref=entry_id;
   return true;
 end if;
 return e.state=target;
end $$;

-- Private reporting, only called after server-side admin UUID verification.
create function public.vox_overview(env text, start_at integer)
returns table(id uuid,email text,display_name text,verified boolean,joined timestamptz,
 balance bigint,paid_kobo bigint,used bigint,purchased bigint)
language sql stable security definer set search_path='' as $$
 select u.id,u.email::text,u.raw_user_meta_data->>'full_name',u.email_confirmed_at is not null,u.created_at,
 public.vox_balance(u.id,env),coalesce(sum(e.kobo) filter(where e.kind='purchase'),0),
 coalesce(sum(e.units) filter(where e.kind in ('voice','trial')),0),coalesce(sum(e.units) filter(where e.kind='purchase'),0)
 from auth.users u left join public.vox_entries e on e.owner_id=u.id and e.mode=env and e.state='done'
 where u.raw_app_meta_data->>'vox_waitlist'='true' or e.ref is not null
 group by u.id order by u.created_at desc,u.id limit 50 offset start_at
$$;
revoke execute on function public.vox_trial_left(uuid,text,integer),public.vox_trial(uuid,text,uuid,integer,integer),public.vox_balance(uuid,text),public.vox_buy_voice(uuid,text,uuid,integer),
 public.vox_complete(uuid,text,integer,boolean),public.vox_overview(text,integer) from public,anon,authenticated;
grant execute on function public.vox_trial_left(uuid,text,integer),public.vox_trial(uuid,text,uuid,integer,integer),public.vox_balance(uuid,text),public.vox_buy_voice(uuid,text,uuid,integer),
 public.vox_complete(uuid,text,integer,boolean),public.vox_overview(text,integer) to service_role;
commit;