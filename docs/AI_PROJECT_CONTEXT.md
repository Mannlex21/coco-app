# AI_PROJECT_CONTEXT.md — Coco

> **Single Source of Truth** para agentes de IA y desarrolladores.  
> Generado a partir del código real del repositorio `coco-app` (no solo de la visión original).  
> Complementa, y en varios puntos **corrige**, el documento de producto `COCO_PROJECT.md`.

---

## Cómo usar este archivo

Cualquier IA que trabaje en este repo debe:

1. Tratar **este archivo** como el mapa de arquitectura y convenciones vigentes.
2. Tratar **`COCO_PROJECT.md`** como visión de producto, reglas de negocio y roadmap (algunas decisiones técnicas allí están **desactualizadas**).
3. No inventar Turborepo, Nx, Expo Router, Redux, TanStack Query, Zod ni NativeWind: **no están en el código**.
4. Distinguir claramente **lo implementado** vs **lo planeado**.

---

## 1. Visión General del Monorepo

### 1.1 Propósito

**Coco** es una plataforma de delivery e-commerce local para pueblos pequeños de México (arranque en Tuxpan, Nayarit). Digitaliza los “mandaditos”: conecta **clientes**, **negocios locales** y **repartidores**.

Tres aplicaciones móviles independientes (una por rol), pensadas para publicarse por separado en Google Play, compartiendo dominio, tema y lógica en un paquete interno.

| App | Nombre de producto | Rol | Madurez actual en código |
|---|---|---|---|
| `app-business` | Coco Negocios | Dueños/staff de negocios | **Más avanzada**: auth Supabase, dashboard, catálogo completo, perfil |
| `app-client` | Coco | Clientes finales | **Flujo de compra**: directorio, detalle de negocio, carrito, checkout (envío / recoger / cita), pedidos y Perfil; tabs Inicio / Mandados / Pedidos (botón redondo) / Perfil; Inicio con encabezado fijo (dirección, avisos, buscador, filtros y categorías), lista única y filtros «Con citas» y «A domicilio»; tienda con productos y servicios en pestañas y dos carritos independientes; carrito flotante con notas e imagen; Me gusta en BD (`business_favorites`); mandados con contraofertas |
| `app-driver` | Coco Repartidor | Repartidores | Escrita (06-Dic-2026), sin probar: tabs Inicio / Pedidos / Perfil sobre Supabase; ver `COCO_PROJECT.md` → `app-driver` |

### 1.2 Herramienta de gestión del monorepo

**No hay Turborepo ni Nx.** El monorepo es **npm Workspaces** definidos en el `package.json` raíz:

```json
{
  "name": "coco-app",
  "private": true,
  "workspaces": ["shared", "app-client", "app-business", "app-driver"]
}
```

- Gestor: **npm** (`package-lock.json` en la raíz).
- Paquete interno: `@coco/shared` (`"@coco/shared": "*"` en cada app).
- Metro de cada app añade `watchFolders` al workspace root para resolver `shared/` y `node_modules` de la raíz.
- TypeScript de cada app mapea:
  - `@/*` → `./src/*` (código de la app)
  - `@coco/shared` y `@coco/shared/*` → `../shared` (imports profundos, no solo el barrel)

No existen scripts de orquestación en la raíz (ni `dev`, ni `lint`, ni `build` globales). Cada app se levanta desde su carpeta con Expo.

### 1.3 Relación con `COCO_PROJECT.md`

El documento de producto describe un MVP sobre **Firebase (Auth OTP, Firestore, RTDB, Storage, FCM)** y un patrón Repository estricto. El código vigente de negocio/cliente usa **Supabase (Auth email/password + Postgres + Storage)** como backend principal. Firebase permanece como dependencia y como config residual (sobre todo en `app-driver` y archivos `infrastructure/firebase/`).

**Regla para IAs:** implementar features de catálogo, usuarios y negocios contra **Supabase**. No asumir que Firestore es la fuente de verdad del catálogo.

---

## 2. Estructura del Monorepo (Apps y Packages)

### 2.1 Árbol principal (simplificado)

```
coco-app/
├── package.json                 # workspaces + firebase raíz
├── package-lock.json
├── tsconfig.json                # extends expo/tsconfig.base (vacío)
├── docs/                        # COCO_PROJECT.md (visión de producto), AI_PROJECT_CONTEXT.md (este archivo), test.md
├── README.md                    # mínimo ("# coco-app")
│
├── shared/                      # paquete @coco/shared
│   ├── package.json
│   ├── index.ts                 # barrel incompleto (ver §2.3)
│   ├── config/theme.ts          # paleta, spacing, tipografía, sombras
│   ├── constants/               # TABLES, roles, PLATFORM, labels
│   ├── core/entities/           # modelos de dominio TypeScript
│   ├── hooks/                   # Zustand stores + hooks de datos Supabase
│   ├── providers/               # Supabase, Dialog, ContextMenu
│   ├── components/              # UI compartida (logo, dialog, Google button)
│   └── infrastructure/supabase/ # client factory + StorageRepository
│
├── app-business/                # app Expo más completa
│   ├── App.tsx                  # providers + gate auth
│   ├── index.ts                 # registerRootComponent
│   ├── app.json
│   ├── babel.config.js          # alias @ + react-native-dotenv
│   ├── metro.config.js          # watchFolders monorepo
│   ├── env.d.ts
│   └── src/
│       ├── navigation/
│       ├── screens/             # feature folders
│       ├── components/          # UI local de la app
│       ├── hooks/               # hooks de tabs
│       └── infrastructure/      # supabase + firebase por app
│
├── app-client/                  # misma forma, menos features
│   ├── App.tsx                  # casi clon de app-business
│   └── src/screens, navigation, infrastructure
│
└── app-driver/                  # scaffold
    ├── App.tsx                  # UI placeholder + Firebase Auth
    └── src/infrastructure/firebase/
```

No hay carpetas `apps/` ni `packages/` al estilo Turborepo. Las apps viven en la raíz: `app-*` + `shared`.

No hay carpetas nativas `ios/` ni `android/` versionadas (flujo Expo managed / prebuild bajo demanda). `app-business` usa `expo run:android` / `expo run:ios` (implica prebuild cuando haga falta). `app-client` y `app-driver` usan `expo start --android|--ios`.

### 2.2 Relación y dependencias internas

```
app-business ──depends──► @coco/shared
app-client   ──depends──► @coco/shared
app-driver   ──depends──► @coco/shared

shared ──► zustand, @supabase/supabase-js, firebase (dep)
shared ──peer──► react, react-native, react-native-svg
```

Cada app **instancia su propio cliente Supabase** (URL/anon key vía `@env`) y lo inyecta con `SupabaseProvider`. Los hooks de `shared` **nunca** crean el cliente: lo leen con `useSupabaseContext()`.

Firebase se inicializa **por app** en `src/infrastructure/firebase/config.ts` (no hay adapter compartido en `shared/infrastructure/firebase/` pese a lo descrito en `COCO_PROJECT.md`).

### 2.3 Barrel `@coco/shared` vs imports profundos

`shared/index.ts` exporta entities, constants, theme, `useAppStore` y **`core/repositories`** — carpeta **inexistente**. El patrón real en las apps es importar **rutas profundas**:

```ts
import { useTheme } from "@coco/shared/hooks/useTheme";
import { Colors } from "@coco/shared/config/theme";
import { User } from "@coco/shared/core/entities/User";
import { TABLES } from "@coco/shared/constants";
import { CocoWordmark } from "@coco/shared/components";
```

Al añadir código compartido, preferir paths profundos consistentes con el resto del repo, no asumir que el barrel raíz está completo.

### 2.4 Organización de `shared/`

| Ruta | Responsabilidad |
|---|---|
| `core/entities/` | Tipos de dominio (camelCase frontend) |
| `hooks/use*Store.ts` | Zustand (estado en memoria; `useAppStore` persiste un subset) |
| `hooks/supabase/use*.ts` | Acceso a Postgres: fetch, realtime, CRUD, mapping snake→camel |
| `providers/` | Contextos React (Supabase client, diálogos, menú contextual) |
| `infrastructure/supabase/` | `StorageRepository`, subida de archivos |
| `components/` | CocoSplash, CocoLoader, CocoWordmark, FloatingTabBar, Typography (Text/TextInput con Inter), AppDialog, GoogleButton, CustomContextMenu |
| `config/theme.ts` | Design tokens |
| `constants/` | Tablas, roles, fees, labels de UI |

---

## 3. Stack Tecnológico y Dependencias

### 3.1 Versiones clave (código actual)

| Tecnología | Versión | Notas |
|---|---|---|
| Expo SDK | ~58.0.21 | Managed workflow; los APK se compilan en local |
| React Native | 0.88.1 | Motor JS por defecto de Expo: **Hermes** |
| React | 19.3.0 | |
| TypeScript | ~5.9.2 | `strict: true` en apps y shared |
| Node package manager | npm workspaces | |
| Entry | `index.ts` → `registerRootComponent(App)` | No Expo Router |

### 3.2 Librerías principales (realidad vs plan)

| Área | En el código | NO está |
|---|---|---|
| Estado global | **Zustand 4.5** (`shared`) | Redux, Jotai, Recoil |
| Datos / API | **Supabase JS 2.100** + hooks propios | TanStack Query, Axios, GraphQL |
| Auth vigente (business/client) | **Supabase Auth** email + password | OTP SMS (planeado) |
| Auth residual | Firebase Auth + AsyncStorage persistence | |
| UI / estilos | **React Native StyleSheet** + tokens en `theme.ts` | NativeWind, Tamagui, Styled Components |
| Iconos | `@expo/vector-icons` (Ionicons, MaterialIcons) | |
| Navegación | **React Navigation 7** (native + stack + bottom-tabs) en `app-business` | Expo Router |
| Formularios | Estado local `useState` + validación manual | React Hook Form, Zod |
| Imágenes | `expo-image-picker`, `expo-file-system` (business) | |
| Listas drag | `react-native-draggable-flatlist` (business) | |
| Teclado | `shared/components/FormScrollView` + `SoftKeyboardAvoidingView` | |
| Animación | `react-native-reanimated` 4 (business) | |
| SVG | `react-native-svg` 15.15.3 | |
| Env | `react-native-dotenv` → módulo `@env` | `expo-constants` extra, `react-native-config` |
| Persistencia sesión Supabase | **expo-secure-store** (business) | |
| Persistencia Firebase Auth | **AsyncStorage** | MMKV, SQLite |
| Persistencia Zustand (`useAppStore`) | SecureStore adapter (cart + themeMode) | |

`app-client` ya declara las dependencias de navegación y secure-store (alineadas con business).

### 3.3 Backend y servicios

| Servicio | Uso actual | Uso planeado (`COCO_PROJECT.md`) |
|---|---|---|
| **Supabase Postgres** | users, businesses, catalog (sections, products, modifiers, cross-sells) + Realtime | No estaba en el plan original |
| **Supabase Auth** | Email/password; sesión en SecureStore | OTP teléfono Firebase |
| **Supabase Storage** | Bucket `coco-media`; avatares y fotos de producto | Firebase Storage |
| **Firebase Auth / Firestore / RTDB** | Config e init en las 3 apps; driver usa `onAuthStateChanged`; business/client aún importan config | Auth OTP, pedidos, tracking GPS |
| FCM / Mapbox / MercadoPago | No implementados | Fases 1–5 del roadmap |

### 3.4 Identidad visual (tokens reales en código)

Sistema **Sol 5** (ver `COCO_PROJECT.md` §11). La paleta está en **JSON**: `shared/config/colors.light.json` y `colors.dark.json`; `shared/config/theme.ts` los importa y exporta `Colors.light` / `Colors.dark` (tipo `ColorPalette`). **No usar colores directos en componentes: siempre `useTheme().colors`.**

| Token | Light | Rol |
|---|---|---|
| `clientBg` / `businessBg` / `driverBg` | `#2BB673` / `#FF6B4A` / `#3B82F6` | Color de rol (más claros en oscuro) |
| `backgroundLight`, `surfaceLight` | `#FFFFFF` | Lienzo |
| `inputBg`, `borderLight`, `borderStrong`, `floatingBg` | grises cálidos | Campos, líneas, barra flotante |
| `textPrimaryLight`, `textSecondaryLight`, `textOnPrimary` | `#161412` / `#7A726A` / `#FFFFFF` | Texto |
| `leaf`, `leafRib`, `scrim`, `shadow` | marca y superposiciones | |
| Semánticos | success / error / warning / info + variantes `…Light` | Estados |

También `Spacing`, `BorderRadius` (todo 8, salvo `full`), `FontSize`, `FontWeight` y `Shadow` (sin sombra). Componentes de marca: `CocoSplash`, `CocoLoader` (con `overlay`), `CocoWordmark`. Tipografía Inter: importar `Text`/`TextInput` de `@coco/shared/components/Typography` (no de `react-native`); `useAppFonts` carga las fuentes en `App.tsx`. La mascota (`CocoLogo`) y `CocoLoadingScreen` se eliminaron.

---

## 4. Navegación y Arquitectura de Pantallas

### 4.1 Gate de autenticación (business y client)

`App.tsx`:

1. `SupabaseProvider` con el cliente de la app.
2. Splash `CocoLoadingScreen` mientras `isLoadingAuth` o splash de 3s (`appIsReady`).
3. `supabase.auth.onAuthStateChange` → carga fila `users` → `setUser` + `loadActiveBusiness`.
4. Si hay `user` → `MainNavigator`; si no → `AuthStack`.
5. Providers de overlay: `SafeAreaProvider`, `ContextMenuProvider`, `DialogProvider`, `NavigationContainer` con tema derivado de Zustand.

`AuthStack` **no es un navigator de React Navigation**: es un switch de estado `isRegistering` entre `LoginScreen` y `RegisterScreen`.

### 4.2 `app-business` — stacks y tabs

**Root stack** (`MainNavigator`) envuelve tabs + pantallas de formulario/modales (`headerShown: false`; títulos vía `route.params?.title`).

**Bottom tabs:**

| Tab | Componente | Estado |
|---|---|---|
| Inicio | `DashboardScreen` | Implementado (métricas aún mock/UI) |
| Pedidos | `OrdersScreen` (tabs internas `new` / `active` / `missed` / `history`) | Implementado |
| Catálogo | `CatalogScreen` | Implementado (4 sub-tabs internas) |
| Perfil | `ProfileScreen` | Implementado |

**Pantallas del root stack (sobre tabs):**

