import type { Enums } from "@coco/shared/core/database.types";
import { Product } from "./Product";

export interface Section {
	id: string;
	businessId: string;
	name: string;
	description?: string;
	position: number;
	isAvailable: boolean;
	visualizationType: Enums<"section_visualization_type">;
	createdAt: Date;
	updatedAt: Date;
	products: Product[];
}
