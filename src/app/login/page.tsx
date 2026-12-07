"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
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
import { PhyllotaxisDotRing } from "../../components/login/PhyllotaxisDotRing";

const STEPS: { key: "verifying" | "loading" | "preparing"; label: string }[] = [
  { key: "verifying", label: "Verifying your session" },
  { key: "loading", label: "Loading your directives" },
  { key: "preparing", label: "Preparing your dashboard" },
];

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
      <div className="w-full max-w-[720px] overflow-hidden rounded-[24px] border border-border bg-card shadow-xl">
        <div className="h-56 bg-sidebar flex items-center px-6 py-4 border-r border-sidebar-border">
          <div className="h-12 w-32 animate-pulse rounded-xl bg-white/15" />
        </div>
        <div className="p-8 sm:p-12">
          <div className="h-10 w-24 animate-pulse rounded-xl bg-white/15" />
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
  const nextUrl =
    nextParam?.startsWith("/") && !nextParam.startsWith("//")
      ? nextParam
      : "/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [failedAttempt, setFailedAttempt] = useState(0);
  const [capsLock, setCapsLock] = useState(false);

  const [curtain, setCurtain] = useState<{
    active: boolean;
    mode: "idle" | "verifying" | "loading" | "preparing" | "done";
    welcomeName: string;
    welcomeEmail: string;
    stepIndex: number;
  }>({
    active: false,
    mode: "idle",
    welcomeName: "",
    welcomeEmail: "",
    stepIndex: 0,
  });

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [btnPos, setBtnPos] = useState({
    x: typeof window !== "undefined" ? window.innerWidth / 2 : 0,
    y: typeof window !== "undefined" ? window.innerHeight / 2 : 0,
  });

  useEffect(() => {
    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setBtnPos({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      });
    }
  }, []);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    setCapsLock(e.getModifierState("CapsLock"));
  }, []);

  const firstNameFrom = useCallback((value: string): string => {
    const trimmed = (value || "").trim();
    if (!trimmed) return "";
    const first = trimmed.split(/[\s@]/)[0];
    return first.charAt(0).toUpperCase() + first.slice(1);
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
      const data = (await response.json()) as {
        success?: boolean;
        user?: {
          id: string;
          email: string;
          full_name: string | null;
          department: string | null;
          role: string;
        };
        error?: string;
      };

      if (!response.ok || !data.success || !data.user) {
        setError("Email or password is incorrect.");
        setFailedAttempt((a) => a + 1);
        window.setTimeout(() => {
          if (!email.trim()) emailRef.current?.focus();
          else passwordRef.current?.focus();
        }, 0);
        return;
      }

      setSuccess(true);
      startLoginSequence(data.user);
    } catch {
      setError("Unable to connect. Please try again.");
      setFailedAttempt((a) => a + 1);
    } finally {
      setLoading(false);
    }
  }

  async function startLoginSequence(user: {
    id: string;
    email: string;
    full_name: string | null;
    department: string | null;
    role: string;
  }) {
    const name = user.full_name || "";
    const firstName = firstNameFrom(name || user.email);
    const minMs = 1500;
    const start = performance.now();

    router.prefetch("/dashboard");

    setCurtain({
      active: true,
      mode: "verifying",
      welcomeName: firstName,
      welcomeEmail: user.email,
      stepIndex: 0,
    });

    for (let i = 0; i < STEPS.length; i++) {
      setCurtain((p) => ({ ...p, mode: STEPS[i].key, stepIndex: i }));
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    const elapsed = performance.now() - start;
    const remain = Math.max(0, minMs - elapsed);
    await new Promise((resolve) => setTimeout(resolve, remain));

    router.push(nextUrl);
    router.refresh();
  }

  return (
    <main className="relative isolate min-h-[100svh] overflow-x-hidden bg-background px-4 py-8 text-foreground sm:px-6 sm:py-12 lg:flex lg:items-center lg:justify-center lg:overflow-hidden">
      {/* Premium gradient mesh background */}
      <div className="login-gradient-move absolute inset-0 -z-10 pointer-events-none" />
      {/* Large watermark logo behind form */}
      <div className="login-watermark absolute inset-0 -z-10 pointer-events-none">
        <Image src="/logo.jpg" width={700} height={700} alt="" aria-hidden="true" />
      </div>

      {/* Top-right theme toggle */}
      <div className="fixed right-4 top-4 z-40 sm:right-6 sm:top-6">
        <ThemeToggle className="rounded-xl border border-border bg-card/90 p-2 shadow-sm backdrop-blur-md transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand" />
      </div>

      <div className="relative z-10 w-full max-w-[760px]">
        {/* Split layout: navy brand panel + form */}
        <div className="grid gap-0 rounded-[24px] border border-border/60 bg-card/85 backdrop-blur-md shadow-[0_40px_100px_-40px_rgba(9,23,42,0.35)] overflow-hidden lg:grid-cols-[minmax(320px,46%)_1fr] lg:min-h-[680px]">
          {/* Brand panel */}
          <section className="relative overflow-hidden bg-sidebar/90 backdrop-blur-md flex flex-col justify-between p-6 sm:p-8 lg:p-10 lg:border-r lg:border-sidebar-border">
            {/* Gradient glow accents */}
            <div className="absolute inset-0 -z-10 pointer-events-none">
              <PhyllotaxisDotRing className="inset-0 -z-10 pointer-events-none" mode={loading ? "load" : success ? "ok" : "idle"} />
              <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-brand/10 rounded-full blur-[120px] -translate-x-10 -translate-y-10" />
              <div className="absolute bottom-0 left-0 w-[300px] h-[300px] bg-brand/5 rounded-full blur-[100px]" />
            </div>

            <div className="relative z-10 flex flex-col h-full">
              {/* Logo + status chip */}
              <div className="flex items-center gap-2 rounded-xl transition duration-300 hover:-translate-y-0.5 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand mb-8">
                <BrandLogo size="nav" priority />
              </div>
              <div className="flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-3 py-1 text-[10px] font-semibold tracking-wide text-white/90 backdrop-blur-sm mb-8">
                <span className="h-2 w-2 rounded-full bg-brand pulse-gold shadow-[0_0_12px_rgba(198,155,67,0.7)]" />
                Secure Workspace
              </div>

              {/* Heading + description */}
              <div className="flex-grow flex flex-col justify-center z-10">
                <h2 className="font-display font-semibold text-white tracking-tight text-sm sm:text-base leading-tight max-w-[30ch]">
                  Every directive, followed through.
                </h2>
                <p className="mt-3 text-xs text-slate-400/90 leading-relaxed max-w-[34ch]">
                  Track each directive from assignment to its final report,
                  with deadlines and owners in one place.
                </p>
              </div>

              {/* Footer line */}
              <div className="mb-8 mt-auto border-t border-white/10 pt-6">
                <p className="text-[10px] text-slate-400/80 leading-relaxed max-w-[30ch]">
                  YETA HOLDING LIMITED · Executive Direction System
                </p>
              </div>
            </div>
          </section>

          {/* Form panel */}
          <section className="flex flex-col h-full bg-card/70 backdrop-blur-md p-6 sm:p-8">
            <div className="flex-grow flex flex-col">
              <div className="flex-1 flex flex-col items-center justify-center lg:items-start lg:justify-start">
                <div className="lg:mb-8 flex flex-col items-center lg:items-start text-center lg:text-left max-w-[390px]">
                  {/* Brand header */}
                  <div className="mb-5 flex h-12 w-12 lg:mb-6 lg:w-14 lg:h-14 items-center justify-center rounded-2xl border border-brand/20 bg-brand/5 text-brand">
                    <IconShield size={22} />
                  </div>
                  <h2 className="font-display text-[2rem] font-bold tracking-tight text-foreground sm:text-[2.25rem]">
                    Welcome back
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Sign in to continue to your workspace.
                  </p>
                </div>

                {notice === "no-signup" && (
                  <div className="mb-6 flex items-start gap-3 rounded-xl border border-brand/20 bg-brand/5 p-3.5 text-sm text-foreground" role="status">
                    <IconAlertCircle size={17} className="mt-0.5 shrink-0 text-brand" />
                    <p>Public registration is disabled. Contact your administrator for access.</p>
                  </div>
                )}

                {capsLock && !error && (
                  <div className="mb-6 flex items-center gap-3 rounded-xl border border-brand/20 bg-brand/5 p-3 text-sm text-foreground" role="status">
                    <IconAlertCircle size={16} className="shrink-0 text-brand" />
                    <span>Caps Lock is on</span>
                  </div>
                )}

                {error && (
                  <div key={failedAttempt} className="login-shake mb-6 flex items-start gap-3 rounded-xl border border-destructive/20 bg-destructive/5 p-3.5 text-sm text-destructive" role="alert">
                    <IconAlertCircle size={17} className="mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold">{error}</p>
                      {failedAttempt > 1 && (
                        <p className="mt-1 text-xs opacity-80">
                          Check your email and password, then try again.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {success ? (
                  <div className="login-card-enter rounded-2xl border border-brand/20 bg-brand/5 p-8 text-center animate-pulse">
                    <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                      <IconCheck size={24} className="checkmark-draw" />
                    </div>
                    <p className="font-semibold text-foreground">Welcome back</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Opening your workspace…
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-5">
                    <div className="space-y-2 login-field-enter" style={{ animationDelay: "140ms" }}>
                      <label htmlFor="login-email" className="text-xs font-semibold text-foreground">
                        Corporate email
                      </label>
                      <div className="relative">
                        <IconEnvelope
                          size={17}
                          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
                        />
                        <input
                          id="login-email"
                          ref={emailRef}
                          type="email"
                          name="email"
                          autoComplete="username"
                          autoCapitalize="none"
                          spellCheck={false}
                          required
                          placeholder=" "
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            if (error) setError(null);
                          }}
                          disabled={loading || success}
                          className="h-11 w-full rounded-xl border border-input bg-card pl-11 pr-4 text-sm text-foreground shadow-sm outline-none transition-colors duration-200 placeholder:text-muted-foreground/65 hover:border-brand/40 focus:border-brand focus:ring-4 focus:ring-brand/10 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-70"
                        />
                      </div>
                    </div>

                    <div className="space-y-2 login-field-enter" style={{ animationDelay: "220ms" }}>
                      <div className="flex items-center justify-between gap-3">
                        <label htmlFor="login-password" className="text-xs font-semibold text-foreground">
                          Password
                        </label>
                        <Link
                          href="/forgot-password"
                          className="rounded text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Forgot your password?
                        </Link>
                      </div>
                      <div className="relative">
                        <IconLock
                          size={17}
                          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
                        />
                        <input
                          id="login-password"
                          ref={passwordRef}
                          type={showPassword ? "text" : "password"}
                          name="password"
                          autoComplete="current-password"
                          required
                          placeholder=" "
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (error) setError(null);
                          }}
                          onKeyDown={handleKeyDown}
                          disabled={loading || success}
                          className="h-11 w-full rounded-xl border border-input bg-card pl-11 pr-20 text-sm text-foreground shadow-sm outline-none transition-colors duration-200 placeholder:text-muted-foreground/65 hover:border-brand/40 focus:border-brand focus:ring-4 focus:ring-brand/10 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-70"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((shown) => !shown)}
                          aria-pressed={showPassword}
                          aria-label={showPassword ? "Hide" : "Show"}
                          disabled={loading || success}
                          className="absolute right-3 top-1/2 inline-flex -translate-y-1/2 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                        >
                          {showPassword ? <IconEyeOff size={15} /> : <IconEye size={15} />}
                          <span>{showPassword ? "Hide" : "Show"}</span>
                        </button>
                      </div>
                    </div>

                    <button
                      ref={buttonRef}
                      type="submit"
                      disabled={loading || success || !email.trim() || !password}
                      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground shadow-md shadow-brand/20 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-brand/25 active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/80"
                    >
                      {loading && (
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
                      )}
                      <span>{loading ? "Signing in…" : "Sign in securely"}</span>
                      {!loading && (
                        <span
                          aria-hidden="true"
                          className="transition-transform group-hover:translate-x-1"
                        >
                          →
                        </span>
                      )}
                    </button>
                  </form>
                )}

                {/* Bottom branding bar */}
                <div className="mt-auto flex items-center gap-3 rounded-xl border border-border bg-background/80 px-4 py-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/8 text-brand">
                    <IconShield size={18} />
                  </span>
                  <span className="text-[11px] leading-5 text-muted-foreground">
                    Protected access for authorized YETAF Holding personnel.
                  </span>
                </div>
                <p className="mt-5 mb-4 text-center text-[10px] tracking-wide text-muted-foreground">
                  CONFIDENTIAL · YETA HOLDING LIMITED
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* Iris curtain stage */}
        {curtain.active && (
          <div
            className={`fixed inset-0 z-50 flex flex-col items-center justify-center text-white ${curtain.mode === "done" ? "wipe" : ""}`}
            style={{
              background:
                "radial-gradient(120% 90% at 30% 20%, #1c2e52 0%, #10213b 45%, #0f172a 100%)",
              clipPath: `circle(150% at ${btnPos.x}px ${btnPos.y}px)`,
              transition:
                curtain.mode === "done"
                  ? "clip-path 0.9s cubic-bezier(0.7, 0, 0.2, 1), transform 0.9s cubic-bezier(0.7, 0, 0.2, 1)"
                  : "clip-path 0.9s cubic-bezier(0.7, 0, 0.2, 1)",
            }}
          >
            <div className="sc w-[min(440px,86vw)] px-6" style={{ opacity: curtain.mode === "done" ? 0 : 1, transition: "opacity 0.4s ease" }}>
              <small style={{ opacity: curtain.stepIndex === 0 ? 1 : 0, transition: "opacity 0.3s ease" }}>{curtain.welcomeEmail}</small>
              <h2 className="font-display font-bold text-[clamp(2rem,5vw,3rem)] leading-[1.1] text-white mt-4 mb-8" style={{ opacity: curtain.stepIndex >= 0 ? 1 : 0, transition: "opacity 0.4s ease" }}>
                Welcome back, {curtain.welcomeName}
              </h2>
              {STEPS.map((step, i) => (
                <div key={step.key} className={`step transition-colors duration-300 flex items-center gap-4 px-4 py-3 ${curtain.mode === step.key || curtain.stepIndex > i ? "step run" : ""} ${curtain.stepIndex > i + 1 ? "step done" : ""}`} style={{ opacity: curtain.stepIndex >= i ? 1 : 0, transition: "opacity 0.4s ease" }}>
                  <span className={`ck transition-all duration-300 w-6 h-6 rounded-full border border-slate-500 flex items-center justify-center ${curtain.stepIndex > i ? "bg-brand border-brand" : ""}`}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#101A2A" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className={`${curtain.stepIndex > i ? "opacity-100 transform scale-100" : "opacity-0 transform scale-50"} transition-all duration-300`}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                  </span>
                  {step.label}
                </div>
              ))}
              <div className="mt-6">
                <div className="bar h-[3px] w-full rounded-full bg-slate-500 overflow-hidden">
                  <div className="h-full bg-brand transition-[width] duration-1000 ease-linear" style={{ width: `${Math.min(100, ((curtain.stepIndex + 1) / 3) * 100)}%` }} />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
