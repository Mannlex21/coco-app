import React, { useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FormModal } from "@/components/FormModal";

/** Icono de orden que abre un diálogo para elegir cómo ordenar la lista (va a la derecha de las pestañas). */
export function SortMenu<T extends string>({
	title = "Ordenar por",
	options,
	value,
	onChange,
}: {
	title?: string;
	options: { value: T; label: string }[];
	value: T;
	onChange: (v: T) => void;
}) {
	const { colors } = useTheme();
	const [open, setOpen] = useState(false);
	return (
		<>
			<Pressable onPress={() => setOpen(true)} hitSlop={8} style={styles.btn} accessibilityLabel={title}>
				<Ionicons name="swap-vertical" size={22} color={colors.textPrimaryLight} />
			</Pressable>
			<FormModal
				visible={open}
				title={title}
				confirmText="Aplicar"
				fields={[{ key: "sort", type: "choice", label: "Orden", initial: value, options }]}
				onClose={() => setOpen(false)}
				onSubmit={(v) => {
					onChange(String(v.sort) as T);
					setOpen(false);
				}}
			/>
		</>
	);
}

const styles = StyleSheet.create({
	btn: { paddingHorizontal: Spacing.md, justifyContent: "center" },
});
