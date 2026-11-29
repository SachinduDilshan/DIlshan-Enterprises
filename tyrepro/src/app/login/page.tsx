"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword } from "firebase/auth";
import { ArrowRight } from "lucide-react";
import { auth } from "@/lib/firebase";
import { Logo, LogoMark } from "@/components/ui/Logo";

const BANNER = "Images/ceat-dilshan-banner.png";
const BANNER_POSITION = "50% 42%";

const FEATURES = [
  "Invoices and payments",
  "Cheque tracking",
  "Stock by warehouse",
  "UC returns and dispatch",
];

const ERROR_TEXT: Record<string, string> = {
  "auth/invalid-credential": "Incorrect email or password. Check both and try again.",
  "auth/user-not-found": "Incorrect email or password. Check both and try again.",
  "auth/wrong-password": "Incorrect email or password. Check both and try again.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/user-disabled": "This account has been disabled. Contact your administrator.",
  "auth/too-many-requests": "Too many attempts. Wait a few minutes and try again.",
  "auth/network-request-failed": "No internet connection. Check your network and try again.",
};

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;

    const trimmed = email.trim();
    if (!trimmed || !password) {
      setError("Enter your email and password.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      await signInWithEmailAndPassword(auth, trimmed, password);
      router.replace("/dashboard");
    } catch (err: any) {
      setError(ERROR_TEXT[err?.code] ?? "Could not sign in. Please try again.");
      setLoading(false);
    }
  }

  function checkCaps(e: React.KeyboardEvent<HTMLInputElement>) {
    setCapsOn(e.getModifierState("CapsLock"));
  }

  const inputClass = (invalid: boolean) =>
    `h-11 w-full rounded-lg border bg-white px-3 text-base text-gray-900 placeholder:text-gray-500 focus:outline-none focus:ring-2 sm:text-sm ${invalid
      ? "border-red-400 focus:border-red-500 focus:ring-red-100"
      : "border-gray-300 focus:border-brand-500 focus:ring-brand-100"
    }`;

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">

      {/* Phone and tablet: picture strip with the logo */}
      <header className="relative h-40 overflow-hidden bg-[#2D2B55] lg:hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={BANNER}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover"
          style={{ objectPosition: BANNER_POSITION }}
        />
        <div
          className="absolute inset-0"
          style={{ background: "linear-gradient(to top, rgba(22,21,47,0.8), rgba(22,21,47,0.05))" }}
        />
        <div className="relative flex h-full items-end p-5">
          <Logo variant="white" size={44} />
        </div>
      </header>

      {/* Desktop: picture panel */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#2D2B55] p-10 text-white lg:flex lg:w-[46%] xl:w-1/2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={BANNER}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover"
          style={{ objectPosition: BANNER_POSITION }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(to bottom, rgba(22,21,47,0.55) 0%, rgba(22,21,47,0) 35%, rgba(22,21,47,0) 55%, rgba(22,21,47,0.9) 100%)",
          }}
        />

        <p className="relative text-xs font-medium uppercase tracking-[0.25em] text-white/90">
          PulseCore by Serendib Pulse
        </p>

        <div className="relative">
          <p className="text-3xl font-semibold tracking-tight xl:text-4xl">Dealership management</p>
          <p className="mt-2 text-sm text-white/85">
            Authorized CEAT Tyre Dealer, Anuradhapura, Sri Lanka
          </p>
          <ul className="mt-8 grid grid-cols-2 gap-x-8 gap-y-3 border-t border-white/25 pt-6 text-sm text-white/90">
            {FEATURES.map(f => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      </aside>

      {/* Form side */}
      <main className="relative flex flex-1 flex-col overflow-hidden bg-[#F7F8FC] px-6 py-8 sm:px-10">

        {/* Faint tyre-ring watermark (desktop only) */}
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -right-40 hidden opacity-[0.05] lg:block">
          <LogoMark size={560} />
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute -left-32 -top-32 hidden opacity-[0.035] lg:block">
          <LogoMark size={360} />
        </div>

        <div className="relative z-10 flex flex-1 flex-col items-center justify-center py-6">

          {/* Logo above the card (desktop only, phones show it in the strip) */}
          <div className="mb-8 hidden lg:block">
            <Logo variant="color" size={56} />
          </div>

          <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-9">
            <h1 className="text-2xl font-semibold tracking-tight text-gray-900">Sign in</h1>
            <p className="mt-1.5 text-sm text-gray-600">
              Use the account your administrator created for you.
            </p>

            <form onSubmit={handleSubmit} noValidate className="mt-7 space-y-5">
              <div>
                <label htmlFor="login-email" className="mb-1.5 block text-sm font-medium text-gray-700">
                  Email address
                </label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoFocus
                  value={email}
                  onChange={e => { setEmail(e.target.value); setError(""); }}
                  placeholder="name@example.com"
                  aria-invalid={!!error}
                  aria-describedby={error ? "login-error" : undefined}
                  className={inputClass(!!error)}
                />
              </div>

              <div>
                <label htmlFor="login-password" className="mb-1.5 block text-sm font-medium text-gray-700">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    name="password"
                    type={showPass ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={e => { setPassword(e.target.value); setError(""); }}
                    onKeyDown={checkCaps}
                    onKeyUp={checkCaps}
                    placeholder="Enter your password"
                    aria-invalid={!!error}
                    aria-describedby={error ? "login-error" : undefined}
                    className={`${inputClass(!!error)} pr-16`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(v => !v)}
                    aria-pressed={showPass}
                    className="absolute right-1 top-1/2 h-9 -translate-y-1/2 rounded-md px-3 text-sm font-medium text-brand-700 hover:bg-gray-100"
                  >
                    {showPass ? "Hide" : "Show"}
                  </button>
                </div>
                {capsOn && (
                  <p className="mt-1.5 text-xs text-amber-800">Caps Lock is on.</p>
                )}
              </div>

              {error && (
                <div
                  id="login-error"
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand-600 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {loading ? (
                  <>
                    <span
                      className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                      aria-hidden="true"
                    />
                    Signing in...
                  </>
                ) : (
                  <>
                    Sign in
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </form>
          </div>

          <p className="mt-6 max-w-md text-center text-sm text-gray-600">
            Forgot your password or need an account? Ask your administrator.
          </p>
        </div>

        <footer className="relative z-10 mt-8 text-center">

          {/* Product branding */}
          <div className="flex flex-col items-center gap-1">
            <p className="text-sm font-semibold tracking-tight text-gray-800">
              PulseCore
            </p>

            <p className="text-xs text-gray-500">
              The core of your business.
            </p>

            <p className="mt-0.5 text-[11px] text-gray-400">
              A unified business management platform
              <span className="mx-1">·</span>
              <span className="font-medium text-gray-500">
                Serendib Pulse
              </span>
            </p>
          </div>

          {/* Business copyright */}
          <div className="mt-5 border-t border-gray-200/80 pt-3">
            <p className="text-[11px] leading-relaxed text-gray-400">
              &copy; {new Date().getFullYear()} Dilshan Enterprises
              <span className="mx-1.5">·</span>
              Authorized CEAT Tyre Dealer, Anuradhapura
            </p>
          </div>

        </footer>
      </main>
    </div>
  );
}