import { HttpError, json } from "./http.js";
import * as auth from "./auth.js";
import * as feedback from "./feedback.js";

// Pages Function 只挂在 /api/*。静态文件由 Pages 从 public/ 直接发出，
// 不会进到这里。
export async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);

  if (!url.pathname.startsWith("/api/")) {
    return new Response("Not found", { status: 404 });
  }

  try {
    return await route(request, env, url, ctx);
  } catch (err) {
    if (err instanceof HttpError) {
      const init = { status: err.status };
      if (err.details && typeof err.details.retry_after === "number") {
        // Retry-After 是標準頭，值為秒；內容同步放進 JSON 方便前端直接讀。
        init.headers = { "retry-after": String(err.details.retry_after) };
      }
      return json({ error: err.message, ...(err.details || {}) }, init);
    }
    console.error(err);
    return json({ error: "internal error" }, { status: 500 });
  }
}

async function route(request, env, url, ctx) {
  const path = url.pathname;
  const method = request.method;

  // Legacy bare path 保持指向 github，兼容现有 OAuth App 注册的无后缀 callback URL
  if (method === "GET" && path === "/api/auth/login") return auth.login(request, env, "github", { legacy: true });
  if (method === "GET" && path === "/api/auth/callback") return auth.callback(request, env, url, "github", ctx);

  // Provider-specific 路径：白名单正则避免路径穿越
  const loginMatch = path.match(/^\/api\/auth\/login\/(github|google)$/);
  if (method === "GET" && loginMatch) return auth.login(request, env, loginMatch[1]);

  const callbackMatch = path.match(/^\/api\/auth\/callback\/(github|google)$/);
  if (method === "GET" && callbackMatch) return auth.callback(request, env, url, callbackMatch[1], ctx);

  // 站內信箱註冊/登入：GET /api/auth/login 仍是 GitHub legacy 跳轉，
  // 這兩條只收 POST，方法不同互不衝突。
  if (method === "POST" && path === "/api/auth/register") return auth.register(request, env, ctx);
  if (method === "POST" && path === "/api/auth/login") return auth.passwordLogin(request, env, ctx);
  if (method === "POST" && path === "/api/auth/change-password") return auth.changePassword(request, env);
  if (method === "POST" && path === "/api/auth/reset-password/check") return auth.resetCheck(request, env);
  if (method === "POST" && path === "/api/auth/reset-password/send") return auth.resetSend(request, env);
  if (method === "POST" && path === "/api/auth/reset-password/confirm") {
    return auth.resetConfirm(request, env, ctx);
  }

  // 前端拉取已配置的 provider 列表，按需显示登录按钮
  if (method === "GET" && path === "/api/auth/providers") return auth.providers(request, env);
  if (method === "POST" && path === "/api/auth/logout") return auth.logout(request, env);
  if (method === "GET" && path === "/api/me") return auth.me(request, env);

  if (path === "/api/feedback") {
    if (method === "POST") return feedback.create(request, env, ctx);
    if (method === "GET") return feedback.listMine(request, env);
  }
  const mineMatch = path.match(/^\/api\/feedback\/(\d+)$/);
  if (method === "DELETE" && mineMatch) {
    return feedback.remove(request, env, Number(mineMatch[1]));
  }

  if (method === "GET" && path === "/api/admin/feedback") return feedback.listAll(request, env, url);

  const statusMatch = path.match(/^\/api\/admin\/feedback\/(\d+)$/);
  if (method === "PATCH" && statusMatch) {
    return feedback.updateStatus(request, env, Number(statusMatch[1]));
  }

  throw new HttpError(404, "no such endpoint");
}
