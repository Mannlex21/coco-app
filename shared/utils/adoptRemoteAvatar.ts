import type { SupabaseClient } from "@supabase/supabase-js";
import { StorageRepository, type EntityType } from "@coco/shared/infrastructure/supabase/StorageRepository";

// Evita copiar dos veces la misma foto si la sesión se carga más de una vez a la vez.
const inFlight = new Set<string>();

/**
 * Una cuenta creada con Google llega con la foto de Google (una URL de ellos). La primera vez se copia a nuestro almacenamiento y
 * se guarda esa URL: así no dependemos de Google, y si el usuario cambia su foto, la nueva la reemplaza. Si algo falla no pasa
 * nada: se vuelve a intentar al siguiente inicio de sesión.
 */
export const adoptRemoteAvatar = async (supabase: SupabaseClient, userId: string, avatarUrl: string | null | undefined, role: string) => {
	if (!avatarUrl || inFlight.has(userId)) return;
	inFlight.add(userId);
	try {
		const entity: EntityType = role === "driver" ? "drivers" : role === "business" ? "merchants" : "customers";
		const url = await new StorageRepository(supabase).adoptRemoteImage(avatarUrl, entity, userId, ["avatar"], "profileAvatar");
		if (!url) return;
		await supabase.from("users").update({ avatar_url: url, updated_at: new Date().toISOString() }).eq("id", userId);
	} catch (e) {
		console.warn("No se pudo copiar la foto de la cuenta:", e);
	} finally {
		inFlight.delete(userId);
	}
};
