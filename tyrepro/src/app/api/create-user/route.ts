import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import {
  ApiError, ROLES, adminAuth, adminDb, errorResponse, requireAdmin,
} from "@/lib/firebaseAdmin";
import { actorFor, writeLog } from "@/lib/activityServer";
import { ROLE_NAME } from "@/lib/activityActions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  try {
    const callerUid = await requireAdmin(req);

    const body = await req.json().catch(() => ({}));
    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const phone = String(body.phone ?? "").trim();
    const role = String(body.role ?? "");
    const password = String(body.password ?? "");

    if (name.length < 2) throw new ApiError(400, "Enter the person's full name.");
    if (!EMAIL.test(email)) throw new ApiError(400, "Enter a valid email address.");
    if (!ROLES.includes(role as (typeof ROLES)[number])) throw new ApiError(400, "Choose a role.");
    if (password.length < 6) throw new ApiError(400, "The password must be at least 6 characters.");
    if (phone) {
      const digits = phone.replace(/\D/g, "");
      if (digits.length < 9 || digits.length > 12) throw new ApiError(400, "Enter a valid phone number.");
    }

    const user = await adminAuth().createUser({
      email,
      password,
      displayName: name,
      disabled: false,
    });

    try {
      await adminDb().collection("users").doc(user.uid).set({
        uid: user.uid,
        email,
        displayName: name,
        phone: phone || null,
        role,
        active: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } catch (err) {
      // Do not leave a login with no profile behind
      await adminAuth().deleteUser(user.uid).catch(() => {});
      throw err;
    }

    await writeLog(await actorFor(callerUid), "staff.create", {
      req,
      targetType: "staff",
      targetId: user.uid,
      targetLabel: `${name} (${email})`,
      details: `Role: ${ROLE_NAME[role] ?? role}`,
    });

    return NextResponse.json({ uid: user.uid });
  } catch (err) {
    return errorResponse(err);
  }
}