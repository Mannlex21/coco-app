import { useRoute } from "@react-navigation/native";
import { useSection } from "@coco/shared/hooks/supabase";
import { useDialog } from "@coco/shared/providers";
import { OrderScreen } from "./OrderScreen";

// Orden de los productos dentro de una sección: es el que ve el público.
export const SectionProductsOrder = () => {
	const route = useRoute<any>();
	const { showDialog } = useDialog();
	const { sectionId } = route.params ?? {};
	const { sections, reorderSectionProducts } = useSection();

	const section = sections.find((s) => s.id === sectionId);
	const products = section?.products ?? [];

	const handleReorder = async (orderedIds: string[]) => {
		const ordered = orderedIds
			.map((id) => products.find((p) => p.id === id))
			.filter((p): p is (typeof products)[number] => !!p);
		const result = await reorderSectionProducts(sectionId, ordered);
		if (!result.success) {
			showDialog({
				title: "¡Atención!",
				message: result.message || "Ocurrió un error inesperado.",
				intent: "info",
			});
		}
	};

	return (
		<OrderScreen
			title="Ordenar productos"
			hint={`${section?.name ? `${section.name}: ` : ""}mantén presionado y arrastra para cambiar el orden en que los clientes ven los productos.`}
			emptyText="Esta sección no tiene productos."
			items={products.map((p) => ({
				id: p.id,
				title: p.name,
				subtitle: `MXN$${p.price?.toFixed(2) || "0.00"}${p.isAvailable ? "" : " · Pausado"}`,
			}))}
			onReorder={handleReorder}
		/>
	);
};
