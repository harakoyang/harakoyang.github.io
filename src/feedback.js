import { HttpError, json } from "./http.js";
import { requireUser, requireAdmin } from "./auth.js";

const MAX_CONTENT = 2000;
const HOURLY_QUOTA = 5;
const VALID_STATUS = ["new", "triaged", "done", "wontfix"];

export async function create(request, env, ctx) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => null);
  if (!body) throw new HttpError(400, "expected json body");

  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (!content) throw new HttpError(400, "content is required");
  if (content.length > MAX_CONTENT) throw new HttpError(400, `content exceeds ${MAX_CONTENT} chars`);

  // target 指反馈针对的目标，如 "M42" 或 "page:catalogue"，允许为空。
  const target = typeof body.target === "string" ? body.target.slice(0, 64) : null;

  // 限流按 feedback_submissions 計數：每次建立回報都在同一個 batch 裡記一筆，
  // 刪除回報不動這張表，刪掉的回報照樣佔配額。
  const now = Date.now();
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM feedback_submissions WHERE user_id = ? AND created_at > ?"
  )
    .bind(user.id, now - 3600_000)
    .first();
  if (recent.n >= HOURLY_QUOTA) {
    // 滾動視窗：配額在「視窗內最早一筆」滿一小時滑出視窗後恢復。
    // 倒數第 HOURLY_QUOTA 筆（OFFSET 配額-1）就是目前擋門的那筆。
    const blocking = await env.DB.prepare(
      `SELECT created_at FROM feedback_submissions WHERE user_id = ?
       ORDER BY created_at DESC LIMIT 1 OFFSET ?`
    )
      .bind(user.id, HOURLY_QUOTA - 1)
      .first();
    const retryAfter = blocking
      ? Math.max(1, Math.ceil((blocking.created_at + 3600_000 - now) / 1000))
      : 3600;
    throw new HttpError(429, "too many submissions, try later", { retry_after: retryAfter });
  }

  const [inserted] = await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO feedback (user_id, target, content, created_at) VALUES (?, ?, ?, ?) RETURNING id"
    ).bind(user.id, target, content, now),
    env.DB.prepare("INSERT INTO feedback_submissions (user_id, created_at) VALUES (?, ?)").bind(user.id, now),
  ]);
  const id = inserted.results[0].id;

  // 企微群通知放 waitUntil：不拖慢回應，推送失敗只記 log，不影響提交本身。
  // 帶上請求來源 hostname：生產與預發共用同一個群機器人，靠這個區分環境。
  if (ctx && env.WECOM_WEBHOOK_URL) {
    const host = new URL(request.url).hostname;
    ctx.waitUntil(notifyWecom(env, { id, login: user.login, target, content, host }));
  }

  return json({ id }, { status: 201 });
}

// 企微群機器人 text 消息上限 2048 bytes，中文佔 3 bytes，內容截斷到 500 字保底。
async function notifyWecom(env, { id, login, target, content, host }) {
  const excerpt = content.length > 500 ? content.slice(0, 500) + "…" : content;
  const text =
    `新回报 #${id} [${host}]\n用户：${login}\n目标：${target || "-"}\n内容：${excerpt}`;
  try {
    const res = await fetch(env.WECOM_WEBHOOK_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ msgtype: "text", text: { content: text } }),
    });
    // 企微 webhook 業務錯誤也回 200，要看 body 裡的 errcode。
    const data = await res.json().catch(() => null);
    if (!res.ok || (data && data.errcode)) {
      console.error(`wecom notify failed: HTTP ${res.status} ${JSON.stringify(data)}`);
    }
  } catch (err) {
    console.error(`wecom notify failed: ${err}`);
  }
}

export async function listMine(request, env) {
  const user = await requireUser(request, env);
  const { results } = await env.DB.prepare(
    `SELECT id, target, content, status, created_at
     FROM feedback WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`
  )
    .bind(user.id)
    .all();
  return json({ items: results });
}

// 移除自己的回報：WHERE 同時限定 id 與 user_id。「不存在」與「不是本人的」
// 都回同一個 404，不區分 403，避免讓呼叫方試探出某 id 是否屬於他人。
export async function remove(request, env, id) {
  const user = await requireUser(request, env);
  const result = await env.DB.prepare(
    "DELETE FROM feedback WHERE id = ? AND user_id = ?"
  )
    .bind(id, user.id)
    .run();
  if (!result.meta.changes) throw new HttpError(404, "feedback not found");

  return json({ ok: true, id });
}

export async function listAll(request, env, url) {
  await requireAdmin(request, env);
  const status = url.searchParams.get("status") || "new";
  if (!VALID_STATUS.includes(status)) throw new HttpError(400, "unknown status");

  const { results } = await env.DB.prepare(
    `SELECT f.id, f.target, f.content, f.status, f.created_at, u.login
     FROM feedback f JOIN users u ON u.id = f.user_id
     WHERE f.status = ? ORDER BY f.created_at DESC LIMIT 200`
  )
    .bind(status)
    .all();
  return json({ items: results });
}

export async function updateStatus(request, env, id) {
  await requireAdmin(request, env);
  const body = await request.json().catch(() => null);
  const status = body && body.status;
  if (!VALID_STATUS.includes(status)) throw new HttpError(400, "unknown status");

  const result = await env.DB.prepare(
    "UPDATE feedback SET status = ?, reviewed_at = ? WHERE id = ?"
  )
    .bind(status, Date.now(), id)
    .run();
  if (!result.meta.changes) throw new HttpError(404, "feedback not found");

  return json({ id, status });
}
