import type { SupabaseClient } from "@supabase/supabase-js";

/** Hay una sesión guardada en el teléfono. Solo lee el almacenamiento: no usa la red. */
export const hasStoredSession = async (supabase: SupabaseClient) => {
	const auth = supabase.auth as any;
	try {
		return !!(await auth.storage?.getItem(auth.storageKey));
	} catch {
		return false;
	}
};
