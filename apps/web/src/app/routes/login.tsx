import {
  Button,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  Input,
  Label,
  PasswordInput,
} from "@/components/form";
import { AuthPage } from "@/components/layout/auth-page";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, Loader2 } from "lucide-react";
import { Link, redirect, useNavigate, useSearchParams } from "react-router";
import { fetchSetupStatus } from "@/app/lib/api/setup";
import { useAuth } from "src/app/contexts/auth-context";
import { getAccessTokenFromRequest } from "src/app/lib/auth-storage";

type LoginField = "phone_number" | "password";

export async function loader({ request }: { request: Request }) {
  // Client: do not trust localStorage alone — AuthProvider validates the session and
  // the Login component redirects once isAuthenticated is confirmed.
  if (typeof window !== "undefined") {
    return {};
  }
  if (getAccessTokenFromRequest(request)) {
    throw redirect("/home");
  }
  return {};
}

export default function Login() {
  const { t } = useTranslation();
  const { login, isAuthenticated, isLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = searchParams.get("redirectTo") ?? "/home";
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<LoginField, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [interactive, setInteractive] = useState(false);
  const [allowPublicRegistration, setAllowPublicRegistration] = useState(false);

  const phoneRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => setInteractive(true), []);

  useEffect(() => {
    if (isAuthenticated) return;
    let cancelled = false;
    fetchSetupStatus()
      .then((data) => {
        if (cancelled) return;
        if (data.needs_setup) {
          navigate("/setup", { replace: true });
          return;
        }
        setAllowPublicRegistration(Boolean(data.allow_public_registration));
      })
      .catch(() => {
        // Keep login usable if setup status is temporarily unreachable.
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      navigate(redirectTo, { replace: true });
    }
  }, [isLoading, isAuthenticated, navigate, redirectTo]);

  function validateField(field: LoginField, value: string): string | undefined {
    if (field === "phone_number" && !value.trim()) {
      return t("login.identityRequired");
    }
    if (field === "password" && !value) {
      return t("login.passwordRequired");
    }
    return undefined;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const nextErrors: Partial<Record<LoginField, string>> = {};
    const phoneErr = validateField("phone_number", phoneNumber);
    const passErr = validateField("password", password);
    if (phoneErr) nextErrors.phone_number = phoneErr;
    if (passErr) nextErrors.password = passErr;

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      if (nextErrors.phone_number) {
        phoneRef.current?.focus();
      } else if (nextErrors.password) {
        passwordRef.current?.focus();
      }
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const identity = phoneNumber.trim();
      await login(
        /[A-Za-z]/.test(identity)
          ? { username: identity, password }
          : { phone_number: identity, password },
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t("login.failed"));
      setSubmitting(false);
    }
  }

  const busy = submitting || isLoading;

  if (isAuthenticated) {
    return (
      <div className="flex min-h-svh items-center justify-center p-4">
        <Loader2
          className="h-8 w-8 animate-spin text-muted-foreground"
          aria-hidden="true"
        />
        <span className="sr-only">{t("login.signingIn")}</span>
      </div>
    );
  }

  return (
    <AuthPage>
      <CardHeader className="space-y-1.5">
        <h1 className="auth-title">{t("login.title")}</h1>
        <CardDescription className="leading-relaxed">
          {t("login.description")}
        </CardDescription>
      </CardHeader>
      <form method="post" onSubmit={handleSubmit} aria-busy={busy} noValidate>
        <CardContent className="flex flex-col gap-4">
          {error && (
            <div
              className="auth-alert"
              role="alert"
              aria-live="assertive"
              data-testid="login-global-error"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="login-phone">{t("login.identity")}</Label>
            <Input
              ref={phoneRef}
              id="login-phone"
              data-testid="login-phone-input"
              name="phone_number"
              dir="ltr"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              type="text"
              disabled={!interactive || busy}
              autoComplete="username"
              maxLength={60}
              placeholder={t("login.phonePlaceholder")}
              aria-invalid={Boolean(fieldErrors.phone_number)}
              aria-describedby={
                fieldErrors.phone_number ? "error-login-phone" : undefined
              }
              value={phoneNumber}
              onChange={(e) => {
                const nextVal = e.target.value;
                setPhoneNumber(nextVal);
                if (error) setError(null);
                if (fieldErrors.phone_number && !validateField("phone_number", nextVal)) {
                  setFieldErrors((prev) => ({ ...prev, phone_number: undefined }));
                }
              }}
              required
            />
            {fieldErrors.phone_number && (
              <p id="error-login-phone" className="field-error" role="alert">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{fieldErrors.phone_number}</span>
              </p>
            )}
          </div>
          <div className="grid gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="login-password">{t("common.password")}</Label>
              <Link
                to="/forgot-password"
                className="inline-flex items-center rounded-md px-1.5 py-1.5 -mx-1 text-sm font-medium text-primary underline-offset-4 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
              >
                {t("login.forgotPassword")}
              </Link>
            </div>
            <PasswordInput
              ref={passwordRef}
              id="login-password"
              data-testid="login-password-input"
              name="password"
              enterKeyHint="done"
              disabled={!interactive || busy}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={
                fieldErrors.password ? "error-login-password" : undefined
              }
              value={password}
              onChange={(e) => {
                const nextVal = e.target.value;
                setPassword(nextVal);
                if (error) setError(null);
                if (fieldErrors.password && !validateField("password", nextVal)) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
              required
            />
            {fieldErrors.password && (
              <p id="error-login-password" className="field-error" role="alert">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{fieldErrors.password}</span>
              </p>
            )}
          </div>
        </CardContent>
        <CardFooter className="flex flex-col gap-3">
          <Button
            type="submit"
            data-testid="login-submit-btn"
            className="w-full"
            disabled={busy || !interactive}
          >
            {busy && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            {busy ? t("login.signingIn") : t("common.signIn")}
          </Button>
          {allowPublicRegistration ? (
            <p className="auth-switch-prompt">
              <span>{t("login.noAccount")}</span>
              <Link to="/register" className="auth-switch-link">
                {t("login.registerLink")}
              </Link>
            </p>
          ) : (
            <p className="auth-switch-prompt text-center" data-testid="login-managed-accounts-hint">
              <span>{t("login.contactAdminForAccount")}</span>
            </p>
          )}
        </CardFooter>
      </form>
    </AuthPage>
  );
}
