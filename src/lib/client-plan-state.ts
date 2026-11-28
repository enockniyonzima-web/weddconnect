// What a client's subscription looks like *to the client*, in one place, so every page (subscribe,
// profile, my subscription) tells the same story. Shared by server and client components.
import { isPendingTx } from "@/lib/admin/client-status";
import { txGroup, type TxGroup } from "@/lib/admin/tx-group";

export const ENDING_SOON_DAYS = 7;

type TxLike = {
     id: number; amount: number; status: string; createdAt: Date | string; transactionStatus: Parameters<typeof txGroup>[0]["transactionStatus"];
     subscription?: { id: number; name: string } | null;
};
type SubLike = {
     expiryAt: Date | string | null;
     subscription: { id: number; name: string } | null;
     transactions: TxLike[];
} | null | undefined;

export type MyPlanState =
     | { kind: "active"; planId: number; planName: string; expiryAt: Date; endingSoon: boolean; daysLeft: number }
     | { kind: "waiting"; planId: number; planName: string; startedAt: Date; amount: number; previousExpiry: Date | null }
     | { kind: "ended"; planId: number; planName: string; expiryAt: Date }
     | { kind: "none" };

export function getMyPlanState(sub: SubLike, now = new Date()): MyPlanState {
     if (!sub || !sub.subscription) return { kind: "none" };
     const expiry = sub.expiryAt ? new Date(sub.expiryAt) : null;

     // A running plan always wins, even if an early renewal payment is also in progress.
     if (expiry && expiry > now) {
          const daysLeft = Math.max(0, Math.ceil((expiry.getTime() - now.getTime()) / 86_400_000));
          return { kind: "active", planId: sub.subscription.id, planName: sub.subscription.name, expiryAt: expiry, endingSoon: daysLeft <= ENDING_SOON_DAYS, daysLeft };
     }

     const pending = sub.transactions.find((t) => isPendingTx(t));
     if (pending) {
          const plan = pending.subscription ?? sub.subscription;
          return { kind: "waiting", planId: plan.id, planName: plan.name, startedAt: new Date(pending.createdAt), amount: pending.amount, previousExpiry: expiry };
     }

     // Only someone who really had a plan (an end date that passed) has an "ended" plan.
     // Choosing a plan and not finishing the payment is not "expired".
     if (expiry) return { kind: "ended", planId: sub.subscription.id, planName: sub.subscription.name, expiryAt: expiry };
     return { kind: "none" };
}

/** Friendly label for a payment in the client's history. */
export const PAYMENT_LABELS: Record<TxGroup, { label: string; tone: "green" | "amber" | "gray" | "blue" }> = {
     paid: { label: "Paid", tone: "green" },
     pending: { label: "Waiting for payment", tone: "amber" },
     failed: { label: "Didn't go through", tone: "gray" },
     partial: { label: "Partly paid", tone: "blue" },
     other: { label: "Not completed", tone: "gray" },
};

export const totalPaid = (txs: TxLike[]) => txs.filter((t) => txGroup(t) === "paid").reduce((s, t) => s + t.amount, 0);
