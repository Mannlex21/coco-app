import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { clampGoal, DEFAULT_DAILY_GOAL } from "@/utils/goals";

const KEY = "coco_driver_daily_goal";

/** Meta diaria de entregas, guardada en el teléfono. */
export const useDailyGoal = () => {
	const [goal, setGoalState] = useState(DEFAULT_DAILY_GOAL);

	useEffect(() => {
		AsyncStorage.getItem(KEY)
			.then((v) => v && setGoalState(clampGoal(Number(v))))
			.catch(() => {});
	}, []);

	const setGoal = (value: number) => {
		const next = clampGoal(value);
		setGoalState(next);
		AsyncStorage.setItem(KEY, String(next)).catch(() => {});
	};

	return { goal, setGoal };
};
