import { StyleSheet, View } from "react-native";
import { FormSection } from "@coco/shared/components/FormHeadings";
import { ToggleField } from "@coco/shared/components/ToggleField";
import { Spacing } from "@coco/shared/config/theme";
import { PERMISSION_GROUPS, PERMISSION_REQUIRES, type StaffPermission } from "@coco/shared/core/entities/BusinessStaff";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";

export type Permissions = Partial<Record<StaffPermission, boolean>>;

// Marcar una casilla marca de paso la que necesita; desmarcar una quita las que dependen de ella.
const toggle = (prev: Permissions, key: StaffPermission, value: boolean) => {
	const next = { ...prev, [key]: value };
	if (value) {
		for (let need = PERMISSION_REQUIRES[key]; need; need = PERMISSION_REQUIRES[need]) next[need] = true;
		return next;
	}
	let changed = true;
	while (changed) {
		changed = false;
		for (const [dep, req] of Object.entries(PERMISSION_REQUIRES)) {
			if (next[dep as StaffPermission] && !next[req as StaffPermission]) {
				next[dep as StaffPermission] = false;
				changed = true;
			}
		}
	}
	return next;
};

/** Las casillas de lo que puede hacer un trabajador (al darlo de alta y al editarlo). */
export const PermissionFields = ({ value, onChange }: { value: Permissions; onChange: (next: Permissions) => void }) => {
	const tables = usePlatformSettings("kitchen_")?.kitchen_enabled === 1;
	return (
		<>
			{PERMISSION_GROUPS.filter((g) => tables || !g.items.some((i) => i.key.startsWith("tables_"))).map((group) => (
				<View key={group.title} style={styles.group}>
					<FormSection title={group.title} />
					{group.items.map((item) => (
						<ToggleField
							key={item.key}
							label={item.label}
							value={value[item.key] === true}
							onValueChange={(v) => onChange(toggle(value, item.key, v))}
							activeDescription={item.description}
							inactiveDescription={item.description}
						/>
					))}
				</View>
			))}
		</>
	);
};

const styles = StyleSheet.create({
	group: { marginTop: Spacing.md, gap: Spacing.xs },
});
