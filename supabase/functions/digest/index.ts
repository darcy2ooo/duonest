// Called by pg_cron every 15 minutes. For each home whose summary time (Asia/Taipei) falls in
// the current 15-minute window, sends each member a summary of today's chores, low supplies and
// upcoming bills. On Sundays it also sends the weekly "say thanks" nudge.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";

const TZ_OFFSET_MIN = 8 * 60; // Asia/Taipei, no DST

function taipeiNow() {
  const d = new Date(Date.now() + TZ_OFFSET_MIN * 60000);
  return { iso: d.toISOString().slice(0, 10), mins: d.getUTCHours() * 60 + d.getUTCMinutes(), dow: d.getUTCDay(), y: d.getUTCFullYear(), m: d.getUTCMonth(), day: d.getUTCDate() };
}
const dayNum = (iso: string) => Math.round(Date.parse(iso + "T00:00:00Z") / 864e5);

Deno.serve(async (req) => {
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: sec } = await admin.from("app_secrets").select("k,v");
  const kv = Object.fromEntries((sec || []).map((r: { k: string; v: string }) => [r.k, r.v]));
  if (req.headers.get("x-cron-secret") !== kv.cron_secret) return new Response("forbidden", { status: 403 });
  webpush.setVapidDetails(kv.vapid_subject || "mailto:duonest@example.com", kv.vapid_public, kv.vapid_private);

  const now = taipeiNow();
  const today = dayNum(now.iso);
  const { data: homes } = await admin.from("homes").select("id");
  let pushed = 0;
  for (const h of homes || []) {
    const { data: ents } = await admin.from("entities").select("kind,data").eq("home_id", h.id).eq("deleted", false).in("kind", ["settings", "chore", "supply", "bill"]);
    const set = (ents || []).find((e) => e.kind === "settings")?.data || {};
    const [hh, mm] = String(set.digest || "20:00").split(":").map(Number);
    const target = hh * 60 + mm;
    if (now.mins < target || now.mins >= target + 15) continue;
    const { error: dup } = await admin.from("digest_log").insert({ home_id: h.id, day: now.iso, kind: "digest" });
    if (dup) continue; // already sent today

    const { data: members } = await admin.from("members").select("user_id,slot,name").eq("home_id", h.id);
    const chores = (ents || []).filter((e) => e.kind === "chore").map((e) => e.data);
    const supplies = (ents || []).filter((e) => e.kind === "supply").map((e) => e.data);
    const bills = (ents || []).filter((e) => e.kind === "bill").map((e) => e.data);
    const billDays = Number(set.bill || 3);
    const ym = `${now.y}-${String(now.m + 1).padStart(2, "0")}`;

    for (const m of members || []) {
      const prefs = (set.prefs || {})[m.slot] || {};
      const lines: string[] = [];
      if (prefs.chore !== false) {
        const due = chores.filter((c) => c.next && dayNum(c.next) <= today && (c.owner === m.slot || !c.owner));
        if (due.length) lines.push(`家事還有 ${due.length} 件：${due.slice(0, 3).map((c) => c.t).join("、")}${due.length > 3 ? "…" : ""}`);
      }
      if (prefs.supply !== false) {
        const low = supplies.filter((s) => s.lastAt && Number(s.every) - (today - dayNum(s.lastAt)) <= 3);
        if (low.length) lines.push(`快用完：${low.map((s) => s.t).join("、")}`);
      }
      const soon = bills.filter((b) => {
        if (b.paidMonth === ym) return false;
        const left = Number(b.day) - now.day;
        return left >= 0 && left <= billDays;
      });
      if (soon.length) lines.push(`快繳費：${soon.map((b) => b.t).join("、")}`);
      if (!lines.length) lines.push("今天的事都處理好了，辛苦了");
      pushed += await send(admin, m.user_id, { title: "DuoNest 今日摘要", body: lines.join("\n"), tag: "digest" });

      if (now.dow === 0 && prefs.thanks !== false) {
        const partner = (members || []).find((x) => x.slot !== m.slot);
        if (partner) pushed += await send(admin, m.user_id, { title: "這週想謝謝什麼？", body: `花 10 秒送 ${partner.name} 一枚感謝章吧`, tag: "thanks" });
      }
    }
  }
  return new Response(JSON.stringify({ pushed }), { headers: { "Content-Type": "application/json" } });
});

// deno-lint-ignore no-explicit-any
async function send(admin: any, userId: string, payload: Record<string, string>) {
  const { data: subs } = await admin.from("push_subs").select("endpoint,sub").eq("user_id", userId);
  let n = 0;
  for (const s of subs || []) {
    try {
      await webpush.sendNotification(s.sub, JSON.stringify(payload));
      n++;
    } catch (err) {
      // deno-lint-ignore no-explicit-any
      const code = (err as any)?.statusCode;
      if (code === 404 || code === 410) await admin.from("push_subs").delete().eq("endpoint", s.endpoint);
    }
  }
  return n;
}
