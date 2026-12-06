import { RolesApp } from "@coco/shared/constants";

// Clave = tipo de aviso push (data.type). Si falta, el aviso se envía.
export type NotificationPrefs = Record<string, boolean>;

export type UserStatus = "active" | "suspended" | "pending_verification";

export interface User {
	id: string;
	phone: string;
	name: string;
	email?: string;
	role: RolesApp;
	fcmToken?: string;
	status: UserStatus;
	avatarUrl?: string;
	notificationPrefs: NotificationPrefs;
	lastActiveBusinessId?: string;
	createdAt: Date;
	updatedAt: Date;
}
