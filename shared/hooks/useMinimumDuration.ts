import { useEffect, useRef, useState } from "react";

/**
 * Mantiene en `true` mientras `active` sea true y, al apagarse, hasta cumplir
 * `ms` desde que se encendió. Sirve para que una animación de carga se vea
 * completa aunque la tarea termine rápido.
 */
export const useMinimumDuration = (active: boolean, ms: number): boolean => {
	const [visible, setVisible] = useState(active);
	const startedAt = useRef<number | null>(active ? Date.now() : null);

	useEffect(() => {
		if (active) {
			if (startedAt.current === null) startedAt.current = Date.now();
			setVisible(true);
			return;
		}
		if (startedAt.current === null) {
			setVisible(false);
			return;
		}
		const remaining = ms - (Date.now() - startedAt.current);
		if (remaining <= 0) {
			startedAt.current = null;
			setVisible(false);
			return;
		}
		const id = setTimeout(() => {
			startedAt.current = null;
			setVisible(false);
		}, remaining);
		return () => clearTimeout(id);
	}, [active, ms]);

	return visible || active;
};
