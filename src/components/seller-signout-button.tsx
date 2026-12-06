"use client";

import * as React from "react";
import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/modules/identity/auth-client";
import { Button } from "@/components/ui/button";

export function SellerSignOutButton() {
  const t = useTranslations("seller");
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);

  const handleSignOut = async () => {
    setLoading(true);
    try {
      await authClient.signOut();
      router.replace("/seller/login");
      router.refresh();
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      onClick={handleSignOut}
      disabled={loading}
    >
      <LogOut className="h-4 w-4" aria-hidden="true" />
      <span>{loading ? t("signingOut") : t("signOutButton")}</span>
    </Button>
  );
}
