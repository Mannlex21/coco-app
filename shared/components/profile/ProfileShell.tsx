import { StyleSheet, View } from "react-native";
import { PAGE, PageColumn } from "@coco/shared/components/WideLayout";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Perfil y sus secciones: centrado en tablet y, en pantalla ancha, con el menú a la izquierda. */
export const ProfileShell = ({ menu, children }: { menu: React.ReactNode; children: React.ReactNode }) => {
	const tablet = useIsTablet();
	const wide = useIsWide();
	const { colors } = useTheme();
	if (!tablet) return <>{children}</>;
	return (
		<PageColumn max={wide ? PAGE.split : PAGE.narrow}>
			<View style={[styles.flex, wide && styles.row]}>
				{wide && <View style={[styles.menu, { borderColor: colors.borderLight }]}>{menu}</View>}
				<View style={styles.flex}>{children}</View>
			</View>
		</PageColumn>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	row: { flexDirection: "row" },
	menu: { width: 380, borderRightWidth: StyleSheet.hairlineWidth },
});
