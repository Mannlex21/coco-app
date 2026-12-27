import { Switch, type SwitchProps } from "react-native";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** El interruptor de todas las apps: encendido, del color de la app. */
export const AppSwitch = (props: SwitchProps) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	return (
		<Switch
			trackColor={{ false: colors.borderStrong, true: accent }}
			thumbColor={colors.textOnPrimary}
			// En web `thumbColor` solo pinta el círculo apagado; sin esto, encendido sale del verde por defecto.
			{...({ activeThumbColor: colors.textOnPrimary } as SwitchProps)}
			ios_backgroundColor={colors.borderStrong}
			{...props}
		/>
	);
};
