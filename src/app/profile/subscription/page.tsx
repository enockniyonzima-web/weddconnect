import { getSessionUser } from "@/server-actions/user.actions";
import { fetchClientById } from "@/server-actions/client.actions";
import { fetchSubscriptions } from "@/server-actions/subscription.actions";
import { SClientProfile } from "@/select-types/client";
import { SSubscriptionCard } from "@/select-types/subscription";
import { redirect } from "next/navigation";
import { format } from "date-fns";
import { Clock } from "lucide-react";
import { SubscriptionPlanCard } from "@/components/cards/SubscriptionPlanCard";
import { ClientSubscriptionViewBtn } from "@/components/views/crm/ClientSubscriptionView";
import { PlanStatusBanner } from "@/components/views/crm/PlanStatusBanner";
import { getMyPlanState } from "@/lib/client-plan-state";

export default async function ProfileSubscriptionPage() {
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

  return (
    <div className="flex flex-col gap-8">
      <PlanStatusBanner state={state} plans={plans} browseHref="/posts" />

      {/* Time remaining bar — only for a plan that is really running */}
      {state.kind === "active" && sub && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-gray-500">
            <span className="flex items-center gap-1"><Clock size={11} /> Time remaining</span>
            <span className={state.endingSoon ? "font-medium text-amber-300" : "font-medium text-blue-400"}>{state.daysLeft} day{state.daysLeft === 1 ? "" : "s"}</span>
          </div>
          <div className="w-full h-2 bg-gray-800 rounded-full overflow-hidden">
            {(() => {
              const start = new Date(sub.createdAt).getTime();
              const end = state.expiryAt.getTime();
              // Share of the time that is left, so the bar shrinks as the plan runs out.
              const leftPct = end > start ? Math.max(0, Math.min(100, ((end - Date.now()) / (end - start)) * 100)) : 0;
              return <div className={`h-full rounded-full ${state.endingSoon ? "bg-gradient-to-r from-amber-500 to-amber-300" : "bg-gradient-to-r from-blue-600 to-blue-400"}`} style={{ width: `${leftPct}%` }} />;
            })()}
          </div>
          <div className="flex justify-end text-xs text-gray-600">
            <span>Ends {format(state.expiryAt, "MMM d, yyyy")}</span>
          </div>
        </div>
      )}

      {/* All plans */}
      <div className="flex flex-col gap-4">
        <h2 className="text-base font-bold text-white">{state.kind === "none" ? "Choose your plan" : "Plans"}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {plans.map((plan, i) => {
            const isMine = "planId" in state && state.planId === plan.id;
            const isCurrent = isMine && state.kind === "active" && !state.endingSoon;
            const isEnded = isMine && state.kind === "ended";
            const title =
              isMine && state.kind === "waiting" ? "Continue payment"
              : isMine && (state.kind === "ended" || state.kind === "active") ? "Renew plan"
              : state.kind === "active" ? "Switch to this plan"
              : "Choose this plan";
            return (
              <SubscriptionPlanCard
                key={plan.id}
                plan={plan}
                isPopular={i === 1}
                isCurrent={isCurrent}
                isExpired={isEnded}
                endedOn={isEnded && state.kind === "ended" ? state.expiryAt : undefined}
                cta={<ClientSubscriptionViewBtn subscription={plan} btnTitle={title} btnSize="md" className="w-full" />}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
