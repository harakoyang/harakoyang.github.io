// 寄信走 QQ 邮箱 SMTP（worker-mailer + Cloudflare TCP sockets）。
// 未設定 SMTP_USER 或 SMTP_PASS，或寄送失敗時回 false，呼叫端據此中止並回 502。
import { LogLevel, WorkerMailer } from "worker-mailer";

export async function sendEmail(env, { to, subject, text, html }) {
  if (!env.SMTP_USER || !env.SMTP_PASS) return false;

  try {
    await WorkerMailer.send(
      {
        host: "smtp.qq.com",
        port: 465,
        secure: true,
        credentials: { username: env.SMTP_USER, password: env.SMTP_PASS },
        authType: ["plain", "login"],
        logLevel: LogLevel.WARN,
      },
      {
        from: env.SMTP_USER,
        to,
        subject,
        text,
        html,
      }
    );
    return true;
  } catch (err) {
    console.error(`smtp send failed: ${err}`);
    return false;
  }
}
