import { useEffect, useRef, type CSSProperties } from "react";

export const NOTICE_DISMISS_MS = 3_200;

export interface UiNotice {
  type: "success" | "error";
  text: string;
}

interface ToastNoticeProps {
  notice: UiNotice | null;
  onDismiss: () => void;
  durationMs?: number;
}

export function ToastNotice({
  notice,
  onDismiss,
  durationMs = NOTICE_DISMISS_MS,
}: ToastNoticeProps) {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!notice) {
      return;
    }
    const timer = window.setTimeout(() => onDismissRef.current(), durationMs);
    return () => window.clearTimeout(timer);
  }, [durationMs, notice]);

  if (!notice) {
    return null;
  }

  return (
    <div
      aria-live={notice.type === "error" ? "assertive" : "polite"}
      className={`notice ${notice.type}`}
      role={notice.type === "error" ? "alert" : "status"}
      style={
        {
          "--notice-duration": `${durationMs}ms`,
        } as CSSProperties
      }
    >
      <span aria-hidden="true" className="notice-mark">
        {notice.type === "success" ? "✓" : "!"}
      </span>
      <p>{notice.text}</p>
      <button aria-label="알림 닫기" onClick={onDismiss} type="button">
        ×
      </button>
      <i aria-hidden="true" className="notice-progress" />
    </div>
  );
}
