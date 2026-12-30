// 企业微信群机器人通知。生产与预发可以共用同一个群，标题行带请求 hostname 区分环境。
// 调用方经 ctx.waitUntil 推送，不拖慢回应；失败只记 log，不影响主流程。

export function notifyWecom(env, ctx, request, title, lines) {
  if (!ctx || !env.WECOM_WEBHOOK_URL) return;
  const host = new URL(request.url).hostname;
  ctx.waitUntil(send(env.WECOM_WEBHOOK_URL, [`${title} [${host}]`, ...lines].join("\n")));
}

// 企微 webhook 业务错误也回 200，要看 body 里的 errcode。
async function send(webhookUrl, text) {
  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ msgtype: "text", text: { content: text } }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || (data && data.errcode)) {
      console.error(`wecom notify failed: HTTP ${res.status} ${JSON.stringify(data)}`);
    }
  } catch (err) {
    console.error(`wecom notify failed: ${err}`);
  }
}
