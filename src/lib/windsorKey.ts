import { supabase } from "@/integrations/supabase/client";
import { getAuthUser } from "@/lib/authUser";

// Windsor.ai API key persistence.
// localStorage alone is unreliable on mobile webviews (iOS ITP evicts it),
// so the key is mirrored to a per-user Supabase row and rehydrated on load.

const LS_KEY = "windsor_api_key";

export function getCachedWindsorKey(): string {
  try { return localStorage.getItem(LS_KEY) || ""; } catch { return ""; }
}

export async function loadWindsorKey(): Promise<string> {
  try {
    const { data: { user } } = await getAuthUser();
    if (!user) return getCachedWindsorKey();
    const { data } = await supabase
      .from("windsor_settings" as any)
      .select("api_key")
      .eq("user_id", user.id)
      .maybeSingle();
    const key = (data as any)?.api_key || "";
    if (key) { try { localStorage.setItem(LS_KEY, key); } catch {} }
    return key || getCachedWindsorKey();
  } catch {
    return getCachedWindsorKey();
  }
}

export async function saveWindsorKey(key: string): Promise<void> {
  const trimmed = key.trim();
  try { localStorage.setItem(LS_KEY, trimmed); } catch {}
  try {
    const { data: { user } } = await getAuthUser();
    if (!user) return;
    const { data: existing } = await supabase
      .from("windsor_settings" as any)
      .select("id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (existing) {
      await supabase
        .from("windsor_settings" as any)
        .update({ api_key: trimmed, updated_at: new Date().toISOString() } as any)
        .eq("id", (existing as any).id);
    } else {
      await supabase
        .from("windsor_settings" as any)
        .insert({ user_id: user.id, api_key: trimmed } as any);
    }
  } catch {}
}

export async function clearWindsorKey(): Promise<void> {
  try { localStorage.removeItem(LS_KEY); } catch {}
  try {
    const { data: { user } } = await getAuthUser();
    if (!user) return;
    await supabase.from("windsor_settings" as any).delete().eq("user_id", user.id);
  } catch {}
}
