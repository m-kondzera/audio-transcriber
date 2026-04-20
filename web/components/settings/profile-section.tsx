// web/components/settings/profile-section.tsx
import { UserAvatar } from "@/components/auth/user-avatar";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Row, Section } from "./section";

export function ProfileSection({
  name,
  email,
  image,
}: {
  name: string | null;
  email: string | null;
  image: string | null;
}) {
  const initial = (name || email || "?").trim().charAt(0).toUpperCase();
  return (
    <Section title="Profile">
      <Row label="You">
        <div className="flex items-center gap-4">
          <UserAvatar image={image} initial={initial} className="h-14 w-14 text-lg" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold" style={{ color: "var(--fg)" }}>
              {name || "—"}
            </div>
            <div className="truncate text-xs" style={{ color: "var(--muted)" }}>
              {email || "—"}
            </div>
          </div>
          <SignOutButton />
        </div>
      </Row>
    </Section>
  );
}
