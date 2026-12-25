import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { WebView } from "react-native-webview";
import { nativeRequest } from "../../api/nativeCustomer";
import { getApiBaseUrl } from "../../config";
import type { AppLocale } from "../../features/nativeMarketplace";
import { Text } from "../../ui/typography";
import { direction, NativeButton, useNativeStyles } from "../../ui/native-kit";
import { BRAND, GREEN, usePalette } from "./OrganizerReport";

export type SeatState = "free" | "blocked" | "sold" | "held";
type Seat = { id: string; row: string; label: string; state: SeatState };
type Group = { id: string; name: string; kind: "table" | "seats"; number: number | null; whole: boolean; seats: Seat[] };
export type TablesMap = { hasMap: boolean; groups: Group[]; skipped?: { id: string; state: SeatState }[] };

const RED = "#DC2626";
const AMBER = "#D97706";

const url = (eventId: string) => `/api/mobile/v1/organizer/events/${encodeURIComponent(eventId)}/seats`;

/** Loads the event's tables and seats; refreshes every 15 seconds while the tab is open. */
export function useTablesMap(eventId: string, token: () => Promise<string>, locale: AppLocale) {
  const [map, setMap] = useState<TablesMap | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setMap(await nativeRequest<TablesMap>(url(eventId), await token()));
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : locale === "ar" ? "تعذر تحميل الطاولات." : "Unable to load the tables.");
    }
  }, [eventId, token, locale]);
  useEffect(() => { setMap(null); void load(); }, [load]);
  return { map, setMap, error, reload: load };
}

function tableTitle(group: Group, ar: boolean) {
  if (group.kind === "table" && group.number != null) return ar ? `طاولة ${group.number}` : `Table ${group.number}`;
  return group.name;
}

/** A table is "closed" when all its seats that are not sold are blocked. */
function groupState(group: Group): { state: SeatState | "part"; free: number; blocked: number; sold: number; held: number } {
  const count = (state: SeatState) => group.seats.filter((seat) => seat.state === state).length;
  const free = count("free"), blocked = count("blocked"), sold = count("sold"), held = count("held");
  const total = group.seats.length;
  if (sold === total) return { state: "sold", free, blocked, sold, held };
  if (held > 0 && free === 0 && blocked === 0) return { state: "held", free, blocked, sold, held };
  if (free === 0 && held === 0) return { state: "blocked", free, blocked, sold, held };
  if (blocked > 0 || sold > 0 || held > 0) return { state: "part", free, blocked, sold, held };
  return { state: "free", free, blocked, sold, held };
}

/**
 * Organizer "Tables" tab: tap a table to close it at once (e.g. sold to a
 * walk-in at the door), so nobody can buy it online. Tap again to reopen.
 */
