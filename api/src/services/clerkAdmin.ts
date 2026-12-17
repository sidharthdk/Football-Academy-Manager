import { createClerkClient } from '@clerk/backend';

export interface ClerkAdminClient {
  inviteUser(input: { emailAddress: string; redirectUrl?: string }): Promise<{ invitationId: string }>;
  banUser(clerkUserId: string): Promise<void>;
  unbanUser(clerkUserId: string): Promise<void>;
}

export function createClerkAdminClient(secretKey: string): ClerkAdminClient {
  if (!secretKey) {
    throw new Error('CLERK_SECRET_KEY is required to create Clerk admin client.');
  }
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

/**
 * Staging-only fallback when Clerk is intentionally omitted for demo login.
 * Staff activation/deactivation in D1 works immediately while skipping external Clerk API calls.
 */
export function createDemoNoopClerkAdminClient(): ClerkAdminClient {
  return {
    async inviteUser() {
      return { invitationId: `demo_inv_${crypto.randomUUID().slice(0, 8)}` };
    },
    async banUser() {
      /* Demo mode enforces immediate revocation in D1 */
    },
    async unbanUser() {
      /* Demo mode restores access in D1 */
    },
  };
}
