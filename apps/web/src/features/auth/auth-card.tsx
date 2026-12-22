"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { OrbitalLogo } from "@/components/brand/orbital-logo";
import { Button } from "@/components/ui/button";
import { FormField, TextInput } from "@/components/ui/form-field";
import { authApi, TERMS_VERSION } from "@/lib/api/auth.api";
import { apiErrorMessage } from "@/lib/api/error-message";
import { ageOn, isNigerianMobile } from "@/lib/phone";
import { routes } from "@/lib/routes";
import { safeRedirect } from "@/lib/safe-redirect";

type Mode = "login" | "signup" | "recovery";
type FieldErrors = Partial<Record<"fullName" | "email" | "phone" | "dateOfBirth" | "password" | "terms" | "code", string>>;

const COPY: Record<Mode, [string, string]> = {
  login: ["Welcome back", "Continue to your campus errands."],
  signup: ["Create your account", "Start ordering or requesting errands."],
  recovery: ["Reset your password", "We’ll text a 6-digit code to your phone number."],
};

function destinationFor(roles: string[], from: string | null): string {
  if (from) return safeRedirect(from, routes.home);
  if (roles.includes("SUPER_ADMIN")) return routes.admin.overview;
  if (roles.includes("VENDOR_OWNER") || roles.includes("VENDOR_STAFF")) return routes.vendor.overview;
  if (roles.includes("RUNNER")) return routes.runner.dashboard;
  return routes.home;
}

