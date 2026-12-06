# send-push

Edge Function que reenvía las notificaciones a Expo Push (FCM en Android, APNs en iOS).
La invoca la base de datos (`public.send_push`), no las apps.

## Puesta en marcha (una vez)

1. Elige un secreto largo y aleatorio (`SECRET`).
2. `npx supabase secrets set PUSH_FUNCTION_SECRET=<SECRET>`
3. `npx supabase functions deploy send-push --no-verify-jwt`
4. Aplica la migración `20260101000600_push_notifications.sql` (`npx supabase db push`).
5. En el SQL Editor, guarda la URL y el secreto en Vault:
   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/send-push', 'push_function_url');
   select vault.create_secret('<SECRET>', 'push_function_secret');
   ```
   Sin estos dos secretos `send_push()` no envía nada y solo registra un WARNING.

## Comprobar

```sql
select public.send_push(array['<user uuid>']::uuid[], 'Prueba', 'Hola', '{}'::jsonb);
select * from net._http_response order by created desc limit 5;
```
