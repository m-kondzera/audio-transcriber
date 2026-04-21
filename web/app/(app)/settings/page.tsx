// web/app/(app)/settings/page.tsx
import { getCurrentUser } from "@/lib/auth";
import { AppearanceSection } from "@/components/settings/appearance-section";
import { ProfileSection } from "@/components/settings/profile-section";
import { DefaultsSection } from "@/components/settings/defaults-section";
import { AccountSection } from "@/components/settings/account-section";
import { DangerZone } from "@/components/settings/danger-zone";

export default async function SettingsPage() {
  const user = await getCurrentUser();
  return (
    <div className="flex flex-1 flex-col min-h-0" style={{ background: "var(--bg)" }}>
      <header className="px-8 pt-7 pb-2">
        <div
          className="text-[12px] font-semibold uppercase tracking-[0.14em]"
          style={{ color: "var(--muted)" }}
        >
          Preferences
        </div>
        <h1
          className="font-serif text-[34px] leading-tight tracking-tight mt-1"
          style={{ color: "var(--fg)" }}
        >
          Settings
        </h1>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto px-8 pb-12">
        <div className="pt-6 space-y-8 2xl:space-y-0 2xl:flex 2xl:items-start 2xl:justify-between 2xl:gap-8">
          <div className="space-y-8 min-w-0 max-w-[760px] 2xl:w-[660px] 2xl:max-w-none 2xl:flex-shrink-0">
            <AppearanceSection />
            <DefaultsSection />
          </div>
          <div className="space-y-8 min-w-0 max-w-[760px] 2xl:w-[540px] 2xl:max-w-none 2xl:flex-shrink-0">
            <ProfileSection name={user.name} email={user.email} image={user.image} />
            <AccountSection email={user.email} />
            <DangerZone />
          </div>
        </div>
      </div>
    </div>
  );
}
