import { useEffect } from "react";
import type {
	AuthChangeEvent,
	Session,
	SupabaseClient,
} from "@supabase/supabase-js";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useBusiness } from "@coco/shared/hooks/supabase/useBusiness";
import { User } from "@coco/shared/core/entities/User";
import { RolesApp } from "@coco/shared/constants";

/**
 * Escucha supabase.auth, carga la fila `users`, hace setUser y carga el negocio activo.
 * Compartido por las tres apps. loadBusiness=false en apps sin negocio (driver).
 */
export function useSessionBootstrap(
	supabase: SupabaseClient | null | undefined,
	{ loadBusiness = true }: { loadBusiness?: boolean } = {},
) {
	const { setUser, setLoadingAuth } = useAppStore();
	const { loadActiveBusiness } = useBusiness();

	useEffect(() => {
		if (!supabase) return;

		let isMounted = true;
		let isProcessingAuth = false;

		const mapAndSetUser = async (supabaseUser: any) => {
			try {
				const { data: dbUser, error } = await supabase
					.from("users")
					.select("*")
					.eq("id", supabaseUser.id)
					.maybeSingle();

				if (error)
					console.error("Error al traer usuario de la BD:", error);

				if (dbUser) {
					const domainUser: User = {
						id: dbUser.id,
						email: dbUser.email || supabaseUser.email || "",
						name: dbUser.name || "Usuario",
						status: dbUser.status || "active",
						createdAt: new Date(
							dbUser.created_at || dbUser.createdAt,
						),
						updatedAt: dbUser.updated_at
							? new Date(dbUser.updated_at)
							: new Date(dbUser.updatedAt || dbUser.created_at),
						phone: dbUser.phone || supabaseUser.phone || "",
						role: (dbUser.role as RolesApp) || "none",
					};
					setUser(domainUser);
					if (loadBusiness) {
						await loadActiveBusiness(
							dbUser.last_active_business_id,
							supabaseUser.id,
						);
					}
				} else {
					const fallbackUser: User = {
						id: supabaseUser.id,
						email: supabaseUser.email || "",
						name:
							supabaseUser.user_metadata?.full_name ||
							supabaseUser.email?.split("@")[0] ||
							"Usuario",
						status: "active",
						createdAt: new Date(supabaseUser.created_at),
						updatedAt: supabaseUser.updated_at
							? new Date(supabaseUser.updated_at)
							: new Date(supabaseUser.created_at),
						phone: supabaseUser.phone || "",
						role: (supabaseUser.role as RolesApp) || "none",
					};
					setUser(fallbackUser);
					if (loadBusiness) {
						await loadActiveBusiness(null, supabaseUser.id);
					}
				}
			} catch (e) {
				console.error("Error en mapAndSetUser:", e);
			}
		};

		const { data: authListener } = supabase.auth.onAuthStateChange(
			(_event: AuthChangeEvent, session: Session | null) => {
				if (!isMounted || isProcessingAuth) return;

				if (session?.user) {
					isProcessingAuth = true;
					setLoadingAuth(true);
					// No hacer await de llamadas a supabase dentro de este callback:
					// supabase-js lo ejecuta con su lock interno tomado y las consultas
					// esperarian ese mismo lock (deadlock). Se difiere con setTimeout.
					setTimeout(async () => {
						await mapAndSetUser(session.user);
						if (isMounted) setLoadingAuth(false);
						isProcessingAuth = false;
					}, 0);
				} else {
					setUser(null);
					setLoadingAuth(false);
				}
			},
		);

		return () => {
			isMounted = false;
			authListener.subscription.unsubscribe();
		};
	}, []);
}
