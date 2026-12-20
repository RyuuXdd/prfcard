"use client";

import * as React from "react";
import {
  AlertTriangle,
  Copy,
  Download,
  KeyRound,
  LogOut,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { StatusBadge } from "@/components/shared/status-badge";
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
import { authClient } from "@/modules/identity/auth-client";

export interface SellerSecurityPanelProps {
  twoFactorEnabled: boolean;
  twoFactorSetupRequired: boolean;
  twoFactorRequired?: boolean;
}

type SecurityFlow =
  | "idle"
  | "enable-password"
  | "enable-verify"
  | "show-backup-codes"
  | "regenerate-password"
  | "disable-password";

function extractTotpSecret(totpURI: string): string {
  try {
    const parsed = new URL(totpURI);
    return parsed.searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

function formatGroupedSecret(secret: string): string {
  return secret.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();
}

export function SellerSecurityPanel({
  twoFactorEnabled,
  twoFactorSetupRequired,
  twoFactorRequired = twoFactorSetupRequired,
}: SellerSecurityPanelProps) {
  const t = useTranslations("seller.security");
  const router = useRouter();

  const [flow, setFlow] = React.useState<SecurityFlow>("idle");
  const [password, setPassword] = React.useState("");
  const [totpCode, setTotpCode] = React.useState("");
  const [totpURI, setTotpURI] = React.useState("");
  const [backupCodes, setBackupCodes] = React.useState<string[]>([]);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const secretKey = React.useMemo(() => extractTotpSecret(totpURI), [totpURI]);

  const resetFlow = () => {
    setFlow("idle");
    setPassword("");
    setTotpCode("");
    setTotpURI("");
    setBackupCodes([]);
    setErrorMessage(null);
  };

  const handleCopyText = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t("copiedToast"));
    } catch {
      toast.error(t("invalidPasswordOrCode"));
    }
  };

  const handleDownloadBackupCodes = () => {
    const blob = new Blob([backupCodes.join("\n") + "\n"], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "prfcard-backup-codes.txt";
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleRevokeAllSessions = async () => {
    setBusy(true);
    setErrorMessage(null);
    try {
      const result = await authClient.revokeSessions();
      if (result.error) {
        setErrorMessage(t("revokeAllError"));
        setBusy(false);
        return;
      }
      toast.success(t("revokeAllSuccess"));
      router.replace("/seller/login");
      router.refresh();
    } catch {
      setErrorMessage(t("revokeAllError"));
      setBusy(false);
    }
  };

  const handleStartEnable = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setBusy(true);
    try {
      const result = await authClient.twoFactor.enable({ password });
      if (result.error || !result.data || !("totpURI" in result.data)) {
        setErrorMessage(t("invalidPasswordOrCode"));
        setBusy(false);
        return;
      }
      setTotpURI(result.data.totpURI);
      setBackupCodes(result.data.backupCodes ?? []);
      setPassword("");
      setTotpCode("");
      setFlow("enable-verify");
    } catch {
      setErrorMessage(t("invalidPasswordOrCode"));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyEnable = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setErrorMessage(null);
    setBusy(true);
    try {
      const result = await authClient.twoFactor.verifyTotp({
        code: totpCode.trim(),
      });
      if (result.error) {
        setErrorMessage(t("invalidPasswordOrCode"));
        setBusy(false);
        return;
      }
      toast.success(t("enabledSuccess"));
      setTotpCode("");
      setTotpURI("");
      setFlow("show-backup-codes");
    } catch {
      setErrorMessage(t("invalidPasswordOrCode"));
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateBackupCodes = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setErrorMessage(null);
    setBusy(true);
    try {
      const result = await authClient.twoFactor.generateBackupCodes({
        password,
      });
      if (result.error || !result.data) {
        setErrorMessage(t("invalidPasswordOrCode"));
        setBusy(false);
        return;
      }
      setBackupCodes(result.data.backupCodes ?? []);
      setPassword("");
      setFlow("show-backup-codes");
    } catch {
      setErrorMessage(t("invalidPasswordOrCode"));
    } finally {
      setBusy(false);
    }
  };

  const handleDisableTwoFactor = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setErrorMessage(null);
    setBusy(true);
    try {
      const result = await authClient.twoFactor.disable({ password });
      if (result.error) {
        setErrorMessage(t("invalidPasswordOrCode"));
        setBusy(false);
        return;
      }
      toast.success(t("disabledSuccess"));
      resetFlow();
      router.refresh();
    } catch {
      setErrorMessage(t("invalidPasswordOrCode"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      className={twoFactorSetupRequired ? "border-destructive/60" : undefined}
      data-testid="seller-security-panel"
    >
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-lg">
              {twoFactorEnabled ? (
                <ShieldCheck
                  className="size-4 text-highlight"
                  aria-hidden="true"
                />
              ) : (
                <ShieldAlert
                  className="size-4 text-destructive"
                  aria-hidden="true"
                />
              )}
              <span>{t("title")}</span>
            </CardTitle>
            <CardDescription>{t("subtitle")}</CardDescription>
          </div>

          <StatusBadge
            tone={twoFactorEnabled ? "highlight" : "destructive"}
            data-testid="seller-2fa-status"
          >
            {twoFactorEnabled ? t("statusEnabled") : t("statusDisabled")}
          </StatusBadge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {twoFactorSetupRequired ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-destructive/60 bg-destructive/15 px-3.5 py-3 text-sm text-foreground"
            data-testid="seller-2fa-required-banner"
          >
            <AlertTriangle
              className="mt-0.5 size-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-semibold">{t("setupRequiredTitle")}</p>
              <p className="text-muted-foreground">{t("setupRequiredBody")}</p>
            </div>
          </div>
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-lg border border-destructive/60 bg-destructive/15 px-3.5 py-2.5 text-sm text-foreground"
          >
            {errorMessage}
          </div>
        ) : null}

        {flow === "idle" ? (
          <div className="flex flex-wrap items-center gap-3">
            {!twoFactorEnabled ? (
              <Button
                type="button"
                onClick={() => {
                  setErrorMessage(null);
                  setFlow("enable-password");
                }}
                disabled={busy}
                data-testid="enable-2fa-start-btn"
              >
                <KeyRound className="size-4" aria-hidden="true" />
                <span>{t("enableStartButton")}</span>
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setErrorMessage(null);
                    setFlow("regenerate-password");
                  }}
                  disabled={busy}
                  data-testid="regenerate-backup-codes-btn"
                >
                  <KeyRound className="size-4" aria-hidden="true" />
                  <span>{t("regenerateBackupButton")}</span>
                </Button>
                {!twoFactorRequired ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setErrorMessage(null);
                      setFlow("disable-password");
                    }}
                    disabled={busy}
                    data-testid="disable-2fa-start-btn"
                  >
                    <span>{t("disableButton")}</span>
                  </Button>
                ) : (
                  <span
                    className="text-xs text-muted-foreground"
                    data-testid="disable-2fa-blocked-notice"
                  >
                    {t("disableBlockedNotice")}
                  </span>
                )}
              </>
            )}

            <Button
              type="button"
              variant="outline"
              onClick={handleRevokeAllSessions}
              disabled={busy}
              data-testid="revoke-all-sessions-btn"
            >
              <LogOut className="size-4" aria-hidden="true" />
              <span>
                {busy ? t("revokingAll") : t("revokeAllButton")}
              </span>
            </Button>
          </div>
        ) : null}

        {flow === "enable-password" ? (
          <form onSubmit={handleStartEnable} className="max-w-sm space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="enable-2fa-password">
                {t("currentPasswordLabel")}
              </Label>
              <Input
                id="enable-2fa-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={busy}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy}>
                {busy ? t("starting") : t("confirmPasswordButton")}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={resetFlow}
                disabled={busy}
              >
                {t("cancelButton")}
              </Button>
            </div>
          </form>
        ) : null}

        {flow === "enable-verify" ? (
          <form
            onSubmit={handleVerifyEnable}
            className="space-y-4"
            data-testid="enable-2fa-verify-form"
          >
            <p className="text-sm text-muted-foreground">
              {t("verifyStepHint")}
            </p>

            {secretKey ? (
              <div className="space-y-1.5">
                <Label htmlFor="totp-secret-value">{t("secretKeyLabel")}</Label>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    id="totp-secret-value"
                    readOnly
                    value={formatGroupedSecret(secretKey)}
                    className="max-w-sm font-mono"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleCopyText(secretKey)}
                  >
                    <Copy className="size-4" aria-hidden="true" />
                    <span>{t("copyButton")}</span>
                  </Button>
                </div>
              </div>
            ) : null}

            {totpURI ? (
              <div className="space-y-1.5">
                <Label htmlFor="totp-uri-value">{t("totpUriLabel")}</Label>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    id="totp-uri-value"
                    readOnly
                    value={totpURI}
                    className="max-w-lg font-mono text-xs"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleCopyText(totpURI)}
                  >
                    <Copy className="size-4" aria-hidden="true" />
                    <span>{t("copyButton")}</span>
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="max-w-xs space-y-1.5">
              <Label htmlFor="enable-2fa-totp-code">
                {t("verifyCodeLabel")}
              </Label>
              <Input
                id="enable-2fa-totp-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={totpCode}
                onChange={(event) => setTotpCode(event.target.value)}
                disabled={busy}
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy}>
                {busy ? t("activating") : t("activateButton")}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={resetFlow}
                disabled={busy}
              >
                {t("cancelButton")}
              </Button>
            </div>
          </form>
        ) : null}

        {flow === "show-backup-codes" ? (
          <div className="space-y-4" data-testid="backup-codes-panel">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                {t("backupCodesTitle")}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("backupCodesWarning")}
              </p>
            </div>

            <div className="grid max-w-md grid-cols-2 gap-2 rounded-lg border border-border bg-muted/40 p-3 font-mono text-sm">
              {backupCodes.map((code) => (
                <div key={code} className="select-all text-foreground">
                  {code}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleCopyText(backupCodes.join("\n"))}
              >
                <Copy className="size-4" aria-hidden="true" />
                <span>{t("copyBackupCodes")}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleDownloadBackupCodes}
              >
                <Download className="size-4" aria-hidden="true" />
                <span>{t("downloadBackupCodes")}</span>
              </Button>
              <Button
                type="button"
                onClick={() => {
                  resetFlow();
                  router.refresh();
                }}
              >
                {t("doneButton")}
              </Button>
            </div>
          </div>
        ) : null}

        {flow === "regenerate-password" ? (
          <form
            onSubmit={handleRegenerateBackupCodes}
            className="max-w-sm space-y-3"
          >
            <div className="space-y-1.5">
              <Label htmlFor="regen-backup-password">
                {t("currentPasswordLabel")}
              </Label>
              <Input
                id="regen-backup-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={busy}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy}>
                {busy ? t("regenerating") : t("confirmPasswordButton")}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={resetFlow}
                disabled={busy}
              >
                {t("cancelButton")}
              </Button>
            </div>
          </form>
        ) : null}

        {flow === "disable-password" ? (
          <form
            onSubmit={handleDisableTwoFactor}
            className="max-w-sm space-y-3"
          >
            <div className="space-y-1.5">
              <Label htmlFor="disable-2fa-password">
                {t("currentPasswordLabel")}
              </Label>
              <Input
                id="disable-2fa-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={busy}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="destructive" disabled={busy}>
                {busy ? t("disabling") : t("disableButton")}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={resetFlow}
                disabled={busy}
              >
                {t("cancelButton")}
              </Button>
            </div>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}
