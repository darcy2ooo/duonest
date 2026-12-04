// Sends a push notification to the caller's partner (the other member of the same home).
// Also: { status: true } reports how many phones each of the two has notifications on for, and { self: true } sends a test to the caller.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const { data: u } = await admin.auth.getUser(jwt);
    if (!u?.user) return new Response("unauthorized", { status: 401, headers: cors });

    const { title, body, tag, self, status } = await req.json();
    const { data: me } = await admin.from("members").select("home_id,slot").eq("user_id", u.user.id).single();
    if (!me) return new Response("no home", { status: 400, headers: cors });
    const { data: partner } = await admin.from("members").select("user_id,slot").eq("home_id", me.home_id).neq("slot", me.slot).maybeSingle();
    const json = (o: unknown) => new Response(JSON.stringify(o), { headers: { ...cors, "Content-Type": "application/json" } });
    // how many phones each of the two has switched notifications on for (counts only, no endpoints)
    if (status) {
      const n = async (id?: string) => id ? ((await admin.from("push_subs").select("endpoint", { count: "exact", head: true }).eq("user_id", id)).count || 0) : 0;
      return json({ me: await n(u.user.id), partner: await n(partner?.user_id) });
    }
    // a test notification to the caller's own phones, reporting what the push service answered
    if (self) {
      const errs: number[] = [];
      const sent = await pushTo(admin, [u.user.id], { title: "DuoNest 測試通知", body: "看到這則，代表這支手機收得到提醒", tag: "test" }, errs);
      return json({ sent, errs });
    }
    if (!partner) return new Response(JSON.stringify({ sent: 0 }), { headers: { ...cors, "Content-Type": "application/json" } });

    // respect the partner's "對方的動作" setting
    const { data: setEnt } = await admin.from("entities").select("data").eq("home_id", me.home_id).eq("kind", "settings").eq("deleted", false).limit(1).maybeSingle();
    const prefs = (setEnt?.data?.prefs || {})[partner.slot] || {};
    if (prefs.partner === false) return new Response(JSON.stringify({ sent: 0, muted: true }), { headers: { ...cors, "Content-Type": "application/json" } });

    const sent = await pushTo(admin, [partner.user_id], { title: String(title).slice(0, 60), body: String(body).slice(0, 160), tag: tag || "duonest" });
    return new Response(JSON.stringify({ sent }), { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(String(e), { status: 500, headers: cors });
  }
});

// deno-lint-ignore no-explicit-any
async function pushTo(admin: any, userIds: string[], payload: Record<string, string>, errs?: number[]) {
  const { data: keys } = await admin.from("app_secrets").select("k,v").in("k", ["vapid_public", "vapid_private", "vapid_subject"]);
  const kv = Object.fromEntries((keys || []).map((r: { k: string; v: string }) => [r.k, r.v]));
  webpush.setVapidDetails(kv.vapid_subject || "mailto:duonest@example.com", kv.vapid_public, kv.vapid_private);
  const { data: subs } = await admin.from("push_subs").select("endpoint,sub").in("user_id", userIds);
  let sent = 0;
  for (const s of subs || []) {
    try {
      await webpush.sendNotification(s.sub, JSON.stringify(payload));
      sent++;
    } catch (err) {
      // deno-lint-ignore no-explicit-any
      const code = (err as any)?.statusCode;
      if (errs) errs.push(Number(code) || 0);
      if (code === 404 || code === 410) await admin.from("push_subs").delete().eq("endpoint", s.endpoint);
    }
  }
  return sent;
}
