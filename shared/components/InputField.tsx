import { FieldError } from "@coco/shared/components/FieldError";
import {
	View,
	StyleSheet,
	Pressable,
	TextInputProps,
	StyleProp,
	ViewStyle,
	} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text, TextInput } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	BorderRadius,
	FontSize,
	FontWeight,
} from "@coco/shared/config/theme";
import { memo, useState, type ReactNode, type Ref } from "react";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import type { InputHandle } from "@coco/shared/hooks/useFormKeys";
import { useRevealFocusedInput } from "@coco/shared/components/KeyboardRoot";
import { decimalInput, MONEY_INPUT_LENGTH, moneyInput } from "@coco/shared/utils/numberInput";

const MoneySign = () => {
	const { colors } = useTheme();
	return <Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.lg }}>$</Text>;
};

const PercentSign = () => {
	const { colors } = useTheme();
	return <Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.lg }}>%</Text>;
};

interface InputFieldProps extends TextInputProps {
	label?: string;
	showLabel?: boolean;
	/** Mensaje de validación: se muestra bajo el campo (con borde de error). Pasarlo reserva su renglón. */
	error?: string | null;
	/** Ayuda que ocupa el renglón del error mientras no haya uno. */
	hint?: string;
	/** Borde de error sin mensaje propio (el mensaje se muestra en otro lado). */
	invalid?: boolean;
	/** Solo multilínea: alto para este número de líneas visibles (sin él, 100 px). */
	lines?: number;
	/** Alto de un campo de una línea (48). */
	height?: number;
	/** Ícono o prefijo dentro del marco, antes del texto. */
	left?: ReactNode;
	/**
	 * Campo de dinero: «$», teclado, largo y filtro del texto (sin negativos). Se lee con `parseAmount`;
	 * los límites de cada caso van por `maxLength` y `error`.
	 */
	money?: boolean;
	/** Campo de porcentaje: muestra «%» a la izquierda y filtra el texto a número válido. */
	percent?: boolean;
	/** Botón dentro del marco, después del texto. */
	right?: ReactNode;
	/** Sin el margen exterior, cuando la pantalla ya separa. */
	flush?: boolean;
	containerStyle?: StyleProp<ViewStyle>;
	/** Ajustes del marco (ancho, color de borde). */
	boxStyle?: StyleProp<ViewStyle>;
	ref?: Ref<InputHandle>;
}

const LINE_HEIGHT = 22;
const MULTILINE_PADDING = 12;

/** Alto de un campo multilínea con `lines` líneas visibles (mismo cálculo que `InputField lines`). */
export const multilineHeight = (lines: number) => lines * LINE_HEIGHT + MULTILINE_PADDING * 2;

/**
 * El campo de texto de todas las apps (§7.5): blanco con borde; borde del color de la app al escribir y
 * rojo con error; gris solo si está desactivado.
 */