function PasswordInput({
  value,
  onChange,
  autoComplete,
  name = "password",
}: {
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  name?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="relative block">
      <TextInput
        name={name}
        type={visible ? "text" : "password"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        minLength={8}
        required
        className="w-full pr-11"
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {visible ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
      </button>
    </span>
  );
}

function AuthCardContent({ mode }: { mode: Mode }) {
  const from = useSearchParams().get("from");
  const [step, setStep] = useState<"form" | "otp" | "reset" | "done">("form");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [code, setCode] = useState("");
  const [roles, setRoles] = useState<string[]>([]);

  const go = (userRoles: string[]) => {
    // Full navigation so the proxy sees the fresh role hint cookie.
    window.location.assign(destinationFor(userRoles, from));
  };

  async function run(task: () => Promise<void>, overrides: Partial<Record<number | string, string>> = {}) {
    if (loading) return;
    setErrorMessage(null);
    setNotice(null);
    setLoading(true);
    try {
      await task();
    } catch (error) {
      setErrorMessage(apiErrorMessage(error, overrides));
    } finally {
      setLoading(false);
    }
  }

  function validateSignup(): boolean {
    const errors: FieldErrors = {};
    if (fullName.trim().split(/\s+/).length < 2) errors.fullName = "Enter your first and last name.";
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) errors.email = "Enter a valid email address.";
    if (!isNigerianMobile(phone)) errors.phone = "Enter a Nigerian mobile number, e.g. 0803 123 4567.";
    const age = ageOn(dateOfBirth);
    if (Number.isNaN(age)) errors.dateOfBirth = "Enter your date of birth.";
    else if (age < 18) errors.dateOfBirth = "You must be 18 or older to use QuickErrand.";
    if (password.length < 8) errors.password = "Use at least 8 characters.";
    if (!acceptedTerms) errors.terms = "You need to accept the Terms and Privacy Notice.";
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "login") {
      if (!identifier.trim() || !password) return setErrorMessage("Enter your email or phone and password.");
      return run(
        async () => {
          const result = await authApi.login({ identifier: identifier.trim(), password });
          go(result.user.roles);
        },
        { 401: "Incorrect email, phone or password." },
      );
    }

    if (mode === "signup") {
      if (step === "form") {
        if (!validateSignup()) return;
        return run(
          async () => {
            const result = await authApi.register({
              fullName: fullName.trim(),
              email: email.trim(),
              phone: phone.trim(),
              password,
              dateOfBirth,
              acceptedTermsVersion: TERMS_VERSION,
            });
            setRoles(result.user.roles);
            // Account exists now; move on even if the SMS fails so the user can resend instead of re-registering.
            setStep("otp");
            await authApi.requestPhoneOtp(phone.trim());
          },
          { 409: "An account with this email or phone already exists. Try logging in." },
        );
      }
      if (!/^\d{6}$/.test(code)) return setFieldErrors({ code: "Enter the 6-digit code." });
      return run(
        async () => {
          await authApi.verifyPhone(phone.trim(), code);
          go(roles);
        },
        { 400: "That code is wrong or has expired.", 429: "Too many attempts. Request a new code." },
      );
    }

    // Recovery
    if (step === "form") {
      if (!isNigerianMobile(phone)) return setFieldErrors({ phone: "Enter the phone number on your account." });
      return run(async () => {
        await authApi.forgotPassword(phone.trim());
        setFieldErrors({});
        setStep("reset");
        setNotice("If that number has an account, we’ve sent a 6-digit code.");
      });
    }
    const errors: FieldErrors = {};
    if (!/^\d{6}$/.test(code)) errors.code = "Enter the 6-digit code.";
    if (password.length < 8) errors.password = "Use at least 8 characters.";
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    return run(
      async () => {
        await authApi.resetPassword(phone.trim(), code, password);
        setStep("done");
      },
      { 400: "That code is wrong or has expired.", 429: "Too many attempts. Request a new code." },
    );
  }

  const resendCode = () =>
    run(async () => {
      await (mode === "signup" ? authApi.requestPhoneOtp(phone.trim()) : authApi.forgotPassword(phone.trim()));
      setNotice("A new code is on its way.");
    });

  const codeField = (
    <FormField label="6-digit code" error={fieldErrors.code} hint="Codes expire after 10 minutes.">
      <TextInput
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        value={code}
        onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
        required
      />
    </FormField>
  );

  let fields: ReactNode;
  let submitLabel: string;
  if (mode === "login") {
    submitLabel = "Log in";
    fields = (
      <>
        <FormField label="Email or phone number">
          <TextInput
            name="identifier"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            autoComplete="username"
            required
          />
        </FormField>
        <FormField label="Password">
          <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
        </FormField>
      </>
    );
  } else if (mode === "signup" && step === "form") {
    submitLabel = "Create account";
    fields = (
      <>
        <FormField label="Full name" error={fieldErrors.fullName}>
          <TextInput name="name" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" required />
        </FormField>
        <FormField label="Email address" error={fieldErrors.email}>
          <TextInput name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </FormField>
        <FormField label="Phone number" error={fieldErrors.phone} hint="We’ll text a code to verify it.">
          <TextInput name="phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" placeholder="0803 123 4567" required />
        </FormField>
        <FormField label="Date of birth" error={fieldErrors.dateOfBirth} hint="You must be 18 or older.">
          <TextInput name="dateOfBirth" type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} autoComplete="bday" required />
        </FormField>
        <FormField label="Password" error={fieldErrors.password} hint="At least 8 characters.">
          <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
        </FormField>
        <div className="grid gap-1">
          <label className="flex items-start gap-2 text-sm text-text">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              aria-invalid={fieldErrors.terms ? true : undefined}
              aria-describedby={fieldErrors.terms ? "terms-error" : undefined}
              className="mt-0.5 size-4 accent-action"
            />
            <span>
              I agree to the{" "}
              <Link className="text-action underline" href={routes.terms} target="_blank">Terms of Service</Link>{" "}
              and have read the{" "}
              <Link className="text-action underline" href={routes.privacy} target="_blank">Privacy Notice</Link>.
            </span>
          </label>
          {fieldErrors.terms && (
            <span id="terms-error" role="alert" className="text-xs text-danger">{fieldErrors.terms}</span>
          )}
        </div>
      </>
    );
  } else if (mode === "signup") {
    submitLabel = "Verify phone";
    fields = (
      <>
        <p className="text-sm text-text-muted">Enter the code we sent to {phone}.</p>
        {codeField}
      </>
    );
  } else if (step === "form") {
    submitLabel = "Send code";
    fields = (
      <FormField label="Phone number" error={fieldErrors.phone}>
        <TextInput name="phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" required />
      </FormField>
    );
  } else {
    submitLabel = "Reset password";
    fields = (
      <>
        {codeField}
        <FormField label="New password" error={fieldErrors.password} hint="At least 8 characters.">
          <PasswordInput name="newPassword" value={password} onChange={setPassword} autoComplete="new-password" />
        </FormField>
      </>
    );
  }

  const [title, subtitle] = COPY[mode];
  const loginHref = from ? `${routes.login}?from=${encodeURIComponent(from)}` : routes.login;
  const signupHref = from ? `${routes.signup}?from=${encodeURIComponent(from)}` : routes.signup;

  return (
    <main className="grid min-h-dvh place-items-center bg-surface-welcome px-4 py-10 text-text">
      <section className="w-full max-w-md" aria-labelledby="auth-title">
        <Link
          href={routes.welcome}
          className="mb-3 inline-flex min-h-10 items-center gap-2 rounded-lg px-1 text-sm font-medium text-text-muted hover:text-action"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to welcome
        </Link>
        <div className="rounded-card border border-border bg-surface p-6 shadow-card sm:p-8">
          <Link href={routes.welcome} className="flex flex-col items-center gap-2 text-sm font-medium text-text">
            <OrbitalLogo compact />
            <span>QuickErrand</span>
          </Link>
          <h1 id="auth-title" className="mt-7 text-2xl font-semibold">{title}</h1>
          <p className="mt-2 text-sm leading-6 text-text-muted">{subtitle}</p>
          {errorMessage && (
            <div className="mt-4 rounded-xl border border-danger/20 bg-danger-soft p-3 text-sm text-danger" role="alert">
              {errorMessage}
            </div>
          )}
          {notice && (
            <div className="mt-4 rounded-xl border border-border bg-info-soft p-3 text-sm text-info" role="status">
              {notice}
            </div>
          )}
          {step === "done" ? (
            <div className="mt-6 grid gap-4">
              <p className="rounded-xl bg-success-soft p-4 text-sm text-success" role="status">
                Your password has been reset and other sessions were signed out.
              </p>
              <Link className="text-action" href={loginHref}>Log in with your new password</Link>
            </div>
          ) : (
            <form className="mt-6 grid gap-4" onSubmit={submit} noValidate>
              {fields}
              <Button type="submit" disabled={loading} aria-busy={loading}>
                {loading ? "Please wait…" : submitLabel}
              </Button>
              {(step === "otp" || step === "reset") && (
                <Button type="button" variant="ghost" onClick={resendCode} disabled={loading}>
                  Send a new code
                </Button>
              )}
            </form>
          )}
          <div className="mt-5 flex flex-wrap justify-between gap-3 text-sm">
            {mode === "login" ? (
              <>
                <Link className="text-action" href={routes.forgotPassword}>Forgot password?</Link>
                <Link className="text-action" href={signupHref}>Create account</Link>
              </>
            ) : (
              <Link className="text-action" href={loginHref}>Back to log in</Link>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

export function AuthCard(props: { mode: Mode }) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-dvh max-w-md items-center justify-center p-4">
          <div className="w-full rounded-2xl border border-border bg-surface p-6 text-center text-sm text-text-muted shadow-card">
            Loading…
          </div>
        </main>
      }
    >
      <AuthCardContent {...props} />
    </Suspense>
  );
}
