import { auth } from "@/lib/firebase";

interface Target {
  type?: string;
  id?: string;
  label?: string;
}

async function authedPost(url: string, body: unknown): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const token = await user.getIdToken();
  await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    keepalive: true, // still completes if the page changes straight after
  });
}

/** Records something a person just did. Runs in the background and never blocks. */
export function logActivity(action: string, target?: Target, details?: string): void {
  authedPost("/api/activity", {
    action,
    targetType: target?.type,
    targetId: target?.id,
    targetLabel: target?.label,
    details,
  }).catch(err => console.warn("Could not record activity:", err));
}

export function sendHeartbeat(body: {
  page: string;
  state: "active" | "idle";
  first: boolean;
}): void {
  authedPost("/api/presence", body).catch(() => {});
}

/** Call just before signing out, so the live page shows them offline straight away. */
export async function endSession(): Promise<void> {
  try {
    await Promise.race([
      authedPost("/api/presence", { leaving: true }),
      new Promise<void>(resolve => setTimeout(resolve, 2000)),
    ]);
  } catch {
    // Signing out matters more than this
  }
}