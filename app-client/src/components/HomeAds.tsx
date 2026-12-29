import { useEffect, useRef, useState } from "react";
import { ScrollView, type ScrollViewInstance, StyleSheet, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import { AdBanner } from "@coco/shared/components/AdBanner";
import { Spacing } from "@coco/shared/config/theme";
import { useAdQuery } from "@coco/shared/hooks/supabase/useAds";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

interface Banner {
	id: string;
	businessId: string;
	title: string;
	body: string;
	cta: string;
	imageUrl: string;
}

/** Cuenta como vista lo que estuvo en pantalla al menos 1 segundo. La base ignora las repeticiones seguidas. */
const useSeen = (banners: string[], sponsored: string[], active: boolean) => {
	const supabase = useSupabaseContext();
	const focused = useIsFocused();
	const key = JSON.stringify([banners, sponsored]);
	useEffect(() => {
		const [p_banners, p_sponsored] = JSON.parse(key) as [string[], string[]];
		if (!active || !focused || p_banners.length + p_sponsored.length === 0) return;
		const timer = setTimeout(() => {
			supabase.rpc("ad_seen", { p_banners, p_sponsored }).then(({ error }) => error && console.error("Error anotando vista:", error));
		}, 1000);
		return () => clearTimeout(timer);
	}, [supabase, key, active, focused]);
};

/** Abre un negocio desde un anuncio. Si anotar el clic falla, el cliente entra igual. */
export const useOpenAd = () => {
	const supabase = useSupabaseContext();
	const navigation = useNavigation<any>();
	return (businessId: string, bannerId?: string) => {
		supabase
			.rpc("ad_click", { p_business: businessId, ...(bannerId && { p_banner: bannerId }) })
			.then(({ error }) => error && console.error("Error anotando clic:", error));
		navigation.navigate("BusinessDetail", { businessId });
	};
};

/**
 * Cuáles de los negocios a la vista (`ids`) van primero como «Patrocinado». La base decide cuántos según la pantalla.
 * `visible` = el principio de la lista está en pantalla.
 */
export const useSponsored = (ids: string[], search: boolean, visible: boolean) => {
	const isTablet = useIsTablet();
	// Ordenados: que la lista cambie de orden no vuelve a sortear.
	const { data } = useAdQuery<string[]>("ad_sponsored", ids.length ? { p_wide: isTablet, p_ids: [...ids].sort(), p_search: search } : null);
	const sponsored = data ?? [];
	useSeen([], sponsored, visible);
	return sponsored;
};

/** Los banners que le tocan a este cliente, en orden. */
export const useHomeBanners = () => useAdQuery<Banner[]>("ad_home_banners", {}).data ?? [];

/** Los banners del Inicio: en teléfono uno por vez (se deslizan); en tablet y computadora, dos lado a lado. */
export const HomeBanners = ({ banners, visible }: { banners: Banner[]; visible: boolean }) => {
	const { colors } = useTheme();
	const isTablet = useIsTablet();
	const open = useOpenAd();
	const [width, setWidth] = useState(0);
	const [page, setPage] = useState(0);
	const current = Math.min(page, Math.max(0, banners.length - 1));
	const shown = isTablet ? banners.slice(0, 2) : banners.slice(current, current + 1);
	useSeen(shown.map((b) => b.id), [], visible);

	// En teléfono pasan solos. No mientras el cliente desliza, sin verse, ni si pidió reducir el movimiento.
	const scroll = useRef<ScrollViewInstance>(null);
	const focused = useIsFocused();
	const [dragging, setDragging] = useState(false);
	const reducedMotion = useReducedMotion();
	const rotate = !reducedMotion && !isTablet && banners.length > 1 && visible && focused && !dragging;
	useEffect(() => {
		if (!rotate) return;
		const timer = setTimeout(() => {
			scroll.current?.scrollTo({ x: ((current + 1) % banners.length) * width });
		}, 5000);
		return () => clearTimeout(timer);
	}, [rotate, current, banners.length, width]);

	const banner = (b: Banner) => <AdBanner imageUrl={b.imageUrl} title={b.title} body={b.body} cta={b.cta} onPress={() => open(b.businessId, b.id)} />;

	if (isTablet) {
		return (
			<View style={styles.pair}>
				{shown.map((b) => (
					<View key={b.id} style={styles.half}>{banner(b)}</View>
				))}
				{/* Uno solo ocupa su mitad: así no crece a todo el ancho. */}
				{shown.length === 1 && <View style={styles.half} />}
			</View>
		);
	}
	return (
		<View style={styles.wrap} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
			{width > 0 && (
				<ScrollView
					ref={scroll}
					horizontal
					onScrollBeginDrag={() => setDragging(true)}
					onScrollEndDrag={() => setDragging(false)}
					pagingEnabled
					showsHorizontalScrollIndicator={false}
					scrollEventThrottle={32}
					onScroll={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
				>
					{banners.map((b) => (
						<View key={b.id} style={{ width }}>{banner(b)}</View>
					))}
				</ScrollView>
			)}
			{banners.length > 1 && (
				<View style={styles.dots}>
					{banners.map((b, i) => (
						<View key={b.id} style={[styles.dot, { backgroundColor: i === current ? colors.textPrimaryLight : colors.borderStrong }]} />
					))}
				</View>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	wrap: { gap: 6 },
	pair: { flexDirection: "row", gap: Spacing.md },
	half: { flex: 1 },
	dots: { flexDirection: "row", justifyContent: "center", gap: 6 },
	dot: { width: 6, height: 6, borderRadius: 3 },
});
