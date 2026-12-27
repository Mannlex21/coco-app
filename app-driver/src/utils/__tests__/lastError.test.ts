import { readLastError, recordErrors } from "@coco/shared/utils/lastError";

const mockSaved = new Map<string, string>();
jest.mock("react-native", () => ({ Platform: { OS: "android" } }), { virtual: true });
jest.mock("expo-secure-store", () => ({ setItem: (k: string, v: string) => mockSaved.set(k, v), getItem: (k: string) => mockSaved.get(k) ?? null }), { virtual: true });

test("guarda el último error y deja que siga su camino", () => {
	const original = jest.fn();
	let handler: (e: unknown, fatal?: boolean) => void = original;
	(globalThis as any).ErrorUtils = { getGlobalHandler: () => handler, setGlobalHandler: (h: typeof handler) => (handler = h) };

	recordErrors();
	const error = new Error("se cayó");
	handler(error, true);

	expect(readLastError()).toContain("se cayó");
	expect(original).toHaveBeenCalledWith(error, true);
});
