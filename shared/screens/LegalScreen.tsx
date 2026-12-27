import {
	View,
	ScrollView,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { ScreenHeader } from "@coco/shared/components";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { CLIENT_PRIVACY, DRIVER_LEGAL_DOCS, LEGAL_DOCS, LegalDocKind } from "./legalTexts";

export const LegalScreen = ({ route, navigation }: any) => {
	const kind: LegalDocKind = route.params?.kind ?? "terms";
	const userRole = useAppStore((state) => state.user?.role);
	const role = route.params?.role ?? userRole;
	const docs = role === "driver" ? DRIVER_LEGAL_DOCS : LEGAL_DOCS;
	const doc = role === "client" && kind === "privacy" ? CLIENT_PRIVACY : docs[kind];
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title={doc.title}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<ScrollView
				contentContainerStyle={[
					styles.content,
					{ paddingBottom: insets.bottom + Spacing.lg },
				]}
			>
				<Text
					style={[
						styles.updated,
						{ color: colors.textSecondaryLight },
					]}
				>
					Última actualización: {doc.updated}
				</Text>
				{doc.sections.map((section) => (
					<View key={section.heading} style={styles.section}>
						<Text
							style={[
								styles.heading,
								{ color: colors.textPrimaryLight },
							]}
						>
							{section.heading}
						</Text>
						<Text
							style={[
								styles.body,
								{ color: colors.textSecondaryLight },
							]}
						>
							{section.body}
						</Text>
					</View>
				))}
			</ScrollView>
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.md },
	updated: { fontSize: FontSize.xs },
	section: { gap: 6 },
	heading: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	body: { fontSize: FontSize.sm, lineHeight: 21 },
});
