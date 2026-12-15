import { createClerkClient } from '@clerk/backend';

export interface ClerkAdminClient {
  inviteUser(input: { emailAddress: string; redirectUrl?: string }): Promise<{ invitationId: string }>;
  banUser(clerkUserId: string): Promise<void>;
  unbanUser(clerkUserId: string): Promise<void>;
}

export function createClerkAdminClient(secretKey: string): ClerkAdminClient {
  const clerk = createClerkClient({ secretKey });

  return {
    async inviteUser({ emailAddress, redirectUrl }) {
      const invitation = await clerk.invitations.createInvitation({
        emailAddress,
        ...(redirectUrl ? { redirectUrl } : {}),
        ignoreExisting: false,
      });
      return { invitationId: invitation.id };
    },

    async banUser(clerkUserId) {
      await clerk.users.banUser(clerkUserId);
      const sessions = await clerk.sessions.getSessionList({ userId: clerkUserId, status: 'active' });
      for (const session of sessions.data) {
        await clerk.sessions.revokeSession(session.id);
      }
    },

    async unbanUser(clerkUserId) {
      await clerk.users.unbanUser(clerkUserId);
    },
  };
}
