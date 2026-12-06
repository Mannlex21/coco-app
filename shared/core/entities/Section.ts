import type { Enums } from "@coco/shared/core/database.types";
import { Product } from "./Product";
import type { WeeklySchedule } from "./WeeklySchedule";

export interface Section {
	id: string;
	businessId: string;
	name: string;
	description?: string;
	position: number;
	isAvailable: boolean;
	schedule: WeeklySchedule | null; // null = siempre visible
	visualizationType: Enums<"section_visualization_type">;
	createdAt: Date;
	updatedAt: Date;
	products: Product[];
}
