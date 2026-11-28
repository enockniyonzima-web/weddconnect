"use server";

import prisma from "@/lib/prisma";
import { unstable_rethrow } from "next/navigation";
import { requireAdmin } from "@/lib/auth-guard";
import { forceClosePendingTransaction, reconcilePendingIremboTransactions, syncIremboTransaction, TReconcileSummary, TSyncResult } from "@/lib/server/payments";
import { RevalidatePages } from "@/services/Server";
import { revalidateFinanceStats } from "@/server-actions/admin-finance";
import { ETransactionStatus } from "@prisma/client";

/** Admin "Reconcile pending" button: verifies every PENDING IremboPay transaction with IremboPay. */
export async function reconcilePendingTransactions(): Promise<{ error?: string; summary?: TReconcileSummary }> {
     try {
          await requireAdmin();
          return { summary: await reconcilePendingIremboTransactions() };
     } catch (error) {
          unstable_rethrow(error);
          console.error("Reconcile pending transactions error:", error);
          return { error: "Reconciliation failed. Please try again." };
     }
}

/**
 * Re-checks one IremboPay transaction (used when an admin opens a pending transaction).
 * Activates the subscription if IremboPay says it's paid, cancels it if it has gone stale.
 */
export async function syncTransactionStatus(id: number): Promise<{
     error?: string;
     state?: TSyncResult["state"];
     transactionStatus?: ETransactionStatus;
     expiryAt?: Date | null;
}> {
     try {
          await requireAdmin();
          const tx = await prisma.transaction.findUnique({
               where: { id },
               select: { id: true, invoiceNumber: true, createdAt: true, transactionStatus: true, provider: true },
          });
          if (!tx) return { error: "Transaction not found" };
          if (tx.provider !== "IREMBO_PAY") return { error: "Not an IremboPay transaction" };

          const r = await syncIremboTransaction(tx);
          const fresh = await prisma.transaction.findUnique({
               where: { id },
               select: { transactionStatus: true, clientSubscription: { select: { expiryAt: true } } },
          });
          return {
               state: r.state,
               transactionStatus: fresh?.transactionStatus,
               expiryAt: fresh?.clientSubscription.expiryAt ?? null,
               error: r.state === "ERROR" ? "Could not reach IremboPay" : undefined,
          };
     } catch (error) {
          unstable_rethrow(error);
          console.error("Sync transaction status error:", error);
          return { error: "Could not check status with IremboPay" };
     }
}

/**
 * Admin "Close stuck payment": re-checks the payment first so a payment that actually went through
 * is credited, never closed. Only if it is still unpaid (or cannot be checked) is it closed, which
 * frees the client to start a new payment. A later real payment is still credited by the webhook.
 */
export async function closeStuckTransaction(id: number): Promise<{ error?: string; outcome?: "paid" | "closed" | "already-closed" }> {
     try {
          await requireAdmin();
          const tx = await prisma.transaction.findUnique({ where: { id }, select: { id: true, invoiceNumber: true, createdAt: true, transactionStatus: true, provider: true } });
          if (!tx) return { error: "Transaction not found" };
          if (tx.transactionStatus !== "PENDING") return { outcome: tx.transactionStatus === "PAID" ? "paid" : "already-closed" };

          const r = tx.provider === "IREMBO_PAY" ? await syncIremboTransaction(tx) : null;
          if (r && (r.state === "PAID" || r.state === "PARTIALLY_PAID")) return { outcome: "paid" };
          if (r && r.state === "CANCELLED") return { outcome: "closed" };

          await forceClosePendingTransaction(tx.id);
          RevalidatePages.transaction();
          RevalidatePages.clientSubscription();
          await revalidateFinanceStats();
          return { outcome: "closed" };
     } catch (error) {
          unstable_rethrow(error);
          console.error("Close stuck transaction error:", error);
          return { error: "Could not close this payment. Please try again." };
     }
}
