// Called by pg_cron every 5 minutes.
// 1. Plan reminders: a plan that starts in (lead, lead + 5] minutes (lead = 10 or 30, per plan) is pushed to both members once.
// 2. Daily summary: for each home whose summary time (Asia/Taipei) has just passed, sends each member a summary of
//    today's chores, low supplies, upcoming bills and tomorrow's plans. On Sundays it also sends the weekly recap and the "say thanks" nudge.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";

const TZ_OFFSET_MIN = 8 * 60; // Asia/Taipei, no DST

function taipeiNow() {
  const d = new Date(Date.now() + TZ_OFFSET_MIN * 60000);
  return { iso: d.toISOString().slice(0, 10), mins: d.getUTCHours() * 60 + d.getUTCMinutes(), dow: d.getUTCDay(), y: d.getUTCFullYear(), m: d.getUTCMonth(), day: d.getUTCDate() };
}
const dayNum = (iso: string) => Math.round(Date.parse(iso + "T00:00:00Z") / 864e5);
const isoOf = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10);
const hm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
// same rule as the app: a repeating plan is stored once and recurs weekly, every two weeks or monthly
// deno-lint-ignore no-explicit-any
function occurs(p: any, iso: string) {
  if ((p.ex || []).includes(iso)) return false;
  if (p.day === iso) return true;
  if (!p.rp || !p.day || iso < p.day) return false;
  const n = dayNum(iso) - dayNum(p.day);
  if (p.rp === "w") return n % 7 === 0;
  if (p.rp === "2w") return n % 14 === 0;
  if (p.rp === "m") { const d = new Date(iso + "T00:00:00Z"), last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); return d.getUTCDate() === Math.min(Number(p.day.slice(8, 10)), last); }
  return false;
}
// deno-lint-ignore no-explicit-any
const plansOn = (plans: any[], iso: string) => plans.filter((p) => occurs(p, iso) && !(p.rp ? (p.oks || []).includes(iso) : p.ok)).sort((a, b) => a.s - b.s);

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
    const { data: ents } = await admin.from("entities").select("id,kind,data").eq("home_id", h.id).eq("deleted", false).in("kind", ["settings", "chore", "supply", "bill", "plan"]);
    const set = (ents || []).find((e) => e.kind === "settings")?.data || {};
    const plans = (ents || []).filter((e) => e.kind === "plan").map((e) => ({ ...e.data, id: e.id }));
    let members: { user_id: string; slot: string; name: string }[] | null = null;
    const getMembers = async () => { if (!members) members = (await admin.from("members").select("user_id,slot,name").eq("home_id", h.id)).data || []; return members; };

    // plan reminders
    for (const p of plansOn(plans, now.iso)) {
      const lead = p.rm === undefined ? 10 : Number(p.rm);
      if (!lead) continue;
      const gap = Number(p.s) - now.mins; // minutes until it starts
      if (gap <= lead || gap > lead + 5) continue;
      const { error: dupP } = await admin.from("digest_log").insert({ home_id: h.id, day: now.iso, kind: `plan:${p.id}:${p.s}` });
      if (dupP) continue;
      const extra = [p.loc ? `地點：${p.loc}` : "", p.buy ? `要買：${p.buy}` : "", p.memo || ""].filter(Boolean).join("\n");
      for (const m of await getMembers()) {
        if (((set.prefs || {})[m.slot] || {}).plan === false) continue;
        pushed += await send(admin, m.user_id, { title: `${hm(Number(p.s))} ${p.t}`, body: `再 ${gap} 分鐘開始${extra ? "\n" + extra : ""}`, tag: `plan-${p.id}` });
      }
    }

    const [hh, mm] = String(set.digest || "20:00").split(":").map(Number);
    const target = hh * 60 + mm;
    if (now.mins < target || now.mins >= target + 15) continue;
    const { error: dup } = await admin.from("digest_log").insert({ home_id: h.id, day: now.iso, kind: "digest" });
    if (dup) continue; // already sent today

    await getMembers();
    // Sunday: how many chores each of the two ticked off in the last 7 days, for the weekly recap
    const week: Record<string, number> = {};
    if (now.dow === 0) {
      const { data: hist } = await admin.from("entities").select("data").eq("home_id", h.id).eq("deleted", false).eq("kind", "hist").gte("data->>day", isoOf(today - 6));
      for (const x of hist || []) if (x.data?.type === "chore" && x.data?.who) week[x.data.who] = (week[x.data.who] || 0) + 1;
    }
    const tomorrow = plansOn(plans, isoOf(today + 1));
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
      if (tomorrow.length && prefs.plan !== false) lines.push(`明天：${tomorrow.slice(0, 3).map((p) => `${hm(Number(p.s))} ${p.t}`).join("、")}${tomorrow.length > 3 ? "…" : ""}`);
      if (!lines.length) lines.push("今天的事都處理好了，辛苦了");
      pushed += await send(admin, m.user_id, { title: "DuoNest 今日摘要", body: lines.join("\n"), tag: "digest" });

      if (now.dow === 0 && prefs.chore !== false) {
        pushed += await send(admin, m.user_id, { title: "本週回顧", body: `${(members || []).map((x) => `${x.name} ${week[x.slot] || 0} 件`).join("、")}\n打開 DuoNest 看這週誰做了什麼`, tag: "recap" });
      }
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
