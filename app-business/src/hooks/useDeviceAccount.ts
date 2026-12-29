import { useEffect, useState } from "react";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

/** true en la cuenta sin correo de un empleado que entró con un código: salir cierra su sesión, no lo quita del equipo. */
export const useDeviceAccount = () => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((s) => s.user?.id);
	const [device, setDevice] = useState(false);
	useEffect(() => {
		supabase.auth.getSession().then(({ data }) => setDevice(!!data.session?.user.user_metadata?.device));
	}, [supabase, userId]);
	return device;
};
