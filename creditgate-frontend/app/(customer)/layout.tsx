import { CustomerAuthProvider } from '@/lib/customer-auth'

export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  // reuses the dashboard design tokens so the shared form/panel styles render the same
  return (
    <div className="dashboard-scope">
      <CustomerAuthProvider>{children}</CustomerAuthProvider>
    </div>
  )
}
