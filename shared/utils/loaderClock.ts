// Reloj único de los loaders de Coco.
//
// Todos los loaders (pantalla completa, velo y los de cada flujo) dibujan la animación según el MISMO reloj, no según
// el momento en que cada uno se monta: así, cuando uno sustituye a otro mientras carga la app (sesión → dirección →
// pedidos…) la animación sigue donde iba, sin reiniciarse. Y como el reloj nace con el primer loader de la espera, «una
// vuelta completa» se cuenta una sola vez aunque cambie el componente que la muestra.
//
// Regla de los loaders: duran lo que tarde la carga real (sin máximo), pero nunca menos de una vuelta completa de la
// animación, y al terminar se cierran justo al final de una vuelta para que no se corte.

/** Lo que dura una vuelta completa de la animación (C → o → C), en ms. */
export const COCO_LOADER_CYCLE_MS = 350 + 1100 + 650 + 1100;

/** Posición de la vuelta en que empieza el tramo "o quieta con hoja". */
export const COCO_LOADER_O_PHASE_MS = 350 + 1100;

/** Si pasa más que esto sin ningún loader en pantalla, la siguiente espera empieza una vuelta nueva. */
const GAP_MS = 600;
const LATE_MS = 150;

let anchor = 0;
let lastSeen = 0;

/** Lo llama cada loader montado (varias veces por segundo): marca que hay una espera en curso y la ancla si es nueva. */
export const touchLoaderClock = () => {
	const now = Date.now();
	if (now - lastSeen > GAP_MS) anchor = now;
	lastSeen = now;
};

/** Arranca una espera nueva en una posición concreta: así el splash entrega su "o" al loader sin salto. */
export const startLoaderAt = (phaseMs: number) => {
	lastSeen = Date.now();
	anchor = lastSeen - phaseMs;
};

/** Hay un loader en pantalla (o lo hubo hace un instante: el relevo de uno a otro no cuenta como pausa). */
const waiting = () => Date.now() - lastSeen <= GAP_MS;

/** Posición actual dentro de la vuelta, en ms (0 … COCO_LOADER_CYCLE_MS). */
export const loaderPhaseMs = () => (Date.now() - anchor) % COCO_LOADER_CYCLE_MS;

/**
 * Cuánto falta para poder cerrar el loader: hasta completar la primera vuelta y, después, hasta el final de la vuelta
 * en curso. 0 si no hay ninguna espera en pantalla (nada que terminar).
 */
export const msToLoaderCycleEnd = () => {
	if (!waiting()) return 0;
	const elapsed = Date.now() - anchor;
	if (elapsed < COCO_LOADER_CYCLE_MS) return COCO_LOADER_CYCLE_MS - elapsed;
	const into = elapsed % COCO_LOADER_CYCLE_MS;
	// Recién cerrada una vuelta (el temporizador de la espera siempre llega unos ms tarde): no se empieza otra.
	return into < LATE_MS ? 0 : COCO_LOADER_CYCLE_MS - into;
};

/**
 * Espera a que el loader en pantalla termine su vuelta. Se usa antes de salir de la pantalla que lo muestra (p. ej. tras
 * crear un pedido) para que no se corte la animación. Si no hay loader, termina al instante.
 */
export const finishLoaderCycle = (): Promise<void> => {
	const ms = msToLoaderCycleEnd();
	return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
};
