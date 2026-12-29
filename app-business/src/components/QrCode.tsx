import { StyleSheet, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import qrcode from "qrcode-generator";
import { BorderRadius } from "@coco/shared/config/theme";

/** Los módulos oscuros como un solo trazo (en unidades de módulo). */
export const qrPath = (value: string) => {
	const qr = qrcode(0, "M");
	qr.addData(value);
	qr.make();
	const size = qr.getModuleCount();
	let path = "";
	for (let row = 0; row < size; row++) {
		for (let col = 0; col < size; col++) if (qr.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
	}
	return { size, path };
};

/** Blanco y negro fijos, también en tema oscuro: así lo leen todas las cámaras. */
export const QrCode = ({ value, size = 240, label }: { value: string; size?: number; label: string }) => {
	const { size: modules, path } = qrPath(value);
	return (
		<View style={styles.qr}>
			<Svg width={size} height={size} viewBox={`-2 -2 ${modules + 4} ${modules + 4}`} accessibilityLabel={label}>
				<Rect x={-2} y={-2} width={modules + 4} height={modules + 4} fill="#FFFFFF" />
				<Path d={path} fill="#000000" />
			</Svg>
		</View>
	);
};

const styles = StyleSheet.create({ qr: { borderRadius: BorderRadius.lg, overflow: "hidden", alignSelf: "center" } });
