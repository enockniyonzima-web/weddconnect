"use client";

import { useAuthContext } from "@/components/context/AuthContext";
import { InputSize } from "@/components/ui/forms/text-input";
import { cn } from "@/lib/utils";
import { TSubscriptionCard } from "@/select-types/subscription";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
     CheckCircle, CheckCircle2, Loader2, Phone, ShieldCheck, Wallet, X, Smartphone, CreditCard,
     Landmark, Clock, RotateCcw, Info, AlertTriangle, PartyPopper, MessageCircle, ArrowRight, ExternalLink,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createSubscriptionInvoice } from "@/server-actions/irembo-pay/invoice";
import { loadIremboScript, payInvoice, watchPayment, TPollOutcome } from "@/util/iremboWidget";
import { showMainNotification } from "@/util/NotificationFuncs";
import { ENotificationType } from "@/common/CommonTypes";
import { formatPrice } from "@/util/stringFuncs";
import { ContactInfo } from "@/lib/data/contact-info";
import { normalizeRwPhone, PHONE_HINT } from "@/lib/phone";
import Link from "next/link";

/**
 * choose     → plan summary, "Pay now"
 * paying     → the secure payment window is open
 * confirming → window closed, we are checking whether the money arrived
 * success / failed / waiting / partial → final, friendly outcomes
 */
type Phase = "choose" | "paying" | "confirming" | "success" | "failed" | "waiting" | "partial";
type Notice = { tone: "error" | "warning" | "info"; text: string } | null;

const SUPPORT_PHONE = ContactInfo[0]?.phone ?? "";

/** Only ever link to IremboPay's own secure payment page. */
const safePaymentLink = (url?: string) => {
     try {
          if (!url) return undefined;
          const u = new URL(url);
          return u.protocol === "https:" && (u.hostname === "irembopay.com" || u.hostname.endsWith(".irembopay.com")) ? u.toString() : undefined;
     } catch {
          return undefined;
     }
};
const STEPS = ["Choose plan", "Pay", "Confirmed"] as const;
const stepIndex = (p: Phase) => (p === "choose" ? 0 : p === "success" ? 2 : 1);

/** Changing reassurance while we wait, so nobody thinks it froze. */
const waitingMessage = (elapsedMs: number) => {
     if (elapsedMs < 20_000) return { title: "Checking your payment…", text: "This usually takes a few seconds." };
     if (elapsedMs < 90_000) return { title: "Waiting for confirmation", text: "If you paid by mobile money, please approve the request on your phone. Card and bank payments are being confirmed too." };
     return { title: "Almost there…", text: "Some payments take a few minutes to be confirmed. You can keep this window open, or come back later: your plan will be activated automatically." };
};

