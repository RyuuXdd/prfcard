"use client";

import * as React from "react";
import { AlertCircle, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/modules/identity/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type LoginStep = "credentials" | "two-factor";

export function SellerLoginForm() {
  const t = useTranslations("seller");
  const router = useRouter();
  const [step, setStep] = React.useState<LoginStep>("credentials");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [verificationCode, setVerificationCode] = React.useState("");
  const [useBackupCode, setUseBackupCode] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const finalizeSellerSession = async (): Promise<boolean> => {
    const verifyRes = await fetch("/api/seller/session", {
      method: "GET",
      credentials: "include",
    });

    if (!verifyRes.ok) {
      await authClient.signOut();
      setErrorMessage(t("invalidCredentials"));
      return false;
    }

    router.replace("/seller");
    router.refresh();
    return true;
  };

  const handleCredentialsSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const result = await authClient.signIn.email({
        email: email.trim(),
        password,
      });

      if (result.error) {
        setErrorMessage(t("invalidCredentials"));
        setSubmitting(false);
        return;
      }

      const data = result.data as { twoFactorRedirect?: boolean } | null;
      if (data?.twoFactorRedirect) {
        setPassword("");
        setVerificationCode("");
        setUseBackupCode(false);
        setStep("two-factor");
        setSubmitting(false);
        return;
      }

      const ok = await finalizeSellerSession();
      if (!ok) {
        setSubmitting(false);
      }
    } catch {
      setErrorMessage(t("unexpectedError"));
      setSubmitting(false);
    }
  };

  const handleTwoFactorSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setErrorMessage(null);
    const trimmedCode = verificationCode.trim();
    if (!trimmedCode) {
      setErrorMessage(t("twoFactorInvalidCode"));
      return;
    }

    setSubmitting(true);
    try {
      const result = useBackupCode
        ? await authClient.twoFactor.verifyBackupCode({ code: trimmedCode })
        : await authClient.twoFactor.verifyTotp({ code: trimmedCode });

      if (result.error) {
        const errorCode = (result.error as { code?: string }).code;
        if (
          errorCode === "ACCOUNT_TEMPORARILY_LOCKED" ||
          errorCode === "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE"
        ) {
          setErrorMessage(t("twoFactorLocked"));
        } else {
          setErrorMessage(t("twoFactorInvalidCode"));
        }
        setSubmitting(false);
        return;
      }

      const ok = await finalizeSellerSession();
      if (!ok) {
        setSubmitting(false);
      }
    } catch {
      setErrorMessage(t("unexpectedError"));
      setSubmitting(false);
    }
  };

  if (step === "two-factor") {
    return (
      <form
        onSubmit={handleTwoFactorSubmit}
        className="space-y-5"
        noValidate
        data-testid="seller-2fa-form"
      >
        <div className="space-y-1">
          <p className="flex items-center gap-2 text-sm font-medium text-foreground">
            <ShieldCheck
              className="size-4 text-highlight"
              aria-hidden="true"
            />
            <span>{t("twoFactorTitle")}</span>
          </p>
          <p className="text-xs text-muted-foreground">
            {useBackupCode
              ? t("twoFactorBackupSubtitle")
              : t("twoFactorSubtitle")}
          </p>
        </div>

        {errorMessage ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-destructive/60 bg-destructive/15 px-3.5 py-3 text-sm text-foreground"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        <div className="space-y-2">
          <Label htmlFor="seller-2fa-code">
            {useBackupCode
              ? t("twoFactorBackupCodeLabel")
              : t("twoFactorCodeLabel")}
          </Label>
          <Input
            id="seller-2fa-code"
            name="code"
            type="text"
            inputMode={useBackupCode ? "text" : "numeric"}
            autoComplete="one-time-code"
            required
            value={verificationCode}
            onChange={(event) => setVerificationCode(event.target.value)}
            disabled={submitting}
          />
        </div>

        <Button type="submit" className="w-full" size="lg" disabled={submitting}>
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          <span>
            {submitting ? t("twoFactorVerifying") : t("twoFactorVerifyButton")}
          </span>
        </Button>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <button
            type="button"
            className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => {
              setUseBackupCode((prev) => !prev);
              setVerificationCode("");
              setErrorMessage(null);
            }}
            disabled={submitting}
          >
            {useBackupCode ? t("twoFactorUseTotp") : t("twoFactorUseBackup")}
          </button>

          <button
            type="button"
            className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => {
              setStep("credentials");
              setVerificationCode("");
              setErrorMessage(null);
            }}
            disabled={submitting}
          >
            {t("twoFactorBackToSignIn")}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={handleCredentialsSubmit} className="space-y-5" noValidate>
      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-destructive/60 bg-destructive/15 px-3.5 py-3 text-sm text-foreground"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="seller-email">{t("emailLabel")}</Label>
        <Input
          id="seller-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={t("emailPlaceholder")}
          disabled={submitting}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="seller-password">{t("passwordLabel")}</Label>
        <Input
          id="seller-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          disabled={submitting}
        />
      </div>

      <Button type="submit" className="w-full" size="lg" disabled={submitting}>
        <Lock className="h-4 w-4" aria-hidden="true" />
        <span>{submitting ? t("signingIn") : t("signInButton")}</span>
      </Button>
    </form>
  );
}
