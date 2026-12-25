import { adoptRemoteAvatar } from "@coco/shared/utils/adoptRemoteAvatar";
import { isDeletedAccount } from "@coco/shared/utils/deletedAccount";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import type {
	AuthChangeEvent,
	Session,
	SupabaseClient,
} from "@supabase/supabase-js";
// Sin red y con el token vencido, supabase-js no logra renovarlo y avisa "sin sesión" aunque la sesión sigue
// guardada: si la hay (hasStoredSession), no es un cierre de sesión real.
import { takeAppleName } from "@coco/shared/native/appleSignIn";
import { hasStoredSession } from "@coco/shared/utils/storedSession";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useBusiness } from "@coco/shared/hooks/supabase/useBusiness";
import { User } from "@coco/shared/core/entities/User";
import { RolesApp } from "@coco/shared/constants";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { useBusinessStore } from "@coco/shared/hooks/useBusinessStore";
import { useProductStore } from "@coco/shared/hooks/useProductStore";
import { useSectionStore } from "@coco/shared/hooks/useSectionStore";
import { useModifierStore } from "@coco/shared/hooks/useModifierStore";
import { useCrossSellStore } from "@coco/shared/hooks/useCrossSellStore";
import { useAddressStore } from "@coco/shared/hooks/useAddresses";
import { fetchMyProfile } from "@coco/shared/utils/fetchMyProfile";

const ROLE_LABELS: Record<RolesApp, string> = {
	business: "negocios",
	client: "clientes",
	driver: "repartidores",
	admin: "administración",
	none: "otro tipo de cuenta",
};

/**
 * Escucha supabase.auth, carga la fila `users`, hace setUser y carga el negocio activo.
 * Compartido por las tres apps. `role` es el rol que acepta la app: una cuenta con
 * otro rol se cierra y deja el motivo en authError. loadBusiness=false en apps sin negocio.
 */
