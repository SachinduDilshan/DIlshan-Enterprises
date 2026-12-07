import { auth } from "@/lib/firebase";

export async function adminFetch<T = any>(url: string, init: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("You are not signed in.");

  const token = await user.getIdToken();

  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    throw new Error("Could not reach the server. Check your internet connection and try again.");
  }

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    // The reply was not JSON
  }

  if (!res.ok) throw new Error(data?.error ?? "The request failed.");
  return data as T;
}