export const InputField = memo(
	(allProps: InputFieldProps) => {
		// Un formulario que pasa `error` (aunque sea undefined) tiene el renglón reservado.
		const reservesError = "error" in allProps;
		const {
			label,
			value,
			placeholder,
			multiline = false,
			editable = true,
			showLabel = true,
			error,
			hint,
			invalid,
			lines,
			height: lineHeight = 48,
			money,
			percent,
			left = money ? <MoneySign /> : percent ? <PercentSign /> : undefined,
			right,
			flush,
			containerStyle,
			boxStyle,
			style,
			onFocus,
			onBlur,
			onChangeText,
			...props
		} = allProps;
		const { colors } = useTheme();
		const accent = useRoleColor();
		const [focused, setFocused] = useState(false);
		const [revealed, setRevealed] = useState(false);
		const isSecret = !!props.secureTextEntry;
		const reveal = useRevealFocusedInput();

		// El placeholder propio se recorta con puntos suspensivos; sin `value` (campo no controlado) va el nativo.
		const showFakePlaceholder = !multiline && value === "";
		const height = multiline ? (lines ? multilineHeight(lines) : 100) : lineHeight;
		const borderColor = error || invalid ? colors.error : focused ? accent : colors.borderStrong;

		// Porcentaje y dinero filtran el texto antes de pasarlo al padre.
		const clean = percent ? (text: string) => decimalInput(text, 3, 2) : money ? moneyInput : null;
		const handleChangeText = clean ? (text: string) => onChangeText?.(clean(text)) : onChangeText;

		// Sin aplanar: así el marco no se mueve respecto a su padre y, al cambiar de color con el foco,
		// iOS no lo salta a su posición final mientras el formulario aún sube con el teclado.
		return (
			<View collapsable={false} style={[!flush && styles.container, containerStyle]}>
				{showLabel && !!label && (
					<Text style={[styles.label, { color: colors.textSecondaryLight }]}>{label}</Text>
				)}

				<View
					style={[
						styles.box,
						{ backgroundColor: editable ? colors.surfaceLight : colors.inputBg, borderColor, minHeight: height },
						boxStyle,
					]}
				>
					{left ? <View style={styles.left}>{left}</View> : null}
					<View style={styles.inputWrapper}>
						{showFakePlaceholder && (
							<Text
								style={[styles.fakePlaceholder, { color: colors.textSecondaryLight }, !!left && styles.afterLeft]}
								numberOfLines={1}
								ellipsizeMode="tail"
							>
								{placeholder}
							</Text>
						)}
						<TextInput
							style={[
								styles.input,
								{
									color: editable ? colors.textPrimaryLight : colors.textSecondaryLight,
									height: height - 2,
									textAlignVertical: multiline ? "top" : "center",
									paddingVertical: multiline ? MULTILINE_PADDING : 0,
									...(multiline && lines ? { lineHeight: LINE_HEIGHT } : null),
								},
								!!left && styles.afterLeft,
								style,
							]}
							placeholder={showFakePlaceholder ? "" : placeholder}
							placeholderTextColor={colors.textSecondaryLight}
							value={value}
							onChangeText={handleChangeText}
							multiline={multiline}
							editable={editable}
							{...(isSecret && { autoCapitalize: "none", autoCorrect: false })}
							{...(money && { keyboardType: "decimal-pad", maxLength: MONEY_INPUT_LENGTH })}
							{...props}
							onFocus={(e) => {
								setFocused(true);
								// Con el teclado ya abierto (pasar de un campo a otro) el teclado no avisa nada.
								reveal();
								onFocus?.(e);
							}}
							onBlur={(e) => {
								setFocused(false);
								onBlur?.(e);
							}}
							secureTextEntry={isSecret && !revealed}
						/>
					</View>
					{right}
					{isSecret && (
						<Pressable
							onPress={() => setRevealed((v) => !v)}
							style={styles.action}
							hitSlop={8}
							accessibilityRole="button"
							accessibilityLabel={revealed ? "Ocultar contraseña" : "Mostrar contraseña"}
						>
							<Ionicons name={revealed ? "eye-off-outline" : "eye-outline"} size={20} color={colors.textSecondaryLight} />
						</Pressable>
					)}
				</View>
				{(reservesError || !!hint) && <FieldError flush muted={!error} message={error || hint} />}
			</View>
		);
	},
);

const styles = StyleSheet.create({
	container: {
		margin: 5,
	},
	label: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.semibold,
		marginBottom: 6,
		marginTop: 10,
	},
	box: {
		flexDirection: "row",
		alignItems: "center",
		borderWidth: 1,
		borderRadius: BorderRadius.md,
	},
	left: { paddingLeft: 12 },
	afterLeft: { paddingLeft: 8, left: 0 },
	inputWrapper: {
		flex: 1,
		justifyContent: "center",
	},
	input: {
		paddingHorizontal: 15,
		fontSize: FontSize.md,
	},
	action: { width: 46, height: 46, alignItems: "center", justifyContent: "center" },
	fakePlaceholder: {
		position: "absolute",
		left: 15,
		right: 8,
		fontSize: FontSize.md,
		zIndex: 1,
		pointerEvents: "none",
	},
});

InputField.displayName = "InputField";