| Name | Presentación | Feature |
|---|---|---|
| `BusinessSetup` | card | Alta/edición de negocio |
| `ProductForm` | card | CRUD producto |
| `ProductPicker` | modal | Selección de productos |
| `ModifierGroupPicker` | modal | Selección de grupos |
| `CrossSellItemsConfig` | modal | Items de venta cruzada |
| `ModifierPicker` | modal | Selección de opciones |
| `ModifierForm` | modal | Form de modificador |
| `SectionForm` | modal | Form de sección |
| `ModifierGroupForm` | modal | Form de grupo |
| `CrossSellAssociation` | modal | Asociación cross-sell |
| `UserSetup` | modal | Editar perfil usuario |
| `BusinessSchedule` | modal | Horario del negocio |
| `OrderDetail` | card | Detalle del pedido y acciones (aceptar, rechazar, asignar, liberar, cancelar) |

Tabs internas de **Catálogo** (estado local, no React Navigation): `secciones` | `productos` | `grupoModificadores` | `ventasCruzadas`.

### 4.3 `app-client` — navegación

Tabs **Inicio**, **Mandados** (`app-client/src/screens/Home/ErrandsScreen.tsx`), **Pedidos** (botón redondo; En curso / Historial, con globo de pedidos activos) y **Perfil**. Inicio: una sola lista (sin botones de modo) con encabezado fijo: dirección (`AddressSheet`, tabla `user_addresses`), avisos (campana con bandeja), buscador, filtros —incluidos «Con citas» y «A domicilio» (envío o servicio en casa del cliente)— y categorías/giros del admin (`useCatalogs`). Tiendas con 6 productos o menos: tarjetas grandes y sin barra de categorías (automático). **Buscador (20-Dic, migración `17500`)**: busca por nombre del negocio, giro, producto, servicio o sección, sin distinguir acentos (`client_search`, hasta 3 nombres por negocio; la tarjeta muestra «Tiene: …»). Inicio, la tienda y el carrito se vuelven a consultar solos cada 30 s, al volver a la pantalla y al volver a la app (`useAutoRefresh` en `app-client/src/hooks/useBusinessDirectory.ts`); jalar para actualizar en la tienda también refresca si está abierto. Root stack: `BusinessDetail` (catálogo por secciones según `is_on_shift`; cabecera con búsqueda, Me gusta y menú), `BusinessInfo`, `Cart`, `Checkout`, `Errand`, `OrderDetail`, `Notifications` (bandeja), `NotificationPrefs` y las pantallas compartidas (UserSetup, Legal, DeleteAccount, ChangePassword). Acento = `clientBg` / `clientLight`.

