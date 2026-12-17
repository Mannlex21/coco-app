import React, { useState, type Ref } from "react";
import type { InputHandle } from "@coco/shared/hooks/useFormKeys";
import { Pressable, StyleSheet, TextInputProps, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { TextInput } from "@coco/shared/components/Typography";
import { useTheme } from "../hooks/useTheme";

/** Campo de contraseña con botón para mostrarla u ocultarla. `style` se aplica al campo (alto 48). */
export const PasswordInput = ({ style, ...props }: Omit<TextInputProps, "secureTextEntry"> & { ref?: Ref<InputHandle> }) => {
	const { colors } = useTheme();
	const [visible, setVisible] = useState(false);

	return (
		<View>
			<TextInput
				{...props}
				style={[style, styles.input]}
				secureTextEntry={!visible}
				autoCapitalize="none"
				autoCorrect={false}
			/>
			<Pressable
				onPress={() => setVisible((v) => !v)}
				style={styles.eye}
				hitSlop={8}
				accessibilityRole="button"
				accessibilityLabel={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
			>
				<Ionicons name={visible ? "eye-off-outline" : "eye-outline"} size={20} color={colors.textSecondaryLight} />
			</Pressable>
		</View>
	);
};

const styles = StyleSheet.create({
	input: { paddingRight: 48 },
	eye: { position: "absolute", top: 0, right: 0, width: 48, height: 48, alignItems: "center", justifyContent: "center" },
});
