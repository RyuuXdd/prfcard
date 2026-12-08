"use client";

import * as React from "react";
import { AlertCircle, Search } from "lucide-react";
import { useTranslations } from "next-intl";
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
import { useRouter } from "@/i18n/navigation";
import { readApiErrorMessage } from "@/lib/http-client";

export function OrderLookupClient() {
  const t = useTranslations("order.lookup");
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [orderCode, setOrderCode] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/orders/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          orderCode: orderCode.trim().toUpperCase(),
        }),
      });

      if (!response.ok) {
        setError(await readApiErrorMessage(response, t("notFound")));
        return;
      }

      const data = (await response.json()) as {
        order: { trackingToken: string };
      };
      router.push(`/orders/${data.order.trackingToken}`);
    } catch {
      setError(t("notFound"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="mx-auto w-full max-w-lg">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Search className="h-5 w-5 text-secondary" aria-hidden="true" />
          <CardTitle>{t("title")}</CardTitle>
        </div>
        <CardDescription>{t("subtitle")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <div
              role="alert"
              data-testid="lookup-error"
              className="flex items-start gap-2.5 rounded-xl border border-destructive/60 bg-destructive/15 px-4 py-3 text-sm text-foreground"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="lookup-email">{t("emailLabel")}</Label>
            <Input
              id="lookup-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={t("emailPlaceholder")}
              data-testid="lookup-email-input"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="lookup-code">{t("orderCodeLabel")}</Label>
            <Input
              id="lookup-code"
              type="text"
              required
              value={orderCode}
              onChange={(event) => setOrderCode(event.target.value)}
              placeholder={t("orderCodePlaceholder")}
              data-testid="lookup-code-input"
            />
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={submitting}
            data-testid="lookup-submit-btn"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? t("submitting") : t("submitButton")}</span>
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
