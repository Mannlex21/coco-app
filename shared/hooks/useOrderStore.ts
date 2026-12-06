import { create } from "zustand";
import { Order } from "@coco/shared/core/entities";

interface OrderState {
	orders: Order[];

	setOrders: (orders: Order[]) => void;
	upsertOrder: (order: Order) => void;
	clearOrders: () => void;
}

const byNewest = (a: Order, b: Order) =>
	b.createdAt.getTime() - a.createdAt.getTime();

export const useOrderStore = create<OrderState>((set) => ({
	orders: [],

	setOrders: (orders) => set({ orders: [...orders].sort(byNewest) }),

	upsertOrder: (order) =>
		set((state) => {
			const exists = state.orders.some((o) => o.id === order.id);
			const next = exists
				? state.orders.map((o) => (o.id === order.id ? order : o))
				: [...state.orders, order];
			return { orders: next.sort(byNewest) };
		}),

	clearOrders: () => set({ orders: [] }),
}));
