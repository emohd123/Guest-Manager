import type { NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { getGuestListViewer, GUEST_LIST_COLUMNS, type GuestListRow } from "@/server/guest-lists";

/** Loads a list the signed-in user hosts (admins can open any list). */
export async function loadOwnedList(request: NextRequest, id: string) {
  const viewer = await getGuestListViewer(request);
  if (!viewer) return { error: "Please sign in.", status: 401 } as const;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Guest list not found.", status: 404 } as const;
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from("guest_lists").select(GUEST_LIST_COLUMNS).eq("id", id).maybeSingle();
  const row = data as GuestListRow | null;
  if (!row || (row.host_id !== viewer.userId && !viewer.isAdmin)) return { error: "Guest list not found.", status: 404 } as const;
  return { viewer, row, admin } as const;
}

/** "Name (email)" for each account that added names, for the host's list and export. */
export async function accountLabels(userIds: string[]) {
  const ids = [...new Set(userIds)];
  const labels = new Map<string, string>();
  if (ids.length === 0) return labels;
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from("users").select("id,name,email").in("id", ids);
  for (const row of data ?? []) labels.set(row.id, row.name && row.name !== row.email ? `${row.name} (${row.email})` : row.email);
  await Promise.all(ids.filter((id) => !labels.has(id)).slice(0, 200).map(async (id) => {
    const { data: found } = await admin.auth.admin.getUserById(id);
    const user = found?.user;
    if (user) {
      const name = (user.user_metadata?.full_name ?? user.user_metadata?.name) as string | undefined;
      labels.set(id, name ? `${name} (${user.email ?? ""})` : user.email ?? "");
    }
  }));
  return labels;
}
