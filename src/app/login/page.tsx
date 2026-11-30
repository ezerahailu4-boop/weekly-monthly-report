"use client";

import { Suspense, useCallback, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  IconAlertCircle,
  IconCheck,
  IconEnvelope,
  IconEye,
  IconEyeOff,
  IconLock,
  IconShield,
} from "@/components/Icons";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeProvider";

const BRAND_GRADIENT = "linear-gradient(140deg, #0D192B 0%, #10233D 56%, #183454 100%)";

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginSkeleton />}>
      <LoginForm />
    </Suspense>
  );
}

function LoginSkeleton() {
  return (
    <main className="flex min-h-[100svh] items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-md overflow-hidden rounded-[24px] border border-border bg-card shadow-xl">
        <div className="p-8 sm:p-12">
          <div className="h-12 w-32 animate-pulse rounded-xl bg-white/15" />
          <div className="mt-8 h-10 w-3/4 animate-pulse rounded-lg bg-white/15" />
          <div className="mt-4 h-4 w-full animate-pulse rounded bg-white/10" />
          <div className="mt-6 space-y-3">
            <div className="h-11 w-full animate-pulse rounded-lg bg-muted" />
            <div className="h-11 w-[300px] animate-pulse rounded-lg bg-muted" />
            <div className="h-11 w-full animate-pulse rounded-lg bg-muted" />
          </div>
        </div>
      </div>
    </main>
  );
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const notice = params.get("notice");
  const nextParam = params.get("next");
  const next = nextParam?.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [failedAttempt, setFailedAttempt] = useState(0);
  const [capsLock, setCapsLock] = useState(false);

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    setCapsLock(e.getModifierState("CapsLock"));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Invalid email or password.");
        setFailedAttempt((attempt) => attempt + 1);
        window.setTimeout(() => {
          if (!email.trim()) emailRef.current?.focus();
          else passwordRef.current?.focus();
        }, 0);
        return;
      }

      setSuccess(true);
      await new Promise((resolve) => window.setTimeout(resolve, 700));
      router.push(next);
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to connect. Please try again.");
      setFailedAttempt((attempt) => attempt + 1);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative isolate flex min-h-[100svh] items-center justify-center overflow-hidden bg-background px-4 py-8 text-foreground sm:px-6 sm:py-12">
      {/* Subtle animated gradient mesh behind the card */}
      <div className="login-gradient-move absolute inset-0 -z-10 pointer-events-none" />
      {/* Top-right theme toggle */}
      <div className="fixed right-4 top-4 z-40 sm:right-6 sm:top-6">
        <ThemeToggle className="rounded-xl border border-border bg-card/90 p-2 shadow-sm backdrop-blur transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      </div>

      <div className="relative z-10 w-full max-w-[460px]">
        {/* Brand header */}
        <div className="login-card-enter mb-10">
          <Link href="/" aria-label="YETAF Holding home" className="inline-flex items-center gap-2 rounded-xl transition duration-300 hover:-translate-y-0.5 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            <BrandLogo size="nav" priority />
          </Link>
          <div className="mt-6 flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[10px] font-semibold tracking-wide text-white/85 backdrop-blur-sm">
            <span className="h-2 w-2 rounded-full bg-accent pulse-gold shadow-[0_0_12px_rgba(215,179,93,0.6)]" />
            SECURE WORKSPACE
          </div>
        </div>

        {/* Sign-in card */}
        <div className="login-card-enter w-full max-w-[390px]" style={{ animationDelay: "120ms" }}>
          <div className="mb-8">
            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-accent/20 bg-accent/5 text-accent">
              <IconShield size={22} />
            </div>
            <h2 className="font-display text-[2rem] font-bold tracking-tight text-foreground sm:text-[2.25rem]">
              Welcome back
            </h2>
            <p className="mt-2.5 text-sm leading-6 text-muted-foreground">
              Sign in to continue to your workspace.
            </p>
          </div>

          {notice === "no-signup" && (
            <div className="mb-6 flex items-start gap-3 rounded-xl border border-accent/30 bg-accent/5 p-3.5 text-sm text-foreground" role="status">
              <IconAlertCircle size={17} className="mt-0.5 shrink-0 text-accent" />
              <p>Public registration is disabled. Contact your administrator for access.</p>
            </div>
          )}

          {capsLock && !error && (
            <div className="mb-6 flex items-center gap-3 rounded-xl border border-accent/30 bg-accent/5 p-3 text-sm text-foreground" role="status">
              <IconAlertCircle size={16} className="shrink-0 text-accent" />
              <span>Caps Lock is on</span>
            </div>
          )}

          {error && (
            <div key={failedAttempt} className="login-shake mb-6 flex items-start gap-3 rounded-xl border border-destructive/20 bg-destructive/5 p-3.5 text-sm text-destructive" role="alert">
              <IconAlertCircle size={17} className="mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">{error}</p>
                {failedAttempt > 1 && <p className="mt-1 text-xs opacity-80">Check your email and password, then try again.</p>}
              </div>
            </div>
          )}

          {success ? (
            <div className="login-card-enter rounded-2xl border border-brand/20 bg-brand/5 p-8 text-center">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                <IconCheck size={24} className="checkmark-draw" />
              </div>
              <p className="font-semibold text-foreground">Welcome back</p>
              <p className="mt-1 text-sm text-muted-foreground">Opening your workspace…</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-2 login-field-enter" style={{ animationDelay: "240ms" }}>
                <label htmlFor="login-email" className="text-xs font-semibold text-foreground">
                  Corporate email
                </label>
                <div className="relative">
                  <IconEnvelope size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    id="login-email"
                    ref={emailRef}
                    type="email"
                    name="email"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    placeholder="name@yetaf-holding.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    disabled={loading || success}
                    className="h-11 w-full rounded-xl border border-input bg-background pl-11 pr-4 text-sm text-foreground shadow-sm outline-none transition duration-200 placeholder:text-muted-foreground/65 hover:border-brand/40 focus:border-brand focus:ring-4 focus:ring-brand/10 disabled:cursor-not-allowed disabled:opacity-70"
                  />
                </div>
              </div>

              <div className="space-y-2 login-field-enter" style={{ animationDelay: "320ms" }}>
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="login-password" className="text-xs font-semibold text-foreground">
                    Password
                  </label>
                  <Link href="/forgot-password" className="rounded text-xs font-semibold text-muted-foreground transition-colors hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    Forgot access?
                  </Link>
                </div>
                <div className="relative">
                  <IconLock size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    id="login-password"
                    ref={passwordRef}
                    type={showPassword ? "text" : "password"}
                    name="password"
                    autoComplete="current-password"
                    required
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    onKeyDown={handleKeyDown}
                    disabled={loading || success}
                    className="h-11 w-full rounded-xl border border-input bg-background pl-11 pr-20 text-sm text-foreground shadow-sm outline-none transition duration-200 placeholder:text-muted-foreground/65 hover:border-brand/40 focus:border-brand focus:ring-4 focus:ring-brand/10 disabled:cursor-not-allowed disabled:opacity-70"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((shown) => !shown)}
                    aria-pressed={showPassword}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    disabled={loading || success}
                    className="absolute right-3 top-1/2 inline-flex -translate-y-1/2 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                  >
                    {showPassword ? <IconEyeOff size={15} /> : <IconEye size={15} />}
                    <span>{showPassword ? "Hide" : "Show"}</span>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || success || !email.trim() || !password}
                className="group inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground shadow-md shadow-brand/15 transition duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-brand/20 active:translate-y-0 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />}
                <span>{loading ? "Signing in…" : "Sign in securely"}</span>
                {!loading && <span aria-hidden="true" className="transition-transform group-hover:translate-x-1">→</span>}
              </button>
            </form>
          )}
        </div>

        <div className="mt-10 flex items-center gap-3 rounded-xl border border-border bg-background/80 px-4 py-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/8 text-brand"><IconShield size={18} /></span>
          <span className="text-[11px] leading-5 text-muted-foreground">
            Protected access for authorized YETAF Holding personnel.
          </span>
        </div>
        <p className="mt-9 text-center text-[10px] tracking-wide text-muted-foreground">
          CONFIDENTIAL · YETAF HOLDING LIMITED
        </p>
      </div>
    </main>
  );
}
