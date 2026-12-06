import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Color de acento de la app según el rol de la sesión (negocio, repartidor o cliente). */
export const useRoleColor = () => {
	const { colors } = useTheme();
	const role = useAppStore((state) => state.user?.role);
	if (role === "driver") return colors.driverBg;
	if (role === "client") return colors.clientBg;
	return colors.businessBg;
};
