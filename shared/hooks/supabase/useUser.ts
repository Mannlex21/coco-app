import * as Application from "expo-application";
import { HAS_APPLE_SIGN_IN, nativeAppleAuthorizationCode } from "@coco/shared/native/appleSignIn";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { mapUser } from "@coco/shared/core/mappers";
import { isDeletedAccount } from "@coco/shared/utils/deletedAccount";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { Business, NotificationPrefs, User } from "@coco/shared/core/entities";
import { unregisterPushToken } from "@coco/shared/hooks/usePushNotifications";
import {
	EntityType,
	StorageRepository,
} from "@coco/shared/infrastructure/supabase/StorageRepository";
import { fetchMyProfile } from "@coco/shared/utils/fetchMyProfile";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
export interface DeletionSummary {
	businessesDeleted: number;
	businessesKept: number;
	ordersInProgress: number;
	ordersKept: number;
	debt: number;
	/** Efectivo de pedidos sin confirmar por el negocio y apartados por devolver. Faltan si la base es anterior. */
	cashToHand?: number;
	refundsPending?: number;
}

export const useUser = () => {
	const supabase = useSupabaseContext();
	const { user, setUser, setActiveBusiness } = useAppStore();
	const [loadingUser, setLoadingUser] = useState(true);
	// Canal propio por instancia: dos con el mismo nombre se pisan en el servidor.
	const channelSuffix = useRef(Math.random().toString(36).slice(2, 10));
	const storageRepository = useMemo(
		() => new StorageRepository(supabase),
		[supabase],
	);
	// 1. Memorizamos la función fetchUserData con useCallback.
	// Solo cambiará si cambian 'userId' o 'setUser'.
	const fetchUserData = useCallback(async () => {
		if (!user?.id || !setUser) return;

		try {
			const { data, error } = await fetchMyProfile(supabase);

			if (error) throw error;

			// `users.status` es la suspensión de toda la cuenta; la de esta app está en `user_roles` (igual que en
			// useSessionBootstrap). Sin leerla, recargar la fila volvía a mostrar activo un rol suspendido.
			let roleSuspended = false;
			const role = useAppStore.getState().appRole;
			if (data && role && data.role !== "admin") {
				const { data: mine, error: roleError } = await supabase
					.from("user_roles")
					.select("status")
					.eq("user_id", data.id)
					.eq("role", role)
					.maybeSingle();
				if (roleError) throw roleError;
				roleSuspended = mine?.status === "suspended";
			}

			// mapUser trae users.role (rol principal de la cuenta); en cada app el rol vigente es el
			// de la app, que useSessionBootstrap ya dejó en el store. Sin esto se pisaba.
			const { appRole, user: current } = useAppStore.getState();
			// El propio borrado de la cuenta dispara esta recarga, antes o después de cerrar la sesión: ni se revive
			// la cuenta ni se le pone la fila borrada.
			if (data && current?.id === data.id && !isDeletedAccount(data)) {
				const updatedUserData: User = mapUser(data);
				setUser({
					...updatedUserData,
					role: appRole ?? updatedUserData.role,
					status: roleSuspended ? "suspended" : updatedUserData.status,
				});
			}
		} catch (error) {
			console.error("Error al cargar datos del usuario:", error);
		} finally {
			setLoadingUser(false);
		}
	}, [user?.id, setUser, supabase]); // Agregamos supabase aquí de forma segura

	// 2. useEffect enfocado estrictamente en la orquestación y el tiempo real
	useEffect(() => {
		if (!user?.id) {
			setLoadingUser(false);
			return;
		}

		setLoadingUser(true);
		fetchUserData(); // Ejecución inicial

		// Suscripción en tiempo real con Supabase
		const userChannel = supabase
			.channel(`public:users:id=eq.${user.id}:${channelSuffix.current}`)
			.on(
				"postgres_changes",
				{
					event: "UPDATE",
					schema: "public",
					table: "users",
					filter: `id=eq.${user.id}`,
				},
				() => {
					fetchUserData();
				},
			)
			.subscribe();

		// Limpieza de la suscripción al desmontar
		return () => {
			supabase.removeChannel(userChannel);
		};

		// ⚠️ Dejamos ÚNICAMENTE 'userId' y 'fetchUserData' como dependencias.
		// Esto garantiza que el canal de realtime no se destruya ni cree loops.
	}, [user?.id, fetchUserData, supabase]);

	// `imageError`: aviso en español si la foto no se pudo subir (no se guardó nada).
	const updateProfile = async (
		data: Partial<User>,
	): Promise<{ success: boolean; error?: string | null; imageError?: string }> => {
		if (!user?.id) return { success: false, error: "No user ID" };

		try {
			let finalAvatarUrl = data.avatarUrl || "";

			// 1. Solo se sube una avatarUrl local (de ImagePicker); la URL remota actual se guarda tal cual.
			if (data.avatarUrl && !/^https?:\/\//i.test(data.avatarUrl)) {
				let entityFolder: EntityType = "customers";
				if (user?.role === "driver") entityFolder = "drivers";
				if (user?.role === "business") entityFolder = "merchants";

				// 2. Usamos la instancia local del hook 🎯
				const imageResult = await storageRepository.uploadImage(
					data.avatarUrl,
					entityFolder,
					user.id,
					["avatar"],
					"profileAvatar",
				);

				// Sin imagen subida no se toca la fila: el aviso llega a la pantalla para reintentar.
				if (imageResult.error || !imageResult.url) {
					return { success: false, error: imageResult.error, imageError: imageResult.error ?? undefined };
				}

				finalAvatarUrl = imageResult.url;
			}

			// 3. Guardamos en la base de datos
			const { error } = await supabase
				.from("users")
				.update({
					name: data.name,
					phone: data.phone,
					email: data.email,
					status: data.status,
					fcm_token: data.fcmToken,
					avatar_url: finalAvatarUrl,
					updated_at: new Date().toISOString(),
				})
				.eq("id", user.id);

			if (error) throw error;

			if (user) {
				setUser({
					...user, // Datos viejos (id, email, etc.)
					...data, // Datos nuevos que mandó el form (name, phone)
					avatarUrl: finalAvatarUrl, // La nueva URL pública de la imagen
					updatedAt: new Date(),
				});
			}

			return { success: true };
		} catch (error: any) {
			console.error("Error al actualizar el perfil:", error);
			return { success: false, error: error.message || error };
		}
	};

	const updateLastActiveBusiness = async (business: Business) => {
		if (!user?.id || !business)
			return { success: false, error: "No user ID or active business" };

		try {
			const { error } = await supabase
				.from("users")
				.update({
					last_active_business_id: business.id, // Guardamos la snake_case para DB
					updated_at: new Date().toISOString(),
				})
				.eq("id", user.id);

			if (error) throw error;

			// ⚡ IMPORTANTE: Actualizamos el estado global para que no se desfase
			if (user) {
				setUser({
					...user,
					lastActiveBusinessId: business.id, // Guardamos camelCase para el estado
					updatedAt: new Date(),
				});
			}

			return { success: true };
		} catch (error) {
			console.error(
				"Error al actualizar el último negocio activo:",
				error,
			);
			return { success: false, error };
		}
	};

	const updateNotificationPrefs = async (prefs: NotificationPrefs) => {
		if (!user?.id) return;
		const previous = user.notificationPrefs;
		setUser({ ...user, notificationPrefs: prefs });
		const { error } = await supabase
			.from("users")
			.update({ notification_prefs: prefs })
			.eq("id", user.id);
		if (error) {
			setUser({ ...user, notificationPrefs: previous });
			throw error;
		}
	};

	// Confirma la identidad volviendo a iniciar sesión con la contraseña.
	const confirmPassword = async (password: string) => {
		if (!user?.email) throw new Error("Tu cuenta no tiene correo.");
		const { error } = await supabase.auth.signInWithPassword({
			email: user.email,
			password,
		});
		if (error) throw new Error("La contraseña es incorrecta.");
	};

	// Qué pasaría al eliminar la cuenta (negocios, pedidos, bloqueos).
	const getDeletionSummary = async (): Promise<DeletionSummary> => {
		const { data, error } = await supabase.rpc("account_deletion_summary");
		if (error) throw error;
		return data as unknown as DeletionSummary;
	};

	// Elimina la cuenta en el servidor y cierra la sesión local. `password` = null para cuentas sin
	// contraseña de Coco (solo Google): la pantalla ya pidió escribir ELIMINAR (ver useHasPassword).
	const deleteAccount = async (password: string | null) => {
		if (password !== null) await confirmPassword(password);
		const { data: auth } = await supabase.auth.getUser();
		// App Store exige revocar el acceso de Apple. Solo en iOS se puede pedir el código.
		if (HAS_APPLE_SIGN_IN && auth.user?.identities?.some((i) => i.provider === "apple")) {
			const code = await nativeAppleAuthorizationCode();
			if (!code) throw new Error("Confirma con Apple para eliminar tu cuenta.");
			// Si Apple o el servidor fallan, la cuenta se elimina igual: queda en el registro de la función.
			const { error: appleError } = await supabase.functions.invoke("apple-revoke", {
				body: { code, clientId: Application.applicationId },
			});
			if (appleError) console.error("No se pudo revocar el acceso de Apple:", appleError);
		}
		// Las tarjetas guardadas viven en Mercado Pago: se borran antes de que la cuenta deje de existir.
		if (auth.user?.app_metadata?.mp_customer_id) {
			const { error: cardsError } = await supabase.functions.invoke("mp-cards", { body: { action: "forget" } });
			if (cardsError) throw new Error("No se pudieron borrar tus tarjetas. Inténtalo más tarde.");
		}
		const { error } = await supabase.rpc("delete_my_account");
		if (error) throw error;
		// La foto de perfil es pública. Se borra ya eliminada la cuenta (si algo la bloquea, se conserva); el token aún sirve.
		const userId = auth.user?.id;
		if (userId) {
			await Promise.all(
				(["customers", "drivers", "merchants"] as const).map((folder) => storageRepository.deleteFolder(folder, userId, ["avatar"])),
			);
		}
		await unregisterPushToken(supabase);
		await supabase.auth.signOut();
		useAppStore.getState().clearCart();
		setActiveBusiness(null);
		setUser(null);
	};

	// Pide la contraseña actual: se comprueba iniciando sesión de nuevo con ella.
	const changePassword = async (
		currentPassword: string,
		newPassword: string,
	) => {
		await confirmPassword(currentPassword).catch(() => {
			throw new Error("La contraseña actual es incorrecta.");
		});
		const { error } = await supabase.auth.updateUser({
			password: newPassword,
		});
		if (error) throw error;
		// El token de renovación no depende de la contraseña: sin esto las sesiones de otros teléfonos
		// seguían abiertas. Esta sesión se conserva. Si falla, la contraseña ya cambió: no es un error del cambio.
		const { error: othersError } = await supabase.auth.signOut({ scope: "others" });
		if (othersError) console.warn("No se pudieron cerrar las otras sesiones:", othersError);
	};

	return {
		userData: user,
		loadingUser,
		refreshUser: fetchUserData,
		updateProfile,
		updateLastActiveBusiness,
		updateNotificationPrefs,
		deleteAccount,
		getDeletionSummary,
		changePassword,
	};
};
