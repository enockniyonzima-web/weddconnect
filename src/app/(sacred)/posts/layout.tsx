import ClientPage from "@/components/layout/ClientPage";
import { getSessionUser } from "@/server-actions/user.actions";
import { redirect } from "next/navigation";

export default async function PostsPageLayout({children}:{children: React.ReactNode}) {
     const {user} = await getSessionUser();
     if(!user) {
          return redirect('/auth/login');
     }
     // if(user.admin) return redirect('/dashboard/admin');
     // if(user.vendor) return redirect('/dashboard/vendor');

     if(user && !user.admin && (!user.client?.subscription || !user.client?.subscription.expiryAt || new Date(user.client.subscription.expiryAt) <= new Date())) {
          return redirect('/subscribe');
     }
     return (
          <ClientPage>
               {children}
          </ClientPage>
     )
}