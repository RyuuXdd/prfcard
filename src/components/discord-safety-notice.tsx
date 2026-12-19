import { ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { OWNER_CONTACT } from "@/shared/domain/owner-contact";

export interface DiscordSafetyNoticeProps {
  title: string;
  body: string;
  safetyBefore: string;
  safetyAfter: string;
  className?: string;
  testId?: string;
}

export function DiscordSafetyNotice({
  title,
  body,
  safetyBefore,
  safetyAfter,
  className,
  testId,
}: DiscordSafetyNoticeProps) {
  return (
    <div
      role="note"
      data-testid={testId}
      className={cn(
        "flex items-start gap-2.5 rounded-xl border border-warning/45 bg-warning/10 px-3.5 py-3 text-xs leading-relaxed text-foreground",
        className,
      )}
    >
      <ShieldAlert
        className="mt-0.5 size-4 shrink-0 text-warning"
        aria-hidden="true"
      />
      <div className="space-y-1.5">
        <p>
          <strong className="font-semibold text-foreground">{title}:</strong>{" "}
          <span>{body}</span>
        </p>
        <p>
          <span>{safetyBefore}</span>
          <code className="rounded bg-warning/20 px-1.5 py-0.5 font-mono text-[11px] font-bold text-foreground">
            {OWNER_CONTACT.discordHandle}
          </code>
          <span>{safetyAfter}</span>
        </p>
      </div>
    </div>
  );
}
