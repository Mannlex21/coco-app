import { useSection } from "@coco/shared/hooks/supabase";
import { useDialog } from "@coco/shared/providers";
import { countOf } from "@coco/shared/utils/plural";
import { OrderScreen } from "./OrderScreen";

// Orden de las secciones: es el orden en que el público ve el menú.
export const SectionsOrder = () => {
	const { showDialog } = useDialog();
	const { sections, reorderSections } = useSection();

	const handleReorder = async (orderedIds: string[]) => {
		const ordered = orderedIds
			.map((id) => sections.find((s) => s.id === id))
			.filter((s): s is (typeof sections)[number] => !!s);
		const result = await reorderSections(ordered);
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
			title="Ordenar secciones"
			hint="Mantén presionado y arrastra para cambiar el orden en que los clientes ven las secciones del menú."
			emptyText="Todavía no hay secciones."
			items={sections.map((s) => ({
				id: s.id,
				title: s.name,
				subtitle: countOf(s.products?.length ?? 0, "producto"),
			}))}
			onReorder={handleReorder}
		/>
	);
};