export function OrganizerTables({ eventId, token, locale, closedEvent }: { eventId: string; token: () => Promise<string>; locale: AppLocale; closedEvent: boolean }) {
  const s = useNativeStyles();
  const p = usePalette();
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const { map, setMap, error, reload } = useTablesMap(eventId, token, locale);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; undo?: { ids: string[]; closed: boolean } ; tone: "ok" | "warn" } | null>(null);
  const [openBlock, setOpenBlock] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [view, setView] = useState<"map" | "list">("map");

  useEffect(() => {
    timer.current = setInterval(() => { if (!busy) void reload(); }, 15_000);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [reload, busy]);

  async function change(key: string, ids: string[], closed: boolean, label: string, isUndo = false) {
    if (busy || !ids.length) return;
    setBusy(key);
    try {
      const fresh = await nativeRequest<TablesMap>(url(eventId), await token(), { method: "POST", body: JSON.stringify({ seatIds: ids, closed }) });
      setMap(fresh);
      const skipped = fresh.skipped ?? [];
      if (skipped.length) {
        const paying = skipped.some((seat) => seat.state === "held");
        setNote({
          tone: "warn",
          text: paying
            ? tr(`${label}: someone is paying for it online right now, so it can't be closed. Try again in a few minutes.`, `${label}: هناك من يدفع ثمنها الآن عبر الإنترنت، لذلك لا يمكن إغلاقها. حاول بعد دقائق.`)
            : tr(`${label}: already sold online.`, `${label}: تم بيعها عبر الإنترنت.`),
        });
      } else {
        setNote({
          tone: "ok",
          text: closed ? tr(`${label} closed. Nobody can buy it online now.`, `تم إغلاق ${label}. لا يمكن لأحد شراؤها عبر الإنترنت الآن.`) : tr(`${label} is back on sale.`, `${label} متاحة للبيع مجددًا.`),
          undo: isUndo ? undefined : { ids, closed: !closed },
        });
      }
    } catch (cause) {
      setNote({ tone: "warn", text: cause instanceof Error ? cause.message : tr("Couldn't save. Check the connection and try again.", "تعذر الحفظ. تحقق من الاتصال وحاول مجددًا.") });
    } finally { setBusy(null); }
  }

  if (error && !map) {
    return (
      <View style={s.card}>
        <Text accessibilityRole="alert" style={s.error}>{error}</Text>
        <NativeButton title={tr("Retry", "إعادة المحاولة")} onPress={() => void reload()} />
      </View>
    );
  }
  if (!map) return <View style={[s.card, { alignItems: "center", paddingVertical: 28 }]}><ActivityIndicator color={BRAND} /></View>;
  if (!map.hasMap) {
    return (
      <View style={[s.card, { alignItems: "center", paddingVertical: 28 }]}>
        <Feather name="grid" size={26} color={BRAND} />
        <Text style={[s.heading, { fontSize: 17, textAlign: "center" }]}>{tr("No tables or seats", "لا توجد طاولات أو مقاعد")}</Text>
        <Text style={[s.muted, { textAlign: "center" }]}>{tr("This event sells tickets without a seat map.", "هذه الفعالية تبيع التذاكر بدون خريطة مقاعد.")}</Text>
      </View>
    );
  }

  const tables = map.groups.filter((group) => group.kind === "table" && group.seats.length);
  const blocks = map.groups.filter((group) => group.kind === "seats" && group.seats.length);
  const all = map.groups.flatMap((group) => group.seats);
  const n = (state: SeatState) => all.filter((seat) => seat.state === state).length;
  const tablesClosed = tables.filter((table) => groupState(table).state === "blocked").length;
  const tablesOpen = tables.filter((table) => groupState(table).state === "free").length;
  const row = ar ? "row-reverse" as const : "row" as const;

  const look = {
    free: { bg: p.greenSoft, fg: GREEN, label: tr("On sale", "متاحة"), icon: "check-circle" as const },
    blocked: { bg: p.redSoft, fg: RED, label: tr("Closed", "مغلقة"), icon: "slash" as const },
    sold: { bg: p.soft, fg: p.sub, label: tr("Sold", "مباعة"), icon: "shopping-bag" as const },
    held: { bg: p.amberSoft, fg: AMBER, label: tr("Being paid", "قيد الدفع"), icon: "clock" as const },
    part: { bg: p.amberSoft, fg: AMBER, label: tr("Partly", "جزئيًا"), icon: "pie-chart" as const },
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={[s.card, { gap: 8 }]}>
        <Text style={[s.heading, { fontSize: 17 }, direction(locale)]}>{tr("Close a table for walk-ins", "إغلاق طاولة للزوار بدون حجز")}</Text>
        <Text style={[s.muted, direction(locale)]}>
          {tr("Tap a table to close it. It stops selling online straight away. Tap it again to put it back on sale.", "اضغط على الطاولة لإغلاقها، فيتوقف بيعها عبر الإنترنت فورًا. اضغط مرة أخرى لإعادتها للبيع.")}
        </Text>
        <View style={{ flexDirection: row, flexWrap: "wrap", gap: 8 }}>
          {tables.length ? <Stat label={tr("tables on sale", "طاولة متاحة")} value={tablesOpen} fg={GREEN} bg={p.greenSoft} /> : null}
          {tables.length ? <Stat label={tr("tables closed", "طاولة مغلقة")} value={tablesClosed} fg={RED} bg={p.redSoft} /> : null}
          {!tables.length ? <Stat label={tr("seats on sale", "مقعد متاح")} value={n("free")} fg={GREEN} bg={p.greenSoft} /> : null}
          {!tables.length ? <Stat label={tr("seats closed", "مقعد مغلق")} value={n("blocked")} fg={RED} bg={p.redSoft} /> : null}
          <Stat label={tr("seats sold", "مقعد مباع")} value={n("sold")} fg={p.sub} bg={p.soft} />
        </View>
      </View>

      {note ? (
        <View accessibilityLiveRegion="polite" style={{ flexDirection: row, alignItems: "center", gap: 10, padding: 12, borderRadius: 14, backgroundColor: note.tone === "ok" ? p.greenSoft : p.amberSoft }}>
          <Feather name={note.tone === "ok" ? "check" : "alert-triangle"} size={16} color={note.tone === "ok" ? GREEN : AMBER} />
          <Text style={{ flex: 1, color: p.text, fontWeight: "700", fontSize: 13, lineHeight: 19 }}>{note.text}</Text>
          {note.undo ? (
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => { const u = note.undo!; void change("undo", u.ids, u.closed, tr("Change", "التغيير"), true); }}>
              <Text style={{ color: BRAND, fontWeight: "900" }}>{tr("Undo", "تراجع")}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View style={{ flexDirection: row, backgroundColor: p.soft, borderRadius: 999, padding: 4, alignSelf: ar ? "flex-end" : "flex-start" }}>
        {([["map", tr("Map", "الخريطة"), "map"], ["list", tr("List", "القائمة"), "list"]] as const).map(([id, label, icon]) => (
          <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: view === id }} onPress={() => { setView(id); if (id === "list") void reload(); }}
            style={{ flexDirection: row, alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, backgroundColor: view === id ? BRAND : "transparent" }}>
            <Feather name={icon} size={14} color={view === id ? "white" : p.sub} />
            <Text style={{ color: view === id ? "white" : p.sub, fontWeight: "900", fontSize: 13 }}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {view === "map" ? <TablesMapView eventId={eventId} token={token} dark={p.dark} onChanged={() => void reload()} /> : null}

      {view === "list" && tables.length ? (
        <View style={{ flexDirection: row, flexWrap: "wrap", gap: 10 }}>
          {tables.map((table) => {
            const info = groupState(table);
            const st = look[info.state];
            const label = tableTitle(table, ar);
            const locked = info.state === "sold" || info.state === "held" || closedEvent;
            // Closing takes every seat that is still for sale; opening frees the closed ones.
            const closing = info.state !== "blocked";
            const ids = table.seats.filter((seat) => seat.state === (closing ? "free" : "blocked")).map((seat) => seat.id);
            const detail = info.state === "part"
              ? [info.sold ? tr(`${info.sold} sold`, `${info.sold} مباع`) : "", info.blocked ? tr(`${info.blocked} closed`, `${info.blocked} مغلق`) : "", info.held ? tr(`${info.held} being paid`, `${info.held} قيد الدفع`) : ""].filter(Boolean).join(" · ")
              : tr(`${table.seats.length} seats`, `${table.seats.length} مقاعد`);
            return (
              <Pressable
                key={table.id}
                accessibilityRole="button"
                accessibilityLabel={`${label}, ${st.label}`}
                accessibilityHint={locked ? undefined : closing ? tr("Closes this table", "يغلق هذه الطاولة") : tr("Puts this table back on sale", "يعيد الطاولة للبيع")}
                disabled={locked || Boolean(busy) || !ids.length}
                onPress={() => void change(table.id, ids, closing, label)}
                style={({ pressed }) => [{
                  width: "31%", minWidth: 96, flexGrow: 1, padding: 12, borderRadius: 18, gap: 6,
                  backgroundColor: st.bg, borderWidth: 2, borderColor: info.state === "blocked" ? RED : "transparent",
                  opacity: pressed ? 0.75 : 1,
                }]}
              >
                <Text style={{ fontSize: 17, fontWeight: "900", color: p.text }} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
                <View style={{ flexDirection: row, alignItems: "center", gap: 5 }}>
                  {busy === table.id ? <ActivityIndicator size="small" color={st.fg} /> : <Feather name={st.icon} size={14} color={st.fg} />}
                  <Text style={{ color: st.fg, fontWeight: "900", fontSize: 13 }}>{st.label}</Text>
                </View>
                <Text style={{ color: p.sub, fontSize: 11, fontWeight: "700" }} numberOfLines={2}>{detail}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {view === "list" && blocks.map((block) => {
        const info = groupState(block);
        const open = openBlock === block.id;
        const rows = Array.from(new Set(block.seats.map((seat) => seat.row)));
        return (
          <View key={block.id} style={[s.card, { gap: 10 }]}>
            <Pressable accessibilityRole="button" onPress={() => setOpenBlock(open ? null : block.id)} style={{ flexDirection: row, alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: "900", color: p.text }}>{block.name}</Text>
                <Text style={[s.muted, { fontSize: 12 }]}>
                  {tr(`${info.free} on sale · ${info.blocked} closed · ${info.sold} sold`, `${info.free} متاح · ${info.blocked} مغلق · ${info.sold} مباع`)}
                </Text>
              </View>
              <Feather name={open ? "chevron-up" : "chevron-down"} size={18} color={BRAND} />
            </Pressable>
            {open ? (
              <>
                {rows.map((rowLabel) => (
                  <View key={rowLabel} style={{ flexDirection: row, alignItems: "center", gap: 6 }}>
                    <Text style={{ width: 26, color: p.sub, fontWeight: "900", textAlign: "center" }}>{rowLabel}</Text>
                    <View style={{ flex: 1, flexDirection: row, flexWrap: "wrap", gap: 6 }}>
                      {block.seats.filter((seat) => seat.row === rowLabel).map((seat) => {
                        const st = look[seat.state];
                        const locked = seat.state === "sold" || seat.state === "held" || closedEvent;
                        const seatName = tr(`Row ${seat.row} seat ${seat.label}`, `الصف ${seat.row} المقعد ${seat.label}`);
                        return (
                          <Pressable
                            key={seat.id}
                            accessibilityRole="button"
                            accessibilityLabel={`${seatName}, ${st.label}`}
                            disabled={locked || Boolean(busy)}
                            onPress={() => void change(seat.id, [seat.id], seat.state === "free", seatName)}
                            style={({ pressed }) => [{
                              minWidth: 38, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center",
                              backgroundColor: st.bg, borderWidth: 2, borderColor: seat.state === "blocked" ? RED : "transparent", opacity: pressed ? 0.7 : 1,
                            }]}
                          >
                            {busy === seat.id ? <ActivityIndicator size="small" color={st.fg} /> : <Text style={{ color: st.fg, fontWeight: "900", fontSize: 13 }}>{seat.label}</Text>}
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))}
                {!closedEvent ? (
                  <View style={{ flexDirection: row, gap: 8, flexWrap: "wrap" }}>
                    {info.free ? <NativeButton secondary title={tr("Close all free seats here", "إغلاق كل المقاعد المتاحة هنا")} busy={busy === `${block.id}-all`} onPress={() => void change(`${block.id}-all`, block.seats.filter((seat) => seat.state === "free").map((seat) => seat.id), true, block.name)} /> : null}
                    {info.blocked ? <NativeButton secondary title={tr("Open all closed seats", "فتح كل المقاعد المغلقة")} busy={busy === `${block.id}-open`} onPress={() => void change(`${block.id}-open`, block.seats.filter((seat) => seat.state === "blocked").map((seat) => seat.id), false, block.name)} /> : null}
                  </View>
                ) : null}
              </>
            ) : null}
          </View>
        );
      })}

      <View style={{ flexDirection: row, flexWrap: "wrap", gap: 12, justifyContent: "center" }}>
        {(["free", "blocked", "held", "sold"] as const).map((state) => (
          <View key={state} style={{ flexDirection: row, alignItems: "center", gap: 5 }}>
            <View style={{ width: 12, height: 12, borderRadius: 4, backgroundColor: look[state].bg, borderWidth: 2, borderColor: look[state].fg }} />
            <Text style={{ color: p.sub, fontSize: 12, fontWeight: "700" }}>{look[state].label}</Text>
          </View>
        ))}
      </View>
      {closedEvent ? <Text style={[s.muted, { textAlign: "center" }]}>{tr("This event has finished, so tables can't be changed.", "انتهت هذه الفعالية، لذلك لا يمكن تغيير الطاولات.")}</Text> : null}
    </View>
  );
}

/** The same 2D map as the website, inside the app; tapping a table closes or reopens it at once. */
function TablesMapView({ eventId, token, dark, onChanged }: { eventId: string; token: () => Promise<string>; dark: boolean; onChanged: () => void }) {
  const [auth, setAuth] = useState<string | null>(null);
  useEffect(() => { let live = true; void token().then((value) => { if (live) setAuth(value); }).catch(() => undefined); return () => { live = false; }; }, [token]);
  if (!auth) return <View style={{ height: 120, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={BRAND} /></View>;
  const base = getApiBaseUrl().replace(/\/+$/, "");
  const data = JSON.stringify({ embed: true, theme: dark ? "dark" : "light", token: auth });
  return (
    <View style={{ height: 560, borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: dark ? "#292929" : "#E2E8F0" }}>
      <WebView
        source={{ uri: `${base}/organizer-app/tables/${encodeURIComponent(eventId)}` }}
        injectedJavaScriptBeforeContentLoaded={`window.__ITICKET_APP__=${data};true;`}
        originWhitelist={[base]}
        javaScriptEnabled
        domStorageEnabled
        nestedScrollEnabled
        cacheEnabled={false}
        onMessage={() => onChanged()}
        startInLoadingState
        renderLoading={() => <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={BRAND} /></View>}
      />
    </View>
  );
}

function Stat({ label, value, fg, bg }: { label: string; value: number; fg: string; bg: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", gap: 5, backgroundColor: bg, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
      <Text style={{ color: fg, fontWeight: "900", fontSize: 15 }}>{value}</Text>
      <Text style={{ color: fg, fontWeight: "700", fontSize: 12 }}>{label}</Text>
    </View>
  );
}
