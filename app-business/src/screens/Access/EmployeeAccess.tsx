// Entrada de un empleado sin cuenta: escribe o escanea el código que le muestra el dueño.
import { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import * as Device from "expo-device";
import { InputField } from "@coco/shared/components/InputField";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { codeFromStaffLink } from "@/screens/Kitchen/kitchen";
import { CodeScanner } from "./CodeScanner";

const deviceName = () =>
	Platform.OS === "web" ? "Navegador" : (Device.modelName ?? (Platform.OS === "ios" ? "iPhone" : "Android"));

interface Props {
	/** Código que venía en el enlace (se canjea sin tocar nada). */
	initialCode?: string | null;
	/** Ya hay sesión de empleado. */
	onDone?: () => void;
}

export const EmployeeAccess = ({ initialCode, onDone }: Props) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const [code, setCode] = useState(initialCode ?? "");
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const used = useRef(false);

	const enter = async (value: string) => {
		const clean = value.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
		if (clean.length !== 6) return setError("El código tiene 6 letras o números");
		setError(null);
		setLoading(true);
		try {
			const { data, error: failed } = await supabase.functions.invoke("staff-link", { body: { code: clean, device: deviceName() } });
			// La función explica qué pasó en el cuerpo; sin cuerpo fue la red.
			if (failed) throw new Error((await failed.context?.json?.().catch(() => null))?.error ?? "Sin conexión. Inténtalo de nuevo.");
			// Antes de la sesión: la carga de la cuenta ya se hace como empleado.
			useAppStore.getState().setAccessMode("staff");
			const { error: sessionError } = await supabase.auth.setSession(data);
			if (sessionError) throw sessionError;
			onDone?.();
		} catch (e) {
			setError(e instanceof Error ? e.message : "No se pudo entrar. Inténtalo de nuevo.");
			setLoading(false);
		}
	};

	useEffect(() => {
		if (initialCode && !used.current) {
			used.current = true;
			void enter(initialCode);
		}
		// Solo el código con el que se abrió el enlace.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	return (
		<View style={styles.wrap}>
			<Text style={[styles.text, { color: colors.textSecondaryLight }]}>
				Pide a tu jefe el código: está en Coco Negocios, en Perfil › Trabajadores › Agregar.
			</Text>
			<InputField
				label="Código de colaborador"
				showLabel
				placeholder="R4T 9KM"
				value={code}
				maxLength={7}
				autoCapitalize="characters"
				autoCorrect={false}
				error={error}
				editable={!loading}
				onChangeText={(value) => {
					setCode(value.toUpperCase());
					setError(null);
				}}
				onSubmitEditing={() => enter(code)}
				flush
			/>
			<CodeScanner
				hint="Apunta al QR que muestra tu jefe"
				parse={codeFromStaffLink}
				onCode={(value) => {
					setCode(value);
					void enter(value);
				}}
			/>
			<PrimaryButton title="Entrar" onPress={() => enter(code)} loading={loading} />
		</View>
	);
};

const styles = StyleSheet.create({
	wrap: { gap: Spacing.sm },
	text: { fontSize: FontSize.sm, textAlign: "center" },
});
