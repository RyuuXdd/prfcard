"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ErrorStateProps {
  title: string;
  description: string;
  retryLabel?: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({
  title,
  description,
  retryLabel = "Try again",
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-destructive/40 bg-card px-6 py-12 text-center shadow-sm",
        className,
      )}
    >
      <div
        className="mb-4 flex size-14 items-center justify-center rounded-full border border-destructive/40 bg-destructive/15 text-destructive"
        aria-hidden="true"
      >
        <AlertTriangle className="size-7" />
      </div>
      <h2 className="font-display text-xl font-semibold text-foreground">
        {title}
      </h2>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        {description}
      </p>
      {onRetry ? (
        <div className="mt-6">
          <Button type="button" variant="outline" onClick={onRetry}>
            <RotateCcw className="size-4" aria-hidden="true" />
            <span>{retryLabel}</span>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
