import { useEffect, useState } from "react";
import type { User as AuthUser } from "@supabase/supabase-js";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

/**
 * Una cuenta tiene contraseña de Coco solo si tiene la identidad `email` (alta con correo).
 * Una cuenta que solo entró con Google no la tiene; una que entró por correo Y por Google sí.
 */
export const accountHasPassword = (authUser: AuthUser | null | undefined): boolean => {
	if (!authUser) return false;
	if (authUser.identities?.length) return authUser.identities.some((i) => i.provider === "email");
	const providers = (authUser.app_metadata?.providers as string[] | undefined) ?? [authUser.app_metadata?.provider];
	return providers.includes("email");
};

/** `null` mientras se lee la sesión guardada (sin red: no consulta al servidor). */
export const useHasPassword = (): boolean | null => {
	const supabase = useSupabaseContext();
	const [hasPassword, setHasPassword] = useState<boolean | null>(null);
	useEffect(() => {
		let alive = true;
		supabase.auth.getSession().then(({ data }) => {
			if (alive) setHasPassword(accountHasPassword(data.session?.user));
		});
		return () => {
			alive = false;
		};
	}, [supabase]);
	return hasPassword;
};
