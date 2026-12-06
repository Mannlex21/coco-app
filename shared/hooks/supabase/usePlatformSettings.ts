import { useEffect, useState } from "react";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

/**
 * Ajustes de la plataforma que fija el administrador (tabla platform_settings) cuyas claves
 * empiezan con `prefix`. Ej. usePlatformSettings("service_") -> { service_min_deposit: 0, ... }.
 * `settings` es null mientras carga.
 */
export const usePlatformSettings = (prefix: string) => {
	const supabase = useSupabaseContext();
	const [settings, setSettings] = useState<Record<string, number> | null>(null);

	useEffect(() => {
		let cancelled = false;
		supabase
			.from("platform_settings")
			.select("key, value")
			.like("key", `${prefix}%`)
			.then(({ data, error }) => {
				if (cancelled) return;
				if (error) return console.error("Error cargando ajustes:", error);
				const values: Record<string, number> = {};
				for (const r of data ?? []) values[r.key] = Number(r.value);
				setSettings(values);
			});
		return () => {
			cancelled = true;
		};
	}, [supabase, prefix]);

	return settings;
};

/** Misma regla que public.service_commission en la base (monto fijo o porcentaje del apartado). */
export const serviceCommission = (
	settings: Record<string, number>,
	deposit: number,
) => {
	if (deposit <= 0) return 0;
	const fixed = settings.service_commission_fixed ?? 0;
	if (fixed > 0) return Math.min(fixed, deposit);
	const percent = Math.min(settings.service_commission_percent ?? 0, 100);
	return Math.round(deposit * percent) / 100;
};
