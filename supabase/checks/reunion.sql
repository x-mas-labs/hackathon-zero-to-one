begin;
set local plpgsql.check_asserts = on;

do $test$
declare
  ids uuid[];
  i int;
  google jsonb := '{"app_metadata":{"provider":"google"}}';
  a jsonb := '{"name":"김가람","birth":"1995-06-18"}';
  b jsonb := '{"name":"이봄날","birth":"1995-03-10"}';
  base jsonb := '{"type":"A","matchVersion":3,"startedAt":"2024-02-29"}';
  mine jsonb := base || jsonb_build_object('self',a,'partner',b);
  reverse_order jsonb := base || jsonb_build_object('self',b,'partner',a);
  payload jsonb;
  room_id uuid;
begin
  if exists (select from public.memory_schedule) or exists (select from public.memory_letters) then
    raise exception 'Run this check only on an empty memory schema';
  end if;
  select array_agg(gen_random_uuid()) into ids from generate_series(1,9);
  insert into auth.users(id) select unnest(ids);
  insert into auth.sessions(id,user_id,created_at) select id,id,now() from unnest(ids) as id;
  insert into public.memory_schedule(closes_at,opens_at,expires_at)
    values(now()+interval '1 hour',now()+interval '1 day',now()+interval '2 days');

  set local role authenticated;
  perform set_config('request.jwt.claims','{}',true);
  begin
    perform public.xauna_reunion(mine,true,true,true);
    raise exception 'Missing session accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims',(google || jsonb_build_object('sub',ids[1],'session_id',ids[1]))::text,true);
  begin
    perform public.xauna_reunion(mine,true,false,true);
    raise exception 'Missing consent accepted';
  exception when invalid_parameter_value then null;
  end;
  foreach payload in array array[
    mine || '{"matchVersion":2}'::jsonb,
    mine || '{"meetingPlace":{"type":"cafe"}}'::jsonb,
    mine || '{"startedAt":"2024-02"}'::jsonb,
    mine || '{"startedAt":"2023-02-29"}'::jsonb,
    mine || '{"startedAt":"2999-12-31"}'::jsonb,
    mine || '{"startedAt":"1995-03-11"}'::jsonb,
    mine #- '{partner,birth}',
    jsonb_set(mine,'{self,birth}','"1995-02-30"'),
    jsonb_set(mine,'{partner}',a)
  ] loop
    begin
      perform public.xauna_reunion(payload,true,true,true);
      raise exception 'Invalid reunion accepted';
    exception when invalid_parameter_value then null;
    end;
  end loop;
  perform public.xauna_reunion(mine,true,true,true);
  assert (select answers from public.memory_letters) =
    '{"type":"A","matchVersion":3,"self":{"name":"김**"},"partner":{"name":"이**"}}'::jsonb;
  assert public.memory_room()->>'state' = 'unavailable';

  for i in 2..9 loop
    perform set_config('request.jwt.claims',(google || jsonb_build_object('sub',ids[i],'session_id',ids[i]))::text,true);
    assert not exists (select from public.memory_letters);
    payload := case i
      when 2 then reverse_order || '{"startedAt":"2024-02-28"}'::jsonb
      when 3 then jsonb_set(reverse_order,'{self,birth}','"1995-03-11"')
      when 4 then jsonb_set(reverse_order,'{partner,name}','"김다른"')
      when 5 then jsonb_set(reverse_order,'{partner,name}','" 김가람 "')
      when 6 then reverse_order
      when 7 then mine || '{"startedAt":"2020-05-01"}'::jsonb
      when 8 then mine || '{"startedAt":"2020-05-01"}'::jsonb
      when 9 then reverse_order || '{"startedAt":"2020-05-01"}'::jsonb
    end;
    perform public.xauna_reunion(payload,true,true,true);
    if i = 5 then
      assert public.memory_room()->>'state' = 'candidate';
      room_id := (public.memory_room()->>'room')::uuid;
      assert public.memory_room('accept',room_id)->>'state' = 'waiting';
    else
      assert public.memory_room()->>'state' = 'unavailable';
    end if;
  end loop;
  perform set_config('request.jwt.claims',(google || jsonb_build_object('sub',ids[1],'session_id',ids[1]))::text,true);
  assert public.memory_room('accept',room_id)->>'state' = 'connected';
  reset role;
  assert (select count(*) from memory_private.rooms) = 1;
  delete from auth.users where id = ids[1];
  assert not exists (select from memory_private.rooms);
  assert not exists (select from memory_private.a_facts where owner_id = ids[1]);
end;
$test$;

rollback;
