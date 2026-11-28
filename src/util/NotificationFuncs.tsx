import { ENotificationType } from '@/common/CommonTypes';
import { NotificationCard } from '../components/Notifications/ManNotificationCard';
import { createRoot } from "react-dom/client";

/**
 * Shows a notification card on top of everything. Longer messages and errors stay up longer so
 * people have time to read them; hovering pauses the timer.
 */
export const showMainNotification = (message: string, type: ENotificationType, options?: { title?: string; duration?: number }) => {
     const container = document.getElementById('main-notification-container');
     if (!container) {
          console.error('Notification container not found');
          return;
     }

     const notificationDiv = document.createElement('div');
     container.appendChild(notificationDiv);
     const root = createRoot(notificationDiv);

     const base = type === ENotificationType.FAIL ? 7000 : type === ENotificationType.WARNING ? 6000 : 4500;
     const duration = options?.duration ?? Math.min(12000, base + message.length * 25);

     const cleanup = () => {
          root.unmount();
          notificationDiv.remove();
     };
     root.render(<NotificationCard type={type} message={message} title={options?.title} duration={duration} onDone={() => setTimeout(cleanup, 0)} />);
};
