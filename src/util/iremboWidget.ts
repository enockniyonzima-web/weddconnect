"use client";

import { checkInvoiceStatus } from "@/server-actions/irembo-pay/invoice";

declare global {
     interface Window {
          IremboPay?: {
               initiate: (opts: { publicKey: string; invoiceNumber: string; locale: string; callback: (err: unknown, resp: unknown) => void }) => void;
               locale: { EN: string; FR: string; RW: string };
               closeModal?: () => void;
          };
     }
}

const IPAY_WIDGET_SRC = process.env.NEXT_PUBLIC_IPAY_WIDGET_SRC || "";

export function loadIremboScript(): Promise<void> {
     return new Promise((resolve, reject) => {
          if (!IPAY_WIDGET_SRC) return reject(new Error("Payment window is not configured"));
          if (window.IremboPay) return resolve();
          const existing = document.getElementById("irembopay-inline-script");
          if (existing) {
               existing.addEventListener("load", () => resolve());
               existing.addEventListener("error", () => reject(new Error("Failed to load payment widget")));
               return;
          }
          const script = document.createElement("script");
          script.id = "irembopay-inline-script";
          script.src = IPAY_WIDGET_SRC;
          script.onload = () => resolve();
          script.onerror = () => reject(new Error("Failed to load payment widget"));
          document.body.appendChild(script);
     });
}

// Opens the widget for an existing (already created, still unpaid) invoice.
export function payInvoice(invoiceNumber: string, onOutcome: () => void) {
     window.IremboPay?.initiate({
          publicKey: process.env.NEXT_PUBLIC_IPAY_PUBLIC_KEY || "",
          invoiceNumber,
          locale: window.IremboPay.locale.EN,
          callback: (err, resp) => {
               // Never trust this callback for activation — it only tells us the widget closed.
               if (err) console.error("IremboPay widget error:", err, resp);
               window.IremboPay?.closeModal?.();
               onOutcome();
          },
     });
}

export type TPollOutcome = "paid" | "closed" | "partial" | "timeout";

/**
 * Keeps checking a payment on the server (which asks the payment service directly — the browser
 * is never trusted) until it is paid, can no longer be paid, or `maxMs` passes.
 * Mobile money approvals, card checks and bank payments can all take a few minutes, so we check
 * often at first and then more gently. Returns a function that stops checking.
 */
export function watchPayment(
     invoiceNumber: string,
     handlers: { onOutcome: (outcome: TPollOutcome) => void; onTick?: (elapsedMs: number) => void },
     maxMs = 5 * 60 * 1000
): () => void {
     const started = Date.now();
     let stopped = false;
     let timer: ReturnType<typeof setTimeout> | undefined;

     const next = () => {
          const elapsed = Date.now() - started;
          if (elapsed >= maxMs) return handlers.onOutcome("timeout");
          timer = setTimeout(check, elapsed < 60_000 ? 3000 : 6000);
     };
     const check = async () => {
          if (stopped) return;
          handlers.onTick?.(Date.now() - started);
          try {
               const res = await checkInvoiceStatus(invoiceNumber);
               if (stopped) return;
               if (res?.state === "paid") return handlers.onOutcome("paid");
               if (res?.state === "closed") return handlers.onOutcome("closed");
               if (res?.state === "partial") return handlers.onOutcome("partial");
          } catch {
               // A failed check (e.g. weak connection) is not a failed payment: just keep checking.
          }
          next();
     };
     timer = setTimeout(check, 1500);
     return () => { stopped = true; if (timer) clearTimeout(timer); };
}

/** @deprecated Use watchPayment. Kept for older callers. */
export function pollInvoiceStatus(invoiceNumber: string, onPaid: () => void, onTimeout: () => void): () => void {
     return watchPayment(invoiceNumber, { onOutcome: (o) => (o === "paid" ? onPaid() : onTimeout()) });
}
