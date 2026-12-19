import { TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { InputField } from "@coco/shared/components/InputField";

interface SearchInputProps {
	value: string;
	onChangeText: (text: string) => void;
	onSearch?: () => void;
	onClear?: () => void;
	colors: any;
	placeholder?: string;
	autoFocus?: boolean;
}

export const SearchInput = ({
	value,
	onChangeText,
	onSearch,
	onClear,
	colors,
	placeholder = "Buscar...",
	autoFocus,
}: SearchInputProps) => (
	<InputField
		flush
		height={40}
		value={value}
		onChangeText={onChangeText}
		placeholder={placeholder}
		autoFocus={autoFocus}
		returnKeyType="search"
		onSubmitEditing={onSearch}
		left={<Ionicons name="search" size={16} color={colors.textSecondaryLight} />}
		right={
			value.length > 0 && onClear ? (
				<TouchableOpacity onPress={onClear} hitSlop={8} style={{ paddingRight: 10 }} accessibilityLabel="Borrar búsqueda">
					<Ionicons name="close-circle" size={20} color={colors.textSecondaryLight} />
				</TouchableOpacity>
			) : null
		}
	/>
);
