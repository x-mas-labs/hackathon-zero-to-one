begin;

-- A conversation is bidirectional. Index the same canonical token pair used by the lock.
create index future_lines_pair on xauna_private.future_lines
  (least(actor,peer), greatest(actor,peer), id desc);

-- Single eligibility contract for compact lists, conversations and insight authorization.
create function xauna_private.future_pool(me xauna_private.future_profiles)
returns table(token uuid, profile jsonb, paired boolean, liked boolean)
language sql stable as $$
  select f.token, f.profile, a.vote is not null and b.vote is not null, a.vote is not null
  from xauna_private.future_profiles f
  left join xauna_private.future_votes a on a.actor=me.token and a.peer=f.token
  left join xauna_private.future_votes b on b.actor=f.token and b.peer=me.token
  where not me.paused and not f.paused and not xauna_private.is_blocked(me.owner,f.owner)
    and f.profile->>'gender' <> me.profile->>'gender'
    and xauna_private.accept_gap(me.profile,f.born-me.born)
    and xauna_private.accept_gap(f.profile,me.born-f.born)
    and coalesce(a.vote,'like')='like' and coalesce(b.vote,'like')='like'
$$;

create function xauna_private.future_recommendations(me xauna_private.future_profiles)
returns table(token uuid, profile jsonb, liked boolean, score numeric)
language sql stable as $$
  select f.token, f.profile, f.liked,
    xauna_private.affinity(me.profile,f.profile)+xauna_private.affinity(f.profile,me.profile) score
  from xauna_private.future_pool(me) f where not f.paired
  order by score desc, f.token limit 30
$$;
revoke all on function xauna_private.future_pool(xauna_private.future_profiles),
  xauna_private.future_recommendations(xauna_private.future_profiles)
  from public, anon, authenticated, service_role;