export function useSessionBootstrap(
	supabase: SupabaseClient | null | undefined,
	{ role, loadBusiness = true }: { role: RolesApp; loadBusiness?: boolean },
) {
	const { setUser, setLoadingAuth, setAuthError, setAppRole, setSessionLoadFailed } = useAppStore();
	const retryRef = useRef<() => Promise<void>>(async () => {});
	const { loadActiveBusiness } = useBusiness();

	useEffect(() => {
		if (role !== "none") setAppRole(role);
	}, [role, setAppRole]);

	useEffect(() => {
		if (!supabase) return;

		let isMounted = true;
		let isProcessingAuth = false;

		const rejectWrongRole = async (message?: string) => {
			setAuthError(
				message ??
					`Esta cuenta no pertenece a la app de ${ROLE_LABELS[role]}. Usa la app que le corresponde o crea otra cuenta.`,
			);
			// Entrar a la app equivocada no debe cerrar la cuenta en sus otros equipos.
			await supabase.auth.signOut({ scope: "local" });
			setUser(null);
		};

		// `sessionLoadFailed` se apaga solo cuando hay un resultado (cuenta cargada o rechazada): apagarlo al
		// empezar desmontaba la pantalla de reintento en cada intento automático (parpadeo hacia el acceso).
		const mapAndSetUser = async (supabaseUser: any) => {
			try {
				const { data: dbUser, error } = await fetchMyProfile(supabase, supabaseUser.id);

				if (error) {
					console.error("Error al traer usuario de la BD:", error);
					// Un fallo de consulta no dice nada del rol: se conserva la sesión.
					if (!useAppStore.getState().user) setSessionLoadFailed(true);
					return;
				}

				// Sesión que sigue guardada en otro teléfono de una cuenta ya eliminada.
				if (dbUser && isDeletedAccount(dbUser)) {
					setSessionLoadFailed(false);
					await supabase.auth.signOut();
					setUser(null);
					return;
				}

				// Cuenta nueva de Apple: su nombre no viene en el token (ver appleSignIn.ts).
				const appleName = takeAppleName();
				if (dbUser && appleName && !dbUser.name) {
					const { error: nameError } = await supabase.from("users").update({ name: appleName }).eq("id", supabaseUser.id);
					if (nameError) console.error("No se pudo guardar el nombre de Apple:", nameError);
					dbUser.name = appleName;
				}

				// Una cuenta puede usar varias apps: cada app agrega su rol al entrar. Solo las cuentas de
				// administración quedan fuera (admin entra a app-admin y a ninguna otra).
				let hasRole = false;
				let roleSuspended = false;
				if (dbUser) {
					if (role === "admin" || dbUser.role === "admin") {
						hasRole = role === dbUser.role;
						// Cuenta de otra app que un administrador aprobó: tiene 'admin' en user_roles sin dejar de ser lo que era.
						if (!hasRole && role === "admin") {
							const { data: roles } = await supabase
								.from("user_roles")
								.select("role, status")
								.eq("user_id", supabaseUser.id)
								.eq("role", "admin");
							const mine = (roles ?? [])[0];
							hasRole = !!mine;
							roleSuspended = mine?.status === "suspended";
						}
					} else {
						const { data: roles } = await supabase
							.from("user_roles")
							.select("role, status")
							.eq("user_id", supabaseUser.id);
						const mine = (roles ?? []).find((r: { role: string }) => r.role === role);
						hasRole = !!mine;
						// Suspensión específica: solo bloquea esta app (la global está en users.status).
						roleSuspended = mine?.status === "suspended";
						if (!hasRole && role !== "none") {
							const { error: roleError } = await supabase.rpc("ensure_my_role", { p_role: role });
							if (roleError) console.error("No se pudo agregar el rol:", roleError);
							hasRole = !roleError;
						}
					}
				}

				setSessionLoadFailed(false);
				if (dbUser && !hasRole && role === "admin") {
					// Cuenta sin acceso de administración (nueva o de otra app): queda como solicitud hasta que un admin la apruebe.
					const { data: access } = await supabase.rpc("request_admin_access");
					await rejectWrongRole(
						access === "pending"
							? "Solicitud enviada. Un administrador debe aprobar tu acceso; intenta de nuevo cuando te lo confirme."
							: access === "rejected"
								? "Tu solicitud de acceso a administración fue rechazada."
								: undefined,
					);
				} else if (dbUser && !hasRole) {
					await rejectWrongRole();
				} else if (dbUser) {
					const domainUser: User = {
						id: dbUser.id,
						email: dbUser.email || supabaseUser.email || "",
						name: dbUser.name || "Usuario",
						status: roleSuspended ? "suspended" : dbUser.status || "active",
						createdAt: new Date(
							dbUser.created_at || dbUser.createdAt,
						),
						updatedAt: dbUser.updated_at
							? new Date(dbUser.updated_at)
							: new Date(dbUser.updatedAt || dbUser.created_at),
						phone: dbUser.phone || supabaseUser.phone || "",
						// En esta app la cuenta actúa con el rol de la app (users.role es solo el principal).
						role: role !== "none" ? role : (dbUser.role as RolesApp) || "none",
						notificationPrefs:
							(dbUser.notification_prefs as Record<
								string,
								boolean
							>) ?? {},
					};
					setUser(domainUser);
					void adoptRemoteAvatar(supabase, supabaseUser.id, dbUser.avatar_url, domainUser.role);
					if (loadBusiness) {
						await loadActiveBusiness(
							dbUser.last_active_business_id,
							supabaseUser.id,
						);
					}
				} else {
					// Sin fila en `users` no se puede verificar el rol de la cuenta.
					await rejectWrongRole();
				}
			} catch (e) {
				console.error("Error en mapAndSetUser:", e);
				if (!useAppStore.getState().user) setSessionLoadFailed(true);
			}
		};

		retryRef.current = async () => {
			const { data } = await supabase.auth.getSession();
			if (!isMounted) return;
			if (data.session?.user) {
				// Sin loader a pantalla completa: la pantalla de reintento ya muestra su propio indicador.
				await mapAndSetUser(data.session.user);
			} else if (!(await hasStoredSession(supabase))) {
				setSessionLoadFailed(false);
			}
		};

		const { data: authListener } = supabase.auth.onAuthStateChange(
			(event: AuthChangeEvent, session: Session | null) => {
				if (!isMounted || isProcessingAuth) return;

				// Confirmar la contraseña (signInWithPassword), renovar el token o cambiar la contraseña emiten
				// eventos de la MISMA cuenta ya cargada: no hay nada que recargar. Al eliminar la cuenta esa recarga
				// corría después del borrado, no encontraba la fila `users` y mostraba «no pertenece a la app» (L-68).
				if (
					session?.user &&
					event !== "INITIAL_SESSION" &&
					useAppStore.getState().user?.id === session.user.id
				)
					return;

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
					setSessionLoadFailed(false);
					setTimeout(async () => {
						if (isMounted && (await hasStoredSession(supabase))) setSessionLoadFailed(true);
					}, 0);
					// Al cerrar sesión no debe quedar nada de la cuenta anterior: la siguiente
					// cuenta veía sus pedidos, cifras y catálogo hasta que cargaban los suyos.
					useAppStore.getState().setActiveBusiness(null);
					useOrderStore.getState().clearOrders();
					useBusinessStore.getState().clearBusinesses();
					useProductStore.getState().clearProducts();
					useSectionStore.getState().clearSections();
					useModifierStore.getState().clearModifiers();
					useCrossSellStore.getState().clearCrossSellStore();
					// Sin esto la siguiente cuenta arrancaba con la libreta de la anterior y entraba a Inicio sin dirección.
					useAddressStore.getState().reset();
					setLoadingAuth(false);
				}
			},
		);

		return () => {
			isMounted = false;
			authListener.subscription.unsubscribe();
		};
	}, []);

	/** Vuelve a cargar la cuenta de la sesión guardada (pantalla "No pudimos cargar tu cuenta"). */
	const retrySession = () => retryRef.current();

	// En React Native supabase-js no renueva el token mientras la app está en segundo
	// plano ni al volver; sin esto el JWT vence ("PGRST303 JWT expired") y las consultas fallan.
	useEffect(() => {
		if (!supabase) return;
		if (AppState.currentState === "active")
			supabase.auth.startAutoRefresh();
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") supabase.auth.startAutoRefresh();
			else supabase.auth.stopAutoRefresh();
		});
		return () => sub.remove();
	}, [supabase]);

	return { retrySession };
}
