import { useCallback, useEffect, useState } from "react";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import type { BusinessPaymentInfo } from "@coco/shared/core/entities";

const EMPTY = (businessId: string): BusinessPaymentInfo => ({
	businessId,
	bankName: "",
	accountHolder: "",
	clabe: "",
	notes: "",
});

/** Datos bancarios del negocio para el apartado: el dueño los edita y el cliente los consulta. */
export const useBusinessPaymentInfo = (businessId: string | undefined) => {
	const supabase = useSupabaseContext();
	const [info, setInfo] = useState<BusinessPaymentInfo | null>(null);
	const [loaded, setLoaded] = useState(false);

	const load = useCallback(async () => {
		if (!businessId) return;
		const { data, error } = await supabase
			.from("business_payment_info")
			.select("bank_name, account_holder, clabe, notes")
			.eq("business_id", businessId)
			.maybeSingle();
		if (error) throw error;
		setInfo(
			data
				? {
						businessId,
						bankName: data.bank_name ?? "",
						accountHolder: data.account_holder ?? "",
						clabe: data.clabe ?? "",
						notes: data.notes ?? "",
					}
				: EMPTY(businessId),
		);
		setLoaded(true);
	}, [supabase, businessId]);

	useEffect(() => {
		load().catch((err) => console.error("Error cargando datos bancarios:", err));
	}, [load]);

	const save = async (values: Omit<BusinessPaymentInfo, "businessId">) => {
		if (!businessId) return;
		const { error } = await supabase.from("business_payment_info").upsert({
			business_id: businessId,
			bank_name: values.bankName.trim() || null,
			account_holder: values.accountHolder.trim() || null,
			clabe: values.clabe.trim() || null,
			notes: values.notes.trim() || null,
			updated_at: new Date().toISOString(),
		});
		if (error) throw error;
		await load();
	};

	return { info, loaded, save, reload: load };
};
