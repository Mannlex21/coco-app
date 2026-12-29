import { useState } from "react";
import { reloadPlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useUser } from "@coco/shared/hooks/supabase/useUser";

/** Jalar para actualizar en Perfil: la cuenta, los ajustes de la plataforma y, en `more`, lo propio de cada app. */
export const useProfileRefresh = (more?: () => Promise<unknown>) => {
	const { refreshUser } = useUser();
	const [refreshing, setRefreshing] = useState(false);
	const onRefresh = async () => {
		setRefreshing(true);
		try {
			reloadPlatformSettings();
			await Promise.all([refreshUser(), more?.()]);
		} catch (error) {
			console.warn("No se pudo actualizar el perfil:", error);
		} finally {
			setRefreshing(false);
		}
	};
	return { refreshing, onRefresh };
};
