import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";

export const ROLES = ["admin", "sales_rep", "driver"] as const;

function app() {
  if (getApps().length) return getApps()[0];

  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error("Firebase Admin environment variables are missing.");
  }
  return initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
}

export const adminAuth = () => getAuth(app());
export const adminDb = () => getFirestore(app());

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const AUTH_ERRORS: Record<string, [number, string]> = {
  "auth/email-already-exists": [409, "That email address is already used by another account."],
  "auth/invalid-email": [400, "Enter a valid email address."],
  "auth/invalid-password": [400, "The password must be at least 6 characters."],
  "auth/user-not-found": [404, "That account no longer exists."],
};

export function errorResponse(err: unknown) {
  if (err instanceof ApiError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error("API error:", err);
  const code = (err as any)?.code as string | undefined;
  if (code && AUTH_ERRORS[code]) {
    const [status, message] = AUTH_ERRORS[code];
    return NextResponse.json({ error: message }, { status });
  }
  return NextResponse.json(
    { error: "Something went wrong on the server. Please try again." },
    { status: 500 }
  );
}

/** Returns the caller's uid, or throws if they are not a signed-in, active admin. */
export async function requireAdmin(req: NextRequest): Promise<string> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new ApiError(401, "You are not signed in.");

  let uid: string;
  try {
    uid = (await adminAuth().verifyIdToken(token, true)).uid;
  } catch {
    throw new ApiError(401, "Your session has expired. Please sign in again.");
  }

  const snap = await adminDb().collection("users").doc(uid).get();
  const data = snap.data();
  if (!snap.exists || data?.role !== "admin" || data?.active === false) {
    throw new ApiError(403, "Only an active admin can do this.");
  }
  return uid;
}

/** How many active admins exist apart from the given account. */
export async function otherActiveAdmins(excludeUid: string): Promise<number> {
  const snap = await adminDb().collection("users").where("role", "==", "admin").get();
  return snap.docs.filter(d => d.id !== excludeUid && d.data().active !== false).length;
}

export const LAST_ADMIN_MESSAGE =
  "At least one active admin is needed. Make someone else an admin first.";