export const ClientSubscriptionView = ({ subscription, onComplete, onPaymentWindowChange }: { subscription: TSubscriptionCard; onComplete: () => void; onPaymentWindowChange?: (open: boolean) => void }) => {
     const { user } = useAuthContext();
     const router = useRouter();
     const [phase, setPhase] = useState<Phase>("choose");
     const [loading, setLoading] = useState(false);
     const [notice, setNotice] = useState<Notice>(null);
     const [elapsed, setElapsed] = useState(0);
     const [phone, setPhone] = useState(user?.client?.phone || "");
     const [payment, setPayment] = useState<{ number: string; amount?: number; resumedFrom?: Date; closedPrevious: number; link?: string } | null>(null);
     const stopWatching = useRef<(() => void) | null>(null);
     const starting = useRef(false); // blocks a second payment start from a double tap
     const paymentWindowOpen = useRef(false); // is the secure payment window showing right now?
     const currentInvoice = useRef<string | null>(null); // read by the background checker (state would be stale)
     // Ask for a phone when none is saved, or the saved one can't be used for payment.
     const [needsPhone, setNeedsPhone] = useState(!normalizeRwPhone(user?.client?.phone));

     // Kept in a ref so a new callback from the parent never restarts (and silently stops) the payment check.
     const windowChange = useRef(onPaymentWindowChange);
     windowChange.current = onPaymentWindowChange;
     useEffect(() => () => { stopWatching.current?.(); windowChange.current?.(false); }, []);

     // Already subscribed: nothing to pay.
     if (phase === "choose" && user?.client?.subscription?.expiryAt) {
          const exp = new Date(user.client.subscription.expiryAt);
          if (exp > new Date()) {
               return (
                    <div className="flex flex-col items-center gap-4 py-8 text-center">
                         <CheckCircle size={48} className="text-blue-400" />
                         <h3 className="text-lg font-bold text-white">You&apos;re already subscribed</h3>
                         <p className="max-w-xs text-sm text-gray-400">Your <span className="font-medium text-blue-300">{user.client.subscription.subscription.name}</span> plan is active until {exp.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.</p>
                         <Link href="/posts" onClick={onComplete} className="mt-2 rounded-full bg-blue-600 px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-500">Browse vendors</Link>
                    </div>
               );
          }
     }

     const setPaymentWindow = (open: boolean) => {
          paymentWindowOpen.current = open;
          windowChange.current?.(open);
     };
     /** Bring our window back (closing the payment window if it is still showing). */
     const returnFromPaymentWindow = () => {
          if (!paymentWindowOpen.current) return;
          try { window.IremboPay?.closeModal?.(); } catch { /* window already closed */ }
          setPaymentWindow(false);
     };

     const finish = (outcome: TPollOutcome) => {
          stopWatching.current = null;
          // Still paying in the window and no answer yet: keep checking quietly instead of interrupting.
          if (outcome === "timeout" && paymentWindowOpen.current && currentInvoice.current) {
               stopWatching.current = watchPayment(currentInvoice.current, { onOutcome: finish, onTick: setElapsed });
               return;
          }
          returnFromPaymentWindow();
          if (outcome === "paid") {
               setPhase("success");
               showMainNotification(`Your ${subscription.name} plan is now active. Enjoy!`, ENotificationType.PASS, { title: "Payment received" });
               router.refresh();
          } else if (outcome === "closed") {
               setPhase("failed");
          } else if (outcome === "partial") {
               setPhase("partial");
          } else {
               setPhase("waiting");
          }
     };

     /** background: keep the current screen (used while the payment window is open). */
     const startWatching = (invoiceNumber: string, maxMs?: number, background = false) => {
          stopWatching.current?.();
          setElapsed(0);
          if (!background) setPhase("confirming");
          stopWatching.current = watchPayment(invoiceNumber, { onOutcome: finish, onTick: setElapsed }, maxMs);
     };

     const openPaymentWindow = async (invoiceNumber: string) => {
          try {
               await loadIremboScript();
          } catch {
               // The page version still works when the window can't load, so we keep checking for the payment.
               startWatching(invoiceNumber);
               setNotice({ tone: "error", text: "We couldn't open the payment window. You can use the secure payment page below instead. You haven't been charged." });
               return;
          }
          currentInvoice.current = invoiceNumber;
          setPhase("paying");
          // Our window steps aside so the payment window has the whole screen (important on phones).
          setPaymentWindow(true);
          // Check quietly in the background too, so a payment is recognised even if the window never reports back.
          startWatching(invoiceNumber, undefined, true);
          // The window closing doesn't tell us whether they paid — we always check on the server.
          payInvoice(invoiceNumber, () => {
               setPaymentWindow(false);
               startWatching(invoiceNumber);
          });
     };

     /** "Back to WeddConnect" while the payment window is open. */
     const leavePaymentWindow = () => {
          returnFromPaymentWindow();
          if (currentInvoice.current) startWatching(currentInvoice.current);
     };

     const handlePay = async () => {
          if (starting.current) return;
          setNotice(null);
          if (needsPhone && !normalizeRwPhone(phone)) {
               setNotice({ tone: "warning", text: phone.trim() ? `That phone number doesn't look right. ${PHONE_HINT}` : `Please enter your phone number so we can set up your payment. ${PHONE_HINT}` });
               return;
          }
          starting.current = true;
          setLoading(true);
          try {
               // The server cleans and checks the number again; a saved number is used when none is typed.
               const res = await createSubscriptionInvoice(subscription.id, needsPhone ? phone : undefined);
               if (res.needsPhone) setNeedsPhone(true);
               if (res.alreadyPaid) return finish("paid"); // an earlier payment turned out to be complete
               if (res.busy) {
                    setNotice({ tone: "info", text: res.busy });
                    return;
               }
               if (res.error || !res.invoiceNumber) {
                    const text = res.error || "We couldn't start your payment just now. Please try again in a moment. You haven't been charged.";
                    setNotice({ tone: "error", text });
                    showMainNotification(text, ENotificationType.FAIL, { title: "Payment not started" });
                    return;
               }
               setPayment({ number: res.invoiceNumber, amount: res.amount, resumedFrom: res.resumedFrom, closedPrevious: res.closedPrevious ?? 0, link: safePaymentLink(res.paymentLinkUrl) });
               await openPaymentWindow(res.invoiceNumber);
          } catch {
               setNotice({ tone: "error", text: "Something went wrong on our side. Please try again in a moment. You haven't been charged." });
          } finally {
               starting.current = false;
               setLoading(false);
          }
     };

     const tryAgain = () => {
          stopWatching.current?.();
          setPhase("choose");
          void handlePay();
     };

     const amount = payment?.amount ?? subscription.price;
     const wait = waitingMessage(elapsed);

     return (
          <div className="flex flex-col gap-5">
               {/* Progress */}
               <ol className="grid grid-cols-3 gap-2" aria-label="Payment steps">
                    {STEPS.map((label, i) => {
                         const done = stepIndex(phase) > i || phase === "success";
                         const current = stepIndex(phase) === i && phase !== "success";
                         return (
                              <li key={label} className="flex flex-col gap-1.5">
                                   <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                                        <motion.div className="h-full rounded-full bg-blue-500" initial={false} animate={{ width: done ? "100%" : current ? "50%" : "0%" }} transition={{ duration: 0.4 }} />
                                   </div>
                                   <span className={cn("text-[11px] font-medium", done || current ? "text-gray-200" : "text-gray-600")}>{label}</span>
                              </li>
                         );
                    })}
               </ol>

               {phase === "paying" && typeof document !== "undefined" && createPortal(
                    <motion.button
                         type="button"
                         onClick={leavePaymentWindow}
                         initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 6 }}
                         className="fixed left-1/2 top-[calc(env(safe-area-inset-top)+0.5rem)] z-[2147483000] -translate-x-1/2 rounded-full border border-white/15 bg-gray-950/90 px-4 py-2 text-xs font-semibold text-white shadow-xl backdrop-blur hover:bg-gray-900"
                    >
                         ← Back to WeddConnect
                    </motion.button>,
                    document.body
               )}

               <AnimatePresence mode="wait">
                    <motion.div key={phase} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
                         {phase === "choose" && (
                              <div className="flex flex-col gap-5">
                                   {notice && <NoticeBox notice={notice} />}
                                   <div className="rounded-2xl border border-blue-600/30 bg-blue-600/10 p-5">
                                        <div className="mb-3 flex items-start justify-between gap-3">
                                             <h3 className="text-xl font-bold text-white">{subscription.name}</h3>
                                             <span className="shrink-0 rounded-full border border-blue-600/30 bg-blue-600/20 px-2.5 py-1 text-sm font-medium text-blue-200">{subscription.duration} {subscription.durationUnit}{subscription.duration === 1 ? "" : "s"}</span>
                                        </div>
                                        <p className="mb-4"><span className="text-3xl font-extrabold text-white">Rwf {formatPrice(subscription.price)}</span><span className="ml-1.5 text-sm text-gray-400">one payment</span></p>
                                        {subscription.benefits && subscription.benefits.length > 0 && (
                                             <ul className="flex flex-col gap-2">
                                                  {subscription.benefits.map((b, i) => (
                                                       <li key={i} className="flex items-center gap-2 text-sm text-gray-300"><CheckCircle size={14} className="shrink-0 text-blue-400" />{b}</li>
                                                  ))}
                                             </ul>
                                        )}
                                   </div>

                                   {needsPhone && (
                                        <label className="flex flex-col gap-1.5">
                                             <span className="text-xs font-medium text-gray-300">Your phone number <span className="text-rose-400">*</span></span>
                                             <input
                                                  type="tel" inputMode="numeric" autoComplete="tel" maxLength={16}
                                                  value={phone}
                                                  onChange={(e) => setPhone(e.target.value)}
                                                  placeholder="e.g. 0788123456"
                                                  className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-white transition-colors placeholder:text-gray-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                                             />
                                             <span className="text-[11px] text-gray-500">Your Rwandan mobile number. We only ask for this once.</span>
                                        </label>
                                   )}

                                   <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                                        <p className="mb-2 text-xs font-medium text-gray-300">You can pay with</p>
                                        <div className="flex flex-wrap gap-2 text-xs text-gray-300">
                                             <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1"><Smartphone size={13} className="text-blue-300" /> Mobile money</span>
                                             <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1"><CreditCard size={13} className="text-blue-300" /> Bank card</span>
                                             <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1"><Landmark size={13} className="text-blue-300" /> Other options shown next</span>
                                        </div>
                                   </div>

                                   <button type="button" disabled={loading} onClick={handlePay} className="flex w-full items-center justify-center gap-2 rounded-full bg-blue-600 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50">
                                        {loading ? <><Loader2 size={16} className="animate-spin" /> Getting your payment ready…</> : <>Pay Rwf {formatPrice(subscription.price)} now <ArrowRight size={16} /></>}
                                   </button>
                                   <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-gray-500"><ShieldCheck size={12} /> Secure payment. You&apos;ll never be charged twice for the same plan.</p>
                              </div>
                         )}

                         {phase === "paying" && (
                              <div className="flex flex-col items-center gap-4 py-6 text-center">
                                   <span className="flex size-16 items-center justify-center rounded-full bg-blue-500/10"><Wallet size={28} className="text-blue-300" /></span>
                                   <div>
                                        <h3 className="text-lg font-bold text-white">Complete your payment</h3>
                                        <p className="mx-auto mt-2 max-w-xs text-sm text-gray-400">Choose how you&apos;d like to pay in the secure window and follow the steps. We&apos;ll confirm it here as soon as you&apos;re done.</p>
                                   </div>
                                   {payment && <PaymentSummary payment={payment} amount={amount} />}
                              </div>
                         )}

                         {phase === "confirming" && (
                              <div className="flex flex-col items-center gap-4 py-6 text-center">
                                   <span className="relative flex size-16 items-center justify-center">
                                        <span className="absolute inset-0 animate-ping rounded-full bg-blue-500/20" />
                                        <Loader2 size={36} className="animate-spin text-blue-400" />
                                   </span>
                                   <div aria-live="polite">
                                        <h3 className="text-lg font-bold text-white">{wait.title}</h3>
                                        <p className="mx-auto mt-2 max-w-xs text-sm text-gray-400">{wait.text}</p>
                                   </div>
                                   {payment && <PaymentSummary payment={payment} amount={amount} />}
                                   {notice && <NoticeBox notice={notice} />}
                                   {payment?.link && <PaymentPageLink href={payment.link} />}
                                   <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
                                        {payment && (
                                             <button type="button" onClick={() => openPaymentWindow(payment.number)} className="rounded-full border border-white/10 py-2.5 text-sm text-gray-200 transition-colors hover:bg-white/5">
                                                  I haven&apos;t paid yet
                                             </button>
                                        )}
                                        <button type="button" onClick={() => { stopWatching.current?.(); onComplete(); }} className="rounded-full border border-white/10 py-2.5 text-sm text-gray-400 transition-colors hover:bg-white/5">
                                             I&apos;ll come back later
                                        </button>
                                   </div>
                              </div>
                         )}

                         {phase === "success" && (
                              <div className="flex flex-col items-center gap-5 py-4 text-center">
                                   <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 16 }} className="flex size-20 items-center justify-center rounded-full border border-emerald-500/30 bg-emerald-500/10">
                                        <PartyPopper size={34} className="text-emerald-300" />
                                   </motion.span>
                                   <div>
                                        <h3 className="text-xl font-bold text-white">You&apos;re all set!</h3>
                                        <p className="mx-auto mt-2 max-w-xs text-sm text-gray-400">We received your payment. Your <span className="font-medium text-white">{subscription.name}</span> plan is now active, so you can contact all the wedding vendors you like.</p>
                                   </div>
                                   <Link href="/posts" onClick={onComplete} className="inline-flex items-center gap-2 rounded-full bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500">Start browsing vendors <ArrowRight size={15} /></Link>
                              </div>
                         )}

                         {phase === "failed" && (
                              <Outcome
                                   icon={<RotateCcw size={30} className="text-amber-300" />}
                                   tone="amber"
                                   title="Your payment didn't go through"
                                   text="No worries: this attempt wasn't completed, so you haven't been charged. This can happen if the payment was cancelled, took too long, or there wasn't enough balance. If money did leave your account, it will still be credited to your plan automatically. You can try again whenever you're ready."
                                   primary={{ label: "Try again", onClick: tryAgain }}
                              />
                         )}

                         {phase === "waiting" && (
                              <Outcome
                                   icon={<Clock size={30} className="text-blue-300" />}
                                   tone="blue"
                                   title="We're still waiting for confirmation"
                                   text="Your payment may still be on its way. Some payments take a little longer to be confirmed. You can close this window: as soon as it's confirmed, your plan is activated automatically and you'll see it on your profile."
                                   primary={payment ? { label: "Check again", onClick: () => startWatching(payment.number, 2 * 60 * 1000) } : undefined}
                                   secondary={{ label: "Close for now", onClick: onComplete }}
                              />
                         )}

                         {phase === "partial" && (
                              <Outcome
                                   icon={<AlertTriangle size={30} className="text-amber-300" />}
                                   tone="amber"
                                   title="We received part of your payment"
                                   text="Only part of the amount arrived. Please contact us and we'll sort it out with you quickly. You won't lose what you already paid."
                                   primary={SUPPORT_PHONE ? { label: "Call us", href: `tel:${SUPPORT_PHONE}` } : undefined}
                                   secondary={SUPPORT_PHONE ? { label: "WhatsApp us", href: `https://wa.me/${SUPPORT_PHONE.replace(/\D/g, "")}` } : undefined}
                              />
                         )}
                    </motion.div>
               </AnimatePresence>

               {(phase === "failed" || phase === "waiting") && SUPPORT_PHONE && (
                    <p className="text-center text-xs text-gray-500">
                         Need help? <a href={`tel:${SUPPORT_PHONE}`} className="text-blue-300 hover:text-blue-200">Call</a> or <a href={`https://wa.me/${SUPPORT_PHONE.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" className="text-emerald-300 hover:text-emerald-200">WhatsApp us</a>. We&apos;re happy to help.
                    </p>
               )}
          </div>
     );
};

const NOTICE_STYLES = {
     error: { box: "border-rose-500/30 bg-rose-500/10 text-rose-100", icon: AlertTriangle, iconCls: "text-rose-300" },
     warning: { box: "border-amber-500/30 bg-amber-500/10 text-amber-100", icon: AlertTriangle, iconCls: "text-amber-300" },
     info: { box: "border-blue-500/30 bg-blue-500/10 text-blue-100", icon: Info, iconCls: "text-blue-300" },
};

/** Message shown inside the payment window itself, so it can never be hidden behind anything. */
const NoticeBox = ({ notice }: { notice: NonNullable<Notice> }) => {
     const s = NOTICE_STYLES[notice.tone];
     return (
          <motion.div role={notice.tone === "error" ? "alert" : "status"} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className={cn("flex gap-3 rounded-xl border p-3.5 text-sm leading-relaxed", s.box)}>
               <s.icon size={18} className={cn("mt-0.5 shrink-0", s.iconCls)} />
               <p>{notice.text}</p>
          </motion.div>
     );
};

type Action = { label: string; onClick?: () => void; href?: string };
const ActionBtn = ({ a, primary }: { a: Action; primary?: boolean }) => {
     const cls = primary
          ? "flex items-center justify-center gap-1.5 rounded-full bg-blue-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
          : "flex items-center justify-center gap-1.5 rounded-full border border-white/10 py-2.5 text-sm text-gray-300 transition-colors hover:bg-white/5";
     const icon = a.href?.startsWith("tel:") ? <Phone size={14} /> : a.href?.includes("wa.me") ? <MessageCircle size={14} /> : null;
     return a.href
          ? <a href={a.href} target={a.href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" className={cls}>{icon}{a.label}</a>
          : <button type="button" onClick={a.onClick} className={cls}>{a.label}</button>;
};

const Outcome = ({ icon, tone, title, text, primary, secondary }: { icon: React.ReactNode; tone: "amber" | "blue"; title: string; text: string; primary?: Action; secondary?: Action }) => (
     <div className="flex flex-col items-center gap-5 py-4 text-center">
          <span className={cn("flex size-16 items-center justify-center rounded-full border", tone === "amber" ? "border-amber-500/25 bg-amber-500/10" : "border-blue-500/25 bg-blue-500/10")}>{icon}</span>
          <div>
               <h3 className="text-xl font-bold text-white">{title}</h3>
               <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-gray-400">{text}</p>
          </div>
          {(primary || secondary) && (
               <div className={cn("grid w-full gap-2", primary && secondary ? "grid-cols-2" : "grid-cols-1")}>
                    {primary && <ActionBtn a={primary} primary />}
                    {secondary && <ActionBtn a={secondary} />}
               </div>
          )}
     </div>
);

/** Fallback to IremboPay's full secure page (opens in a new tab; we keep checking here). */
const PaymentPageLink = ({ href }: { href: string }) => (
     <a href={href} target="_blank" rel="noopener noreferrer" className="flex w-full items-center justify-center gap-2 rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-sm font-medium text-blue-100 transition-colors hover:bg-blue-500/20">
          <ExternalLink size={15} /> Trouble paying? Open the secure payment page
     </a>
);

// Shows exactly what is being paid, plus reassurance when an earlier payment was reused or closed.
const PaymentSummary = ({ payment, amount }: { payment: { number: string; resumedFrom?: Date; closedPrevious: number }; amount: number }) => (
     <div className="flex w-full flex-col gap-3 text-left">
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-xs">
               <span className="text-gray-400">Payment reference <span className="font-mono font-medium text-white">{payment.number}</span></span>
               <span className="font-semibold text-white">Rwf {formatPrice(amount)}</span>
          </div>
          {(payment.resumedFrom || payment.closedPrevious > 0) && (
               <div className="flex gap-2.5 rounded-xl border border-blue-600/30 bg-blue-600/10 px-4 py-3">
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-blue-300" />
                    <div className="flex flex-col gap-1 text-xs text-gray-300">
                         {payment.resumedFrom && <p>You started this payment on {new Date(payment.resumedFrom).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. We&apos;re continuing that same payment, so <span className="font-medium text-white">you&apos;ll only pay once</span>.</p>}
                         {payment.closedPrevious > 0 && <p>Your earlier unfinished payment{payment.closedPrevious === 1 ? " was" : "s were"} closed, so there&apos;s no risk of paying twice.</p>}
                    </div>
               </div>
          )}
     </div>
);

export const ClientSubscriptionViewBtn = ({ subscription, showBtnName = true, showBtnIcon, btnSize = "md", btnTitle = "Choose Plan", onComplete, className }: { subscription: TSubscriptionCard; showBtnName?: boolean; showBtnIcon?: boolean; btnSize?: InputSize; btnTitle?: string; onComplete?: () => void; className?: string }) => {
     const [open, setOpen] = useState(false);
     // While the secure payment window is open, our window hides (but keeps its state) so the
     // payment window gets the whole screen, can scroll on phones, and nothing traps its focus.
     const [paymentWindowOpen, setPaymentWindowOpen] = useState(false);
     const [mounted, setMounted] = useState(false);
     const sizeClasses: Record<InputSize, string> = { sm: "h-8 px-3 text-xs gap-1.5", md: "h-10 px-4 text-sm gap-2", lg: "h-12 px-5 text-base gap-2" };
     const iconSizes: Record<InputSize, number> = { sm: 14, md: 16, lg: 18 };
     const visible = open && !paymentWindowOpen;

     useEffect(() => setMounted(true), []);

     // Lock page scroll only while our own window is showing.
     useEffect(() => {
          if (!visible) return;
          const prev = document.body.style.overflow;
          document.body.style.overflow = "hidden";
          return () => { document.body.style.overflow = prev; };
     }, [visible]);

     // Escape closes our window (never while the payment window is open).
     useEffect(() => {
          if (!visible) return;
          const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
          document.addEventListener("keydown", onKey);
          return () => document.removeEventListener("keydown", onKey);
     }, [visible]);

     const close = () => { setOpen(false); setPaymentWindowOpen(false); };
     const handleComplete = () => { close(); onComplete?.(); };

     return (
          <>
               <button type="button" onClick={() => setOpen(true)} className={cn("inline-flex cursor-pointer items-center justify-center rounded-full bg-blue-600 font-medium text-white shadow-lg shadow-blue-600/20 transition-all duration-200 hover:bg-blue-500 active:scale-[0.97]", sizeClasses[btnSize], className)}>
                    {showBtnIcon && <Wallet size={iconSizes[btnSize]} strokeWidth={2} className="shrink-0" />}
                    {showBtnName && <span>{btnTitle}</span>}
               </button>
               {mounted && open && createPortal(
                    <div className={cn("fixed inset-0 z-50", !visible && "hidden")} role="dialog" aria-modal={visible} aria-label={`${subscription.name} plan payment`}>
                         <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" aria-hidden="true" onClick={close} />
                         <div className="absolute inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4 pointer-events-none">
                              <div className="pointer-events-auto relative max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl border border-white/10 bg-gray-900 shadow-2xl shadow-black/50 sm:max-h-[90vh] sm:w-[92vw] sm:max-w-lg sm:rounded-2xl">
                                   <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-blue-600 via-blue-500 to-blue-900" />
                                   <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-white/5 bg-gray-900/95 px-5 py-4 backdrop-blur-md">
                                        <div className="flex items-center gap-2.5">
                                             <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-md shadow-blue-600/25"><Wallet size={16} strokeWidth={2} /></div>
                                             <div>
                                                  <h3 className="text-sm font-semibold text-white">{subscription.name} plan</h3>
                                                  <p className="text-xs text-gray-400">Rwf {formatPrice(subscription.price)} · {subscription.duration} {subscription.durationUnit}{subscription.duration === 1 ? "" : "s"}</p>
                                             </div>
                                        </div>
                                        <button type="button" onClick={close} title="Close" aria-label="Close" className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/5 text-gray-400 transition-all hover:border-white/20 hover:bg-white/10 hover:text-white"><X size={16} strokeWidth={2} /></button>
                                   </div>
                                   <div className="relative px-5 py-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]">
                                        <ClientSubscriptionView onComplete={handleComplete} subscription={subscription} onPaymentWindowChange={setPaymentWindowOpen} />
                                   </div>
                              </div>
                         </div>
                    </div>,
                    document.body
               )}
          </>
     );
};
