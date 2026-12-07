import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import {
  ApiError, LAST_ADMIN_MESSAGE, ROLES, adminAuth, adminDb,
  errorResponse, otherActiveAdmins, requireAdmin,
} from "@/lib/firebaseAdmin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface Ctx {
  params: { uid: string };
}

/** Edit details, change role, activate or deactivate, set a new password. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const callerUid = await requireAdmin(req);
    const uid = params.uid;
    const isSelf = uid === callerUid;
    const body = await req.json().catch(() => ({}));

    const ref = adminDb().collection("users").doc(uid);
    const snap = await ref.get();
    if (!snap.exists) throw new ApiError(404, "That account no longer exists.");
    const current = snap.data() as any;

    const authUpdate: Record<string, any> = {};
    const profile: Record<string, any> = {};

    if (body.displayName !== undefined) {
      const name = String(body.displayName).trim();
      if (name.length < 2 || name.length > 80) throw new ApiError(400, "Enter the person's full name.");
      profile.displayName = name;
      authUpdate.displayName = name;
    }

    if (body.phone !== undefined) {
      const phone = String(body.phone ?? "").trim();
      if (phone) {
        const digits = phone.replace(/\D/g, "");
        if (digits.length < 9 || digits.length > 12) throw new ApiError(400, "Enter a valid phone number.");
      }
      profile.phone = phone || null;
    }

    if (body.email !== undefined) {
      const email = String(body.email).trim().toLowerCase();
      if (email !== String(current.email ?? "").toLowerCase()) {
        if (!EMAIL.test(email)) throw new ApiError(400, "Enter a valid email address.");
        profile.email = email;
        authUpdate.email = email;
      }
    }

    if (body.role !== undefined && body.role !== current.role) {
      if (!ROLES.includes(body.role)) throw new ApiError(400, "Choose a valid role.");
      if (isSelf) throw new ApiError(400, "You cannot change your own role.");
      if (current.role === "admin" && (await otherActiveAdmins(uid)) === 0) {
        throw new ApiError(400, LAST_ADMIN_MESSAGE);
      }
      profile.role = body.role;
    }

    const wasActive = current.active !== false;
    if (body.active !== undefined && !!body.active !== wasActive) {
      const nextActive = !!body.active;
      if (!nextActive) {
        if (isSelf) throw new ApiError(400, "You cannot deactivate your own account.");
        if (current.role === "admin" && (await otherActiveAdmins(uid)) === 0) {
          throw new ApiError(400, LAST_ADMIN_MESSAGE);
        }
      }
      profile.active = nextActive;
      authUpdate.disabled = !nextActive;
    }

    if (body.newPassword) {
      const password = String(body.newPassword);
      if (password.length < 6) throw new ApiError(400, "The password must be at least 6 characters.");
      authUpdate.password = password;
    }

    if (Object.keys(authUpdate).length > 0) {
      await adminAuth().updateUser(uid, authUpdate);
    }

    // End their other sessions when they are deactivated or their password is reset
    if (!isSelf && (profile.active === false || authUpdate.password)) {
      await adminAuth().revokeRefreshTokens(uid);
    }

    if (Object.keys(profile).length > 0) {
      await ref.update({ ...profile, updatedAt: FieldValue.serverTimestamp() });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}

/** Remove the login and the profile. Invoices and other records stay. */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const callerUid = await requireAdmin(req);
    const uid = params.uid;

    if (uid === callerUid) throw new ApiError(400, "You cannot delete your own account.");

    const ref = adminDb().collection("users").doc(uid);
    const snap = await ref.get();
    const current = snap.data() as any;

    if (current?.role === "admin" && (await otherActiveAdmins(uid)) === 0) {
      throw new ApiError(400, LAST_ADMIN_MESSAGE);
    }

    try {
      await adminAuth().deleteUser(uid);
    } catch (err: any) {
      // A profile can exist without a login. Carry on and clean it up.
      if (err?.code !== "auth/user-not-found") throw err;
    }

    await ref.delete();
    await adminDb().collection("alertSettings").doc(uid).delete().catch(() => {});

    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}