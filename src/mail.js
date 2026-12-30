// 寄信一律走 Resend。未設定 RESEND_API_KEY 或 MAIL_FROM，或寄送失敗時回 false，
// 由呼叫端回 502。

export async function sendEmail(env, { to, subject, text, html }) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) return false;

  const body = { from: env.MAIL_FROM, to, subject };
  if (text) body.text = text;
  if (html) body.html = html;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      console.error(`resend failed: ${res.status} ${await res.text()}`);
      return false;
    }
    return true;
  } catch (err) {
    console.error(`resend failed: ${err}`);
    return false;
  }
}
