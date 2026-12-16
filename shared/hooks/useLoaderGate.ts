import { useEffect, useState } from "react";
import { msToLoaderCycleEnd } from "@coco/shared/utils/loaderClock";

/**
 * Mantiene en `true` mientras `active` sea true y, al apagarse, hasta cerrar la vuelta de animación del loader en
 * pantalla (mínimo una vuelta completa desde que empezó la espera). Sin máximo: si la carga tarda más, sigue hasta que
 * termine. Es el relevo de `useMinimumDuration`, ahora atado al reloj de los loaders (shared/utils/loaderClock).
 */
export const useLoaderGate = (active: boolean): boolean => {
	const [hold, setHold] = useState(active);

	useEffect(() => {
		if (active) {
			setHold(true);
			return;
		}
		if (!hold) return;
		// Un mínimo de margen: la primera pantalla puede tardar un instante en avisar que aún carga.
		const id = setTimeout(() => setHold(false), Math.max(msToLoaderCycleEnd(), 150));
		return () => clearTimeout(id);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [active]);

	return active || hold;
};

/**
 * `true` hasta que `loading` termina por primera vez (la carga inicial de una pantalla). Las recargas posteriores no
 * vuelven a mostrarlo.
 */
export const useFirstLoad = (loading: boolean): boolean => {
	const [done, setDone] = useState(false);
	useEffect(() => {
		if (!loading) setDone(true);
	}, [loading]);
	return !done;
};
