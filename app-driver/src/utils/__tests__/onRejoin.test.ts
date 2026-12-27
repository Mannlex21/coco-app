import { onRejoin } from "@coco/shared/utils/onRejoin";

describe("onRejoin", () => {
	it("recarga solo cuando el canal vuelve después de caerse", () => {
		const reload = jest.fn();
		const status = onRejoin(reload);
		status("SUBSCRIBED");
		expect(reload).not.toHaveBeenCalled();
		status("CHANNEL_ERROR");
		status("CHANNEL_ERROR");
		status("SUBSCRIBED");
		status("SUBSCRIBED");
		expect(reload).toHaveBeenCalledTimes(1);
	});

	it("si la primera unión falló, al entrar recarga", () => {
		const reload = jest.fn();
		const status = onRejoin(reload);
		status("TIMED_OUT");
		status("SUBSCRIBED");
		expect(reload).toHaveBeenCalledTimes(1);
	});
});
