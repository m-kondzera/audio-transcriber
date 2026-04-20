// web/app/(app)/settings/page.tsx
import { getCurrentUser } from "@/lib/auth";
import { AppearanceSection } from "@/components/settings/appearance-section";
import { ProfileSection } from "@/components/settings/profile-section";

export default async function SettingsPage() {
  const user = await getCurrentUser();
  return (
    <div className="flex flex-1 flex-col" style={{ background: "var(--bg)" }}>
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

      <div className="flex-1 overflow-y-auto px-8 pb-12">
        <div className="max-w-[760px] space-y-8 pt-6">
          <AppearanceSection />
          <ProfileSection name={user.name} email={user.email} image={user.image} />
          {/* Defaults + Account + Danger zone arrive in slice 6 */}
        </div>
      </div>
    </div>
  );
}
