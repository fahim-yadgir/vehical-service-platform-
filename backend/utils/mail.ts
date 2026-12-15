import { getCloudflareContext } from "@opennextjs/cloudflare";

// Email bhejne ki ek hi jagah. Abhi Resend (resend.com) ke liye likha hai; provider badalna ho to sirf `deliver` badlo.
// Secrets: RESEND_API_KEY aur MAIL_FROM (jaise "AutoServe <no-reply@tumhara-domain.com>").
// Local: .dev.vars file me rakho. Production: `npx wrangler secret put RESEND_API_KEY` (aur MAIL_FROM).

type MailEnv = { RESEND_API_KEY?: string; MAIL_FROM?: string };

const mailEnv = () => getCloudflareContext().env as unknown as MailEnv;

const isConfigured = () => {
  const { RESEND_API_KEY, MAIL_FROM } = mailEnv();
  return !!RESEND_API_KEY && !!MAIL_FROM;
};

/** Production me bina provider ke mail nahi ja sakti. Local me console me dikhti hai. */
export const isMailAvailable = () => isConfigured() || process.env.NODE_ENV !== "production";

async function deliver(to: string, subject: string, text: string) {
  const { RESEND_API_KEY, MAIL_FROM } = mailEnv();
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: MAIL_FROM, to: [to], subject, text }),
  });
  if (!res.ok) throw new Error(`Mail provider error ${res.status}: ${await res.text()}`);
}

export async function sendMail(to: string, subject: string, text: string) {
  if (isConfigured()) return deliver(to, subject, text);
  // Local development: mail terminal me dikhti hai.
  console.log(`\n[DEV MAIL] to ${to}\nSubject: ${subject}\n${text}\n`);
}
