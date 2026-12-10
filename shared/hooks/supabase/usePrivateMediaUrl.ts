import { useEffect, useState } from "react";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { StorageRepository } from "@coco/shared/infrastructure/supabase/StorageRepository";

/**
 * URL mostrable de un comprobante/evidencia del bucket privado (firmada, vida corta).
 * Acepta también las URLs públicas antiguas. undefined mientras firma o si no hay permiso.
 */
export const usePrivateMediaUrl = (ref?: string | null): string | undefined => {
	const supabase = useSupabaseContext();
	const [url, setUrl] = useState<string>();

	useEffect(() => {
		setUrl(undefined);
		if (!ref) return;
		let alive = true;
		new StorageRepository(supabase)
			.resolvePrivateUrl(ref)
			.then((u) => alive && setUrl(u ?? undefined))
			.catch(() => {});
		return () => {
			alive = false;
		};
	}, [supabase, ref]);

	return url;
};
