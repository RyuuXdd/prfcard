"use client";

import * as React from "react";
import { AlertCircle, Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/modules/identity/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function SellerLoginForm() {
  const t = useTranslations("seller");
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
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

      const verifyRes = await fetch("/api/seller/session", {
        method: "GET",
        credentials: "include",
      });

      if (!verifyRes.ok) {
        await authClient.signOut();
        setErrorMessage(t("invalidCredentials"));
        setSubmitting(false);
        return;
      }

      router.replace("/seller");
      router.refresh();
    } catch {
      setErrorMessage(t("unexpectedError"));
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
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
          placeholder="seller@prfcard.local"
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
