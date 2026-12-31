begin;

create function public.xauna_reunion(answers jsonb, adult boolean, processing boolean, reconnect boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := memory_private.require_member();
  mine jsonb := answers->'self';
  other jsonb := answers->'partner';
  my_name text;
  other_name text;
  started text := answers->>'startedAt';
  day_text text;
  today date := (statement_timestamp() at time zone 'Asia/Seoul')::date;
  secret bytea;
  my_token bytea;
  other_token bytea;
  bucket bytea;
  members uuid[];
begin
  perform from public.memory_schedule where clock_timestamp() < closes_at and matched_at is null for share;
  if not found then raise insufficient_privilege using message = 'Registration closed'; end if;
  if (adult and processing and reconnect) is not true or octet_length(answers::text) > 8192 then
    raise exception 'Consent missing or answers too long' using errcode = '22023';
  end if;
  perform memory_private.require_fields(answers, array['type','matchVersion','self','partner','startedAt']);
  perform memory_private.require_fields(mine, array['name','birth']);
  perform memory_private.require_fields(other, array['name','birth']);
  if answers->>'type' is distinct from 'A' or answers->'matchVersion' is distinct from '3'::jsonb then
    raise exception 'Invalid relationship' using errcode = '22023';
  end if;
  my_name := memory_private.clean(mine->'name', 80);
  other_name := memory_private.clean(other->'name', 80);

  begin
    foreach day_text in array array[mine->>'birth', other->>'birth', started] loop
      if (day_text ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') is not true
         or day_text::date not between date '1900-01-01' and today then
        raise exception 'Invalid date' using errcode = '22023';
      end if;
    end loop;
  exception when datetime_field_overflow or invalid_datetime_format then
    raise exception 'Invalid date' using errcode = '22023';
  end;
  if started::date <= greatest((mine->>'birth')::date, (other->>'birth')::date) then
    raise exception 'Invalid start date' using errcode = '22023';
  end if;

  perform memory_private.count_action(me, 'seal', 3);
  select k.secret into strict secret from memory_private.match_key k;
  my_token := memory_private.token(array['reunion-v3', started, lower(my_name), mine->>'birth'], secret);
  other_token := memory_private.token(array['reunion-v3', started, lower(other_name), other->>'birth'], secret);
  if my_token = other_token then
    raise exception 'Indistinguishable participants' using errcode = '22023';
  end if;
  bucket := memory_private.token(array['pair-v3',
    encode(least(my_token, other_token),'hex'), encode(greatest(my_token, other_token),'hex')], secret);

  insert into public.memory_letters(owner_id, answers, adult, processing, reconnect, consent_version)
    values (me, jsonb_build_object('type','A','matchVersion',3,
      'self', jsonb_build_object('name', memory_private.mask_name(my_name)),
      'partner', jsonb_build_object('name', memory_private.mask_name(other_name))
    ), adult, processing, reconnect, '2026-12-31');

  -- The v2 trigger skips rows without duration_tokens. The indexed place_token
  -- column holds the unordered pair key so concurrent reciprocal seals serialize.
  perform pg_advisory_xact_lock(hashtextextended(encode(bucket,'hex'),0));
  insert into memory_private.a_facts(owner_id, self_token, partner_token, place_token)
    values (me, my_token, other_token, bucket);
  select array_agg(owner_id order by owner_id) into members
    from (
      select f.owner_id, f.self_token, f.paired
        from memory_private.a_facts f join public.memory_letters l using(owner_id)
        where f.place_token = bucket
          and ((f.self_token = my_token and f.partner_token = other_token)
            or (f.self_token = other_token and f.partner_token = my_token))
        for key share of l
    ) candidates
    having count(*) = 2 and count(distinct self_token) = 2 and not bool_or(paired);
  if members is null then return; end if;
  insert into memory_private.rooms(first_id, second_id) values (members[1], members[2]);
  update memory_private.a_facts set paired = true where owner_id = any(members);
end;
$$;

revoke all on function public.xauna_reunion(jsonb,boolean,boolean,boolean) from public, anon, authenticated, service_role;
grant execute on function public.xauna_reunion(jsonb,boolean,boolean,boolean) to authenticated;

commit;
