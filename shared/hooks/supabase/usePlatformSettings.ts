import { useEffect, useState } from "react";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import type { Business } from "@coco/shared/core/entities";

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

/** Envío que se le anuncia al cliente (el definitivo lo calcula la base al pedir, con distancia si aplica). */
export const listedDeliveryFee = (
	business: Pick<Business, "deliveryMode" | "deliveryCost">,
	settings: Record<string, number> | null,
) => (business.deliveryMode === "own" ? business.deliveryCost : (settings?.delivery_base_fee ?? 0));

/**
 * Subtotal desde el que el envío es gratis para el cliente. Con repartidor independiente la base exige además que
 * el subtotal cubra su tarifa (delivery_free_requires_fee_cover = 1), así que el mínimo real no baja de esa tarifa.
 */
export const effectiveFreeShippingMin = (
	business: Pick<Business, "deliveryMode" | "deliveryCost" | "freeShippingMin">,
	settings: Record<string, number> | null,
) => {
	if (business.freeShippingMin === undefined) return undefined;
	if (business.deliveryMode === "own" || settings?.delivery_free_requires_fee_cover === 0) return business.freeShippingMin;
	return Math.max(business.freeShippingMin, listedDeliveryFee(business, settings));
};

/** Para la tarjeta de un negocio: "Envío $20" (con "gratis desde $200" debajo) o "Envío gratis". */
export const shippingBadge = (
	business: Pick<Business, "deliveryMode" | "deliveryCost" | "freeShippingMin">,
	settings: Record<string, number> | null,
) => {
	const freeMin = effectiveFreeShippingMin(business, settings);
	if (freeMin === 0) return { label: "Envío gratis", free: true };
	return {
		label: `Envío $${listedDeliveryFee(business, settings)}`,
		hint: freeMin ? `gratis desde $${freeMin}` : undefined,
		free: false,
	};
};

/** "Envío $20", "Envío gratis" o "Envío $20 · gratis desde $200". */
export const shippingSummary = (
	business: Pick<Business, "deliveryMode" | "deliveryCost" | "freeShippingMin">,
	settings: Record<string, number> | null,
) => {
	const freeMin = effectiveFreeShippingMin(business, settings);
	if (freeMin === 0) return "Envío gratis";
	const fee = `Envío $${listedDeliveryFee(business, settings)}`;
	return freeMin ? `${fee} · gratis desde $${freeMin}` : fee;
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
