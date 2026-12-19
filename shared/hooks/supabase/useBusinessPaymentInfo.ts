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

/**
 * Cuenta bancaria de un negocio o de un repartidor. El dueño la edita; la del negocio
 * además la consulta el cliente para transferir el apartado.
 */
export const useBusinessPaymentInfo = (businessId: string | undefined, owner: "business" | "driver" = "business") => {
	const supabase = useSupabaseContext();
	const [info, setInfo] = useState<BusinessPaymentInfo | null>(null);
	const [loaded, setLoaded] = useState(false);

	const load = useCallback(async () => {
		if (!businessId) return;
		const columns = "bank_name, account_holder, clabe, notes";
		const { data, error } = await (owner === "driver"
			? supabase.from("driver_payment_info").select(columns).eq("driver_id", businessId)
			: supabase.from("business_payment_info").select(columns).eq("business_id", businessId)
		).maybeSingle();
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
	}, [supabase, businessId, owner]);

	useEffect(() => {
		load().catch((err) => console.error("Error cargando datos bancarios:", err));
	}, [load]);

	const save = async (values: Omit<BusinessPaymentInfo, "businessId">) => {
		if (!businessId) return;
		const row = {
			bank_name: values.bankName.trim() || null,
			account_holder: values.accountHolder.trim() || null,
			clabe: values.clabe.trim() || null,
			notes: values.notes.trim() || null,
			updated_at: new Date().toISOString(),
		};
		const { error } = await (owner === "driver"
			? supabase.from("driver_payment_info").upsert({ driver_id: businessId, ...row })
			: supabase.from("business_payment_info").upsert({ business_id: businessId, ...row }));
		if (error) throw error;
		await load();
	};

	return { info, loaded, save, reload: load };
};
