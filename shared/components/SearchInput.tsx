import { Platform, StyleSheet, TouchableOpacity, View } from "react-native";
import type { Ref } from "react";
import { Ionicons } from "@expo/vector-icons";
import { InputField } from "@coco/shared/components/InputField";
import type { InputHandle } from "@coco/shared/hooks/useFormKeys";

interface SearchInputProps {
	value: string;
	onChangeText: (text: string) => void;
	onSearch?: () => void;
	onClear?: () => void;
	/** Si se da, no se escribe aquí: tocarlo abre el buscador (queda el botón de borrar). */
	onPress?: () => void;
	colors: any;
	placeholder?: string;
	autoFocus?: boolean;
	ref?: Ref<InputHandle>;
}

export const SearchInput = ({
	value,
	onChangeText,
	onSearch,
	onClear,
	onPress,
	colors,
	placeholder = "Buscar...",
	autoFocus,
	ref,
}: SearchInputProps) => {
	const clear =
		value.length > 0 && onClear ? (
			<TouchableOpacity onPress={onClear} hitSlop={8} style={styles.clear} accessibilityLabel="Borrar búsqueda">
				<Ionicons name="close-circle" size={20} color={colors.textSecondaryLight} />
			</TouchableOpacity>
		) : null;
	const field = (
		<InputField
			ref={ref}
			flush
			height={40}
			value={value}
			onChangeText={onChangeText}
			placeholder={placeholder}
			autoFocus={autoFocus}
			returnKeyType="search"
			onSubmitEditing={onSearch}
			focusable={!onPress}
			style={Platform.OS === "web" && styles.noOutline}
			left={<Ionicons name="search" size={16} color={colors.textSecondaryLight} />}
			right={onPress ? null : clear}
		/>
	);
	if (!onPress) return field;
	return (
		<View>
			{field}
			{/* Encima del campo: el toque abre el buscador sin enfocarlo. */}
			<TouchableOpacity style={StyleSheet.absoluteFill} onPress={onPress} accessibilityRole="button" accessibilityLabel={value ? `Buscar, ahora: ${value}` : placeholder} />
			{clear && <View style={styles.over}>{clear}</View>}
		</View>
	);
};

const styles = StyleSheet.create({
	clear: { paddingRight: 10 },
	// El borde verde del campo ya marca el foco; el del navegador salía encima.
	noOutline: { outlineStyle: "solid", outlineWidth: 0 },
	over: { position: "absolute", right: 0, top: 0, bottom: 0, justifyContent: "center" },
});
