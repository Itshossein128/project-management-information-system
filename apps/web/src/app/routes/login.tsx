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
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { Link, redirect, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "src/app/contexts/auth-context";
import { getAccessTokenFromRequest } from "src/app/lib/auth-storage";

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
  const [submitting, setSubmitting] = useState(false);
  const [interactive, setInteractive] = useState(false);

  useEffect(() => setInteractive(true), []);

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      navigate(redirectTo, { replace: true });
    }
  }, [isLoading, isAuthenticated, navigate, redirectTo]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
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
      <div className='flex min-h-svh items-center justify-center p-4'>
        <Loader2
          className='h-8 w-8 animate-spin text-muted-foreground'
          aria-hidden='true'
        />
        <span className='sr-only'>{t("login.signingIn")}</span>
      </div>
    );
  }

  return (
    <AuthPage>
      <CardHeader>
        <h1 className="text-2xl font-bold tracking-tight">{t("login.title")}</h1>
        <CardDescription>{t("login.description")}</CardDescription>
      </CardHeader>
      <form method="post" onSubmit={handleSubmit} aria-busy={busy}>
        <CardContent className='flex flex-col gap-4'>
          {error && (
            <p className='text-sm text-destructive' role='alert' data-testid='login-global-error'>
              {error}
            </p>
          )}
          <div className='grid gap-2'>
            <Label htmlFor='login-phone'>{t("login.identity")}</Label>
            <Input
              id='login-phone' data-testid='login-phone-input'
              name='phone_number'
              dir='ltr'
              autoCapitalize='none'
              spellCheck={false}
              type='text'
              disabled={!interactive || busy}
              autoComplete='username'
              maxLength={60}
              placeholder={t("login.phonePlaceholder")}
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              required
            />
          </div>
          <div className='grid gap-2'>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="login-password">{t("common.password")}</Label>
              <Link to="/forgot-password" className="rounded py-1 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                {t("login.forgotPassword")}
              </Link>
            </div>
            <PasswordInput
              id='login-password' data-testid='login-password-input'
              name='password'
              disabled={!interactive || busy}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
        </CardContent>
        <CardFooter className='flex flex-col gap-2'>
          <Button type='submit' data-testid='login-submit-btn' className='w-full' disabled={busy || !interactive}>
            {busy && (
              <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
            )}
            {busy ? t("login.signingIn") : t("common.signIn")}
          </Button>
          <p className="mt-3 text-center text-sm text-muted-foreground">
            {t("login.noAccount")}{" "}
            <Link to="/register" className="rounded font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
              {t("login.registerLink")}
            </Link>
          </p>
        </CardFooter>
      </form>
    </AuthPage>
  );
}
