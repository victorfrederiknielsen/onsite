import "../components/settings/settings.css";

import { BillingTab } from "../components/settings/BillingTab";
import { DangerZone } from "../components/settings/DangerZone";
import { IntegrationsTab } from "../components/settings/IntegrationsTab";
import { NotificationsTab } from "../components/settings/NotificationsTab";
import { ProfileForm } from "../components/settings/ProfileForm";
import { EmptyState } from "../components/ui/EmptyState";
import { LinkTabs } from "../components/ui/Tabs";
import type { PageProps } from "../router";

const tabs = [
  { id: "profile", label: "Profile", href: "#/settings/profile" },
  { id: "billing", label: "Billing", href: "#/settings/billing" },
  { id: "notifications", label: "Notifications", href: "#/settings/notifications" },
  { id: "integrations", label: "Integrations", href: "#/settings/integrations" },
];

export function Settings({ params }: PageProps) {
  const tab = params.tab ?? "profile";
  return (
    <>
      <header className="page-head">
        <h1>Settings</h1>
      </header>
      <LinkTabs label="Settings sections" tabs={tabs} current={tab} />
      {tab === "profile" && (
        <>
          <ProfileForm />
          <DangerZone />
        </>
      )}
      {tab === "billing" && <BillingTab />}
      {tab === "notifications" && <NotificationsTab />}
      {tab === "integrations" && <IntegrationsTab />}
      {!tabs.some((t) => t.id === tab) && (
        <EmptyState title="No such settings tab" action={<a href="#/settings/profile">Go to your profile</a>} />
      )}
    </>
  );
}
