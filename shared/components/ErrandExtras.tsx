import React, { useCallback, useEffect, useState } from "react";
import { Image, Linking, StyleSheet, TouchableOpacity, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { Text } from "@coco/shared/components/Typography";
import { InputField } from "@coco/shared/components/InputField";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { usePrivateMediaUrl } from "@coco/shared/hooks/supabase/usePrivateMediaUrl";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { StorageRepository } from "@coco/shared/infrastructure/supabase/StorageRepository";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

interface Extras {
	role: "client" | "driver" | "offered" | "admin";
	status: string;
	included: number;
	block_price: number;
	cap: number;
	now: string;
	wait_max_minutes: number | null;
	wait_requested: number | null;
	started_at: string | null;
	ended_at: string | null;
	arrival_photo: string | null;
	charged: number;
	wait_reported_at: string | null;
	freight: { items: string; count: number; floors: number; helper: boolean } | null;
	freight_photos: string[] | null;
}

/** Espera cobrada y datos de la carga de un mandado, para el cliente y el repartidor. */
export const ErrandExtras = ({ orderId, status }: { orderId: string; status: string }) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const [data, setData] = useState<Extras | null>(null);
	const [skew, setSkew] = useState(0);
	const [, setTick] = useState(0);
	const [busy, setBusy] = useState(false);
	const [note, setNote] = useState("");
	const [noteError, setNoteError] = useState<string | null>(null);
	const keys = useFormKeys();

	const load = useCallback(async () => {
		const { data: row, error } = await supabase.rpc("errand_extras_get", { p_order: orderId });
		if (error || !row) return;
		const extras = row as unknown as Extras;
		setSkew(new Date(extras.now).getTime() - Date.now());
		setData(extras);
	}, [supabase, orderId]);

	const active = status === "assigned" || status === "in_transit";
	useEffect(() => {
		load();
		if (!active) return;
		const timer = setInterval(() => {
			setTick((t) => t + 1);
			load();
		}, 20_000);
		return () => clearInterval(timer);
	}, [load, active, status]);

	if (!data) return null;

	const act = async (fn: () => PromiseLike<{ error: { message: string } | null }>) => {
		setBusy(true);
		try {
			const { error } = await fn();
			if (error) throw new Error(error.message);
			await load();
		} catch (error: any) {
			showDialog({ title: "No se pudo", message: error?.message ?? "Inténtalo de nuevo.", intent: "error" });
		} finally {
			setBusy(false);
		}
	};
	const wait = (action: string, extra: { p_minutes?: number; p_photo?: string; p_location?: { lat: number; lng: number } } = {}) =>
		act(() => supabase.rpc("errand_wait", { p_order: orderId, p_action: action, ...extra }));

	// Foto a la carpeta privada del repartidor para este pedido.
	const takePhoto = async () => {
		const permission = await ImagePicker.requestCameraPermissionsAsync();
		if (!permission.granted) {
			showDialog({ title: "Sin cámara", message: "Permite usar la cámara para tomar la foto.", intent: "error" });
			return null;
		}
		const picked = await ImagePicker.launchCameraAsync({ quality: 0.6 });
		if (picked.canceled) return null;
		const me = (await supabase.auth.getUser()).data.user?.id;
		if (!me) return null;
		const upload = await new StorageRepository(supabase).uploadPrivateImage(picked.assets[0].uri, "drivers", me, ["wait", orderId]);
		if (!upload.url) showDialog({ title: "No se pudo subir", message: upload.error ?? "Inténtalo de nuevo.", intent: "error" });
		return upload.url;
	};

	const startWait = async () => {
		const photo = await takePhoto();
		if (!photo) return;
		const granted = (await Location.getForegroundPermissionsAsync()).granted;
		const last = granted ? await Location.getLastKnownPositionAsync().catch(() => null) : null;
		wait("start", {
			p_photo: photo,
			p_location: last ? { lat: last.coords.latitude, lng: last.coords.longitude } : undefined,
		});
	};

	const reportLoad = async () => {
		if (note.trim().length < 5) {
			return setNoteError("Explica qué no coincide");
		}
		const photo = await takePhoto();
		if (photo) act(() => supabase.rpc("driver_report_load", { p_order: orderId, p_photo: photo, p_note: note }));
	};

	const elapsed = data.started_at
		? Math.floor(((data.ended_at ? new Date(data.ended_at).getTime() : Date.now() + skew) - new Date(data.started_at).getTime()) / 60000)
		: 0;
	const next = [30, 40, data.cap].find((m) => m > (data.wait_max_minutes ?? 0) && m <= data.cap);
	const mine = data.role === "driver" && active;
	const sub = [styles.sub, { color: colors.textSecondaryLight }];
	const strong = [styles.strong, { color: colors.textPrimaryLight }];

	return (
		<View style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
			{data.freight && (
				<>
					<Text style={strong}>Carga: {data.freight.items}</Text>
					<Text style={sub}>
						{data.freight.count} pieza(s) · {data.freight.floors ? `${data.freight.floors} piso(s) por escaleras` : "sin escaleras"} ·{" "}
						{data.freight.helper ? "pide ayuda para cargar" : "el cliente carga"}
					</Text>
					<View style={styles.row}>
						{(data.freight_photos ?? []).map((path) => (
							<Photo key={path} path={path} />
						))}
					</View>
					{mine && status === "assigned" && (
						<>
							<InputField
								label="¿La carga no coincide?"
								placeholder="Qué es distinto"
								value={note}
								onChangeText={(v) => {
									setNote(v);
									setNoteError(null);
								}}
								error={noteError}
								maxLength={300}
								showLabel
								{...keys.last(0)}
							/>
							<Action label="Reportar con foto y cancelar" tone={colors.error} disabled={busy} onPress={reportLoad} />
						</>
					)}
				</>
			)}

			{data.wait_max_minutes !== null && (
				<>
					<Text style={strong}>Espera autorizada: hasta {data.wait_max_minutes} min</Text>
					<Text style={sub}>
						{data.included} min incluidos; después ${data.block_price} por cada 10 min.
					</Text>
					{!!data.started_at && (
						<Text style={strong}>
							{data.ended_at ? "Esperó" : "Lleva"} {elapsed} min
							{data.charged > 0 ? ` · extra $${data.charged.toFixed(2)}` : ""}
						</Text>
					)}
					{!data.ended_at && !!data.started_at && elapsed >= data.wait_max_minutes && (
						<Text style={[styles.sub, { color: colors.warning }]}>
							Se llegó al tiempo autorizado: no se cobra más y el repartidor puede irse.
						</Text>
					)}
					{data.arrival_photo && <Photo path={data.arrival_photo} />}

					{mine && !data.ended_at && (
						<View style={styles.row}>
							{!data.started_at ? (
								<Action label="Ya llegué: iniciar espera" tone={colors.driverBg} disabled={busy} onPress={startWait} />
							) : (
								<>
									<Action label="Terminar espera" tone={colors.driverBg} disabled={busy} onPress={() => wait("end")} />
									{next && (
										<Action label={`Pedir hasta ${next} min`} tone={colors.textPrimaryLight} disabled={busy} onPress={() => wait("request", { p_minutes: next })} />
									)}
								</>
							)}
						</View>
					)}
					{data.role === "client" && active && !data.ended_at && !!data.started_at && (
						<View style={styles.row}>
							<Action label="Terminar la espera" tone={colors.error} disabled={busy} onPress={() => wait("end")} />
							{!!data.wait_requested && (
								<Action label={`Autorizar ${data.wait_requested} min`} tone={colors.clientBg} disabled={busy} onPress={() => wait("approve")} />
							)}
						</View>
					)}
					{data.role === "client" && !!data.started_at && !data.wait_reported_at && (
						<TouchableOpacity onPress={() => wait("report")} disabled={busy}>
							<Text style={[styles.sub, { color: colors.error }]}>El repartidor no esperó así: reportar</Text>
						</TouchableOpacity>
					)}
					{!!data.wait_reported_at && <Text style={sub}>Espera reportada. La vamos a revisar.</Text>}
				</>
			)}
		</View>
	);
};

const Photo = ({ path }: { path: string }) => {
	const url = usePrivateMediaUrl(path);
	if (!url) return null;
	return (
		<TouchableOpacity onPress={() => Linking.openURL(url)} activeOpacity={0.8}>
			<Image source={{ uri: url }} style={styles.photo} />
		</TouchableOpacity>
	);
};

const Action = ({ label, tone, disabled, onPress }: { label: string; tone: string; disabled: boolean; onPress: () => void }) => (
	<TouchableOpacity style={[styles.button, { borderColor: tone, opacity: disabled ? 0.5 : 1 }]} disabled={disabled} onPress={onPress}>
		<Text style={{ color: tone, fontWeight: FontWeight.semibold, fontSize: FontSize.sm, textAlign: "center" }}>{label}</Text>
	</TouchableOpacity>
);

const styles = StyleSheet.create({
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: Spacing.sm },
	strong: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	sub: { fontSize: FontSize.sm },
	row: { flexDirection: "row", gap: Spacing.sm },
	button: { flex: 1, borderWidth: 1, borderRadius: BorderRadius.md, padding: Spacing.sm, justifyContent: "center" },
	photo: { width: 72, height: 72, borderRadius: BorderRadius.sm },
});
