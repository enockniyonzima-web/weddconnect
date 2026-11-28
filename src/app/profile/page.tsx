import { getSessionUser } from "@/server-actions/user.actions";
import { fetchClientById } from "@/server-actions/client.actions";
import { fetchSubscriptions } from "@/server-actions/subscription.actions";
import { SClientProfile } from "@/select-types/client";
import { SSubscriptionCard } from "@/select-types/subscription";
import { redirect } from "next/navigation";
import { format } from "date-fns";
import Link from "next/link";
import { User, Phone, Mail, Crown, Calendar, Clock, TrendingUp, ArrowRight } from "lucide-react";
import prisma from "@/lib/prisma";
import { REVENUE_TX_WHERE } from "@/lib/admin/client-status";
import { txGroup } from "@/lib/admin/tx-group";
import { getMyPlanState, PAYMENT_LABELS } from "@/lib/client-plan-state";
import { PlanStatusBanner } from "@/components/views/crm/PlanStatusBanner";

const LABEL_TONES = {
  green: "bg-emerald-500/10 text-emerald-300 border-emerald-500/20",
  amber: "bg-amber-500/10 text-amber-300 border-amber-500/20",
  blue: "bg-blue-500/10 text-blue-300 border-blue-500/20",
  gray: "bg-gray-700/30 text-gray-400 border-gray-700",
} as const;

export default async function ProfilePage() {
  const { user } = await getSessionUser();
  if (!user) redirect("/auth/login");
  if (!user.client) redirect("/");

  const [client, plans] = await Promise.all([
    fetchClientById(user.client.id, SClientProfile),
    fetchSubscriptions(SSubscriptionCard, { isActive: true }),
  ]);
  if (!client) redirect("/");

  const sub = client.subscription;
  const state = getMyPlanState(sub);
  // Only money actually received counts, across all payments (not just the 5 shown below).
  const paidAgg = sub
    ? await prisma.transaction.aggregate({ _sum: { amount: true }, where: { AND: [REVENUE_TX_WHERE, { clientSubscriptionId: sub.id }] } })
    : null;
  const totalPaid = paidAgg?._sum.amount ?? 0;

  const planBadge =
    state.kind === "active" ? { text: state.planName, cls: "bg-emerald-500/10 border-emerald-500/30 text-emerald-300" }
    : state.kind === "waiting" ? { text: `${state.planName} · confirming payment`, cls: "bg-blue-500/10 border-blue-500/30 text-blue-300" }
    : state.kind === "ended" ? { text: `${state.planName} · ended`, cls: "bg-amber-500/10 border-amber-500/30 text-amber-300" }
    : null;

  const timeLeft =
    state.kind === "active" ? `${state.daysLeft} day${state.daysLeft === 1 ? "" : "s"}`
    : state.kind === "waiting" ? "Confirming payment"
    : state.kind === "ended" ? `Ended ${format(state.expiryAt, "MMM d")}`
    : "No plan yet";

  return (
    <div className="flex flex-col gap-6">
      {/* Welcome hero */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-blue-950/40 via-gray-900 to-gray-950 border border-gray-800 px-6 py-8 sm:px-10">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(59,130,246,0.10),_transparent_60%)]" />
        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="size-14 rounded-2xl bg-blue-600/20 border border-blue-600/30 flex items-center justify-center shrink-0">
              <User size={24} className="text-blue-400" />
            </div>
            <div>
              <p className="text-xs text-gray-500 uppercase tracking-wider mb-0.5">Welcome back</p>
              <h2 className="text-2xl font-bold text-white">{client.name}</h2>
              <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5"><Mail size={11} />{user.email}</p>
            </div>
          </div>
          {planBadge ? (
            <div className={`flex items-center gap-2 px-4 py-2 rounded-2xl border text-sm font-semibold ${planBadge.cls}`}>
              <Crown size={14} /> {planBadge.text}
            </div>
          ) : (
            <Link href="/profile/subscription" className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white transition-colors">
              <Crown size={14} /> Choose a plan
            </Link>
          )}
        </div>
      </div>

      {/* Always-visible plan status with the right next step */}
      <PlanStatusBanner state={state} plans={plans} browseHref="/posts" />

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Phone", value: client.phone || "Not added", icon: Phone, warn: false },
          { label: "Member since", value: format(new Date(user.createdAt), "MMM yyyy"), icon: Calendar, warn: false },
          { label: "Time left", value: timeLeft, icon: Clock, warn: state.kind === "ended" || (state.kind === "active" && state.endingSoon) },
          { label: "Total paid", value: `Rwf ${totalPaid.toLocaleString("en-US")}`, icon: TrendingUp, warn: false },
        ].map(({ label, value, icon: Icon, warn }) => (
          <div key={label} className="bg-gray-900 border border-gray-800 rounded-2xl p-4 flex flex-col gap-2">
            <div className="flex items-center gap-1.5">
              <Icon size={13} className={warn ? "text-amber-400" : "text-blue-400"} />
              <span className="text-xs text-gray-500">{label}</span>
            </div>
            <p className={`text-sm font-semibold truncate ${warn ? "text-amber-300" : "text-white"}`}>{value}</p>
          </div>
        ))}
      </div>

      {state.kind !== "none" && (
        <Link href="/profile/subscription" className="group flex items-center justify-between rounded-2xl border border-gray-800 bg-gray-900 p-4 text-sm text-gray-300 transition-colors hover:border-gray-700">
          <span className="flex items-center gap-2"><Crown size={14} className="text-blue-400" /> See plan details and other plans</span>
          <ArrowRight size={14} className="text-gray-500 transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}

      {/* Recent payments */}
      {sub && sub.transactions.length > 0 && (
        <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5 flex flex-col gap-4">
          <h3 className="text-sm font-bold text-white">Recent payments</h3>
          <div className="flex flex-col divide-y divide-gray-800">
            {sub.transactions.map((tx) => {
              const label = PAYMENT_LABELS[txGroup(tx)];
              const method = tx.paymentMethod ? tx.paymentMethod.replace(/_/g, " ").toLowerCase() : tx.provider === "IREMBO_PAY" ? "Online payment" : tx.transactionMethod;
              return (
                <div key={tx.id} className="flex items-center justify-between py-3 gap-3">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <p className="text-sm text-gray-200 truncate">{tx.subscription?.name ?? sub.subscription?.name ?? "Subscription"}</p>
                    <p className="text-xs text-gray-500 capitalize">{method} · {format(new Date(tx.createdAt), "MMM d, yyyy")}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs px-2.5 py-0.5 rounded-full border font-medium ${LABEL_TONES[label.tone]}`}>{label.label}</span>
                    <span className="text-sm font-semibold text-white tabular-nums">Rwf {tx.amount.toLocaleString("en-US")}</span>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-gray-500">Payments that didn&apos;t go through were not charged. If a payment is waiting, use &ldquo;Continue payment&rdquo; above.</p>
        </div>
      )}
    </div>
  );
}
