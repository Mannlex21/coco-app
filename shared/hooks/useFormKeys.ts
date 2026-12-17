import { useRef, type ComponentRef } from "react";
import type { TextInput } from "react-native";

export type InputHandle = ComponentRef<typeof TextInput>;

/**
 * Tecla Enter en formularios. Numera los campos en el orden en que se ven:
 * `next(i)` salta al siguiente campo montado; `last(i, enviar, ocupado)` hace lo mismo que el botón principal.
 * `last(i)` sin acción solo cierra el teclado (acciones con dinero o que no se deshacen).
 * En campos multilínea usar solo `field(i)`: se llega con «Siguiente» y ahí Enter es salto de línea.
 */
export const useFormKeys = () => {
	const inputs = useRef<(InputHandle | null)[]>([]);
	const register = (i: number) => (el: InputHandle | null) => {
		inputs.current[i] = el;
	};

	return {
		field: (i: number) => ({ ref: register(i) }),
		next: (i: number) => ({
			ref: register(i),
			returnKeyType: "next" as const,
			submitBehavior: "submit" as const,
			onSubmitEditing: () => {
				const following = inputs.current.slice(i + 1).find(Boolean);
				// Sin campo siguiente en pantalla: cierra el teclado.
				if (following) following.focus();
				else inputs.current[i]?.blur();
			},
		}),
		last: (i: number, action?: () => unknown, busy?: boolean) => ({
			ref: register(i),
			returnKeyType: "done" as const,
			// "submit" conserva el foco: sin esto Android regresa al primer campo.
			submitBehavior: action ? ("submit" as const) : ("blurAndSubmit" as const),
			onSubmitEditing: () => {
				if (!busy) action?.();
			},
		}),
	};
};
