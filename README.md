# Coco

Plataforma de delivery local con **3 apps móviles** (React Native + Expo) en un monorepo con npm workspaces.

| Paquete | Rol | Estado |
|---|---|---|
| `app-business` | Coco Negocios (dueños de negocio) | **Más avanzada**: auth, multi-negocio, catálogo completo, perfil, dashboard (UI) |
| `app-client` | Coco (clientes) | Parcial: auth + shell copiado de business. Sin marketplace, carrito UI ni pedidos |
| `app-driver` | Coco Repartidor | Mínimo: shell visual + listener de Firebase Auth |
| `shared` (`@coco/shared`) | Código común | Entidades, stores Zustand, hooks Supabase, theme, componentes, constantes |
| `supabase/` | Migraciones y seeds | `migrations/` (baseline, storage, RLS), `seeds/dummy_data_*` |

## Stack

- React Native 0.88 + Expo 58, React 19, TypeScript
- Navegación: React Navigation 7 (stack + bottom-tabs), sin Expo Router
- Estado: Zustand (en `shared`)
- Backend: **Supabase** (Auth email/password, Postgres, Realtime, Storage bucket `coco-media`)
- Firebase: solo config residual/legado (la visión original usaba Firebase; el código actual usa Supabase)
- UI: `StyleSheet` + tokens en `shared/config/theme.ts`, tema light/dark in-app
- Tipos de BD: generados con la CLI de Supabase (`shared/core/database.types.ts`) y mapeados a entidades en `shared/core/mappers.ts`
- Calidad: ESLint 9 (`eslint-config-expo`) + Prettier, builds con EAS (`eas.json` por app)
- Idioma de UI: español. Nombres de código: inglés

## Estructura

```
coco-app/
├── app-business/   # src/{components,hooks,infrastructure,navigation,screens}
├── app-client/
├── app-driver/
├── shared/         # core/{entities,mappers,database.types}, hooks (stores + supabase/ + useSessionBootstrap), providers, components (UI reutilizable), config, constants
├── supabase/       # migrations/ (esquema + RLS) y seeds/ (datos de prueba)
├── COCO_PROJECT.md         # visión de producto (parcialmente desfasada)
└── AI_PROJECT_CONTEXT.md   # contexto técnico basado en el código real
```

Las apps importan `shared` por rutas profundas, por ejemplo `@coco/shared/hooks/useTheme`. El alias `@` apunta a `./src` de cada app.

## Puesta en marcha

```bash
npm install                  # en la raíz (instala todos los workspaces)
cd app-business
# crear .env (ver abajo)
npx expo start               # Metro / Expo
npm run android              # expo run:android (build nativo)
```

`app-client` y `app-driver`: `npm run android` / `npm run ios` ejecutan `expo start --android|--ios`.

### Variables de entorno

Archivo `.env` en la raíz de cada app (ignorado por git), leído con `react-native-dotenv`:

```
SUPABASE_URL=
SUPABASE_ANON_KEY=
FIREBASE_API_KEY=
FIREBASE_AUTH_DOMAIN=
FIREBASE_DATABASE_URL=
FIREBASE_PROJECT_ID=
FIREBASE_STORAGE_BUCKET=
FIREBASE_MESSAGING_SENDER_ID=
FIREBASE_APP_ID=
```

### Base de datos

RLS activo en todas las tablas: el catálogo es de lectura pública y solo el dueño del negocio lo escribe; las direcciones son privadas; repartidores solo ven pedidos propios o `accepted` sin asignar. El rol (`users.role`) se fija en el registro (`options.data.role` de `signUp`: `business` o `client`) y un trigger impide cambiar `role` y `status` desde el cliente.

Aplicar con `npx supabase db push` tras `supabase link`. Si la base ya existe, marcar baseline y storage como aplicadas: `npx supabase migration repair --status applied 20260101000000 20260101000100`. Los `seeds/dummy_data_*.sql` son manuales (llevan un `owner_id` fijo); edítalo antes de ejecutarlos en el SQL editor. Tipos: `npm run gen:types` (regenerar tras cada migración).

### Calidad de código

```bash
npm run typecheck      # tsc en todos los workspaces
npm run lint           # ESLint (lint:fix para autocorregir)
npm run format         # Prettier (format:check solo verifica)
```

Estado: `tsc` limpio salvo `CatalogScreen.tsx` (tipo de `ScrollView` ref). ESLint tiene errores pendientes de las reglas de React Compiler (`react-hooks/refs`, `set-state-in-effect`) y el código aún no está formateado con Prettier.

## Estado de `app-business`

Implementado:

- Login y registro (Supabase), splash, gate de sesión
- Tema light/dark persistido
- Multi-negocio: lista, negocio activo, alta, abrir/cerrar
- Catálogo: secciones, productos (imagen, precio, disponibilidad, orden), grupos de modificadores, ventas cruzadas
- Perfil: selector de negocio, preferencias, edición de usuario, horario del negocio, logout
- Dashboard: cards de ventas, pedidos, ratings y acciones rápidas (datos aún de presentación)

Pendiente:

- Tab **Pedidos** (placeholder)
- Pedidos end-to-end, asignación de repartidor, chat, tracking, notificaciones push, pagos, mandaditos, suspensión por deuda
- Auth por OTP (planeado), bundle ids definitivos, `eas.json`, linter y script de typecheck

## Documentación

- [`AI_PROJECT_CONTEXT.md`](./AI_PROJECT_CONTEXT.md): arquitectura, convenciones y estado reales. Fuente de verdad técnica.
- [`COCO_PROJECT.md`](./COCO_PROJECT.md): visión de producto, modelo de negocio, diseño.
  Donde difiere del código (Firebase vs Supabase), manda el código.
