import { verifyWebhook } from '@clerk/backend/webhooks';
import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { nowUTC } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import { createId } from '../lib/ids.js';

export interface ClerkWebhookEvent {
  type: string;
  data: {
    id: string;
    first_name?: string | null;
    last_name?: string | null;
    primary_email_address_id?: string | null;
    email_addresses?: Array<{
      id: string;
      email_address: string;
      verification?: { status?: string | null } | null;
    }>;
  };
}

export type VerifyWebhookFn = (request: Request, signingSecret: string) => Promise<ClerkWebhookEvent>;

const defaultVerifyWebhook: VerifyWebhookFn = async (request, signingSecret) => {
  const evt = await verifyWebhook(request, { signingSecret });
  return evt as unknown as ClerkWebhookEvent;
};

function extractVerifiedPrimaryEmail(data: ClerkWebhookEvent['data']): string | null {
  const emails = data.email_addresses ?? [];
  const primary =
    emails.find((e) => e.id === data.primary_email_address_id) ?? emails[0];
  if (!primary?.email_address) return null;
  if (primary.verification && primary.verification.status && primary.verification.status !== 'verified') {
    return null;
  }
  return primary.email_address.trim().toLowerCase();
}

export function createWebhookRoutes(verifyFn: VerifyWebhookFn = defaultVerifyWebhook) {
  const routes = new Hono<AppEnv>();

  routes.post('/clerk', async (c) => {
    const svixId = c.req.header('svix-id');
    if (!svixId) {
      throw new AppError(400, 'WEBHOOK_INVALID', 'Missing Svix webhook identifier.');
    }

    let evt: ClerkWebhookEvent;
    try {
      evt = await verifyFn(c.req.raw, c.env.CLERK_WEBHOOK_SIGNING_SECRET);
    } catch {
      throw new AppError(400, 'WEBHOOK_INVALID', 'Webhook signature verification failed.');
    }

    const existingEvent = await c.env.DB.prepare(
      'SELECT svix_id FROM webhook_events WHERE svix_id = ?1',
    )
      .bind(svixId)
      .first<{ svix_id: string }>();

    if (existingEvent) {
      return c.json({ ok: true, duplicate: true }, 200);
    }

    const now = nowUTC();

    if (evt.type === 'user.created') {
      const email = extractVerifiedPrimaryEmail(evt.data);
      const invitedUser = email
        ? await c.env.DB.prepare(
            `SELECT id, name FROM users
             WHERE LOWER(email) = ?1 AND status = 'invited' AND clerk_user_id IS NULL`,
          )
            .bind(email)
            .first<{ id: string; name: string }>()
        : null;

      if (invitedUser) {
        await c.env.DB.batch([
          c.env.DB.prepare(
            `INSERT INTO webhook_events (svix_id, event_type, processed_at)
             VALUES (?1, ?2, ?3)`,
          ).bind(svixId, evt.type, now),
          c.env.DB.prepare(
            `UPDATE users
             SET clerk_user_id = ?1, status = 'active', updated_at = ?2
             WHERE id = ?3 AND clerk_user_id IS NULL`,
          ).bind(evt.data.id, now, invitedUser.id),
          c.env.DB.prepare(
            `INSERT INTO audit_logs (
               id, actor_user_id, actor_name, category, action, entity_type, entity_id, summary, metadata_json, ip_address, created_at
             ) VALUES (?1, ?2, ?3, 'auth', 'user.clerk_linked', 'user', ?2, ?4, ?5, NULL, ?6)`,
          ).bind(
            createId('aud'),
            invitedUser.id,
            invitedUser.name,
            `Linked Clerk account for ${invitedUser.name}`,
            JSON.stringify({ svixId }),
            now,
          ),
        ]);
        return c.json({ ok: true, linked: true }, 200);
      }

      // Uninvited Clerk signups are never auto-provisioned as academy staff
      await c.env.DB.batch([
        c.env.DB.prepare(
          `INSERT INTO webhook_events (svix_id, event_type, processed_at)
           VALUES (?1, ?2, ?3)`,
        ).bind(svixId, evt.type, now),
        c.env.DB.prepare(
          `INSERT INTO audit_logs (
             id, actor_user_id, actor_name, category, action, entity_type, entity_id, summary, metadata_json, ip_address, created_at
           ) VALUES (?1, NULL, 'Clerk Webhook', 'auth', 'user.uninvited_signup_ignored', 'clerk_user', ?2, ?3, ?4, NULL, ?5)`,
        ).bind(
          createId('aud'),
          evt.data.id,
          'Ignored uninvited Clerk user creation',
          JSON.stringify({ svixId }),
          now,
        ),
      ]);
      return c.json({ ok: true, linked: false }, 200);
    }

    if (evt.type === 'user.updated') {
      const mapped = await c.env.DB.prepare(
        'SELECT id, name, email FROM users WHERE clerk_user_id = ?1',
      )
        .bind(evt.data.id)
        .first<{ id: string; name: string; email: string }>();

      const email = extractVerifiedPrimaryEmail(evt.data);
      const fullName = [evt.data.first_name, evt.data.last_name].filter(Boolean).join(' ').trim();
      const statements: D1PreparedStatement[] = [
        c.env.DB.prepare(
          `INSERT INTO webhook_events (svix_id, event_type, processed_at)
           VALUES (?1, ?2, ?3)`,
        ).bind(svixId, evt.type, now),
      ];

      if (mapped && (email || fullName)) {
        statements.push(
          c.env.DB.prepare(
            `UPDATE users
             SET email = COALESCE(?1, email),
                 name = COALESCE(NULLIF(?2, ''), name),
                 updated_at = ?3
             WHERE id = ?4`,
          ).bind(email, fullName, now, mapped.id),
        );
      }

      await c.env.DB.batch(statements);
      return c.json({ ok: true }, 200);
    }

    if (evt.type === 'user.deleted') {
      const mapped = await c.env.DB.prepare(
        'SELECT id, name FROM users WHERE clerk_user_id = ?1',
      )
        .bind(evt.data.id)
        .first<{ id: string; name: string }>();

      const statements: D1PreparedStatement[] = [
        c.env.DB.prepare(
          `INSERT INTO webhook_events (svix_id, event_type, processed_at)
           VALUES (?1, ?2, ?3)`,
        ).bind(svixId, evt.type, now),
      ];

      if (mapped) {
        statements.push(
          c.env.DB.prepare(
            `UPDATE users
             SET is_active = 0, status = 'deactivated', deactivated_at = ?1, updated_at = ?1
             WHERE id = ?2`,
          ).bind(now, mapped.id),
          c.env.DB.prepare(
            `INSERT INTO audit_logs (
               id, actor_user_id, actor_name, category, action, entity_type, entity_id, summary, metadata_json, ip_address, created_at
             ) VALUES (?1, NULL, 'Clerk Webhook', 'auth', 'user.deactivated_from_clerk', 'user', ?2, ?3, ?4, NULL, ?5)`,
          ).bind(
            createId('aud'),
            mapped.id,
            `Deactivated ${mapped.name} after Clerk account deletion`,
            JSON.stringify({ svixId }),
            now,
          ),
        );
      }

      await c.env.DB.batch(statements);
      return c.json({ ok: true }, 200);
    }

    await c.env.DB.prepare(
      `INSERT INTO webhook_events (svix_id, event_type, processed_at)
       VALUES (?1, ?2, ?3)`,
    )
      .bind(svixId, evt.type, now)
      .run();

    return c.json({ ok: true, ignored: true }, 200);
  });

  return routes;
}