- **Datos:** `useBusinessDirectory`/`useBusinessById`, `useBusinessCatalog` (una consulta anidada secciones → productos → modificadores), `useClientSync` (carga + Realtime de `orders`/`order_items` del cliente, en `useOrderStore`) y `useClientActions` (crear pedido, reservar cita, cancelar, reportar, calificar, PIN). `useClientStore` guarda nombre/teléfono/zona del negocio y del repartidor de cada pedido.
- **Carrito** (`useAppStore`): un solo negocio; dos carritos independientes, de productos («Ver carrito») y de servicios («Agendar»), para negocios que venden ambos; cada línea (`lineId`) lleva imagen, extras y `maxPerOrder`; la **nota es del pedido** (`cartNote`), no por producto. El carrito flota como píldora "Ver carrito" solo en Inicio y Pedidos (`CartBar`); en la tienda el pie lleva cantidad y total arriba y el botón «Ver carrito» sin montos. Cambiar de negocio pide confirmación y lo vacía. Se vacía junto con los pedidos al cerrar sesión (el cliente puede salir con pedidos o citas en curso), al eliminar la cuenta y si entra una cuenta distinta (`cartOwnerId`).
- **Reglas aplicadas en la app (la base las vuelve a validar):** negocio abierto para pedir productos; pedido mínimo; formas de entrega según `fulfillmentModes`; límite por pedido; productos pausados o agotados; teléfono obligatorio; dirección solo con envío o cita a domicilio; las citas se piden solo con `book_service` (fecha con `ServiceSlotPicker` y la duración de los servicios); datos bancarios del apartado.
- **Me gusta:** tabla `business_favorites` (RLS propia), `useFavorites` con cambio optimista.
- **Bandeja:** `user_notifications` se llena desde `send_push` (respeta preferencias, 60 días de retención) y `useInbox` la sigue con Realtime.
- **Mandados:** `ErrandScreen` (`create_errand`, tarifa mínima de `platform_settings`), seguimiento en Pedidos (`kind = errand`), contraofertas en vivo (`useCounteroffers`, `client_respond_counteroffer`) y `cancel_errand`. Sin calificación (`order_reviews` exige negocio).
- **Botones:** `SecondaryButton` (compartido) para Cancelar/Cerrar; los diálogos apilan botones con etiquetas largas.
- **Pedidos:** PIN (`my_order_pin`) visible con repartidor asignado o en camino, en pedidos de negocio (obligatorio, migración `17200`) si no se liberó (`pin_required`, `pin_released_at`; los mandados llevan PIN siempre (migración `17900`): el cliente lo comparte por WhatsApp (`Share`) si recibe otra persona; si no se puede dar, el repartidor reporta (`driver_report_pin_problem`, nota «PIN: …») y el admin lo libera (`app_admin_release_pin`, botón «Liberar PIN» en Cobranza). Al entregar, `orders.route_snapshot` guarda paradas y camino (≤300 puntos) para el historial (`RouteSnapshotMap`); cancelar cita (`client_cancel_service`), reportar apartado (`client_report_service`) y calificar (`rate_order`).

Antes de crear el pedido `assertCartIsCurrent` revisa que el negocio siga abierto (envío/recoger), disponibilidad, inventario (`products.stock`), tope por pedido y precio; el "+" de la lista respeta el menor entre inventario y `max_per_order`.

Pendiente: calificar mandados, ventas cruzadas, ver el vehículo del repartidor, cancelar pedidos de envío/recoger por el cliente (feature futura, ver `COCO_PROJECT.md`; la base no lo permite hoy) y ubicación GPS. `delivery_pin_required()` ya vale `true` (migración 5500).

### 4.4 `app-driver`

Sin React Navigation. Una sola vista: logo, estado online/offline vía Firebase Auth, texto “Ver Pedidos” no navegable.

### 4.5 Patrón de organización (pantallas / componentes)

**Feature-based**, no Atomic Design formal.

```
src/screens/<Feature>/
  <Feature>Screen.tsx
  components/          # piezas solo de esa feature
  screens/             # sub-pantallas (Profile)
  Tabs/                # sub-features (Catalog)
src/hooks/use<Feature>Tab.tsx   # orquestación UI + menús + navegación
src/components/        # UI reutilizable de la app (no de shared)
```

Convención observada:

- Pantallas exportan componentes nombrados (`export const DashboardScreen`).
- Componentes de feature se reexportan con `index.ts` cuando hay varios.
- Lógica de listados (búsqueda, context menu, move up/down, delete) vive en hooks `useProductsTab`, `useSectionsTab`, `useModifiersGroupTab`, `useCrossSellsTab`.
- CRUD y mapping DB viven en `shared/hooks/supabase/*`.
- Feedback al usuario: `useDialog()` / `useContextMenu()`, no `Alert` nativo como patrón principal.

Estilos: `StyleSheet.create` en el mismo archivo, tokens de `@coco/shared/config/theme`, colores vía `useTheme().colors` (soporta light/dark desde Zustand).

---

## 5. Modelos de Datos y Estado Global

### 5.1 Estrategia de nombres

- **Frontend / TypeScript:** camelCase (`imageUrl`, `businessId`, `isAvailable`).
- **Supabase (catálogo):** snake_case (`image_url`, `business_id`, `is_available`).
- **Excepción:** `useBusiness` lee/escribe `businesses` con campos **camelCase en Postgres** (`ownerId`, `isOpen`, `createdAt`). No asumir un único convenio en todas las tablas.
- Los hooks de catálogo mapean filas DB → entidades. Cross-sells tienen tipos `DB*` + `mapDBCrossSellToFrontend`.

### 5.2 Roles

```ts
type RolesApp = "client" | "driver" | "business" | "none";
type RolesBusiness = "owner" | "manager" | "employee";
```

`RolesBusiness` está definido pero el flujo de staff multi-rol **no está implementado** (los negocios se filtran por `ownerId`).

### 5.3 Entidades TypeScript (`shared/core/entities`)

#### User

```ts
interface User {
  id: string;
  phone: string;
  name: string;
  email?: string;
  role: RolesApp;
  fcmToken?: string;
  status: "active" | "suspended" | "pending_verification";
  avatarUrl?: string;
  lastActiveBusinessId?: string;
  createdAt: Date;
  updatedAt: Date;
}
```

Tabla Supabase `users` (snake: `fcm_token`, `avatar_url`, `last_active_business_id`).

#### Business

Campos clave: `id`, `ownerId`, `name`, `description?`, `category` (`food|pharmacy|grocery|bakery|other`), `address`, `location: {lat,lng}`, `phone`, `logoUrl?`, `coverUrl?`, `isOpen`, `deliveryCost`, `autoSchedule`, `openingHours[]`, `timezone`, `plan` (`free|basic|premium`), `platformFee`, `weeklyDebt`, `lastPaymentDate?`, `paymentDeadline?`, `status` (`active|suspended|pending_approval`), `rating?`, `totalOrders?`, timestamps.

Alta desde app: `status: "pending_approval"`, `plan: "free"`, `isOpen: false`.

#### Product

`id`, `businessId`, `name`, `description`, `price`, `imageUrl?`, `isAvailable`, `position`, timestamps, `sectionIds[]`, `modifierGroupIds[]`.  
Relaciones N:N vía `product_sections` y `product_modifiers`.

#### Section

`id`, `businessId`, `name`, `description?`, `position`, `isAvailable`, `visualizationType`, timestamps, `products: Product[]` (hidratados en `useSection`).

#### Modifier / ModifierGroup

```ts
interface Modifier {
  id: string;
  name: string;
  extraPrice?: number;
  isAvailable: boolean;
}
interface ModifierGroup {
  id: string;
  name: string;
  internalName: string;
  minSelectable: number;
  maxSelectable: number;
  isAvailable: boolean;
  choices: Modifier[];
}
```

Tablas: `modifier_groups`, `modifier_options`. El hook también expone `productsCount` y `businessId` aunque no estén en la interfaz base.

#### ProductCrossSellGroup / Item

Grupos de sugerencias por `originProductId`, con `visualizationType: "list" | "grid"`, items con snapshot del producto sugerido (se cobra su precio normal; la columna `override_price` queda sin uso).

#### Order (implementado en `app-business`)

Entidad alineada al esquema Supabase (`shared/core/entities/Order.ts`, mapper `mapOrder`).  
`status: pending | accepted | assigned | in_transit | delivered | cancelled`  
`cancelledBy: client | business | driver | system` (`system` = venció sin respuesta; pestaña "No aceptados").  
Campos clave: `clientName`/`clientPhone` (snapshot), `items[]` con `productName`, `unitPrice`, `modifiers[]`, `subtotal`, `deliveryCost`, `platformFee`, `total`, `paymentStatus`, `expiresAt?`, `driverId?`/`driverName?`/`driverType?`.  
Los mandados (`kind = errand`), las citas (`fulfillment = service`), recoger en negocio (`pickup`) y los campos de apartado/vehículo ya existen: ver "Evolución posterior (migraciones 2900–4100)" más abajo y `COCO_PROJECT.md`.

#### DriverAccount, Message, TrackingLocation

Definidos para fees semanales, chat por pedido y GPS RTDB. **Sin hooks de implementación.**

### 5.4 Tablas Supabase conocidas por el código

Declaradas en `TABLES`:

- `businesses`
- `sections`
- `products`
- `modifier_groups`
- `modifier_options`
- `product_cross_sell_groups`
- `product_cross_sell_items`
- `business_hours`, `orders`, `order_items`, `user_addresses`

Usadas además (no siempre en `TABLES`):

- `users`
- `product_sections`
- `product_modifiers`

Storage: bucket **`coco-media`**. Path: `{entity}/{entityId}/.../file`  
`EntityType`: `"customers" | "drivers" | "merchants"`.

**Reglas de la base:**
- No editar una función reemplazando fragmentos de texto en una migración: copiar la definición vigente completa (`npx supabase db query --remote --read-only "select pg_get_functiondef('public.nombre'::regproc)"`) y redefinirla. Un archivo viejo puede deshacer en silencio una regla de cobro.
- Pruebas en base local (no dejan datos), correrlas al tocar cobros o extras: `docker exec -i supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/money.sql` y lo mismo con `extras.sql`.
- `businesses` se pide con `BUSINESS_COLUMNS` (`shared/core/businessColumns.ts`), nunca con `*`: los adeudos no viajan a las apps. La base lo impide (migración `19800`): una columna nueva necesita `GRANT SELECT (columna)` y entrar en `BUSINESS_COLUMNS`.

**Avisos y sesión:** el token se registra en cada inicio de sesión y «Cerrar sesión» usa `scope: "local"`. La migración `19900` (token ligado a su sesión, se borra con ella) se aplica solo cuando las apps instaladas ya incluyan ese cambio. Prueba: `supabase/tests/session.sql`.

### 5.5 Contratos de API (no hay OpenAPI / Zod)

El “contrato” es el cliente Supabase + mapping en hooks. Payloads típicos:

**saveProduct**

```ts
{
  sectionIds: string[];
  modifierGroupIds?: string[];
  name: string;
  description: string;
  price: number;
  imageUrl?: string; // file:// → upload; URL pública se guarda
  isAvailable: boolean;
}
```

Imagen local `file://` → `StorageRepository.uploadImage` → `image_url`.  
Luego replace de filas en `product_sections` y `product_modifiers`.

**Errores de hooks:** `{ loadings, error, refetch }` + throw en mutaciones. UI captura con `try/catch` y `showDialog({ intent: "error" })`.

No hay capa Repository de interfaces (`IOrderRepository`, etc.) aunque `shared/index.ts` intente exportarla. Los hooks **hablan a Supabase directo**.

### 5.6 Estado global (Zustand)

#### `useAppStore` (persistido parcialmente)

Campos: `user`, `isLoadingAuth`, `activeOrder`, `activeBusiness`, `cart[]`, `cartBusinessId`, `themeMode`.

Persistencia SecureStore (`name: "coco-app-storage"`), **solo**: `cart`, `cartBusinessId`, `themeMode`.  
`user` **no** se persiste en Zustand: sale de la sesión Supabase.

Carrito: un solo negocio a la vez; si cambia `businessId`, se reemplaza el carrito. La app cliente lo usa con dos carritos independientes (productos y servicios) cuando el negocio vende ambos.

#### Stores de catálogo (memoria, se limpian al logout conceptualmente)

| Store | Estado | Mutadores |
|---|---|---|
| `useBusinessStore` | `businesses[]` | set/add/update/remove/clear |
| `useProductStore` | `products[]`, `searchTerm` | idem |
| `useSectionStore` | `sections[]`, `searchTerm` | idem |
| `useModifierStore` | `modifiersGroup[]`, `searchTerm` | idem |
| `useCrossSellStore` | `crossSellGroups[]`, `searchTerm` | add/update/remove local |

Patrón: hook `useX` hace I/O Supabase (+ realtime en user/business) y escribe en el store; las pantallas leen el store a través del hook.

#### `useTheme`

Lee `themeMode` de `useAppStore` y expone `{ colors, isDark, toggleTheme }`.

### 5.7 Persistencia resumida

| Dato | Dónde |
|---|---|
| Sesión JWT Supabase | expo-secure-store (adapter en config de cada app) |
| Sesión Firebase Auth | AsyncStorage (`getReactNativePersistence`) |
| Carrito + tema | Zustand persist → SecureStore |
| Catálogo / usuarios / negocios | Supabase Postgres (source of truth) |
| Pedidos | Supabase (`orders`, `order_items`) + Zustand (`useOrderStore`) + Realtime (`useOrdersRealtime`) |
| GPS / chat | Planeado; no hay UI ni hooks |

No hay MMKV ni SQLite.

---

## 6. Integraciones Nativas y Entorno

### 6.1 Variables de entorno

Mecanismo: **`react-native-dotenv`**.

- Archivo: `.env` en la **raíz de cada app** que arranca Metro (`app-business/.env`, etc.).
- Módulo TS: `import { SUPABASE_URL, ... } from "@env"`.
- Tipado: `env.d.ts` en cada app.
- `.env` está en `.gitignore`.

Variables declaradas:

```
FIREBASE_API_KEY
FIREBASE_AUTH_DOMAIN
FIREBASE_DATABASE_URL
FIREBASE_PROJECT_ID
FIREBASE_STORAGE_BUCKET
FIREBASE_MESSAGING_SENDER_ID
FIREBASE_APP_ID
SUPABASE_URL
SUPABASE_ANON_KEY
```

Mapa (opcionales; sin token las apps funcionan sin mapa): `EXPO_PUBLIC_MAPBOX_TOKEN` (solo el público `pk.`), `EXPO_PUBLIC_MAPBOX_STYLE_URL` y `EXPO_PUBLIC_MAPBOX_STYLE_URL_DARK`. Nunca escribir tokens en el código.

`expo-constants` está instalado pero **no** es el canal de env vars.

### 6.2 Configuración Expo (`app.json`)

Común: portrait, splash blanco, `userInterfaceStyle: "light"` (el dark mode es in-app vía Zustand, no del sistema Expo), plugin `expo-asset`.

| App | slug | Android package |
|---|---|---|
| app-business | `app-business` | `com.anonymous.appbusiness` |
| app-client | `app-client` | (sin `package` explícito aún) |
| app-driver | `app-driver` | (sin `package` explícito aún) |

Los bundle ids de producto (`com.coco.client`, etc.) del documento de visión **aún no están aplicados**.

No hay `eas.json` ni plugins nativos custom en el repo. No hay `google-services.json` / `GoogleService-Info.plist` versionados.

### 6.3 Módulos nativos relevantes (vía Expo)

- `expo-secure-store` — sesión y persist Zustand (business; client lo importa en config).
- `expo-image-picker` / manipulator / file-system — fotos de catálogo y avatar.
- `expo-auth-session` + `expo-crypto` — en **client** (Google OAuth futuro); `GoogleButton` hoy solo hace `console.log`.
- `react-native-screens` + `safe-area-context` + `reanimated` — navegación business.

Google Sign-In: UI lista, implementación pendiente (menciona SHA-1).

### 6.4 Scripts de ejecución

**No hay scripts en la raíz.** Desde cada app:

```bash
# Desarrollo Metro / Expo Go
cd app-business   # o app-client / app-driver
npx expo start

# Business: native run (prebuild)
npm run android   # expo run:android
npm run ios       # expo run:ios
npm run web       # expo start --web

# Client / Driver
npm run android   # expo start --android
npm run ios       # expo start --ios
```

Linters: **no hay ESLint/Prettier config** en el repo. Calidad referida en comentarios a reglas SonarQube (S7764 `globalThis` para Firebase Auth, S2486 no dejar catch vacíos).

Typecheck: `tsc` vía tsconfig de cada paquete; no hay script `typecheck` npm.

Para que Metro resuelva el monorepo, **no mover** `metro.config.js` (`watchFolders` = workspace root + `nodeModulesPaths` app y root).

Alias Babel obligatorio: `@` → `./src`. Shared se resuelve por workspace name `@coco/shared`.

---

## 7. Convenciones de Código y Buenas Prácticas

### 7.1 Naming

| Qué | Convención | Ejemplo |
|---|---|---|
| Pantallas | PascalCase + sufijo `Screen` | `DashboardScreen` |
| Formularios | PascalCase + `Form` | `ProductForm` |
| Tabs de catálogo | PascalCase + `Tab` | `ProductsTab` |
| Hooks | `use` + dominio | `useProduct`, `useAuth` |
| Stores Zustand | `useXStore` | `useProductStore` |
| Componentes UI app | PascalCase descriptivo | `PrimaryButton`, `ChipList` |
| Archivos | PascalCase para componentes; camelCase para services (`auth.service.ts`, `config.ts`) | |
| Constantes | SCREAMING_SNAKE o objeto const | `TABLES`, `PLATFORM` |
| Navegación | nombres en inglés de ruta, labels de tab en español | `ProductForm` vs tab `"Catálogo"` |
| UI copy | Español (México) | diálogos, placeholders, labels de estado de pedido |

### 7.2 Imports

1. Preferir `@/` para código de la app.
2. Preferir `@coco/shared/...` profundo para shared.
3. Evitar imports relativos `../shared/...` (existen algunos en `App.tsx` de business/client: `../shared/providers`); al tocar esos archivos, alinear a `@coco/shared/providers`.

### 7.3 Manejo de errores en peticiones

Patrón estándar en hooks Supabase:

```ts
const [loadings, setLoadings] = useState({ fetch: true, save: false, delete: false, ... });
const [error, setError] = useState<string | null>(null);
const setFunctionLoading = (key, value) => setLoadings(prev => ({ ...prev, [key]: value }));
```

- Fetch: `try/catch` → `setError(message)` + `console.error`.
- Mutaciones: `throw err` para que la pantalla muestre `showDialog`.
- Auth login/register: mapear mensajes de Supabase a español (`Invalid login credentials`, `Email not confirmed`, `User already registered`, 429).
- Diálogos: `intent: "error" | "success" | ...`.
- No hay interceptor HTTP global.

Realtime: canales `postgres_changes` en `users` (UPDATE por id) y `businesses` (eventos `*` filtrados por `ownerId`). Al desmontar, `removeChannel`.

### 7.4 Hooks personalizados — capas

```
UI (Screen / Tab)
  → hook de feature local (useProductsTab)  // menú, navegación, viewType
    → hook de datos shared (useProduct)     // CRUD + loadings
      → Zustand store + SupabaseContext
        → Postgres / Storage
```

Las pantallas de Start llaman directo a `useSupabaseContext()`. `AuthService` Firebase (`infrastructure/auth/AuthService.ts`) es **legado**, no usado por LoginScreen actual.

Al implementar auth nueva, no mezclar Firebase y Supabase en el mismo flujo de sesión.

### 7.5 Guías de diseño en código

> Web y tablet/iPad (anchos, paneles laterales, barra de arriba): ver [`DISENO_WEB_TABLET.md`](DISENO_WEB_TABLET.md).

- Colores **siempre** de `useTheme()`, no hex sueltos (salvo sombras `#000` y algunos leftovers en driver).
- Espaciado y tipo: `Spacing.*`, `FontSize.*`, `FontWeight.*`, `BorderRadius.*`, `Shadow.*`.
- Tab bar height: constante `LAYOUT.TAB_BAR_HEIGHT` (70) + insets iOS; Android usa altura 90 en navigator.
- Formularios: `shared/components/FormScrollView` dentro de `SoftKeyboardAvoidingView` (no usar `react-native-keyboard-aware-scroll-view`: en iOS daba dos saltos y al cerrar el teclado regresaba al inicio). Android va en `softwareKeyboardLayoutMode: resize`, nunca `pan` (subía la ventana además de la barra).
- **Teclado con barra fija abajo (21-Dic-2026):** la pantalla va dentro de `SoftKeyboardAvoidingView`. En Android sube la barra `alto de pantalla (Dimensions "screen") − borde del teclado − lo que la ventana ya se encogió − margen inferior` (`useWindowDimensions` no cuenta las barras del sistema, no sirve de borde).
- Teclado Enter en formularios (4 apps): usar `shared/hooks/useFormKeys.ts` (`next(i)` siguiente campo, `last(i, action, busy)` acción del botón principal, `last(i)` solo cierra el teclado, `field(i)` para multilínea). `FormModal` de app-admin envía con Enter, también montos. Formularios nuevos deben usar el hook.
- Listados: búsqueda + pull-to-refresh + empty states (`EmptyState`) + skeletons (`Skeleton`) + FAB (`FloatingButton`).
- Visualización catálogo: `list` | `grid` (`VisualizationPicker`).
- Reorden: swap de `position` en DB (`moveProduct` / equivalentes).
- Arranque: `CocoSplash` (una vez por apertura). Esperas posteriores (p. ej. al iniciar sesión): `CocoLoader`, no spinner genérico.
- **Formularios de catálogo de app-business** (producto, sección, grupo de modificadores, modificador, grupo de sugerencias; aplicar igual a cualquier formulario nuevo):
  - **Guardar:** si sale bien, solo un toast de éxito (`useToast`, `shared/providers/ToastContext.tsx`) y salir del formulario (`navigation.goBack()`, sin diálogo de éxito). Si falla, `showDialog` de error y se queda en el formulario con lo escrito.
  - **Orden por importancia:** nombre primero; luego imágenes (foto principal con `Catalog/components/ImageField`, y «Más fotos» justo debajo); después lo demás de más a menos importante. Sin textos de introducción: el título de la pantalla ya lo dice.
  - **Tablet (≥ 720) en dos columnas:** cada bloque va en `<FormBlock weight>` (peso aproximado de alto, 1 ≈ 100 px: campo 0.9, foto 1.2, descripción 1.5; los que crecen suman por elemento). `FormColumns` parte solo en columnas contiguas lo más parejas posible. Lo que crece (listas de productos, modificadores, sugerencias; horario) va con `side="right"` y los campos fijos a la izquierda. En teléfono no cambia el orden. Mismo método en el Inicio de business y driver (`shared/utils/splitColumns.ts`).
  - **Campos contra la base:** `maxLength` igual al `CHECK` de la columna (nombres 100, sección 60/200, producto descripción 500, valor de variante 30, etiqueta de archivo 60); dinero con `<InputField money>`, que ya pone «$», teclado, largo y filtro (`numeric(10,2)`, sin negativos, conserva la coma): la pantalla no formatea, **siempre** lee con `parseAmount` (nunca `Number`/`parseFloat`: «1,500» no es 1.5) y pasa sus límites por `maxLength` y `error`, enteros con `replace(/\D/g, "")` y `number-pad`, paso de venta `decimalInput(t, 3, 3)` (máx. 100). Helpers en `shared/utils/numberInput.ts`. Texto recortado (`trim`) al guardar.
  - **Símbolos en campos:** dinero con `<InputField money>` (muestra «$») y porcentajes (descuentos, comisiones) con `<InputField percent>` (muestra «%» y filtra el texto a número válido). Minutos/unidades no llevan símbolo: la unidad ya va en la etiqueta.
  - **Listas que pueden crecer** (etiquetas, etc.): campo-resumen que abre una hoja desde abajo con la lista (`MultiSelectField`), no chips sueltos en el formulario.
  - **Propiedades opcionales en formularios de catálogo** (producto, 21-Dic-2026): el formulario empieza con lo básico (nombre, precio, foto principal, descripción y «Más fotos») y el resto se agrega con un botón en el encabezado (ícono «+» en `rightActions` de `ScreenHeader`, `accessibilityLabel` «Agregar propiedades»). El botón abre una hoja desde abajo (`AnimatedModal` + `OptionRow` tipo `check` + `SheetActions`) con un check por propiedad opcional; las activadas aparecen en su lugar de siempre. Al editar, las propiedades que ya tienen datos salen activadas; desactivar una con datos pide confirmación (`showDialog`) y la deja vacía/apagada (no borra el producto). Una propiedad desactivada no se valida ni se envía (se guarda vacía/por omisión). Las propiedades activadas solo se recuerdan mientras dura el formulario (estado local; no se toca la base).
- **Botones principales fijos abajo** (`FloatingSaveButton`, barra de acciones del pedido): con fondo propio y borde superior, 8 px entre botones, arriba y abajo (más el margen del sistema). No aplica a la barra de pestañas ni a «Ver carrito / Ver agenda». **Los montos y cantidades no van dentro del botón** (se desbordan): van en una fila de resumen arriba, en el mismo pie (carrito de la tienda, «Agregar al carrito», hoja de efectivo «Total seleccionado»).
- **Barra de acciones (todas las apps, `shared/components/ActionBar.tsx`):** usarla en cualquier flujo con acciones abajo; no armar barras propias.
  - `[ ⋯ ] [ Acción principal ]`: **un solo** botón con texto, el siguiente paso, en una línea (textos cortos). Lo demás va en «⋯», que abre una hoja inferior; las acciones negativas (cancelar, rechazar, soltar) al final. Sin siguiente paso: un botón blanco «Más opciones».
  - **Montos y contador** (`amount`, `deadline`): el monto va a la izquierda del botón principal; con «⋯» van los tres en una fila si caben (≥ 400 dp), si no el monto sube encima de los botones. Con cuenta regresiva el monto siempre va arriba.
  - **Color:** principal en el color de la app; secundarios, «⋯» y opciones de la hoja en blanco con borde y texto normal. **El rojo solo** en la confirmación final de algo destructivo («Sí, cancelar pedido»).
  - **Única excepción** a un solo botón: preguntas de sí/no («Rechazar» blanco y «Aceptar» en color), lado a lado y con la pregunta arriba.
  - **Reportar** un problema va en la bandera (`flag-outline`) del encabezado, no en la barra.
- **Detalle de pedido (todas las apps, 21-Dic-2026; componentes en `shared/components/order/`):**
  - **Tarjetas:** `OrderCard` del mismo color que la pantalla (nunca otro fondo); solo las separa el borde. Teléfono: una columna y el título se queda en el header. Tablet (≥ 700 dp): dos columnas con `OrderColumns` — izquierda identidades, recorrido y mapa; derecha productos y resumen de pago.
  - **Estado del pedido (`shared/components/order/OrderStatusCard`, cliente, negocio y repartidor):** tarjeta con la insignia de estado de la app (punto + texto) a la izquierda y la fecha, «hace X min» o la cuenta regresiva a la derecha; debajo, separado por una línea, lo que explica el estado (espera de confirmación, motivo de la cancelación). Reemplaza el estado y la fecha sueltos de arriba.
  - **Recorrido:** `RouteCard` + `RouteStepper` (pines unidos por línea punteada; etiqueta «Recoger en»/«Entregar a», dirección y distancia) con el mapa debajo. **Sin botones de contacto**. `ErrandStops` (mandados) usa el mismo stepper; su «Cómo llegar» por parada sigue como botón propio.
  - **Productos y pago:** `OrderItemsCard` («PRODUCTOS / N artículos», cantidad, nombre, extras como «+ …», precio) y `PaymentSummaryCard` (renglones y, abajo, el renglón que importa —cobrar, total— sobre fondo suave con su explicación).
  - **Tarjetas de identidad:** `BusinessIdentityCard` (logo o ícono de persona, nombre, una línea corta y `contact` con los botones). Es la misma del carrito y «Confirmar pedido» del cliente; el encabezado de la tienda **no** la usa. Los botones de contacto viven solo aquí: **cliente** → negocio (siempre) y repartidor (desde que lo asignan, hasta el historial), llamar y WhatsApp; **negocio** → su propia tarjeta sin botones, cliente (llamar, cómo llegar, WhatsApp, solo mientras el pedido está aceptado/en camino) y repartidor (llamar y WhatsApp desde que acepta, hasta el historial); **repartidor** → negocio (los tres, siempre) y cliente (los tres, desde que acepta y mientras está asignado/en camino).
  - **`ContactButtons`:** «Cómo llegar» azul, «Llamar» naranja, «WhatsApp» verde, iguales en todas las apps (sin `role`). Siempre los tres en una línea, alto fijo de 44; si el texto más largo no cabe en el ancho de cada botón, los tres quedan solo con ícono.
  - **Barra de abajo (`ActionBar`):** monto a la izquierda y botón principal a la derecha (con ícono si aplica); con «⋯ Más opciones» van los tres en una fila si caben (≥ 400 dp), si no el monto sube encima de los botones. Con cuenta regresiva el monto siempre va arriba.
- **Biometría (todas las apps):** el desbloqueo se llama «huella» con ícono `finger-print`; solo en iOS con reconocimiento facial se llama «Face ID» con ícono `face-recognition` (`useBiometricKind`/`biometricName`/`BiometricIcon` en `useBiometricLock` y `shared/components`). Un iPhone con Touch ID sigue diciendo «huella». Cada app guarda su propia cuenta recordada (llavero de cada app).
- **Foto de la cuenta de Google:** la migración `11900` la copia a `users.avatar_url` al crear la cuenta (URL de Google); `adoptRemoteAvatar` (`shared/utils`, llamado desde `useSessionBootstrap`) la copia una vez al bucket `coco-media` (`…/avatar/profileAvatar`, pedida a 400 px) y guarda nuestra URL; si falla se reintenta en el siguiente inicio. Si el usuario sube otra foto, esa la reemplaza. Apple no entrega foto.
- **Bordes (todas las apps):** tarjeta de contenido = `borderWidth: 1`, `colors.borderLight`, `BorderRadius.lg`; campo o control (`InputField`, `SelectField`, `Stepper`, botón secundario) = `borderWidth: 1`, `colors.borderStrong`, `BorderRadius.md`; estado seleccionado/activo = color de la app; aviso/error = `warning`/`error`; zonas para subir archivos = punteado. La línea finísima (`hairlineWidth`) es solo para separadores entre renglones, nunca para una tarjeta.
- **Campos vs. botones:** un campo es blanco con borde `borderStrong` (borde del color de la app al escribir, rojo con error); **gris solo si está desactivado**. Todo campo es `InputField` de `shared/components/InputField.tsx` (`left`/`right` para ícono, prefijo o botón; `secureTextEntry` para contraseña; `error` reserva su renglón; el buscador es `SearchInput`, hecho sobre él). No usar `TextInput` suelto en formularios ni poner fondo o borde propios. Los botones secundarios (incluido Google) son blancos con borde claro y texto centrado en negritas.
- **Controles compartidos** (`shared/components`, no dibujar propios): `SelectField` (abre lista, calendario o mapa), `Stepper` (contador «− 1 +»), `Chip` (opción: blanca con borde y rellena al elegirla; etiqueta informativa: gris), `OptionRow` / `SelectionMark` (radio = una, casilla = varias), `AppSwitch` (interruptor, color de la app) y `SegmentedChoice` (2–3 opciones).
- **Títulos y subtítulos de formularios (OBLIGATORIO en todas las pantallas de las 4 apps, presentes y futuras):** una sola jerarquía con `shared/components/FormHeadings.tsx`; no se dibujan títulos propios con `Text` suelto. Solo tokens de `useTheme().colors`, `FontSize`, `FontWeight`, `Spacing` (nunca hex).
  - **Nivel 1 — `FormSection`:** título de una sección del formulario; `FontSize.lg`, `FontWeight.bold`, `colors.textPrimaryLight`; `subtitle` opcional en `textSecondaryLight`, `FontSize.sm`.
  - **Nivel 2 — `FormSubsection`:** subsección dentro de una sección; `FontSize.md`, `FontWeight.semibold`, `textPrimaryLight`; mismo `subtitle`.
  - **Nivel 3 — `FormGroupLabel`:** etiqueta pequeña en mayúsculas para agrupar campos (`FontSize.xs`, `textSecondaryLight`).
  - **Etiquetas de campo:** las pone el propio control (`InputField`, `SelectField`…); no se reemplazan por títulos.
  - **Regla de profundidad:** cada nivel más adentro baja un escalón (sección → subsección → grupo); no se salta de nivel ni se mezclan estilos. Aplica a formularios, hojas, modales y pantallas de ajustes. Toda pantalla nueva o que se toque debe migrar a estos componentes.
- **Formularios y avisos (todas las apps, todos los flujos; 19-Dic):**
  - **Error bajo el campo:** todo campo requerido o validable muestra en rojo, debajo, qué falta o qué está mal. Su renglón está **siempre reservado** (una línea) para que no haya saltos. Los errores salen al tocar el botón (no al abrir ni al escribir) y cada uno se quita al corregir su campo.
  - **Botones siempre activos:** no se apagan porque falte algo; al tocarlos marcan los campos, muestran el aviso y llevan la pantalla al primer error. (Sí se apagan mientras guardan.)
  - **Aviso flotante** (`shared/components/StickyFooter.tsx`): sale desde detrás de la barra fija de abajo y queda justo encima, separado, con bordes redondeados y el mismo ancho que la barra (en tablet, el de su contenido). **Una sola línea** con «…»; al tocarlo baja rápido y después abre una hoja inferior con icono y título por tipo, que **crece con su contenido** (máx. 70 % de la pantalla, después scroll); varios errores salen como lista numerada en tarjetas. Desaparece solo a los ~4 s, salvo el **fijo** (`notice.pin`): es para una condición que sigue sin cumplirse (pedido mínimo en el carrito), se queda hasta cumplirla y el botón no saca otro. **Sin barra fija** (login, tarjetas dentro de una pantalla): `BottomNotice`, el mismo aviso pegado al borde inferior de la pantalla (cierra el teclado), nunca encima de campos.
  - **Color según el mensaje:** fondo blanco (`surfaceLight`) y texto normal en todos; el color del tipo va solo en el icono y el borde (error rojo, éxito verde, advertencia ámbar, información neutro). Sin sombra.
  - **Diálogos** solo para confirmar o decidir algo; un guardado o envío fallido va en el aviso flotante (sustituye «showDialog de error» de los formularios de catálogo).
- **Alta y reseñas:** las cuatro apps usan `shared/screens/RegisterScreen` (nombre, celular, correo y contraseña con medidor; el celular llega a `users` con la migración 19400). Las calificaciones de un negocio o repartidor se muestran con `ReviewsScroll` / `ReviewListScroll`, que son el scroll de la pantalla (resumen fijo arriba).
- **Modales y hojas** (`AnimatedModal`, visor de fotos, vista previa): todo modal usa `AnimatedModal` o `GatedModal` (nunca `Modal` directo), que en iOS esperan a que se cierre el anterior o el velo de carga (`modalGate`); llevan su propio `SafeAreaProvider` dentro del `Modal`, porque es otra ventana y en Android con tres botones el margen inferior de la pantalla no coincide.
- **Tarjetas** (misma línea gráfica que `BusinessCard` del cliente): superficie (`surfaceLight`) con borde fino (`hairlineWidth`, `borderLight`), `BorderRadius.lg`, padding `Spacing.md`, 8 px entre tarjetas. Los catálogos de app-business usan `shared/components/CatalogCard` (`layout="list"`: foto de 88 px al lado; `"cover"`: foto 16:9 arriba, para cuadrículas; sin foto el icono de relleno, nunca hueco). Los títulos de sección y de grupo de sugerencias son una fila plana (nombre, descripción, «N productos», menú ⋮) **sin** tarjeta ni borde; solo los productos de abajo son tarjetas. Las cuadrículas llenan el alto del renglón para que las de una misma fila queden parejas.
- **Simetría de espacios entre tarjetas (todas las apps, 21-Dic-2026):** el espacio entre tarjetas es el mismo en vertical y en horizontal, y el margen lateral de la pantalla es igual a ambos lados. Ninguna tarjeta o aviso queda más pegado a su vecina que las demás: cada elemento de una columna lleva el mismo margen inferior (`Spacing.md` en el Inicio de business y driver) y en filas de tarjetas el `gap` es igual al de la columna. Los avisos que van entre tarjetas (p. ej. `NoDriversNotice`) también reciben ese margen del contenedor, no lo traen propio.
- **Inicio de business y driver:** todas las tarjetas con el diseño de arriba (nada de fondo gris `inputBg` ni bordes de 1 px: todos fino; solo «En línea» del driver usa borde verde de 1 px para marcar el estado). Si la tarjeta se toca, lleva «>» (`chevron-forward`); si cabe, con un texto corto como «Ver comentarios >»; en tarjetas pequeñas (Por aceptar / En curso) solo el «>» centrado a lo alto en el borde derecho. Los botones tipo chip (periodos) no son tarjetas y siguen en gris.
- **Listas de catálogo de app-business** (productos, grupos de modificadores, modificadores, grupos de sugerencias, secciones):
  - Van de la A a la Z con `shared/components/AlphabeticalList` (sin distinguir mayúsculas ni acentos, ignora signos iniciales como «¿», números y símbolos bajo «#»), con encabezado de letra fijo y tira de letras a la **derecha** como Contactos (`AlphaIndex`, solo con ≥ 10 elementos, `ALPHA_INDEX_MIN_ITEMS`; `minIndexItems` lo ajusta donde hay pocos: sugerencias y secciones desde 2). Es un `ScrollView` y no una lista virtualizada para que el salto a la letra sea exacto. La lista deja 40 px de relleno a la derecha para no quedar bajo las letras.
  - **Filtros:** `FilterButton` (ícono `options-outline` con contador, hoja desde abajo con «Limpiar» / «Aplicar») en la **misma fila que el buscador, a su izquierda**. Siempre «Disponibles / Pausados»; el resto según la lista (sin sección, tipo, inventario, etiqueta, uso, con foto, etc.). Un grupo con `defaultValue` (p. ej. «Ordenar por») no lleva «Todos» y no cuenta como filtro mientras tenga el valor por omisión.
  - **Vista en filtros (Catálogo > Productos):** Lista/Cuadrícula está dentro de la hoja de Filtros como primer grupo «Vista», con `VisualizationPicker` a todo lo ancho (`FilterGroup.viewPicker` en `FilterButton`); no cuenta como filtro, «Limpiar» no la cambia y aplica con «Aplicar».
  - **Secciones** tiene además «Ordenar por: Mi orden / A–Z». Las letras solo salen en A–Z; «Subir/Bajar posición» y «Ordenar secciones» solo en «Mi orden» y sin búsqueda ni filtros. Ventas cruzadas va A–Z sin «Subir/Bajar posición».
  - El selector de producto origen de ventas cruzadas muestra a la derecha de cada opción cuántos grupos tiene (`trailing` de `CustomDropdown`).
- **Inicio y vista previa (18-Dic):** en `BusinessCard`, la vista Grande muestra la etiqueta Abierto/Cerrado sobre la portada (arriba a la izquierda) y, si está cerrado, la tarjeta se ve atenuada pero se puede tocar. La vista previa de app-business (`BusinessPreviewModal`) abre una hoja inferior para elegir «En Inicio» (hoja inferior pequeña con la tarjeta, Lista/Grande) o «Tu negocio» (pantalla completa con portada y menú, sin la tarjeta de Inicio); ambas muestran el negocio como abierto.

### 7.6 Auth y sesión — flujo real (business/client)

1. Usuario envía email/password.
2. `supabase.auth.signInWithPassword` / `signUp`.
3. Listener global hidrata `User` desde tabla `users` (fallback a metadata Auth si no hay fila).
4. `loadActiveBusiness(last_active_business_id)` o primer negocio del owner.
5. Logout: `LogoutCard` → `supabase.auth.signOut` → `user = null` → AuthStack.

Planeado y **no hecho:** OTP SMS, 1 teléfono = 1 cuenta por app, bloqueo por deuda cruzada entre las 3 apps.

### 7.7 Reglas de negocio relevantes (producto, aún no todas en código)

Fuente: `COCO_PROJECT.md` + `shared/constants`:

```ts
PLATFORM = {
  NAME: "Coco",
  FEE_BUSINESS: 8,          // MXN por pedido al negocio
  WEEKLY_DEADLINE_DAYS: 7,
  DRIVER_MAX_ACTIVE_ORDERS_MVP: 1,
}
MINIMUM_DRIVER_EARNINGS = { simple: 25, with_wait: 50, document: 30 }
```

Precios vigentes y decisiones de monetización: ver COCO_PROJECT.md sección 5 y MONETIZACION.md.

Etapa 2 (cobranza), construida y probada en base local, aplicada en la base remota (migraciones `12500_billing` y `12600_errand_fee_strikes`): corte cada lunes (cron), 7 días para pagar (`billing_due_days`), mínimo $50 (`billing_min_amount`); el negocio o repartidor sube comprobante SPEI (bucket privado, carpeta `fees`) y el admin aprueba o rechaza en app-admin → Más → Cobranza, donde también captura banco, titular y CLABE de Coco; con corte vencido el negocio sale del directorio y no recibe pedidos y el repartidor no puede ponerse En línea, y se reactiva al aprobar el pago; app-business muestra la cuenta en PaymentSettings y app-driver en Perfil → Mis cobros (`fee_statements`, `payment_receipts`, `driver_ledger`, `fee_strikes`); mandados y fletes entregados cobran al repartidor 10 % de la tarifa final (`fee_errand_percent`); 3 cancelaciones de pedidos aceptados del negocio o mandados soltados del repartidor gratis al mes (`free_cancels_month`), después se cobra; el directorio ordena por pedidos entregados en 30 días.

Cambios 16-Dic-2026 (migraciones `13100`–`13400`, aplicadas en remoto): avisos del admin con interruptor; tono de avisos por teléfono (`push_tokens.tone`, `set_push_tone`, `shared/hooks/useTones.ts`; el canal de Android es el id del tono, un audio nuevo necesita id nuevo; la vista previa reproduce el `.wav` directo con `expo-audio`, volumen multimedia, sin notificación local y requiere build nativo nuevo; los avisos reales siguen con canales y volumen de notificación; no agregar el plugin de `expo-audio` porque añade permiso de micrófono); ajustes de `platform_settings` con `label`/`kind`/`min_value`/`max_value` y `FormModal` de app-admin filtrando por tipo (sus límites deben coincidir con los de la base); envío entre zonas hasta $99,000; sin fecha de apertura o en pausa se cobra todo; promociones por filtro con lista fija (`fee_promotions.batch_id`).

Pago en línea del adeudo con tarjeta (19-Dic-2026): además del comprobante SPEI, negocio y repartidor pagan con tarjeta desde un botón «Pagar» (`shared/components/BillingPanel.tsx`) que abre una hoja inferior (`PaySheet.tsx`): tarjeta guardada, «Otra tarjeta» o transferencia SPEI con comprobante, con flecha para regresar. El formulario es propio, con campos seguros de Mercado Pago (`CardPaymentModal.tsx`, `react-native-webview`, también en Expo Go): nombre del titular, número, vencimiento y código, a un solo pago; con tarjeta guardada lo demás sale fijo y solo se escribe el código. El mismo formulario sirve para «Agregar tarjeta». Ya no usa los Bricks. Tras cobrar se recargan el estatus y los movimientos. La Edge Function `mp-pay` (con JWT) calcula el monto, hace el cargo y abona los aprobados; `mp-webhook` (sin JWT, firma `x-signature`) cubre pendientes y devoluciones; el mismo pago no se abona dos veces. Secretos: `MP_PUBLIC_KEY`, `MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET`, de la misma aplicación. El 19-Dic-2026 se probó en negocio (Expo Go) con el formulario anterior: pago aprobado y adeudo abonado una sola vez; el formulario propio está por probar. La aplicación de Mercado Pago debe ser **Checkout API** con **API de Pagos** (no Checkout Pro ni Orders) y en pruebas las llaves empiezan con `TEST-`; con `APP_USR-` responde «Unauthorized use of live credentials». Pendiente: compilar y poner llaves de producción antes de cobrar.

Tarjetas guardadas (19-Dic-2026): Perfil → «Mis tarjetas» en cliente, negocio y repartidor (`shared/screens/CardsScreen.tsx`, función `mp-cards` con JWT). Las guarda Mercado Pago (Customers & Cards); el id del cliente va en `app_metadata.mp_customer_id`, sin tablas propias, y se borran al eliminar la cuenta. En el pago del adeudo se eligen en la hoja de pago y solo piden el código de seguridad (`mp-cards` devuelve marca y titular). El cliente aún no paga pedidos en la app. Mercado Pago rechaza correos `.test`: solo con llaves de prueba se cambian por `.example.com`.

Cambios del 19-Dic-2026 (negocio y admin):
- **Saldo y movimientos** (Perfil, antes «Cobros y cuenta con Coco»): adeudo, pago y lista de `business_ledger` con filtros (todos, cuotas y cargos, mis pagos, depósitos, abonos de Coco, ajustes), de 20 en 20.
- **Depósitos de Coco** (migración 15600): tipo `payout` en `business_ledger`. Admin → Cobranza → «Por depositar» muestra saldo a favor y CLABE; la transferencia se hace fuera de la app y se registra con monto y referencia (`app_admin_payouts`, `app_admin_register_payout`): no pasa del saldo a favor, no repite referencia y avisa al dueño. Negocios y repartidores (ver abajo).
- En «Saldo y movimientos» y «Mis cobros» → «Cuenta con Coco»: estatus con icono (adeudo, a favor, al corriente), filtro por tipo y periodo, verde «+» lo que Coco da, rojo «−» lo que se le paga, negro los cargos, y deslizar hacia abajo para recargar. Con muchos movimientos se desplaza solo la lista (en pantallas muy chicas, también la página). En negocio, «Sobre la cuota» va en su propia sección, aparte de Movimientos.
- **Depósitos a repartidores** (migración 15700): saldo a favor = suma de `driver_ledger` en negativo; CLABE en `driver_payment_info` (Perfil → «Tarjetas y cuenta bancaria»); movimientos con los mismos filtros en «Mis cobros» → «Cuenta con Coco» (`LedgerList`). Admin paga a negocios y repartidores desde Cobranza → «Por depositar». Hoy nada abona solo a un repartidor: falta el pago de pedidos con tarjeta del cliente (no construido).
- **Apartado y anticipos:** pantalla `DepositSettings`, por negocio (Información del negocio, o el aviso de Agenda).
- **Cuenta bancaria del negocio:** Perfil → «Tarjetas y cuenta bancaria» (`BankAccountSection`).
- **Agenda:** pestaña propia, solo en negocios que ofrecen citas.
- **Catálogo:** con productos y servicios se elige primero «Servicios» o «Productos»; secciones y selectores se filtran por tipo.
- **Montos:** `<InputField money>` muestra «$».

Etapa 3 (completa), probada en local y aplicada en remoto (migraciones `12700_appointment_rules` y `12800_wait_freight`): el cliente cancela sin perder el apartado durante la primera hora si faltan más de 2 h; inasistencia a partir de 10 min; el negocio que cancela tarde 3 citas confirmadas en 30 días queda suspendido; pedidos y citas sin cerrar se dan por hechos y se cobran a las 24 h (un envío sin repartidor no); en pedidos cancelados por el negocio o repartidor el cliente puede marcar «Sí lo recibí»; app-business oculta teléfono y dirección hasta aceptar (solo en pantalla: la base los sigue entregando al negocio). En mandado con espera el cliente elige 20, 30, 40 o 60 min (20 incluidos, $10 por cada 10 min extra); el repartidor sube foto de llegada para iniciar; pedir más tiempo requiere autorización del cliente; el cliente puede terminar la espera o reportarla (se quita el cargo si no se ha entregado). En fletes el cliente describe la carga, piezas, pisos, ayuda y 1 a 3 fotos obligatorias; el repartidor puede reportar con foto que la carga no coincide y cancelar. app-admin → Más → Cobranza revisa esos reportes (si no procede se cobra la comisión al repartidor). Pendiente: términos y condiciones en coco-web, capturar fecha de apertura y CLABE en app-admin, aplicar migraciones 12300 a 12800 en la base remota y probar en dispositivos.

Pedido Modo 1: pending → accepted → assigned → in_transit → delivered. Pago MVP: efectivo al repartidor.  
Modo 2 mandaditos: Fase 2.  
El repartidor no cierra sesión con una entrega en curso; el cliente y el negocio no tienen restricción.

### 7.8 Qué NO hacer al contribuir

- No introducir un segundo sistema de estado (Redux/Query) sin decisión explícita; el patrón es Zustand + hooks.
- No llamar Firestore para catálogo/usuarios de negocio.
- No poner secretos en el repo; usar `.env` + `@env`.
- No crear `packages/ui` estilo Nx; el shared ya existe como `@coco/shared`.
- No asumir Expo Router file-based routes.
- No copiar el dashboard de negocios como producto de cliente; el marketplace es otro flujo.
- No completar Google Sign-In con exploits ni keys; falta SHA-1 / OAuth client IDs de forma oficial.

### 7.9 Mapa y ubicación del repartidor (18-Dic)

- **La zona manda:** el municipio y la colonia salen de `address_parts` (`mx_zones`) y el envío de `municipality_fees` / `business_coverage`. El buscador y el mapa **nunca** cambian la zona elegida.
- **Sin pagar Mapbox:** la búsqueda es temporal y solo centra el mapa (`shared/utils/geocoding.ts`); se guarda lo que la persona escribió y el pin que ella puso. No usar `permanent=true`.
- **Piezas:** `LocationPinPicker` y `useAddressMap` (pin de la dirección), `OrderTrackingMap` (seguimiento en cliente y negocio), `app-driver/src/hooks/useLocationTracking.ts` y `services/locationTask.ts` (envío en segundo plano, solo con un pedido en camino o un mandado ya iniciado: `isSharingLocation` en `useDriverStore`).
- **Mandados (migración 17600):** `errand_stops.location` guarda el punto de cada parada (`create_errand` lo toma de `p_pickup_location`, `p_places[].location` y la entrega); `order_is_tracked` decide cuándo se comparte ubicación (política de lectura, `driver_report_location`); `errand_trip` devuelve el punto de cada parada y `errand_trail` el recorrido (cliente, repartidor y admin). `OrderTrackingMap` recibe `stops` y `orderId` (opcionales) y dibuja paradas, línea punteada y recorrido; sin Directions API.
- **Admin** (`platform_settings`): `map_enabled` apaga mapa, buscador y ubicación; `tracking_accuracy` 1–3 regula precisión y frecuencia.
- **Base** (migraciones 15000–15500): la ubicación solo entra por `driver_report_location`; entregar lejos o sin ubicación reciente marca `orders.needs_review`, visible en admin.

### 7.10 Modo Expo Go (`shared/native`)

Toda librería que no funcione en Expo Go lleva su contraparte, activa solo con `IS_EXPO_GO` (`shared/native/expoGo.ts`); en cualquier build se usa la real. **No importar la librería directo:** importar de `shared/native`. Al agregar una librería nativa nueva, agregar su contraparte aquí.

| Librería | Importar de | En Expo Go |
|---|---|---|
| `@rnmapbox/maps` | `shared/native/mapbox` | Recuadro gris con leyenda; tocarlo marca un punto de prueba |
| `expo-notifications` (push) | `shared/native/notifications` | Sin errores; cada aviso nuevo de `user_notifications` sale arriba (color `notification`) y al tocarlo abre su pantalla |
| Ubicación en segundo plano (`expo-task-manager`) | `app-driver/src/services/locationTask` | Solo con la app abierta |
| `@react-native-google-signin/google-signin` (inicio nativo) | `shared/native/googleSignIn` | Página web de Google (también sin `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, y en iOS sin `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`; el plugin de iOS lo agrega `ios-google.js`) |

---

## 8. Estado de implementación (corte código actual)

### Listo o avanzado (`app-business`)

- Auth email/password Supabase + splash + gate.
- Tema light/dark persistido.
- Multi-negocio: lista, activo, setup, toggle abierto/cerrado.
- Catálogo: secciones, productos (imagen, precio, disponibilidad, orden, secciones y modificadores), grupos de modificadores, ventas cruzadas.
- Perfil: selector de negocio, preferencias, about, logout, edición de usuario, horario (pantalla existe).
- Pedidos: lista por pestañas, detalle, aceptar/rechazar/cancelar con motivo, asignar o liberar repartidor propio, Realtime, vibración, globo de pendientes y cuenta regresiva de 10 min (vencimiento por `pg_cron`; reglas de transición en el trigger `orders_guard_update`).
- Dashboard: ventas, pedidos por atender, ticket promedio, volumen y más vendidos se calculan desde `useOrderStore` (`useDashboardStats`, últimos 200 pedidos). Calificación sigue de presentación (no hay reseñas); fee de plataforma pendiente. Ver "Dashboard: por hacer" en COCO_PROJECT.md.

### Parcial (`app-client`)

- Auth, directorio, detalle de negocio, carrito, checkout (envío / recoger / cita), pedidos y Perfil. Con mandados, Me gusta, direcciones y bandeja; sin probar en dispositivo.

### Mínimo (`app-driver`)

- Shell visual + listener Firebase Auth.
- Sin pedidos, GPS, fees ni OTP.

### No implementado (dominio ya tipado)

- Creación de pedidos (cliente), entrega (repartidor), alta de repartidores propios, chat, tracking GPS, notificaciones push (solo `app-business`, ver abajo; sin probar en dispositivo), liquidación SPEI, Mapbox, MercadoPago, mandaditos, suspensión por deuda.

---

## 9. Decisiones vigentes para IAs (prioridad código > documento viejo)

1. **Monorepo = npm workspaces**, apps hermanas + `@coco/shared`.
2. **Backend de producto actual = Supabase**; Firebase es legado/plan de tracking.
3. **Navegación = React Navigation 7**, no Expo Router.
4. **UI = StyleSheet + theme tokens + feature folders**.
5. **Estado = Zustand**; datos = hooks Supabase con mapping snake/camel.
6. **Auth actual = email/password**; OTP es backlog de producto.
7. **Idioma de UI = español**; nombres de código = inglés.
8. Completar **app-business catálogo/perfil** está más cerca de “fuente de patrones”. Client y driver deben **reutilizar shared**, no duplicar stores ni theme.

---

## 10. Puntos de entrada rápidos para un agente

| Tarea | Empieza aquí |
|---|---|
| Cambiar colores / spacing | `shared/config/theme.ts` |
| Nueva entidad de dominio | `shared/core/entities/` + export en `entities/index.ts` |
| Nuevo CRUD de negocio | `shared/hooks/supabase/useX.ts` + store Zustand + tab en `app-business` |
| Nueva pantalla autenticada (negocio) | registrar en `app-business/src/navigation/MainNavigator.tsx` |
| Auth / sesión | `App.tsx` + `infrastructure/supabase/config.ts` + tabla `users` |
| Subir imagen | `StorageRepository` + bucket `coco-media` |
| Texto de producto / fees | `shared/constants` y `COCO_PROJECT.md` |
| Levantar la app de socios | `cd app-business && npx expo start` con `.env` válido |

---

*Fin de AI_PROJECT_CONTEXT.md. Si el código y este archivo divergen, actualizar este archivo en el mismo PR.*

## Notificaciones push (06-Dic-2026)

- Las 4 apps (client, business, driver, admin) registran su token y reciben push (actualizado 10-Dic-2026; la primera versión era solo `app-business`). Flujo: trigger/cron en Postgres → `public.send_push()` (pg_net) → Edge Function `supabase/functions/send-push` → Expo Push → FCM/APNs. Migración `20260101000600_push_notifications.sql`; cliente en `shared/hooks/usePushNotifications.ts` (montado en `MainNavigator`; `unregisterPushToken` en `LogoutCard`).
- Tokens en `push_tokens`, escritos solo vía RPC `register_push_token`. URL/secreto de la función en Vault (`push_function_url`, `push_function_secret`) y secreto `PUSH_FUNCTION_SECRET` en la función. El canal Android se llama `orders` y debe coincidir entre la app y la función.
- Firebase aquí es **solo credencial de FCM** (`google-services.json` + clave de servicio FCM V1 en EAS); no es backend ni auth. No confundir con el código Firebase legado.
- Paquetes Android: client `com.mannlex21.coco_app.client`, business `com.mannlex21.coco_app.business`, driver `com.mannlex21.coco_app.driver` (unificados el 13-Dic-2026, antes de publicar en Play), admin `com.mannlex21.coco_app.admin`. Cada app tiene su propio `projectId` de EAS y **su propia clave FCM v1** en EAS (`eas credentials` → Android → Google Service Account → FCM V1); es independiente del perfil de build y de compilar en local. Sin ella Expo responde `InvalidCredentials` y no llega nada. `google-services.json` está ignorado por git; `app.config.js` lo lee de la variable de archivo EAS `GOOGLE_SERVICES_JSON`.
- `send-push` envía por lotes y, si un lote mezcla tokens de varias apps, Expo lo rechaza con `PUSH_TOO_MANY_EXPERIENCE_IDS`: la función lo reparte por proyecto y reintenta cada grupo (`sendToExpo`). Los tokens `DeviceNotRegistered` se borran. Un usuario con la sesión cerrada o sin abrir la app tras reinstalar no tiene token válido hasta que abra su app.
- **A quién se avisa** (migración `9400`): nunca a quien ejecuta la acción; el cliente recibe aceptado / en camino / entregado / cancelado / vencido en todos los modos de entrega. Detalle y toggles de `NotificationsScreen` en `COCO_PROJECT.md` (sección «A quién llega cada aviso de pedido»).
- Expo Go no soporta push remotas en Android: usar build de desarrollo de EAS (`expo-dev-client`). La compilación local en Windows falla en `react-native-worklets` por el límite de 260 caracteres de rutas del CMake del SDK.
- **Aprobación de repartidores** (migración `10500`): `user_roles.approval`; app-admin → Pendientes → Repartidores; sin aprobar o sin vehículo no hay «En línea» (lo exige `driver_availability_guard`). Detalle en `COCO_PROJECT.md`.
- **Ofertas en app-driver** (migración `10700`): `driver_offers` devuelve `business_address` (completa; zona en mandados) y `delivery_area` (colonia/localidad, municipio, estado; sin calle). Antes de aceptar no se ven productos, cliente ni mapas del cliente; sí «Cómo llegar» del negocio (`MapPickerSheet`). Botones flotantes abajo con `PrimaryButton` (`leftLabel`/`leftIcon`/`rightLabel`), `SheetActions` en los modales, `useCountdown`.
- **Detalle del pedido en app-business** (migración `10800`): botones flotantes, `DeliveryOptionsSheet` («Repartir») y `ReportDriverProblemSheet`; con el pedido en camino el negocio reporta al repartidor y libera o cancela con `business_report_transit_problem` (tabla `order_business_reports`, bypass `coco.transit_resolve`). Componentes compartidos nuevos: `MapPickerSheet`, `LinkRow`, utilidades de mapas en `shared/utils/maps.ts`.
- **Loader inicial**: un solo `CocoLoader overlay root` en la raíz de cada `App.tsx` (sin Modal nativo) para que no haya relevo ni salto entre loaders.
- **Avisos del admin** (migraciones `10200`/`10300`): app-admin → Más → «Enviar avisos» (`PushScreen`) llama a `app_admin_send_push` para todos / por rol / por usuario (selección múltiple); queda en `admin_log`. Detalle en `COCO_PROJECT.md`. app-admin también registra su token y lo borra al cerrar sesión.
- Estado (10-Dic-2026): desplegado en Supabase (proyecto `app-coco`, de pruebas) y EAS; verificado en dispositivo con recibos `ok` para business y driver. Pendiente: probar app-admin, y todo lo de iOS.

## Evolución posterior (migraciones 2900–4100)

Detalle de reglas, ajustes del administrador y ejemplos SQL en `COCO_PROJECT.md`; aquí solo el mapa:

- `2900`/`3000` mandados con tarifa propuesta, contraoferta y tope de adelanto (`platform_settings`, `admin_set_setting`). `3100` vehículos del repartidor (uno en uso a la vez) y fletes. `3200`/`3300` modos de atención del negocio (envío, recoger, cita).
- `3400`–`3500` citas: agenda, apartado por transferencia, inasistencia, datos bancarios, catálogo con precio fijo/aproximado y duración, liberación automática si no se paga el apartado (`book_service`, `expire_unpaid_deposits`).
- `3600` `send_test_push` (ya sin botón en las apps). `3700` comisión de la plataforma por apartado (fija o %), mínimo y apartado mínimo. `3800` cargo por cancelación tardía y suspensión por citas sin confirmar. `3900` cancelación del cliente, devolución del apartado con comprobante, reportes y sanciones del administrador.
- `4000`/`4100` giros de negocio, grupos y tipos de vehículo **administrables desde tablas** (`business_categories`, `business_category_groups`, `vehicle_types`); las apps los leen con `useCatalogs` (`shared/constants` queda solo como respaldo).
- Push listo para activarse con `google-services.json` (ver `COCO_PROJECT.md`). `4200` `business_favorites`; `4300` `user_notifications` (bandeja, alimentada por `send_push`).

## Repartidores propios (06-Dic-2026)

- Tabla `business_drivers (business_id, driver_id, status pending|active)` reemplazó a `businesses."ownDriverIds"` (columna eliminada en la migración `1600`).
- Flujo con código: repartidor `generate_driver_code()` → dueño `invite_driver_by_code(business, code)` (vínculo `pending`, consume el código) → repartidor `respond_driver_invitation(id, accept)`. Las escrituras van solo por esas RPC; leer y borrar lo permite la RLS a ambas partes.
- Negocio: `TeamCard` en Perfil → `DriversScreen` → `DriverAddScreen`; hook `useBusinessDrivers`; `useOrders.fetchOwnDrivers` usa `fetchBusinessDrivers` (solo activos).
- **Reparto y envío (migraciones `10900`/`11000`, 12-Dic-2026)**: quien reparte se decide por pedido (*Repartir*: yo / repartidor propio o el de menos pedidos / anunciar a independientes con precio si hay tarifas propias); no hay `delivery_mode`, asignación automática ni límite de pedidos a la vez. El envío sale de `municipality_fees` por pareja de zonas (A = A incluida; fijo o % con mín/máx; sin fila = envío no disponible) o de las tarifas propias del negocio (`own_delivery_pricing`); la misma pareja guarda `delivery_minutes` y `grace_percent`, y el negocio solo puede reportar a un repartidor independiente en camino pasado ese tiempo + gracia (`orders.report_available_at`). app-client rellena la dirección con la ubicación (`AddressLocatorContext`, `expo-location`). Detalle en `COCO_PROJECT.md` («Reparto y envío vigentes»).
- **Rendición del efectivo (migraciones `11500`/`11600`, 12-Dic-2026)**: el pedido en efectivo con repartidor independiente termina con el cliente en `delivered`; la entrega del efectivo al negocio (`total - driver_fee`) se lleva aparte con `orders.cash_handed_at` / `cash_confirmed_at` / `cash_report_open_at` (entidad `Order`: `cashHandedAt`, `cashConfirmedAt`, `cashReportOpenAt`), nunca como estado. RPC: `driver_hand_cash`, `business_confirm_cash`, `report_cash_problem` (tabla `cash_reports`, sin políticas: solo por funciones), `app_admin_cash_reports`, `app_admin_resolve_cash_report`; `orders_cash_guard` protege las columnas. Helpers de UI: `owesCash`/`cashToBusiness` (app-driver `utils/orderUi`), `cashDueFromDriver` (app-business `Orders/orderUi`), `CashDueCard` compartido (fila neutra + hoja con selección por pedido) con sus envoltorios `DriverCashDue` y `BusinessCashDue`, `ChoiceSheet` y `cashProblemChoices` ahora en `shared`. Push `cash_handed`, `cash_confirmed` (con interruptor) y `cash_report`, `cash_report_resolved` (siempre activos). Detalle en `COCO_PROJECT.md` («Modelo de envío y cobro»).
- **Sitio web y publicación en Play (13-Dic-2026)**: `Coco/coco-web` (repo aparte `Mannlex21/coco-web`, Next.js, destino `coco.mannlex21.dev`) aloja la política de privacidad, los términos y `/eliminar-cuenta`; el formulario inserta en `account_deletion_requests` (migración `11800`, RLS: `anon` solo INSERT, una solicitud pendiente por correo y app) y el administrador las atiende a mano desde el panel de Supabase. Paquetes Android unificados en `com.mannlex21.coco_app.*`; AAB de producción por EAS (`eas build -p android --profile production`). Materiales de la ficha de Play en `Coco/diseno/fichas` (guía en `GUIA_PLAY_CONSOLE.md`).
- **Notas, huella y estadísticas (migraciones `11300`/`11400`/`11700`, 13-Dic-2026)**: `products.allow_note` (el negocio decide si un producto admite instrucciones especiales; apagado por defecto, entidad `Product.allowNote`, interruptor en `ProductForm`, campo en `ProductDetailView`) y `orders.driver_notes` (nota del cliente para el repartidor, máx. 300; la ve al aceptar); `NoteButton` y `ContactButtons` (ruta/llamar/WhatsApp) en `shared/components`. `driver_stats` suma `driver_fee` (incluye extra del negocio y contraoferta; en mandados la tarifa acordada) y no `delivery_cost`. Huella: `useBiometricLock` (+ `BiometricRow`, `BiometricLoginCard`, `BiometricGate`) guarda la cuenta recordada en `expo-secure-store` y permite «Entrar como …» sin contraseña; en app-admin además bloquea al volver de segundo plano tras 60 s. `useRoleGlyph` + `shared/config/cocoGlyphs.json` dan el símbolo por rol al splash/loader. `StorefrontStickyBar` (barra fija con categorías) y `useExpoAddressLocator` (ubicación con `expo-location`) en el storefront compartido. Tarjetas de negocio del cliente: `shared/storefront/BusinessCard.tsx` con vistas Lista / Grande elegidas en «Cómo ver los negocios» y guardadas por dispositivo (`home:view`, `shared/hooks/useBusinessCardView.ts`); por omisión Lista en teléfono y Grande (portada, 2–4 columnas) en tablet; misma altura, un dato por línea, «Nuevo» sin calificación. app-business las previsualiza en «Así apareces en Inicio» (dos vistas, siempre abierto, solo lectura). Enlaces compartidos: función `open-link` (ver aviso al inicio de `COCO_PROJECT.md`).
- (Histórico) Asignación automática: `businesses."autoAssignDrivers"` (propios En línea, menos pedidos en curso) y `"autoAssignIndependents"` (oferta push, primero en aceptar vía `accept_independent_order`); trigger `orders_auto_assign` al aceptar, propios primero. Tablas `driver_availability` (En línea) y `order_offers`. Botones en `OrderDetailScreen`; falta UI en app-driver. Pausa/horario por vínculo (`business_drivers.paused/schedule`, RPC `update_business_driver`, `DriverSettingsScreen`) y modo independiente (`independent_mode`, solo fuera de turno). Zona horaria por negocio (`businesses.timezone`). Horario de atención del negocio (`businesses."openingHours"`, editable en `BusinessScheduleScreen` junto con la zona horaria). Migraciones `0800`–`1300`. Catálogo extra (`1400`/`1500`): agotado por hoy, horario por sección, límite, etiquetas, precio anterior, calorías, nota por artículo, duplicar y reglas en `order_items`.
- `app-driver` ya tiene invitaciones y "Mi código" (migraciones `2300`–`2700` aplicadas: ofertas privadas con vencimiento, presencia, PIN de entrega, calificaciones; el corte semanal de $2 por entrega se eliminó en la `4500`; detalle en `COCO_PROJECT.md`). Migración `20260101000700` aplicada en producción (06-Dic-2026); `database.types.ts` regenerado desde el servidor. Atajo para dueños con varios negocios: `invite_existing_driver` (sin código, también requiere aceptación).

- Pendientes de `app-business`: ver "Pendiente de la Fase 1" en `COCO_PROJECT.md` (por probar en dispositivo, por construir, y lo que depende de `app-driver` / `app-client`).
- Horario automático: `businesses."autoSchedule"` + cron `apply_opening_schedule` (cada minuto, solo en transiciones del horario). Migración `1600`.
- Canje de códigos: `invite_driver_by_code` limita a 5 fallos / 15 min (`code_redeem_attempts`) y devuelve `null` si el código no vale (migración `1700`).
- Perfil/cuenta (migraciones `1800`, `1900`): `prepTimeMinutes`, `minOrder`, estado `inactive` con `set_business_active`, campos del negocio protegidos (`businesses_guard`), `delete_my_account()`, `users.notification_prefs` respetado por `send_push`. Ver COCO_PROJECT.md. **Cuenta eliminada (24-Dic-2026):** `delete_my_account` deja la fila `users` como `suspended` y sin correo; las apps la distinguen con `shared/utils/deletedAccount.ts` (no muestran «Acceso suspendido», cierran la sesión).


**Monetización (migración `4500`):** (regla original, reemplazada: hoy rigen las tarifas de la migración `17000`, ver `COCO_PROJECT.md` sección 5; el repartidor sí paga por mandados) el negocio paga una cuota por uso de la plataforma (`fee_*`), elige quién reparte (`delivery_mode`) y puede ofrecer envío gratis (`free_shipping_min`), que absorbe o patrocina Coco; el saldo vive en `weeklyDebt` + `business_ledger`. Detalle en `COCO_PROJECT.md` («Modelo de envío y cobro»).

**Ronda de correcciones de QA (08-Dic-2026, migración `7500`):** un repartidor propio no sale del negocio con un pedido asignado o en camino y, si lo saca el dueño, sus pedidos asignados vuelven a `accepted` (`business_drivers_guard_delete`); `businesses.timezone` sale del estado del domicilio (`timezone_for_state`, `businesses_set_timezone`); el envío gratis con repartidor independiente exige subtotal ≥ tarifa (`delivery_free_requires_fee_cover = 1`; con 0 queda lista la opción «el negocio le debe la diferencia al repartidor», sin activar hasta tener cobros con tarjeta/depósito); un negocio `pending_approval` nunca abre; precios ≥ 0 y largos máximos de texto con CHECK. En las apps: `shared/utils/friendlyError.ts` filtra todo mensaje de error (`DialogProvider`), la campana del cliente baja al abrir el pedido (`useMarkOrderNotificationsRead`) y la lista de repartidores marca «Fuera de su horario». Detalle y reglas R29–R35 en `test.md` y `COCO_PROJECT.md`.

**Citas (migración `7600`):** el negocio puede proponer otro horario (`business_propose_reschedule`; el cliente acepta o rechaza con `client_respond_reschedule` y si no responde `expire_reschedule_proposals` cancela y deja el apartado por devolver), el cliente avisa «Ya deposité» (`client_report_deposit`, `deposit_reported_at`) y el intervalo entre citas se elige con chips. Detalle en `COCO_PROJECT.md` («Citas: otro horario, "Ya deposité" e intervalo») y reglas R36–R40 en `test.md`.

**Versiones:** `versions.json` (raíz) + `app-version.js` alimentan la `version` (x.y) de cada app; el build es el `versionCode` real (EAS `autoIncrement` o `build-apk.ps1`) y la app muestra «x.y.n» leyéndolo del binario (`shared/config/version.ts`). Ver «Versión y número de build» en `COCO_PROJECT.md`.

## Tienda con productos y servicios, variantes y encargos (16-Dic-2026, migracion 20260101013500_store_features)

- **Inicio cliente:** lista única sin los tres botones de modo; encabezado fijo con dirección, avisos, buscador, filtros y categorías; filtros «Con citas» y «A domicilio» (envío o servicio en casa del cliente). Tabs Inicio, Mandados, Pedidos (botón redondo) y Perfil; mandados en `app-client/src/screens/Home/ErrandsScreen.tsx`. Tiendas con ≤6 productos: tarjetas grandes y sin barra de categorías (automático).
- **Productos y servicios:** el mismo negocio puede vender productos y dar servicios; pestañas Productos/Servicios y dos carritos independientes («Ver carrito», «Agendar»). La base impide agendar un producto o pedir a domicilio un servicio; pedido mínimo y tiempo de preparación solo para productos.
- **Unidades y mayoreo:** `sale_unit` y `unit_step` (pieza, kilo, metro o litro; la cantidad cuenta pasos y el precio es por paso). `price_tiers` (máx. 5 en base, 3 en formulario), calculado por la base por línea de carrito.
- **Variantes y fotos:** variantes individuales (nombre + una foto cada una, precio e inventario opcionales) en `product_variants`; máximo 10 por producto (el botón «Nueva variante» se desactiva al llegar a 10). Inventario descontado por variante y devuelto al cancelar; variantes con precio propio sin mayoreo. El nombre vive en `value1` (`value2` queda nulo) y `products.variant_names = ["Variante"]`, así la tienda lo muestra como una sola lista de opciones. Se editan como los modificadores: lista con miniatura y «×» (`LinkedItemsField`), botones «Nueva variante» y «Organizar», y formulario propio `VariantForm.tsx` (se vuelve al producto y la lista se actualiza al guardar; en un producto nuevo se conservan en el estado hasta guardar). Hasta 4 fotos extra por producto y `modifier_options.image_url` opcional. Formulario `app-business` (`ProductForm.tsx`, `ProductOptionsFields.tsx`, `VariantForm.tsx`, `productOptionsForm.ts`); lógica `shared/core/productOptions.ts`.
- **Encargos:** `lead_time_hours` (1–720); fecha/hora dentro del horario hasta 60 días, permitido con negocio cerrado. `businesses.preorder_deposit_percent` (0–50 sobre subtotal, en Apartado y anticipos) opcional, por transferencia como el apartado de citas; al confirmar el negocio el total pasa a ser lo que falta cobrar. El cliente cancela un encargo según las reglas de cancelación de pedidos (con anticipo lo revisa soporte); cancelación del negocio deja devolución pendiente; cerrar el negocio no cancela encargos.
- **Adjuntos:** desde el 17-Dic-2026 son genéricos por producto: el negocio elige «Nada» o «Un archivo», escribe qué pide (ej. Receta médica, Diseño, Foto) y si es obligatorio (`products.attachment_label`, `products.attachment_required`); el cliente elige hasta 10 archivos (PDF o imagen, 5 MB) en la página del producto, ve cuáles van en cada renglón del carrito y puede reutilizar uno ya elegido. Se suben al confirmar, a `customers/{uid}/attachments/{id}/item.ext`, y se guardan por renglón en `order_items.attachment_label` y `order_items.attachment_paths` (migración `20260101013800_item_attachments.sql`, ya aplicada; `purge-attachments` redesplegada). Compatibilidad: las apps anteriores siguen usando `orders.attachment_path` (`file.ext`); la app nueva también lo llena con el primer archivo. Las apps instaladas deben actualizarse para ver los archivos por renglón. Se borran 7 días después de entregado o cancelado (Edge Function `supabase/functions/purge-attachments`, cron diario). La farmacia rechaza cancelando el pedido con motivo.
- **Cantidad según archivos y visor (17-Dic-2026):** `products.attachment_count`: `manual` (la elige el cliente), `file` (por archivo) o `page` (por página). En `file` y `page` cada archivo lleva copias, la cantidad es la suma de páginas × copias (`order_items.attachment_units`, la base comprueba que cuadre), se aceptan hasta 30 archivos (10 en `manual`) y el tope es 999 si el negocio no fija máximo. La app cuenta las páginas del PDF con `pdf-lib`: un PDF protegido se rechaza y uno ilegible pide las páginas a mano. Migración `20260101013900_attachment_count.sql` (aplicada). El visor de fotos se cierra tocando lo oscuro, deslizando hacia abajo o con la X.
- **Categorías nuevas:** comida rápida, helados y aguas, snacks y botanas, tortillería, ropa y calzado, papelería, regalos, joyería y bisutería, telas y mercería, pinturas, mueblería, electrodomésticos, mejoras del hogar.
- **Alcance:** sin programar, envoltura de regalo (grupo de modificadores «Envoltura») y muebles con vehículos camioneta o camión y tarifas propias; después, ficha sin compra para agencias y calculadora de m²; descartado, sustituir si no hay, vender alcohol, cotizar listas y garantía dada por Coco.
- **Apps viejas:** no muestran los campos nuevos; la base rechaza con mensaje los productos con variante obligatoria, encargo o adjunto. En adjuntos, las apps anteriores siguen usando `orders.attachment_path` (`file.ext`); las apps instaladas deben actualizarse para ver los archivos por renglón.
- **Tienda cliente y mandados (17-Dic-2026):** selector único Productos/Servicios con iconos que se fija bajo el nombre al hacer scroll (hilo de UI con reanimated); las categorías se fijan debajo después; en tablet el selector va centrado (máx. 640). Portada y foto de perfil del negocio se abren a pantalla completa con zoom; botones de carrito limitados a 640 en tablet. En Mandados, tablet ancha (≥ 720): formulario en 2 columnas y botón limitado a 640.

## Mandados por paradas y cancelaciones (18-Dic-2026, migraciones 14000–14900, aplicadas en app-coco)

- **Mandados por paradas (`14100`–`14200`, `14700`–`14800`):** el recorrido sale del tipo de mandado (lugar→cliente, cliente→lugar, ida y vuelta, varios lugares; se edita en app-admin → Catálogos → Mandados → Recorrido), con cargo por parada extra; los problemas que reporta el repartidor tienen tipos propios para mandados.
- **Candado de cancelación de mandados (`14300`):** libre hasta que el repartidor inicia o recibe el dinero; después solo con motivo del catálogo (tiempo máximo vencido, sin avances, común acuerdo que confirma el repartidor, u otro que revisa soporte). Tras entregado, «Nunca me llegó» (48 h).
- **Cancelación de pedidos a negocio por el cliente (`14900`, `client_cancel_order`):** libre mientras el negocio no acepta. Después: atraso (solo domicilio, `order_cancel_after_minutes` = 90 desde que aceptó o desde la hora del encargo; cancela y deja reporte al admin), común acuerdo (el negocio acepta o rechaza, `business_cancel_respond`) u otro motivo (lo revisa soporte). Con anticipo avisado o pagado siempre lo revisa soporte. Las citas siguen con `client_cancel_service`. El cierre automático de 24 h no da por entregado un pedido con cancelación o reporte pendiente.
- **Envíos que no salen y contracargos (`17400`):** un pedido a domicilio aceptado sin repartidor se cancela solo a las 24 h (cuenta como cancelación del negocio solo si no lo asignó ni intentó ofrecerlo; las columnas que pone el sistema no se pueden escribir directo); el cliente puede cerrarlo como entregado desde 1 h; `app-business` avisa «No hay repartidores en línea» (`business_has_drivers`). Los contracargos se cargan solos con `settled` (`card_chargeback`) y el resto lo decide el admin en Pagos con tarjeta.
- **Negocio transferible (`14400`, `14600`):** el admin crea el negocio y lo transfiere al dueño, con su adeudo.
- **Calificaciones del repartidor (`14500`):** tarjeta en Inicio y pantalla de comentarios, anónimos para el repartidor.
- **Avisos por app (`14000`):** cada app ve solo sus notificaciones.
- **Interfaz:** botones centrados en todas las apps; deslizar para actualizar recarga todas las tarjetas de Inicio (negocio y repartidor); el teclado físico no agranda la barra inferior (`SoftKeyboardAvoidingView`); en teléfono, Inicio del repartidor: En línea, efectivo por entregar, calificación y lo demás.

## Pago con tarjeta en pedidos

- `orders.payment_method` (cash/card); `pay_order_card` lo enciende desde admin (apagado de fábrica). Solo pedidos de productos.
- Con tarjeta el pedido no avisa ni aparece al negocio hasta `card_paid_at` (lo pone `order_card_paid`, service_role). Sin pago en 15 min se cancela.
- **Se cobra al confirmar (20-Dic):** «Pagar y hacer pedido» en `CheckoutScreen` abre `PaySheet`; el pedido se crea al abrir el formulario (el monto sale del servidor) y el carrito se vacía hasta que el cargo pasa. Si se cierra sin pagar, se cancela (`client_cancel_order`), el carrito se conserva y no sale en el historial (`OrdersScreen` oculta los de tarjeta cancelados sin pagar); si se corta la conexión queda «Falta tu pago» (`CardDue`) hasta vencer. Cobro compartido en `app-client/src/hooks/useOrderCardPayment.ts`; el mandado se paga en `CardDue` al asignarse repartidor.
- Cargos en `order_payments`; cancelar marca `refund_pending` y `mp-refund` devuelve (el cron reintenta). Las fallidas y en espera salen en admin → Pendientes → Devoluciones, con «Reintentar» (15800–16300). Todos los cobros y su reparto: admin → Más → Pagos con tarjeta (16500).
- Al entregar, `card_sale` en el libro: repartidor independiente su tarifa completa; negocio el resto menos la comisión completa de Mercado Pago (Coco no absorbe nada).
- Funciones: `mp-order-pay` (con JWT), `mp-refund` y `mp-webhook` (sin JWT). Referencia en Mercado Pago: `o:<orderId>`.
- **Repartidor En línea (20-Dic):** con el mapa activado exige ubicación; el aviso de ahorro de batería solo sale si el ahorro del teléfono está encendido (`Battery.isLowPowerModeEnabledAsync`). Si al volver a la app falta el permiso (p. ej. «Solo esta vez») pasa a Fuera de línea con «Volver a activar».

- Aceptar tarjeta es opcional (`businesses.accepts_card`, `driver_payment_info.accepts_card`; interruptor en «Tarjetas y cuenta bancaria»). Migración 16600.
- Mandados con tarjeta (`pay_errand_card`, apagado): se cobra la tarifa cuando un repartidor lo toma (15 min); sin pago no puede iniciar; el dinero de compras y la espera van en efectivo; solo se ofrece a repartidores que aceptan tarjeta; pagada la tarifa no hay contraofertas. El repartidor recibe la tarifa menos la comisión.
- El adeudo con Coco se paga por SPEI o con tarjeta, a elección del negocio o repartidor; esa comisión la asume Coco. Admin → Cobranza puede apagar la tarjeta (`billing_card`, 16700).

## Publicación en iOS (20-Dic-2026)

Se compila y sube desde la Mac con `scripts/ios-release.sh` (sin EAS Build); el número de build de iOS es `iosBuilds.<app>` en `versions.json`. Sign in with Apple (`shared/components/AppleButton.tsx`, `shared/native/appleSignIn.ts`) y su revocación al eliminar la cuenta (función `apple-revoke`) están en las cuatro apps. `IS_EXPO_GO` se decide por el identificador del binario, no por `Constants.expoGoConfig`. Detalle y pendientes: «Publicación en iOS sin EAS» en `COCO_PROJECT.md`.

**Ruta por calles del mapa (21-Dic-2026):** `shared/utils/routing.ts` pide la ruta al OSRM público (gratis, sin garantía, uso ligero) y `useRoadRoute` la dibuja entre las paradas; si falla queda la línea recta y la ruta se guarda en memoria por sesión. Para pasar a Mapbox Directions: `EXPO_PUBLIC_ROUTING_PROVIDER=mapbox` en los `.env` y compilar (cuenta contra la cuota de Mapbox). Otro servicio es un `RouteProvider` más en ese archivo.

**Mapa de pedidos a domicilio (21-Dic-2026):** `orderRouteStops`/`showsLiveRoute`/`cashReturnPending` (`shared/utils/orderRoute.ts`) arman las paradas: negocio, cliente y, solo para negocio y repartidor cuando el efectivo se regresa (repartidor independiente, pago en efectivo), otra vez el negocio. La base lo refleja en `order_tracking_live` (migración `18300`): se comparte ubicación desde que se acepta y, con efectivo pendiente, hasta entregar el dinero. Los pedidos de negocio guardan el punto del negocio en `pickup_location` (trigger). El mapa chico no se mueve; el ampliado se mueve y tiene «Seguir».

**Soporte y migraciones del 21-Dic-2026:** el WhatsApp oficial de soporte es +52 323 100 0781 (`shared/config/support.ts`, lo usan «Ayuda y soporte» y la pantalla de cuenta suspendida). Aplicadas en producción ese día: `17800` (PIN de mandados con recorrido guardado), `17900` (PIN en todos los mandados, reporte del repartidor y liberación del admin), `18000` (el cliente libera el código), `18100`/`18200` (buscador tolerante a errores de dedo con `pg_trgm` y `unaccent`: `search_businesses_and_products` y `search_catalog_ids`; `client_search` queda solo para versiones viejas de la app y se puede quitar después) y `18300` (ubicación del repartidor desde que acepta, tercera parada de efectivo, `driver_stats` «7 días» y punto del negocio en `pickup_location`).

**Página `/store` y tarjeta de presentación (22-Dic-2026):** `coco-web` ya tiene `coco.mannlex21.dev/store` (`src/app/store/page.tsx` + `src/components/StorePicker.tsx` + `src/lib/platform.ts`), destino del QR de la tarjeta de presentación (`marca/tarjeta/`, cuyo generador es `generar_tarjeta.py`). Detecta Android o Apple por `user-agent`/`sec-ch-ua-platform` en el servidor (sin parpadeo) y refina en cliente iPad con User-Agent de Mac por `maxTouchPoints`; selector manual lado a lado Android/iPhone. Muestra solo el botón de Google Play o App Store de cada app con `StoreLink` (`StoreButtons.tsx`, mismo contrato del Inicio: con `href` si existe la URL y «Próximamente» si está vacía; sin logo de Apple). Si falta enlace da alternativas: prerregistro en negocio/repartidor, WhatsApp con mensaje prellenado para avisar cuando abra, e Instagram en clientes. Acepta `?os=android|apple` y `?app=client|business|driver` (o `?tipo=`). Usa las 6 variables `NEXT_PUBLIC_PLAY_URL_*` y `NEXT_PUBLIC_APPSTORE_URL_*` (client/business/driver): como son `NEXT_PUBLIC_*`, al ponerlas en Vercel hay que hacer **Redeploy** para que entren al build.

## Por aplicar en producción (en `dev` desde el 24-Dic-2026)

**Ya aplicado a mano (24-Dic-2026)**, sin registrar en el historial de migraciones (se puede repetir sin daño):
- `20260101020000_private_media_kinds.sql` completa: vuelve a permitir el comprobante de cuotas y la foto de espera.
- De `20260101020200_review_fixes.sql`, solo el cambio a la regla `product_sections_write` (nadie mete productos en el menú de otro negocio).
- `20260101020400_order_columns.sql` completa (25-Dic-2026): desde la sesión de un usuario, en `orders` solo se escriben `status`, `driver_id` y `cancellation_reason`; una columna nueva nace protegida.
- De `20260101020100_audit_rules.sql`, solo el tope de los formularios de la web (`web_forms_limit`, 26-Dic-2026).

Lo demás se aplica al subir `dev` a `main`, cuando termine la revisión de las tiendas, en este orden:

1. `20260101020100_audit_rules.sql` y las funciones `send-push` y `purge-attachments`: sirven con las apps actuales.
2. `20260101020200_review_fixes.sql` (el resto): sirve con las apps actuales.
3. `20260101020300_indexes_and_amounts.sql` y la función `mp-pay`: sirven con las apps actuales.
   `20260101020500_payment_once.sql` (pago o ajuste de administración no se anota dos veces): igual.
   `20260101020600_content_moderation.sql` (palabras prohibidas, reportes, ocultar): igual. El botón «Reportar» y la moderación solo aparecen en las apps nuevas; los términos están en la rama `feat/terminos-contenido` de `coco-web` y se publican al unirla a `main`.
   `20260101020700_guard_fixes.sql` y la función `mp-refund` (faltas en citas protegidas, catálogo solo con lo propio, aviso de reseña reportada): sirven con las apps actuales. **No olvidar:** hasta aplicarla, en producción el dueño de un negocio puede borrar sus faltas en citas.
   `20260101020800_account_limits_and_cron_log.sql` (no borrar la cuenta con dinero pendiente, máximo por pedido y limpieza de la bitácora de tareas): sirve con las apps actuales. La bitácora crece unos 2 MB al día mientras no se aplique.
   `20260101020900_public_media_limits.sql` (almacén de fotos públicas y su límite, ya puestos a mano en producción): no cambia nada allí.
   `20260101021000_orphan_files_external_refund.sql` y la función `purge-attachments` (limpieza de archivos sin uso y aviso de devolución hecha en Mercado Pago): sirven con las apps actuales. El primer borrado corre esa noche; el 26-Dic-2026 eran 21 archivos (unos 2 MB), ninguno enlazado.
   `20260101021100_min_build_partial_refund.sql` y **después** las funciones `mp-webhook` y `mp-order-pay` (versión mínima de las apps y aviso de devolución parcial): sirven con las apps actuales.
   `20260101021200_zone_far_warning.sql` y **después** `20260101021300_zone_warn_per_zone.sql` (distancia del aviso de zona lejana, general y por zona): sirven con las apps actuales; deben estar aplicadas antes de publicar las nuevas y la web.
   `20260101021400_anonymize_deleted_client_orders.sql` (al eliminar la cuenta, sus pedidos quedan sin nombre, teléfono ni dirección): sirve con las apps actuales.
4. `20260101019900_push_token_session.sql`: solo con las apps nuevas ya instaladas.
5. `supabase/pendientes/privacidad_y_comprobantes.sql` (no es migración): solo cuando las apps nuevas estén en todos los teléfonos y en la web. Después, quitar el respaldo de `shared/utils/fetchMyProfile.ts`.
6. Antes de lanzar: `npx supabase functions delete mp-checkout` (cobro viejo que se dejó para APK de prueba; ignora el interruptor de pago con tarjeta).

Ojo: `supabase db push` aplica **todas** las migraciones pendientes, incluida la 19900. Si las apps nuevas aún no están instaladas, correr el SQL de cada una suelto.

## Almacenamiento de archivos (26-Dic-2026)

`purge-attachments` (cron diario) borra lo que `public.orphan_files()` devuelve: archivos de `coco-media` y `coco-private` en `customers/`, `drivers/` y `merchants/` que ninguna columna de texto de `public` menciona y con más de dos días. Cubre fotos reemplazadas, productos o cuentas borrados y subidas cuyo guardado falló. Cualquier otra carpeta (p. ej. `seed/`) no se toca. **Regla:** el enlace a un archivo se guarda en una tabla de `public`; si solo se guarda fuera (metadatos de `auth`, código), la limpieza lo borra. Pendiente de decidir: cuánto conservar lo que sí está enlazado (comprobantes, evidencias, fotos de mandado), que hoy no se borra nunca. Las fotos de producto llevan un nombre nuevo en cada subida (no pisan la anterior); logo, portada y avatar sí usan nombre fijo y se sobrescriben. Prueba: `supabase/tests/storage.sql`.

## Moderación de contenido (25-Dic-2026)

Sin revisión previa de productos (la atiende una sola persona). Reglas en la migración 20600 y su prueba `supabase/tests/moderation.sql`.

- **Palabras prohibidas** (`banned_words`): se rechazan al guardar catálogo o negocio, palabra completa o en plural, sin acentos. Se editan en admin > Más > Catálogos > Prohibidas. Solo revisa textos nuevos o cambiados; lo anterior se ve marcado en el catálogo del negocio. No revisa fotos ni el texto de los mandados.
- **Reportes**: el cliente reporta un producto o negocio (`report_content`, 10 por día); admin los ve en Pendientes > Contenido.
- **Medidas**: admin > negocio > «Ver y moderar catálogo». Cubre productos, secciones, grupos, extras, sugeridos, logo, portada y descripción. Ocultar una sección no bloquea sus productos. Ocultar = `admin_hidden` + pausado, y el negocio no puede reactivarlo; «Mostrar» lo devuelve como estaba (activo o en pausa). Eliminar borra la fila; un producto con pedidos solo se oculta, sin fotos y fuera del menú. Las fotos sin uso se borran del almacenamiento. El dueño recibe aviso con el motivo, y queda en el historial.

## Respaldos y versión mínima (26-Dic-2026)

- `scripts/respaldo.ps1` vuelca la base de producción (solo lee) a `respaldos/diario/<fecha>/` y conserva 14. Lo corre cada día a las 13:00 la tarea «Coco respaldo diario» de la computadora del dueño (registro en `respaldos/diario/ultimo.log`). Probado restaurando en local. No incluye las fotos y vive en el mismo disco: copiar fuera de vez en cuando.
- Versión mínima: admin > Más > Ajustes > «Versión mínima obligatoria», por app y sistema (`min_build_<android|ios>_<client|business|driver>`, 0 = ninguna). `UpdateGate` la aplica con sesión iniciada. Solo la obedecen las apps compiladas desde el 26-Dic-2026.

## Reporte de fallas y peso de las fotos (26-Dic-2026)

- Perfil > «Reportar un problema» (cliente, negocio y repartidor) abre WhatsApp con la app, la versión, el sistema y el último error sin atrapar (`shared/utils/lastError.ts`). No avisa solo: depende de que el usuario lo envíe.
- Las fotos se reducen antes de subirse (`StorageRepository`, `shrinkImage`): lado mayor 1280 en público y 1600 en privado. Los adjuntos de pedidos (archivos para imprimir, recetas) no se tocan. Las fotos ya subidas quedan como están. Requiere compilar de nuevo (`expo-image-manipulator`).

## Pendientes para abrir (26-Dic-2026)

- [ ] Cuando aprueben las tiendas: borrar de producción los datos de prueba (negocios, productos, pedidos, cuentas y fotos de `seed/`), con respaldo previo. El dueño marca qué es real; conservar las cuentas de los revisores.
- [ ] Poner los enlaces de Google Play y App Store en `coco-web` (`NEXT_PUBLIC_PLAY_URL_*`, `NEXT_PUBLIC_APPSTORE_URL_*`) y volver a publicarla: el QR impreso lleva a `/store`, que hoy dice «Próximamente».
- [ ] Supabase > Authentication > Rate Limits: correos por hora en 100. «Confirm email» está encendido en producción. Resend gratis permite 100 al día (compartidos con los formularios de la web): vigilar y pasar a Pro si se acerca.
- [ ] Publicar los términos con los productos prohibidos (`feat/terminos-contenido` de `coco-web`) y copiar esa sección a `shared/screens/legalTexts.ts`.
- [ ] Guardar fuera de la computadora lo que solo vive ahí: redirector del QR (sin git; no subir sus llaves), proyecto de videos, ramas sin subir y respaldos.
- [ ] Renovación automática del dominio y verificación en dos pasos en GitHub, Supabase, Cloudflare, Google y Apple.
- [ ] Cada semana: cierres en Play Console y App Store Connect, registros de Supabase y `respaldos/diario/ultimo.log`.
- [ ] Pasar a Supabase Pro antes de operar con negocios reales (pausas, respaldos y descarga de fotos).

## Por hacer (mantenimiento)

- [ ] Actualizar el CLI de Supabase (hoy 3.5.0; el 25-Dic-2026 ya había 3.8.0). La versión está en dos sitios y se cambian juntos: `package.json` y `.github/workflows/revision.yml` (fija a propósito: con `latest` las pruebas de la base fallan a veces por el límite de consultas de GitHub).
- [x] `coco-qr-redirect`: ruta `/q*` publicada el 26-Dic-2026 (`npm run deploy`, usa `wrangler.jsonc`). `cloudflare.config.ts` es una plantilla sin el KV: no publicar con `cf`.
- [ ] Dependencias (25-Dic-2026): quedan 4 avisos altos de `npm audit` (`react-native-svg` → `css-select`/`domutils`, en una parte que Coco no usa; `zod` dentro de la herramienta `@expo/cli`), 10 moderados y 1 bajo sin revisar uno por uno. Revisarlos al actualizar Expo; no usar `npm audit fix` mientras las apps estén en revisión (mueve Expo y módulos nativos).

### Ya realizado en `dev` (25-Dic-2026), falta publicar

El orden para publicarlo está en «Por aplicar en producción».

**Base de datos**
- [x] Faltas en citas: el dueño no puede borrarlas.
- [x] Permisos: cada empleado sube solo archivos de su área, el precio de un extra pide permiso y en el catálogo solo se enlaza lo propio.
- [x] Pedidos y dinero: la fecha del pedido la pone el sistema, no se aceptan montos inválidos y un pago de admin no se anota dos veces.
- [x] Comprobantes enviados: no se borran.
- [x] Avisos: el de pedido nuevo sale con sus artículos y el de reseña reportada abre Reseñas.
- [x] Mandado soltado vuelve a poder tomarse, ingresos en hora de México, tope a formularios web e índices.
- [x] Moderación: palabras prohibidas, reportes y ocultar o eliminar.
- [x] No se borra la cuenta con efectivo sin confirmar o apartados por devolver; el aviso incluye el adeudo del repartidor.
- [x] El «máximo por pedido» cuenta todos los renglones del producto.
- [x] La bitácora de tareas automáticas solo guarda 7 días.
- [x] El token de avisos se borra al cerrar sesión (19900: solo con las apps nuevas instaladas).
- [x] Privacidad de datos del usuario (`supabase/pendientes/`: al final, con las apps nuevas en todos los teléfonos).

**Funciones del servidor**
- [x] `send-push` y `purge-attachments`: listas largas.
- [x] `mp-pay`: el cobro de un adeudo se aprueba o rechaza al momento.
- [x] `mp-refund`: regla de reintento de devoluciones.
- [x] `purge-attachments` también borra los archivos que ningún dato usa (dos días de margen).
- [x] Aviso a admin cuando un pago se devuelve desde Mercado Pago.

**Apps (y app web)**
- [x] Avisos registrados en cada sesión; cerrar sesión solo en este equipo.
- [x] Totales completos en tablero y ganancias; historial del repartidor.
- [x] Montos con coma y máximo dos decimales.
- [x] Comprobantes sin sobrescribir; foto de perfil borrada al eliminar la cuenta.
- [x] El mandado no se duplica al reintentar.
- [x] Mínimo de extras correcto; sin el precio especial de sugeridos.
- [x] El negocio no ve «Recibirás del repartidor» en pedidos con tarjeta.
- [x] Moderación en admin y botón «Reportar» en cliente.
- [x] Si al reintentar un pedido, cita o mandado el anterior ya había llegado y algo cambió, se avisa y se muestra ese.
- [x] El aviso de sin conexión ya no sale tan alto.
- [x] La píldora de la barra inferior se mueve como gota y entra al botón redondo.
- [x] Editar un producto ya no regresa el inventario viejo: solo se manda si se cambió.
- [x] Los guardados rechazados por la base dicen el motivo (palabras prohibidas, permisos).
- [x] Reintentar un guardado a medias ya no repite variantes; las sugerencias no se vacían si se corta.
- [x] Con tarjeta, el negocio oye el pedido al cobrarse, no antes.
- [x] El envío de un reporte avisa con el aviso flotante, como pide la guía.
- [x] El negocio confirma antes de marcar «No asistió» o liberar al repartidor.
- [x] Cambiar la foto de un producto ya no pisa la anterior (ni la de su copia).

**Sitio web (`coco-web`)**
- [x] Términos de moderación, en la rama `feat/terminos-contenido`.
