import { useEffect, useState } from "react";
import { useAppStore } from "@coco/shared/hooks";
import { useSupabaseContext } from "@coco/shared/providers";
import { MAX_BUSINESSES } from "@coco/shared/utils/businessLimit";

/** Cuántos negocios admite esta cuenta; el normal hasta que responde la base. */
export const useBusinessLimit = () => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((s) => s.user?.id);
	const [limit, setLimit] = useState(MAX_BUSINESSES);

	useEffect(() => {
		if (!userId) return;
		supabase.rpc("max_businesses", { p_owner: userId }).then(({ data }) => {
			if (typeof data === "number") setLimit(data);
		});
	}, [supabase, userId]);

	return limit;
};
