import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { ApiError, adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { ACTIONS } from "@/lib/activityActions";

export interface Actor {
  uid: string;
  name: string;
  email: string;
  role: string;
}

// Remembers who a person is for a few minutes, so every heartbeat does not read the database
const cache = new Map<string, { actor: Actor; at: number }>();
const TTL = 5 * 60_000;

export function forgetActor(uid: string) {
  cache.delete(uid);
}

export async function actorFor(uid: string): Promise<Actor> {
  const hit = cache.get(uid);
  if (hit && Date.now() - hit.at < TTL) return hit.actor;

  const snap = await adminDb().collection("users").doc(uid).get();
  const data = snap.data();
  if (!snap.exists || data?.active === false) {
    throw new ApiError(403, "This account is not active.");
  }
  const actor: Actor = {
    uid,
    name: data?.displayName ?? data?.email ?? "Unknown",
    email: data?.email ?? "",
    role: data?.role ?? "sales_rep",
  };
  cache.set(uid, { actor, at: Date.now() });
  return actor;
}

/** Any signed-in, active staff member. */
export async function requireUser(req: NextRequest): Promise<Actor> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new ApiError(401, "You are not signed in.");

  let uid: string;
  try {
    uid = (await adminAuth().verifyIdToken(token)).uid;
  } catch {
    throw new ApiError(401, "Your session has expired. Please sign in again.");
  }
  return actorFor(uid);
}

function clip(value: unknown, max: number): string | null {
  const text = String(value ?? "").trim();
  return text ? text.slice(0, max) : null;
}

export function clientInfo(req: NextRequest) {
  const forwarded = req.headers.get("x-forwarded-for") ?? "";
  const ip = forwarded.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;
  const agent = req.headers.get("user-agent") ?? "";
  const device = /Mobi|Android|iPhone|iPad/i.test(agent) ? "Mobile" : "Desktop";
  return { ip, device };
}

interface LogOptions {
  req?: NextRequest;
  targetType?: string;
  targetId?: string;
  targetLabel?: string;
  details?: string;
}

/** Writes one line to the activity log. A failure here never breaks the real action. */
export async function writeLog(actor: Actor, action: string, opts: LogOptions = {}) {
  if (!ACTIONS[action]) return;
  try {
    const info = opts.req ? clientInfo(opts.req) : { ip: null, device: null };
    await adminDb().collection("activityLogs").add({
      uid: actor.uid,
      name: actor.name,
      email: actor.email,
      role: actor.role,
      action,
      category: ACTIONS[action].category,
      targetType: clip(opts.targetType, 30),
      targetId: clip(opts.targetId, 80),
      targetLabel: clip(opts.targetLabel, 140),
      details: clip(opts.details, 300),
      ip: info.ip,
      device: info.device,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.error("Could not write activity log:", err);
  }
}