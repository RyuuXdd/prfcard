"use client";

import * as React from "react";
import { AlertCircle, LogIn, UserPlus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { authClient } from "@/modules/identity/auth-client";

export function getBuyerOrdersCallbackUrl(locale: string): string {
  return locale === routing.defaultLocale
    ? "/account/orders"
    : `/${locale}/account/orders`;
}

export interface BuyerAuthFormProps {
  mode: "login" | "register";
}

export function BuyerAuthForm({ mode }: BuyerAuthFormProps) {
  const t = useTranslations("buyerAccount");
  const locale = useLocale();
  const router = useRouter();

  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const callbackURL = getBuyerOrdersCallbackUrl(locale);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === "register") {
        const result = await authClient.signUp.email({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
          callbackURL,
        });
        if (result.error) {
          setError(result.error.message ?? t("registerFailed"));
          return;
        }
        router.push("/account/orders");
        router.refresh();
        return;
      }

      const result = await authClient.signIn.email({
        email: email.trim().toLowerCase(),
        password,
      });
      if (result.error) {
        setError(result.error.message ?? t("loginFailed"));
        return;
      }

      const sessionRes = await fetch("/api/buyer/session", {
        credentials: "include",
      });
      if (!sessionRes.ok) {
        await authClient.signOut();
        setError(t("buyerRoleRequired"));
        return;
      }

      router.push("/account/orders");
      router.refresh();
    } catch {
      setError(mode === "register" ? t("registerFailed") : t("loginFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const isRegister = mode === "register";

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {isRegister ? (
            <UserPlus className="h-5 w-5 text-primary" aria-hidden="true" />
          ) : (
            <LogIn className="h-5 w-5 text-primary" aria-hidden="true" />
          )}
          <span>{isRegister ? t("registerTitle") : t("loginTitle")}</span>
        </CardTitle>
        <CardDescription>
          {isRegister ? t("registerSubtitle") : t("loginSubtitle")}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <form onSubmit={handleSubmit} className="space-y-4">
          {isRegister ? (
            <div className="space-y-1.5">
              <Label htmlFor="buyer-name">{t("nameLabel")}</Label>
              <Input
                id="buyer-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t("namePlaceholder")}
                data-testid="buyer-name-input"
                required
                minLength={2}
                maxLength={80}
              />
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="buyer-email">{t("emailLabel")}</Label>
            <Input
              id="buyer-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="buyer@example.com"
              data-testid="buyer-email-input"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="buyer-password">{t("passwordLabel")}</Label>
            <Input
              id="buyer-password"
              type="password"
              autoComplete={isRegister ? "new-password" : "current-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              data-testid="buyer-password-input"
              required
              minLength={8}
            />
          </div>

          {error ? (
            <div
              role="alert"
              data-testid="buyer-auth-error"
              className="flex items-start gap-2 rounded-xl border border-destructive/60 bg-destructive/15 px-3 py-2.5 text-sm text-foreground"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          ) : null}

          <Button
            type="submit"
            disabled={submitting}
            data-testid="buyer-auth-submit-btn"
            className="w-full"
          >
            {submitting
              ? isRegister
                ? t("registering")
                : t("signingIn")
              : isRegister
                ? t("registerButton")
                : t("signInButton")}
          </Button>
        </form>

        <div className="flex flex-col gap-2 border-t border-border/60 pt-4 text-center text-sm text-muted-foreground">
          {isRegister ? (
            <p>
              {t("haveAccountPrompt")}{" "}
              <Link
                href="/account/login"
                className="font-semibold text-primary hover:underline"
              >
                {t("signInLink")}
              </Link>
            </p>
          ) : (
            <p>
              {t("noAccountPrompt")}{" "}
              <Link
                href="/account/register"
                className="font-semibold text-primary hover:underline"
              >
                {t("registerLink")}
              </Link>
            </p>
          )}
          <p className="text-xs">
            <Link href="/orders" className="hover:text-foreground hover:underline">
              {t("guestLookupLink")}
            </Link>
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
