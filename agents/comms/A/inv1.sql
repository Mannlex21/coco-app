create temp table r(n text, msg text);
do $$
declare
  bid uuid := 'fef109d4-6144-4e43-a65f-27d482b0e5e8';
  cid uuid;
  pid uuid;
  oid uuid;
  sb numeric;
  wd numeric;
  i int;
begin
  select client_id into cid from orders where business_id = bid and client_id is not null limit 1;
  select id into pid from products where business_id = bid limit 1;
  select coalesce(sum(amount),0) into sb from business_ledger where business_id = bid;
  select coalesce("weeklyDebt",0) into wd from businesses where id = bid;
  insert into r values('antes', 'ledger=' || sb || ' weeklyDebt=' || wd);
  for i in 1..3 loop
    insert into orders (business_id, client_id, client_name, client_phone, kind, fulfillment, status, subtotal, delivery_cost, total, payment_status, platform_fee)
      values (bid, cid, 'QA Invariante', '5512345678', 'business', 'pickup', 'pending', 100, 0, 100, 'pending', 0)
      returning id into oid;
    insert into order_items (order_id, product_id, quantity, price_at_order, selected_modifiers)
      values (oid, pid, 1, 100, '[]'::jsonb);
    update orders set status = 'accepted' where id = oid;
    update orders set status = 'delivered' where id = oid;
  end loop;
  select coalesce(sum(amount),0) into sb from business_ledger where business_id = bid;
  select coalesce("weeklyDebt",0) into wd from businesses where id = bid;
  insert into r values('despues_3_pedidos', 'ledger=' || sb || ' weeklyDebt=' || wd || ' diff=' || (sb - wd));
end $$;
select n, msg from r
union all
select 'descuadres_globales', count(*)::text from (
  select b.id from businesses b
  left join (select business_id, sum(amount) s from business_ledger group by business_id) l on l.business_id = b.id
  where coalesce(l.s,0) <> coalesce(b."weeklyDebt",0)
) x;
