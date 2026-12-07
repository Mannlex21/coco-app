import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Color de acento de la app según el rol de la sesión (negocio, repartidor o cliente). */
export const useRoleColor = () => {
	const { colors } = useTheme();
	const appRole = useAppStore((state) => state.appRole);
	const userRole = useAppStore((state) => state.user?.role);
	const role = appRole ?? userRole;
	if (role === "driver") return colors.driverBg;
	if (role === "client") return colors.clientBg;
	if (role === "admin") return colors.adminBg;
	return colors.businessBg;
};
