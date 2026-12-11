import {
    Button,
      CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
      Input,
    Label,
} from "@/components/form";
import { AuthPage } from "@/components/layout/auth-page";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { Link } from "react-router";
import { apiJson } from "~/lib/api-client";

export default function ForgotPassword() {
  const { t } = useTranslation();
  const [phoneNumber, setPhoneNumber] = useState("");
  const [sent, setSent] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const data = await apiJson<{
        delivery_status?: string;
        message?: string;
      }>("/auth/forgot-password/", {
        method: "POST",
        body: JSON.stringify({ phone_number: phoneNumber }),
      });
      if (data.delivery_status === "sent") {
        setSent(true);
        return;
      }
      setNotice(data.message || t("forgotPassword.notSent"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("forgotPassword.failed"));
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <AuthPage>
        <CardHeader>
          <h1 className="text-2xl font-bold tracking-tight">{t("forgotPassword.checkEmail")}</h1>
          <CardDescription>
            {t("forgotPassword.emailSent", { email: phoneNumber })}
          </CardDescription>
        </CardHeader>
        <CardFooter className='flex flex-col gap-2'>
          <Button asChild>
            <Link to='/reset-password'>{t("forgotPassword.enterCode")}</Link>
          </Button>
          <Button variant='link' asChild>
            <Link to='/login'>{t("forgotPassword.backToSignIn")}</Link>
          </Button>
        </CardFooter>
      </AuthPage>
    );
  }

  return (
    <AuthPage>
      <CardHeader>
        <h1 className="text-2xl font-bold tracking-tight">{t("forgotPassword.title")}</h1>
        <CardDescription>{t("forgotPassword.description")}</CardDescription>
      </CardHeader>
      <form onSubmit={handleSubmit}>
        <CardContent className='flex flex-col gap-4'>
          {error && (
            <p className='text-sm text-destructive' role='alert'>
              {error}
            </p>
          )}
          {notice && (
            <p className='text-sm text-muted-foreground' role='status'>
              {notice}
            </p>
          )}
          <div className='grid gap-2'>
            <Label htmlFor='forgot-phone'>{t("common.phoneNumber")}</Label>
            <Input
              id='forgot-phone'
              name='phone_number'
              type='tel'
              dir='ltr'
              autoComplete='tel'
              placeholder='+989123456789'
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              required
            />
          </div>
        </CardContent>
        <CardFooter className='flex flex-col gap-2'>
          <Button type='submit' className='w-full' disabled={submitting}>
            {submitting && (
              <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
            )}
            {submitting
              ? t("forgotPassword.sending")
              : t("forgotPassword.sendLink")}
          </Button>
          <Button type='button' variant='link' asChild>
            <Link to='/login'>{t("forgotPassword.backToSignIn")}</Link>
          </Button>
        </CardFooter>
      </form>
    </AuthPage>
  );
}
