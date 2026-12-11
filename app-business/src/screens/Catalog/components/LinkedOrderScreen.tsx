import { useState } from "react";
import { useRoute } from "@react-navigation/native";
import { OrderScreen } from "../Tabs/Sections/components/OrderScreen";
import type { LinkedItem } from "./LinkedItemsField";

interface RouteParams {
	title: string;
	hint: string;
	items: LinkedItem[];
	// Recibe los ids en el orden nuevo; el formulario padre lo guarda con su «Guardar».
	onChange: (orderedIds: string[]) => void;
}

// Orden de la lista de un formulario (todavía sin guardar): arrastrar cambia la lista del padre.
export const LinkedOrderScreen = () => {
	const { title, hint, items, onChange } = useRoute<any>().params as RouteParams;
	const [list, setList] = useState(items);

	return (
		<OrderScreen
			title={title}
			hint={hint}
			emptyText="No hay elementos."
			items={list}
			onReorder={(ids) => {
				setList((prev) =>
					ids
						.map((id) => prev.find((i) => i.id === id))
						.filter((i): i is LinkedItem => !!i),
				);
				onChange(ids);
			}}
		/>
	);
};
