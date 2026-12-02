import { AcceptInvitation } from "./AcceptInvitation";

export default async function AcceptInvitationPage({
  searchParams,
}: {
  searchParams: Promise<{ invitation?: string }>;
}) {
  const { invitation } = await searchParams;
  return <AcceptInvitation invitationId={invitation ?? ""} />;
}
