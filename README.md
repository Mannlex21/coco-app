# Coco

Plataforma de delivery local con **3 apps móviles** (React Native + Expo) en un monorepo con npm workspaces.

| Paquete | Rol | Estado |
|---|---|---|
| `app-business` | Coco Negocios (dueños de negocio) | **Más avanzada**: auth, multi-negocio, catálogo completo, perfil, pedidos, dashboard (UI) |
| `app-client` | Coco (clientes) | Parcial: auth con su propio color y logo + shell copiado de business. Sin marketplace, carrito UI ni pedidos |
| `app-driver` | Coco Repartidor | Inicial: login, registro y sesión con Supabase + pantalla de inicio (saludo, estado y logout) |
| `shared` (`@coco/shared`) | Código común | Entidades, stores Zustand, hooks Supabase, theme, componentes, constantes |
| `supabase/` | Migraciones y seeds | `migrations/` (baseline, storage, RLS, pedidos y vencimiento), `seeds/dummy_data_*` |

## Stack

- React Native 0.88 + Expo 58, React 19, TypeScript
- Navegación: React Navigation 7 (stack + bottom-tabs), sin Expo Router
- Estado: Zustand (en `shared`)
- Backend: **Supabase** (Auth email/password, Postgres, Realtime, Storage bucket `coco-media`)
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
└── docs/                   # documentación del producto
    ├── COCO_PROJECT.md     # visión de producto (parcialmente desfasada)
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
```

### Sesión y roles

Las tres apps usan `useSessionBootstrap(supabase, { role, loadBusiness })`. Cada una solo acepta cuentas de su rol: si el rol no coincide, o no existe la fila en `users`, cierra la sesión y el login muestra el motivo (`authError` en `useAppStore`). Si la consulta falla (p. ej. sin red), la sesión se conserva y, si aún no había usuario cargado, el login muestra el error. `app-driver` pasa `loadBusiness: false` porque no carga negocio.

### Base de datos

RLS activo en todas las tablas: el catálogo es de lectura pública y solo el dueño del negocio lo escribe; las direcciones son privadas; repartidores solo ven pedidos propios o `accepted` sin asignar. El rol (`users.role`) se fija en el registro (`options.data.role` de `signUp`: `business`, `client` o `driver`) y un trigger impide cambiar `role` y `status` desde el cliente.

Aplicar con `npx supabase db push` tras `supabase link`. Si la base ya existe, marcar baseline y storage como aplicadas: `npx supabase migration repair --status applied 20260101000000 20260101000100`. Los `seeds/dummy_data_*.sql` son manuales (llevan un `owner_id` fijo); edítalo antes de ejecutarlos en el SQL editor. Tipos: `npm run gen:types` (regenerar tras cada migración).

### Calidad de código

```bash
npm run typecheck      # tsc en todos los workspaces
npm run lint           # ESLint (lint:fix para autocorregir)
npm run format         # Prettier (format:check solo verifica)
```

Estado: `tsc` limpio salvo `CatalogScreen.tsx` (tipo de `ScrollView` ref). ESLint tiene errores pendientes, entre ellos de las reglas de React Compiler (`react-hooks/refs`, `set-state-in-effect`). El código se formateó con Prettier (los `.md` quedan excluidos); `format:check` aún marca algunos `package.json` y `app.json`.

## Estado de `app-business`

Implementado:

- Login y registro (Supabase), splash, gate de sesión
- Tema light/dark persistido
- Multi-negocio: lista, negocio activo, alta, abrir/cerrar
- Catálogo: secciones, productos (imagen, precio, disponibilidad, orden), grupos de modificadores, ventas cruzadas
- Perfil: selector de negocio, preferencias, edición de usuario, horario del negocio, logout
- Dashboard: cards de ventas, pedidos, ratings y acciones rápidas (datos aún de presentación)
- Pedidos: pestañas Nuevos / En curso / No aceptados / Historial, detalle, aceptar/rechazar con motivo, asignar repartidor propio, tiempo real y cuenta regresiva de 10 min para aceptar (vence automáticamente con `pg_cron`)

Pendiente:

- Pedidos end-to-end (falta el flujo del cliente y la entrega del repartidor), alta de repartidores propios, chat, tracking, notificaciones push, pagos, mandaditos, suspensión por deuda
- Auth por OTP (planeado), bundle ids definitivos

## Documentación

- [`AI_PROJECT_CONTEXT.md`](./docs/AI_PROJECT_CONTEXT.md): arquitectura, convenciones y estado reales. Fuente de verdad técnica.
- [`COCO_PROJECT.md`](./docs/COCO_PROJECT.md): visión de producto, modelo de negocio, diseño.
  Donde difiere del código (Firebase vs Supabase), manda el código: el backend es solo Supabase.
- Publicar o actualizar en iOS (TestFlight / App Store) sin EAS: `scripts/ios-release.sh <client|business|driver|admin>`; el procedimiento completo está en la sección «Publicación en iOS sin EAS» de `COCO_PROJECT.md`.
