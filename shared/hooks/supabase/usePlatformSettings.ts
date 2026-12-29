import { useEffect, useState } from "react";
import { create } from "zustand";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import type { Business } from "@coco/shared/core/entities";
import { selectCurrentAddress, useAddressStore } from "@coco/shared/hooks/useAddresses";

/** Cambia para que quienes leen los ajustes los vuelvan a pedir. */
const useSettingsVersion = create(() => ({ version: 0 }));
export const reloadPlatformSettings = () => useSettingsVersion.setState((s) => ({ version: s.version + 1 }));

/**
 * Ajustes de la plataforma que fija el administrador (tabla platform_settings) cuyas claves
 * empiezan con `prefix`. Ej. usePlatformSettings("service_") -> { service_min_deposit: 0, ... }.
 * `settings` es null mientras carga.
 */
export const usePlatformSettings = (prefix: string) => {
	const supabase = useSupabaseContext();
	const [settings, setSettings] = useState<Record<string, number> | null>(null);
	const version = useSettingsVersion((s) => s.version);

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
	}, [supabase, prefix, version]);

	return settings;
};

/** Envío que se anuncia de un negocio para la dirección del cliente (lo calcula la base: delivery_fee_hints). */
export interface DeliveryFeeHint {
	kind: "fixed" | "percent";
	value: number; // monto fijo ($) o porcentaje del subtotal
	min: number; // mínimo con porcentaje
	max: number; // máximo con porcentaje
	unavailable: boolean; // sin tarifa para la zona del cliente: no se puede pedir a domicilio
}

/**
 * Envío de cada negocio para la dirección activa del usuario (o la zona del negocio si no hay dirección). Devuelve
 * un mapa por id de negocio; vacío mientras carga.
 */
export const useDeliveryFeeHints = (businessIds: string[]) => {
	const supabase = useSupabaseContext();
	const addressId = useAddressStore(selectCurrentAddress)?.id;
	const [hints, setHints] = useState<Record<string, DeliveryFeeHint>>({});
	const key = businessIds.join(",");

	useEffect(() => {
		if (businessIds.length === 0) return;
		let cancelled = false;
		supabase
			.rpc("delivery_fee_hints", { p_business_ids: businessIds, p_address_id: addressId })
			.then(({ data, error }) => {
				if (cancelled || error) return;
				const next: Record<string, DeliveryFeeHint> = {};
				for (const r of data ?? []) {
					next[r.business_id] = {
						kind: r.fee_kind === "percent" ? "percent" : "fixed",
						value: Number(r.fee_value),
						min: Number(r.fee_min),
						max: Number(r.fee_max),
						unavailable: r.unavailable,
					};
				}
				setHints((prev) => ({ ...prev, ...next }));
			});
		return () => {
			cancelled = true;
		};
		// businessIds se compara por su contenido (key).
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [supabase, key, addressId]);

	return hints;
};

/** Lo que se anuncia como envío: el monto fijo, o el mínimo con porcentaje. */
const listedFee = (hint?: DeliveryFeeHint) => (hint ? (hint.kind === "fixed" ? hint.value : hint.min) : 0);

const feeText = (hint?: DeliveryFeeHint) =>
	!hint ? "Envío" : hint.kind === "fixed" ? `Envío $${hint.value}` : `Envío desde $${hint.min}`;

/**
 * Subtotal desde el que el envío es gratis para el cliente. Con tarifa de la app la base exige además que el
 * subtotal cubra la parte del repartidor (delivery_free_requires_fee_cover = 1), así que el mínimo real no baja de ella.
 */
export const effectiveFreeShippingMin = (
	business: Pick<Business, "ownDeliveryPricing" | "freeShippingMin">,
	hint: DeliveryFeeHint | undefined,
	settings: Record<string, number> | null,
) => {
	if (business.freeShippingMin === undefined) return undefined;
	if (business.ownDeliveryPricing || settings?.delivery_free_requires_fee_cover === 0) return business.freeShippingMin;
	return Math.max(business.freeShippingMin, listedFee(hint));
};

/** Para la tarjeta de un negocio: "Envío $20" (con "gratis desde $200" debajo), "Envío gratis" o sin envío a la zona. */
export const shippingBadge = (
	business: Pick<Business, "ownDeliveryPricing" | "freeShippingMin">,
	hint: DeliveryFeeHint | undefined,
	settings: Record<string, number> | null,
) => {
	if (hint?.unavailable) return { label: "Sin envío a tu zona", free: false, unavailable: true };
	const freeMin = effectiveFreeShippingMin(business, hint, settings);
	if (freeMin === 0) return { label: "Envío gratis", free: true };
	return { label: feeText(hint), hint: freeMin ? `gratis desde $${freeMin}` : undefined, free: false };
};

/** "Envío $20", "Envío gratis", "Envío $20 · gratis desde $200" o "Sin envío a tu zona". */
export const shippingSummary = (
	business: Pick<Business, "ownDeliveryPricing" | "freeShippingMin">,
	hint: DeliveryFeeHint | undefined,
	settings: Record<string, number> | null,
) => {
	if (hint?.unavailable) return "Sin envío a tu zona";
	const freeMin = effectiveFreeShippingMin(business, hint, settings);
	if (freeMin === 0) return "Envío gratis";
	const fee = feeText(hint);
	return freeMin ? `${fee} · gratis desde $${freeMin}` : fee;
};

/**
 * La cuota de Coco en una frase, con los valores vigentes de platform_settings (usePlatformSettings("fee_")).
 * Los montos nunca se escriben fijos en las apps: cambian desde el admin.
 */
export const feeRule = (fees: Record<string, number>, who: "business" | "driver") => {
	if (who === "driver") {
		return `Mandados y fletes: ${fees.fee_free_errands ?? 0} gratis al mes; después, ${fees.fee_errand_percent ?? 0} % de la tarifa.`;
	}
	const max = fees.fee_order_max ?? 0;
	const rate =
		(fees.fee_order_fixed ?? 0) > 0
			? `$${fees.fee_order_fixed.toFixed(2)} por cada uno`
			: `${fees.fee_order_percent ?? 0} % del subtotal${max > 0 ? `, máximo $${max.toFixed(2)}` : ""}`;
	return `Pedidos y citas: ${fees.fee_free_orders ?? 0} gratis al mes; después, ${rate}.`;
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
