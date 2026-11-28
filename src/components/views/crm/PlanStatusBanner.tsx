import Link from "next/link";
import { ShieldCheck, Clock, CalendarClock, Sparkles, Hourglass, ArrowRight } from "lucide-react";
import type { MyPlanState } from "@/lib/client-plan-state";
import type { TSubscriptionCard } from "@/select-types/subscription";
import { ClientSubscriptionViewBtn } from "./ClientSubscriptionView";

const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Kigali" });
const fmtTime = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kigali" });

const TONES = {
     green: "border-emerald-500/30 bg-gradient-to-br from-emerald-950/40 to-gray-900",
     amber: "border-amber-500/30 bg-gradient-to-br from-amber-950/30 to-gray-900",
     blue: "border-blue-500/30 bg-gradient-to-br from-blue-950/40 to-gray-900",
     gray: "border-gray-700 bg-gradient-to-br from-gray-900 to-gray-950",
} as const;
const ICON_TONES = { green: "bg-emerald-500/15 text-emerald-300", amber: "bg-amber-500/15 text-amber-300", blue: "bg-blue-500/15 text-blue-300", gray: "bg-gray-800 text-gray-300" } as const;

/**
 * The client's real plan situation, always visible on the page (never only as a pop-up), with the
 * one action that makes sense next. "plans" lets the banner open the payment window directly.
 */
export const PlanStatusBanner = ({ state, plans, browseHref }: { state: MyPlanState; plans: TSubscriptionCard[]; browseHref?: string }) => {
     const planFor = (id: number) => plans.find((p) => p.id === id);

     let tone: keyof typeof TONES = "gray";
     let icon = <Sparkles size={22} />;
     let title = "";
     let text: React.ReactNode = "";
     let action: React.ReactNode = null;

     switch (state.kind) {
          case "active": {
               const plan = planFor(state.planId);
               if (state.endingSoon) {
                    tone = "amber"; icon = <CalendarClock size={22} />;
                    title = state.daysLeft <= 1 ? `Your ${state.planName} plan ends today` : `Your ${state.planName} plan ends in ${state.daysLeft} days`;
                    text = <>It runs until <b className="text-white">{fmt(state.expiryAt)}</b>. Renew now and the extra time is added after that date, so you don&apos;t lose any days.</>;
                    action = plan ? <ClientSubscriptionViewBtn subscription={plan} btnTitle="Renew now" btnSize="md" /> : null;
               } else {
                    tone = "green"; icon = <ShieldCheck size={22} />;
                    title = `Your ${state.planName} plan is active`;
                    text = <>You have full access until <b className="text-white">{fmt(state.expiryAt)}</b> ({state.daysLeft} days left).</>;
                    action = browseHref ? <Link href={browseHref} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-500">Browse vendors <ArrowRight size={14} /></Link> : null;
               }
               break;
          }
          case "waiting": {
               const plan = planFor(state.planId);
               tone = "blue"; icon = <Hourglass size={22} />;
               title = "Your payment is being confirmed";
               text = (
                    <>
                         You started paying for the <b className="text-white">{state.planName}</b> plan on {fmtTime(state.startedAt)}. If you completed the payment, your plan will switch on automatically within a few minutes. If you didn&apos;t finish, just continue below. You won&apos;t be charged twice.
                         {state.previousExpiry && <span className="mt-1 block text-gray-400">Your previous plan ended on {fmt(state.previousExpiry)}.</span>}
                    </>
               );
               action = plan ? <ClientSubscriptionViewBtn subscription={plan} btnTitle="Continue payment" btnSize="md" /> : null;
               break;
          }
          case "ended": {
               const plan = planFor(state.planId);
               tone = "amber"; icon = <Clock size={22} />;
               title = `Your ${state.planName} plan ended on ${fmt(state.expiryAt)}`;
               text = "Renew whenever you're ready to keep contacting wedding vendors. It only takes a minute.";
               action = plan ? <ClientSubscriptionViewBtn subscription={plan} btnTitle="Renew my plan" btnSize="md" /> : null;
               break;
          }
          case "none": {
               tone = "gray"; icon = <Sparkles size={22} />;
               title = "You don't have a plan yet";
               text = "Choose a plan to unlock the contact details of all wedding vendors. You can pay with mobile money, a bank card and more.";
               break;
          }
     }

     return (
          <div className={`relative overflow-hidden rounded-3xl border p-5 sm:p-6 ${TONES[tone]}`} role="status">
               <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-4">
                         <span className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${ICON_TONES[tone]}`}>{icon}</span>
                         <div>
                              <h2 className="text-base font-bold text-white sm:text-lg">{title}</h2>
                              <p className="mt-1 max-w-xl text-sm leading-relaxed text-gray-300">{text}</p>
                         </div>
                    </div>
                    {action && <div className="shrink-0">{action}</div>}
               </div>
          </div>
     );
};
