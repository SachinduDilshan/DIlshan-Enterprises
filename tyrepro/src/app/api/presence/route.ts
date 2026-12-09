import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb, errorResponse } from "@/lib/firebaseAdmin";
import { clientInfo, requireUser, writeLog } from "@/lib/activityServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NEW_SESSION_AFTER = 10 * 60_000;

export async function POST(req: NextRequest) {
  try {
    const actor = await requireUser(req);
    const body = await req.json().catch(() => ({}));
    const ref = adminDb().collection("presence").doc(actor.uid);

    // Signing out: mark them offline straight away
    if (body.leaving === true) {
      await ref.set(
        { state: "offline", page: null, lastSeen: FieldValue.serverTimestamp() },
        { merge: true }
      );
      await writeLog(actor, "session.end", { req });
      return NextResponse.json({ ok: true });
    }

    const update: Record<string, any> = {
      uid: actor.uid,
      name: actor.name,
      email: actor.email,
      role: actor.role,
      page: String(body.page ?? "").slice(0, 120),
      state: body.state === "idle" ? "idle" : "active",
      device: clientInfo(req).device,
      lastSeen: FieldValue.serverTimestamp(),
    };

    // The first beat after the app opens decides if this is a new session
    if (body.first === true) {
      const prev = (await ref.get()).data();
      const prevSeen = prev?.lastSeen?.toMillis?.() ?? 0;
      const fresh = !prev || prev.state === "offline" || Date.now() - prevSeen > NEW_SESSION_AFTER;
      if (fresh) {
        update.sessionStart = FieldValue.serverTimestamp();
        await writeLog(actor, "session.start", { req });
      }
    }

    await ref.set(update, { merge: true });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}