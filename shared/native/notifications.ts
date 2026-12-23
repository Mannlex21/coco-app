// `expo-notifications` marca error en Expo Go (no hay push): ahí se usa `notificationsStub`; en web,
// `notifications.web.ts`. Todo el código importa de aquí.
import { IS_EXPO_GO } from "./expoGo";
import { fakeNotifications } from "./notificationsStub";

export * from "./notificationsStub";

export const Notifications: typeof import("expo-notifications") = IS_EXPO_GO
	? (fakeNotifications as any)
	: require("expo-notifications");
