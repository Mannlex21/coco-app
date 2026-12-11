create temp table r(n text, msg text);
do $$
declare
  bid uuid := '577c4375-7495-4013-88dc-7f6a4e683900';
  cid uuid := auth.uid();
  p1 uuid := '3deecd05-6d8b-4614-ad8e-4bb2a614c633';
  oid uuid;
begin
  insert into orders (business_id, client_id, client_name, client_phone, kind, fulfillment, status, subtotal, delivery_cost, total, payment_status, platform_fee, delivery_location, delivery_address_text, delivery_municipality_key, pickup_municipality_key)
    values (bid, cid, 'QA Redondeo', '5512345678', 'business', 'pickup', 'pending', 33.33, 0, 33.33, 'pending', 0, '{"lat":0,"lng":0}', 'Calle Mina #21', 'Nayarit|Tuxpan', 'Nayarit|Tuxpan')
    returning id into oid;
  insert into order_items (order_id, product_id, quantity, price_at_order, selected_modifiers)
    values (oid, p1, 3, 33.33, '[]'::jsonb);
  insert into r select 'items_resync_99.99', 'subtotal=' || subtotal || ' total=' || total || ' delivery=' || delivery_cost from orders where id = oid;
  insert into r select 'precios_guardados', string_agg(price_at_order::text || ' x' || quantity, ' ; ') from order_items where order_id = oid;
end $$;
select n, msg from r;