create or replace function public.xauna_future_x(cmd text, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := xauna_private.active_member();
  me xauna_private.future_profiles;
  other xauna_private.future_profiles;
  target uuid := (payload->>'token')::uuid;
  p jsonb := payload->'profile';
  birthday date;
  today date := (now() at time zone 'Asia/Seoul')::date;
  answer jsonb;
  compact boolean := coalesce(payload->'compact'='true'::jsonb, false);
  create_only boolean := coalesce(payload->'createOnly'='true'::jsonb, false);
  cursor_token uuid := (payload->>'after')::uuid;
begin
  if u is null then raise exception 'login'; end if;
  if cmd not in ('delete','block','report','pause') then
    perform xauna_private.count_action(u,'future',90,interval '1 minute');
  end if;
  if cmd='save' and not (select registration_open from xauna_private.settings) then raise exception 'closed'; end if;
  if cmd='save' then
    birthday := (payload->>'birth')::date;
    if birthday is null or birthday < date '1900-01-01' or birthday > today-interval '19 years' then raise exception 'adult'; end if;
    if (payload->'consent'='true'::jsonb and length(p::text)<2000
      and p->>'gender' in ('여성','남성') and length(trim(p->>'name')) between 1 and 12
      and length(p->>'word')<=10 and length(p->>'title') between 1 and 24
      and jsonb_typeof(p->'same')='boolean'
      and (p->>'younger')::int in (select generate_series(0,20) union select 999)
      and (p->>'older')::int in (select generate_series(0,20) union select 999)
      and ((p->>'same')::boolean or (p->>'younger')::int+(p->>'older')::int>0)
      and jsonb_array_length(p->'traits')=6 and p->'traits' <@ '[0,1]'::jsonb
      and jsonb_array_length(p->'ideal')=6 and p->'ideal' <@ '[0,1]'::jsonb
      and jsonb_typeof(p->'stem')='number' and p->>'stem' ~ '^[0-9]$'
      and (p->'counts'->>((p->>'stem')::int/2))::int>0
      and (select sum(v::int) from jsonb_array_elements_text(p->'counts') v) in (6,8)
      and jsonb_array_length(p->'counts')=5 and p->'counts' <@ '[0,1,2,3,4,5,6,7,8]'::jsonb
      and jsonb_array_length(p->'hobbies')=(select count(distinct h) from jsonb_array_elements(p->'hobbies') h)
      and p->'hobbies' <@ '[0,1,2,3,4,5,6,7]'::jsonb) is not true then raise exception 'invalid'; end if;
    insert into xauna_private.future_profiles(owner,born,profile) values(u,extract(year from birthday),p)
    on conflict(owner) do update set profile=excluded.profile,consent_at=now()
    where not create_only and xauna_private.future_profiles.born=excluded.born;
    if not found then
      if create_only then return '{"exists":true}'::jsonb; end if;
      raise exception 'year';
    end if;
  elsif cmd='delete' then
    delete from xauna_private.future_profiles where owner=u;
    return null;
  elsif cmd in ('pause','resume') then
    update xauna_private.future_profiles set paused=cmd='pause' where owner=u;
  end if;
  select * into me from xauna_private.future_profiles where owner=u;
  if not found then return null; end if;
  answer := jsonb_build_object('profile',me.profile,'paused',me.paused);
  if me.paused then return answer; end if;
  if cmd in ('send','block','pass','report') then
    perform pg_advisory_xact_lock(hashtext(least(me.token,target)::text),hashtext(greatest(me.token,target)::text));
  end if;
  if cmd in ('like','pass','block','report','send') then
    select * into other from xauna_private.future_profiles f where f.token=target and not paused and not xauna_private.is_blocked(u,f.owner)
      and f.profile->>'gender'<>me.profile->>'gender'
      and xauna_private.accept_gap(me.profile,f.born-me.born) and xauna_private.accept_gap(f.profile,me.born-f.born)
      and not exists(select from xauna_private.future_votes where (actor,peer) in ((me.token,target),(target,me.token)) and vote<>'like');
    if not found then raise exception 'unavailable'; end if;
    if cmd='send' then
      if (select count(*) from xauna_private.future_votes where (actor,peer) in ((me.token,target),(target,me.token)) and vote='like')<>2
        or (select count(*) from xauna_private.future_lines where least(actor,peer)=least(me.token,target) and greatest(actor,peer)=greatest(me.token,target))>=100 then raise exception 'closed'; end if;
      insert into xauna_private.future_lines(actor,peer,body) values(me.token,target,trim(payload->>'body'));
    else
      if cmd='report' then
        insert into xauna_private.reports(reporter_id,reported_id,reason) values(u,other.owner,'unwanted');
        cmd := 'block';
      end if;
      if cmd='block' then
        insert into xauna_private.blocks(owner_id,blocked_id) values(u,other.owner) on conflict do nothing;
      end if;
      insert into xauna_private.future_votes values(me.token,target,cmd) on conflict(actor,peer) do update set vote=cmd where xauna_private.future_votes.vote='like';
    end if;
  end if;
  if compact and cmd in ('send','chat') then
    if not exists(select from xauna_private.future_pool(me) f where f.token=target and f.paired)
      then raise exception 'closed'; end if;
    return (
      select jsonb_build_object(
        'total',coalesce(max(n),0),
        'lines',coalesce(jsonb_agg(jsonb_build_object('mine',actor=me.token,'body',body) order by id),'[]')
      ) from (
        select id,actor,body,count(*) over () n from xauna_private.future_lines
        where least(actor,peer)=least(me.token,target) and greatest(actor,peer)=greatest(me.token,target)
        order by id desc limit 10
      ) recent
    );
  end if;
  if compact then
    -- Conversations use a stable cursor independent of the recommendation cutoff.
    return answer || (
      with pairs as materialized (
        select f.token,f.profile,row_number() over(order by f.token) n
        from xauna_private.future_pool(me) f
        where f.paired and (cursor_token is null or f.token>cursor_token)
        order by f.token limit 31
      ), visible as (
        select token, profile, true paired, true liked, null::numeric score from pairs where n<=30
        union all
        select token, profile, false, liked, score from xauna_private.future_recommendations(me)
        where cmd<>'matches'
      )
      select jsonb_build_object(
        'next',case when exists(select from pairs where n=31) then (select token from pairs where n=30) end,
        'people',coalesce(jsonb_agg(jsonb_build_object(
          'token',f.token,'name',f.profile->>'name','word',f.profile->>'word',
          'title',f.profile->>'title','hobbies',f.profile->'hobbies','liked',f.liked,'paired',f.paired,
          'relation',xauna_private.stem_relation(me.profile,f.profile),
          'element',(select element from xauna_private.balance(me.profile,f.profile)
            where covered>0 order by covered desc,element limit 1)
        ) order by f.paired desc,f.score desc,f.token),'[]')
      ) from visible f
    );
  end if;
  -- Keep the old response contract for clients opened before the deployment.
  return answer || jsonb_build_object('people',coalesce((
    select jsonb_agg(data order by paired desc, score desc, token) from (
      select f.paired,f.token,
        xauna_private.affinity(me.profile,f.profile)+xauna_private.affinity(f.profile,me.profile) score,
        jsonb_build_object('token',f.token,'name',f.profile->>'name','word',f.profile->>'word',
          'title',f.profile->>'title','hobbies',f.profile->'hobbies','liked',f.liked,
          'relation',xauna_private.stem_relation(me.profile,f.profile),
          'element',(select element from xauna_private.balance(me.profile,f.profile)
            where covered>0 order by covered desc,element limit 1),
          'lines',case when f.paired then coalesce((select jsonb_agg(jsonb_build_object('mine',actor=me.token,'body',body) order by id)
            from xauna_private.future_lines where least(actor,peer)=least(me.token,f.token)
              and greatest(actor,peer)=greatest(me.token,f.token)),'[]') end) data
      from xauna_private.future_pool(me) f
      order by paired desc,score desc,f.token limit 30
    ) eligible
  ),'[]'));
end $$;
revoke all on function public.xauna_future_x(text,jsonb) from public,anon,service_role;
revoke all on function xauna_private.affinity(jsonb,jsonb), xauna_private.accept_gap(jsonb,int) from public,anon,authenticated,service_role;
grant execute on function public.xauna_future_x(text,jsonb) to authenticated;

create or replace function public.xauna_insight(
  p_owner uuid, p_session uuid, p_topic text, p_facts jsonb, p_candidate uuid,
  p_prompt text, p_model text, p_action text, p_claim uuid, p_text text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  input jsonb;
  my_token uuid;
  result text;
  paired boolean;
  me_row xauna_private.future_profiles;
  active boolean;
begin
  if not exists (
    select from auth.sessions s
    where s.id = p_session and s.user_id = p_owner
      and (s.not_after is null or s.not_after > statement_timestamp())
  ) then return '{"status":"denied"}'; end if;

  if p_action in ('claim','replay') then
    perform xauna_private.count_action(p_owner, 'insight-request', 60, interval '1 minute');
    if p_action = 'replay' then
      if p_candidate is not null or p_facts is not null or p_topic is null
        or p_topic not in ('style','affection','comfort','tempo','pattern')
        then return '{"status":"denied"}'; end if;
      select answer into result from xauna_private.insights
      where owner = p_owner and topic = p_topic and candidate is null and answer is not null
      order by saved_at desc limit 1;
      if not found then return '{"status":"empty"}'; end if;
      return jsonb_build_object('status','ready','text',result);
    end if;
  elsif p_action = 'release' then
    delete from xauna_private.insights where owner = p_owner and claim = p_claim;
    return '{"status":"pending"}';
  elsif p_action is null or p_action not in ('poll', 'finish') then
    return '{"status":"denied"}';
  end if;

  if p_topic = 'match' and p_candidate is not null and p_facts is null then
    select * into me_row from xauna_private.future_profiles where owner=p_owner and not paused;
    if not found then return '{"status":"denied"}'; end if;
    select me_row.token, recommended.paired, jsonb_build_object(
      'kind', 'match',
      'relation', xauna_private.stem_relation(me_row.profile, recommended.profile),
      'element', (select element from xauna_private.balance(me_row.profile, recommended.profile)
        where covered > 0 order by covered desc, element limit 1),
      'common', array(select h from generate_series(0,7) h
        where me_row.profile->'hobbies' @> jsonb_build_array(h)
          and recommended.profile->'hobbies' @> jsonb_build_array(h) order by h)
    ) into my_token, paired, input
    from xauna_private.future_pool(me_row) recommended
    where recommended.token=p_candidate;
    if not found then return '{"status":"denied"}'; end if;
    -- Waiting callers only check the exact reservation and current eligibility.
    -- Recheck ranking before returning any generated text or starting/finishing a generation.
    if p_action='poll' then
      select expires_at > clock_timestamp() into active from xauna_private.insights
      where owner=p_owner and topic=p_topic and candidate=p_candidate and facts=input
        and prompt=p_prompt and model=p_model and answer is null;
      if active then return '{"status":"pending"}'; end if;
    end if;
    if not paired and not exists (
      select from xauna_private.future_recommendations(me_row) where token=p_candidate
    ) then return '{"status":"denied"}'; end if;
  elsif p_topic in ('style','affection','comfort','tempo','pattern') and p_candidate is null
      and p_facts->>'kind' = 'reading'
      and p_facts - array['kind','stem','season','counts'] = '{}'
      and p_facts->'stem' <@ '[0,1,2,3,4,5,6,7,8,9]'::jsonb
      and p_facts->'season' <@ '[0,1,2,3]'::jsonb
      and jsonb_typeof(p_facts->'stem') = 'number' and jsonb_typeof(p_facts->'season') = 'number'
      and jsonb_array_length(p_facts->'counts') = 5
      and p_facts->'counts' <@ '[0,1,2,3,4,5,6,7,8]'::jsonb
      and (p_facts->'counts'->>((p_facts->>'stem')::int / 2))::int > 0
      and (select sum(n::int) from jsonb_array_elements_text(p_facts->'counts') n) in (6,8) then
    input := p_facts;
  else
    return '{"status":"denied"}';
  end if;

  if p_action = 'claim' then
    insert into xauna_private.insights as i
      (owner, topic, facts, profile_token, candidate, prompt, model, claim, expires_at)
    values (p_owner, p_topic, input, my_token, p_candidate, p_prompt, p_model, p_claim,
      clock_timestamp() + interval '30 seconds')
    on conflict (owner, topic, facts, candidate, prompt, model) do update
      set claim = excluded.claim, expires_at = excluded.expires_at
      where i.expires_at <= clock_timestamp();
    if found then
      perform xauna_private.count_action(p_owner, 'insight-generate', 10, interval '1 minute');
      return jsonb_build_object('status','generate','facts',input);
    end if;
  elsif p_action = 'finish' then
    update xauna_private.insights set answer = p_text, saved_at = clock_timestamp(), claim = null, expires_at = null
    where owner = p_owner and claim = p_claim and expires_at > clock_timestamp()
      and topic = p_topic and facts = input and candidate is not distinct from p_candidate
      and prompt = p_prompt and model = p_model
    returning answer into result;
    if not found then return '{"status":"denied"}'; end if;
    return jsonb_build_object('status','ready','text',result);
  end if;

  select answer, expires_at > clock_timestamp() into result, active from xauna_private.insights
  where owner = p_owner and topic = p_topic and facts = input
    and candidate is not distinct from p_candidate and prompt = p_prompt and model = p_model;
  if result is null then
    if active then return '{"status":"pending"}'; end if;
    return '{"status":"unavailable"}';
  end if;
  return jsonb_build_object('status','ready','text',result);
end;
$$;

revoke all on function public.xauna_insight(uuid,uuid,text,jsonb,uuid,text,text,text,uuid,text)
  from public, anon, authenticated, service_role;
grant execute on function public.xauna_insight(uuid,uuid,text,jsonb,uuid,text,text,text,uuid,text) to service_role;

commit;
