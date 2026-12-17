import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { BusinessCardView } from "@coco/shared/storefront/BusinessCard";
import { useIsTablet } from "./useIsTablet";

const KEY = "home:view";

/** Vista elegida para Inicio en este equipo; sin elegir: lista en celular y grande en tablet. */
export const useBusinessCardView = () => {
	const isTablet = useIsTablet();
	const [saved, setSaved] = useState<BusinessCardView | null>(null);

	useEffect(() => {
		AsyncStorage.getItem(KEY).then((v) => {
			if (v === "list" || v === "cover" || v === "grid") setSaved(v);
		});
	}, []);

	const choose = (view: BusinessCardView) => {
		setSaved(view);
		AsyncStorage.setItem(KEY, view);
	};

	return [saved ?? (isTablet ? "cover" : "list"), choose] as const;
};
