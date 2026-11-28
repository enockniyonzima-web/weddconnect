'use client';

import { ENotificationType } from "@/common/CommonTypes";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, AlertTriangle, XCircle, X } from "lucide-react";
import { useEffect, useState } from "react";

interface INotification {
     message: string;
     type: ENotificationType;
     title?: string;
     /** How long the notification stays, in ms. */
     duration: number;
     onDone: () => void;
}

const STYLES = {
     [ENotificationType.PASS]: { title: "All done", icon: CheckCircle2, ring: "border-emerald-400/40", iconBox: "bg-emerald-500/15 text-emerald-300", bar: "bg-emerald-400", glow: "shadow-emerald-900/40" },
     [ENotificationType.FAIL]: { title: "Something went wrong", icon: XCircle, ring: "border-rose-400/40", iconBox: "bg-rose-500/15 text-rose-300", bar: "bg-rose-400", glow: "shadow-rose-900/40" },
     [ENotificationType.WARNING]: { title: "Please note", icon: AlertTriangle, ring: "border-amber-400/40", iconBox: "bg-amber-500/15 text-amber-300", bar: "bg-amber-400", glow: "shadow-amber-900/40" },
} as const;

export const NotificationCard: React.FC<INotification> = ({ message, type, title, duration, onDone }) => {
     const [visible, setVisible] = useState(true);
     const [paused, setPaused] = useState(false);
     const style = STYLES[type] ?? STYLES[ENotificationType.WARNING];
     const Icon = style.icon;

     useEffect(() => {
          if (paused) return;
          const timer = setTimeout(() => setVisible(false), duration);
          return () => clearTimeout(timer);
     }, [duration, paused]);

     return (
          <AnimatePresence onExitComplete={onDone}>
               {visible && (
                    <motion.div
                         role={type === ENotificationType.FAIL ? "alert" : "status"}
                         aria-live={type === ENotificationType.FAIL ? "assertive" : "polite"}
                         layout
                         initial={{ opacity: 0, y: -16, scale: 0.96 }}
                         animate={{ opacity: 1, y: 0, scale: 1 }}
                         exit={{ opacity: 0, x: 40, scale: 0.96 }}
                         transition={{ type: "spring", stiffness: 380, damping: 30 }}
                         onMouseEnter={() => setPaused(true)}
                         onMouseLeave={() => setPaused(false)}
                         className={`pointer-events-auto relative w-[min(92vw,380px)] overflow-hidden rounded-2xl border ${style.ring} bg-gray-950/95 shadow-2xl ${style.glow} backdrop-blur-xl`}
                    >
                         <div className="flex items-start gap-3 p-4 pr-10">
                              <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${style.iconBox}`}>
                                   <Icon size={20} />
                              </span>
                              <div className="min-w-0 pt-0.5">
                                   <p className="text-sm font-semibold text-white">{title ?? style.title}</p>
                                   <p className="mt-0.5 text-sm leading-relaxed text-gray-300">{message}</p>
                              </div>
                         </div>
                         <button type="button" onClick={() => setVisible(false)} aria-label="Dismiss" className="absolute right-2.5 top-2.5 flex size-7 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-white/10 hover:text-white">
                              <X size={15} />
                         </button>
                         {/* Time left before it disappears (pauses on hover) */}
                         <motion.div
                              className={`absolute bottom-0 left-0 h-1 ${style.bar}`}
                              initial={{ width: "100%" }}
                              animate={{ width: paused ? undefined : "0%" }}
                              transition={{ duration: duration / 1000, ease: "linear" }}
                         />
                    </motion.div>
               )}
          </AnimatePresence>
     );
};

const MainNotificationContainer = () => {
     // Highest possible layer so messages are never hidden behind dialogs or payment windows.
     return (
          <div
               id="main-notification-container"
               className="pointer-events-none fixed inset-x-0 top-3 z-[2147483647] flex flex-col items-center gap-2 px-3 sm:inset-x-auto sm:right-4 sm:top-4 sm:items-end"
          />
     );
};

export default MainNotificationContainer;
