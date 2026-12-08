import * as React from "react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type StatusTone =
  | "neutral"
  | "primary"
  | "highlight"
  | "success"
  | "warning"
  | "destructive";

const TONE_TO_VARIANT: Record<StatusTone, BadgeProps["variant"]> = {
  neutral: "outline",
  primary: "default",
  highlight: "highlight",
  success: "success",
  warning: "warning",
  destructive: "destructive",
};

export interface StatusBadgeProps
  extends Omit<BadgeProps, "variant"> {
  tone?: StatusTone;
  icon?: React.ReactNode;
}

export function StatusBadge({
  tone = "neutral",
  icon,
  className,
  children,
  ...props
}: StatusBadgeProps) {
  return (
    <Badge
      variant={TONE_TO_VARIANT[tone]}
      className={cn("whitespace-nowrap", className)}
      {...props}
    >
      {icon ? (
        <span className="shrink-0" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <span>{children}</span>
    </Badge>
  );
}
