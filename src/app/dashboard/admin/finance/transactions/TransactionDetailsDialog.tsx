"use client";

import { TTransactionAdmin } from "@/select-types/transaction";
import { formatRwf } from "@/lib/admin/format";
import { getDate } from "@/util/DateFunctions";
import { X, Receipt, User as UserIcon, FileText, Loader2, Unlock } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ETransactionStatus } from "@prisma/client";
import { syncTransactionStatus, closeStuckTransaction } from "@/server-actions/irembo-pay/admin";
import { ContactClientButtons } from "@/components/buttons/ContactClientButtons";
import { ResultBadge } from "./TransactionsTable";
import { TransactionProviderBadge } from "../TransactionProviderBadge";

export const TransactionDetailsDialog = ({ transaction, onClose }: { transaction: TTransactionAdmin; onClose: () => void }) => {
     const { clientSubscription } = transaction;
     const plan = transaction.subscription ?? clientSubscription.subscription;
     const router = useRouter();
     const [status, setStatus] = useState<ETransactionStatus>(transaction.transactionStatus);
     const [expiryAt, setExpiryAt] = useState<Date | null>(clientSubscription.expiryAt);
     const [syncing, setSyncing] = useState(false);
     const [closing, setClosing] = useState(false);

     // Frees a client who is blocked by an old payment that never completed.
     const handleCloseStuck = async () => {
          if (!window.confirm("Close this pending payment?\n\nWe check it one last time first: if it was paid, the client's plan is activated instead. Otherwise it is closed and the client can start a new payment. If money for it arrives later, it is still credited automatically.")) return;
          setClosing(true);
          try {
               const res = await closeStuckTransaction(transaction.id);
               if (res.error) return void toast.error(res.error);
               if (res.outcome === "paid") { setStatus("PAID"); toast.success("This payment was actually paid. The client's plan is now active."); }
               else { setStatus("CANCELLED"); toast.success("Payment closed. The client can now start a new payment."); }
               router.refresh();
          } finally {
               setClosing(false);
          }
     };

     // Pending IremboPay transactions are re-checked with IremboPay as soon as they're viewed, so
     // a payment whose webhook never landed gets activated (and a stale one cancelled) right here.
     const shouldSync = transaction.provider === "IREMBO_PAY" && transaction.transactionStatus === "PENDING" && !!transaction.invoiceNumber;
     useEffect(() => {
          if (!shouldSync) return;
          let active = true;
          setSyncing(true);
          syncTransactionStatus(transaction.id)
               .then((res) => {
                    if (!active) return;
                    if (res.error) return void toast.error(res.error);
                    if (res.transactionStatus) setStatus(res.transactionStatus);
                    if (res.expiryAt !== undefined) setExpiryAt(res.expiryAt);
                    if (res.state === "PAID") toast.success("IremboPay confirms this payment — subscription activated");
                    else if (res.state === "CANCELLED") toast.info("Unpaid for over 24 hours — transaction cancelled");
                    if (res.state !== "PENDING") router.refresh();
               })
               .finally(() => active && setSyncing(false));
          return () => { active = false; };
     }, [shouldSync, transaction.id, router]);

     return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
               <div
                    className="bg-gray-900 border border-gray-800 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col"
                    onClick={(e) => e.stopPropagation()}
               >
                    <div className="bg-gradient-to-r from-blue-600 to-blue-700 p-6 text-white">
                         <div className="flex items-start justify-between gap-4">
                              <div className="flex items-center gap-3">
                                   <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                                        <Receipt size={20} />
                                   </div>
                                   <div>
                                        <h3 className="text-lg font-bold">Transaction #{transaction.id}</h3>
                                        <p className="text-xs text-blue-100">{transaction.invoiceNumber ? `Invoice ${transaction.invoiceNumber}` : "Manual payment"}</p>
                                   </div>
                              </div>
                              <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors">
                                   <X size={16} />
                              </button>
                         </div>
                         <div className="flex flex-wrap gap-2 mt-4">
                              <ResultBadge tx={{ transactionStatus: status, status: transaction.status }} />
                              {syncing && (
                                   <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-white/10 text-blue-100">
                                        <Loader2 size={12} className="animate-spin" /> Checking IremboPay...
                                   </span>
                              )}
                              <TransactionProviderBadge provider={transaction.provider} />
                         </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-6">
                         {/* Payment summary */}
                         <section className="flex flex-col gap-3">
                              <h4 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">Payment Summary</h4>
                              <div className="grid grid-cols-2 gap-3">
                                   <DetailItem label="Amount" value={formatRwf(transaction.amount)} emphasize />
                                   <DetailItem label="Unit Price × Qty" value={`${formatRwf(transaction.price)} × ${transaction.quantity}`} />
                                   <DetailItem label="Method" value={transaction.paymentMethod || transaction.transactionMethod || "—"} />
                                   <DetailItem label="Pay Number" value={transaction.payNumber || "—"} />
                                   <DetailItem label="Created" value={getDate(transaction.createdAt)} />
                                   <DetailItem label="Updated" value={getDate(transaction.updatedAt)} />
                                   {transaction.invoiceNumber && <DetailItem label="Invoice Number" value={transaction.invoiceNumber} />}
                                   {transaction.provider === "MANUAL" && <DetailItem label="Verification Code" value={String(transaction.verificationCode)} />}
                              </div>
                              {transaction.provider === "MANUAL" && transaction.proof && (
                                   <a href={transaction.proof} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300 w-fit">
                                        <FileText size={13} /> View proof of payment
                                   </a>
                              )}
                         </section>

                         {status === "PENDING" && (
                              <section className="flex flex-col gap-3 rounded-xl border border-amber-500/25 bg-amber-500/5 p-4">
                                   <div>
                                        <p className="text-sm font-semibold text-amber-200">Is this client stuck?</p>
                                        <p className="mt-1 text-xs leading-relaxed text-gray-400">While this payment is open the client cannot start a new one. If they say they can&apos;t pay, close it here. It is checked one last time first, so a real payment is never lost.</p>
                                   </div>
                                   <button type="button" onClick={handleCloseStuck} disabled={closing || syncing} className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25 disabled:opacity-50">
                                        {closing ? <Loader2 size={13} className="animate-spin" /> : <Unlock size={13} />} {closing ? "Checking..." : "Close stuck payment"}
                                   </button>
                              </section>
                         )}

                         {/* Plan info */}
                         <section className="flex flex-col gap-3">
                              <h4 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">Plan</h4>
                              <div className="bg-gray-800/50 rounded-lg p-4 flex items-center justify-between">
                                   <div>
                                        <p className="text-sm font-semibold text-white">{plan.name}</p>
                                        <p className="text-xs text-gray-500">{expiryAt ? `Expires ${getDate(expiryAt)}` : "No active expiry"}</p>
                                   </div>
                                   <p className="text-sm font-bold text-white">{formatRwf(plan.price)}</p>
                              </div>
                         </section>

                         {/* Client & contact */}
                         <section className="flex flex-col gap-3">
                              <h4 className="text-sm font-semibold text-gray-400 uppercase tracking-wider flex items-center gap-1.5"><UserIcon size={13} /> Client & Contact</h4>
                              <div className="bg-gray-800/50 rounded-lg p-4 flex flex-col gap-3">
                                   <div>
                                        <p className="text-sm font-semibold text-white">{clientSubscription.client.name}</p>
                                        <p className="text-xs text-gray-500">{clientSubscription.client.user.email}</p>
                                        <p className="text-xs text-gray-500">{clientSubscription.client.phone}</p>
                                   </div>
                                   <ContactClientButtons phone={clientSubscription.client.phone} email={clientSubscription.client.user.email} clientName={clientSubscription.client.name} />
                              </div>
                         </section>
                    </div>

                    <div className="border-t border-gray-800 bg-gray-800/50 p-4 flex justify-end">
                         <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700 transition-colors">Close</button>
                    </div>
               </div>
          </div>
     );
};

const DetailItem = ({ label, value, emphasize }: { label: string; value: string; emphasize?: boolean }) => (
     <div className="flex flex-col gap-0.5">
          <span className="text-xs text-gray-500">{label}</span>
          <span className={emphasize ? "text-base font-bold text-white" : "text-sm text-gray-300"}>{value}</span>
     </div>
);
