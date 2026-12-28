import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

/** Botón de un banner: lista fija. La app dibuja el texto, no la imagen. */
export const AD_CTAS = [
	{ value: "order", label: "Pedir ahora" },
	{ value: "menu", label: "Ver menú" },
	{ value: "book", label: "Agendar" },
] as const;

export type AdCta = (typeof AD_CTAS)[number]["value"];

export const ctaLabel = (cta: string) => AD_CTAS.find((c) => c.value === cta)?.label ?? AD_CTAS[0].label;

/**
 * Lo que responde una función de anuncios de la base; se vuelve a pedir al regresar a la pantalla.
 * `args` null = no consultar; `data` null mientras carga o si falló.
 */
export const useAdQuery = <T>(fn: string, args: Record<string, unknown> | null) => {
	const supabase = useSupabaseContext();
	const [result, setResult] = useState<{ key: string; data: T } | null>(null);
	const [error, setError] = useState(false);
	const key = args ? JSON.stringify(args) : null;
	const latest = useRef(key);
	// Una respuesta de otro negocio o de otra lista que llegue tarde no pisa la actual.
	useEffect(() => {
		latest.current = key;
	}, [key]);

	const reload = useCallback(async () => {
		if (key === null) return;
		const { data, error } = await supabase.rpc(fn as never, JSON.parse(key) as never);
		if (latest.current !== key) return;
		setError(!!error);
		if (error) return console.error(`Error en ${fn}:`, error);
		setResult({ key, data: data as T });
	}, [supabase, fn, key]);

	useFocusEffect(
		useCallback(() => {
			reload();
		}, [reload]),
	);

	return { data: result && result.key === key ? result.data : null, error, reload };
};
