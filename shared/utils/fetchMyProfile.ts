import type { SupabaseClient } from "@supabase/supabase-js";

/** La fila propia completa. De los demás, `users` solo dará nombre, teléfono y foto. */
export const fetchMyProfile = async (supabase: SupabaseClient, userId: string) => {
	const mine = await supabase.rpc("my_profile").maybeSingle();
	// shortcut: respaldo mientras producción no tenga my_profile (migración 20100); quitarlo al aplicarla.
	if (mine.error?.code !== "PGRST202") return mine;
	return supabase.from("users").select("*").eq("id", userId).maybeSingle();
};
