/** Manager ya staff apna name/email server par save karta hai (mobile login hai, wo yahan se nahi badalta). */
export async function saveMyProfile(input: { name: string; email?: string }) {
  const res = await fetch("/api/auth/profile", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: input.name, email: input.email ?? "" }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(body.error ?? "Could not save your details.");
}
