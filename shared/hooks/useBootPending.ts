import { useLayoutEffect } from "react";
import { create } from "zustand";

// Las pantallas avisan que aún cargan lo primero que muestran, y el loader raíz (App.tsx) las espera: hay un solo
// loader desde que se inicia sesión hasta que la primera pantalla está lista, sin relevos entre ventanas.
const useBootStore = create(() => ({ pending: 0 }));

export const useBootPending = (pending: boolean) => {
	// useLayoutEffect: el aviso llega antes de que se pinte el cuadro en el que aparece la pantalla.
	useLayoutEffect(() => {
		if (!pending) return;
		useBootStore.setState((s) => ({ pending: s.pending + 1 }));
		return () => useBootStore.setState((s) => ({ pending: s.pending - 1 }));
	}, [pending]);
};

export const useBooting = () => useBootStore((s) => s.pending > 0);

/** Para cuando aún no hay pantalla que mostrar: no dibuja nada y deja el loader raíz puesto. */
export const BootHold = () => {
	useBootPending(true);
	return null;
};
