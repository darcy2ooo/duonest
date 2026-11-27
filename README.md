# DuoNest

兩個人的家務、補貨、繳費提醒、集點卡與便利貼。iPhone 用 Safari 打開，按「分享 → 加入主畫面」即可像 App 一樣使用。

- 前端：純 HTML/CSS/JS（PWA），放在 GitHub Pages
- 後端：Supabase（資料、配對登入、即時同步、照片、推播）
- `supabase/schema.sql`：資料表與權限
- `supabase/functions/notify`：對方動作的即時通知
- `supabase/functions/digest`：每日摘要（pg_cron 每 5 分鐘呼叫一次，含行程提醒）
