import { StyleSheet, Text, View, TouchableOpacity } from "react-native";
import { CocoLogo } from "@coco/shared/components";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Shadow,
	Spacing,
	Colors,
} from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";

export const HomeScreen = () => {
	const { user } = useAppStore();
	const { showDialog } = useDialog();
	const supabase = useSupabaseContext();

	const handleLogout = async () => {
		const { error } = await supabase.auth.signOut();
		if (error) {
			showDialog({
				title: "Error",
				message: "No se pudo cerrar la sesión.",
				intent: "error",
			});
		}
	};

	return (
		<View style={styles.container}>
			<CocoLogo size={220} variant="driver" />
			<Text style={styles.title}>Coco Driver</Text>

			<View style={styles.card}>
				<Text style={styles.greeting}>¡Hola, {user?.name}!</Text>
				<Text style={styles.email}>{user?.email}</Text>
				<View style={styles.separator} />
				<Text style={styles.status}>Estado: Fuera de Línea</Text>
			</View>

			<TouchableOpacity style={styles.logout} onPress={handleLogout}>
				<Text style={styles.logoutText}>Cerrar sesión</Text>
			</TouchableOpacity>
		</View>
	);
};

const styles = StyleSheet.create({
	container: {
		flex: 1,
		backgroundColor: Colors.light.driverBg,
		justifyContent: "center",
		alignItems: "center",
		padding: Spacing.lg,
	},
	title: {
		fontSize: FontSize.xxl,
		fontWeight: FontWeight.bold,
		color: "#FFF",
		marginBottom: Spacing.xl,
	},
	card: {
		backgroundColor: "#FFF",
		width: "100%",
		borderRadius: BorderRadius.xl,
		padding: Spacing.lg,
		alignItems: "center",
		...Shadow.md,
	},
	greeting: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
		color: Colors.light.driverBg,
	},
	email: { fontSize: FontSize.sm, color: "#666", marginTop: 4 },
	separator: {
		width: 40,
		height: 4,
		backgroundColor: "#FF8C42",
		borderRadius: 2,
		marginVertical: Spacing.md,
	},
	status: {
		fontSize: FontSize.md,
		color: Colors.light.driverBg,
		fontWeight: FontWeight.bold,
	},
	logout: { marginTop: Spacing.xl },
	logoutText: {
		color: "#FFF",
		fontSize: FontSize.md,
		fontWeight: FontWeight.semibold,
		textDecorationLine: "underline",
	},
});
