import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { wordmarkSlot } from "@coco/shared/components/CocoWordmark";
import { hasStoredSession } from "@coco/shared/utils/storedSession";

/** A dónde sale el splash de arranque; `null` mientras aún no se sabe. */
export type SplashTarget = "login" | "loader" | null;

/**
 * Estado del splash. Al arrancar: con sesión guardada sale hacia el loader; sin ella, hacia el acceso (en cuanto
 * supabase confirma que no hay sesión, para que la pantalla ya pueda estar dibujada debajo). Al iniciar sesión desde
 * el acceso vuelve a aparecer para hacer el recorrido inverso.
 */
export const useBootSplash = (supabase: SupabaseClient, isLoadingAuth: boolean) => {
	const [stored, setStored] = useState<boolean | null>(null);
	const [phase, setPhase] = useState<"boot" | "idle" | "fromLogin">("boot");
	const [wasLoading, setWasLoading] = useState(isLoadingAuth);

	useEffect(() => {
		hasStoredSession(supabase).then(setStored);
	}, [supabase]);

	// Se decide durante el render: hay que retener el acceso antes de que se desmonte para poder medir su logo.
	if (isLoadingAuth !== wasLoading) {
		setWasLoading(isLoadingAuth);
		if (isLoadingAuth && phase === "idle" && wordmarkSlot.mark) setPhase("fromLogin");
	}

	const fromLogin = phase === "fromLogin";
	const target: SplashTarget = fromLogin
		? "loader"
		: stored === null
			? null
			: stored
				? "loader"
				: isLoadingAuth
					? null
					: "login";
	const finish = useCallback(() => setPhase("idle"), []);
	return { active: phase !== "idle", fromLogin, target, finish };
};
