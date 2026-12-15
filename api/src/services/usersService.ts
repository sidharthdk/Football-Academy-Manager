import type { AuthUser } from '../env.js';
import { nowUTC, todayIST } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import { createId } from '../lib/ids.js';
import {
  countActiveAdmins,
  findActiveCoachAssignments,
  findActiveSquadIds,
  findActiveUserByPhone,
  findUserByEmail,
  findUserById,
  hasOtherActiveLeadCoach,
  type StaffMemberRecord,
} from '../repositories/usersRepo.js';
import type { CreateUserInput, UpdateUserInput } from '../schemas/users.js';
import { buildAuditStatement } from './audit.js';
import type { ClerkAdminClient } from './clerkAdmin.js';

async function validateSquads(db: D1Database, squadIds: string[]): Promise<string[]> {
  const unique = [...new Set(squadIds)];
  if (unique.length === 0) return [];
  const valid = await findActiveSquadIds(db, unique);
  const missing = unique.filter((id) => !valid.has(id));
  if (missing.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', `Unknown or inactive squad(s): ${missing.join(', ')}`, {
      squadIds: 'One or more selected squads do not exist or are inactive.',
    });
  }
  return unique;
}

export async function inviteStaffUser(
  db: D1Database,
  clerkAdmin: ClerkAdminClient,
  actor: AuthUser,
  input: CreateUserInput,
  redirectUrl: string,
  ipAddress: string | null,
): Promise<{ user: StaffMemberRecord; invitationId: string }> {
  const squadIds = await validateSquads(db, input.squadIds);
  if (input.role === 'admin' && squadIds.length > 0) {
    throw new AppError(
      422,
      'BUSINESS_RULE_VIOLATION',
      'Administrators have full academy access and cannot be assigned to individual squads.',
    );
  }

  const existingEmail = await findUserByEmail(db, input.email);
  if (existingEmail) {
    throw new AppError(409, 'CONFLICT', 'A staff account with this email already exists.', {
      email: 'This email is already registered.',
    });
  }

  const existingPhone = await findActiveUserByPhone(db, input.phone);
  if (existingPhone) {
    throw new AppError(409, 'CONFLICT', 'An active staff account already uses this mobile number.', {
      phone: 'This mobile number is already assigned to an active staff member.',
    });
  }

  const { invitationId } = await clerkAdmin.inviteUser({
    emailAddress: input.email,
    redirectUrl,
  });

  const userId = createId('usr');
  const now = nowUTC();
  const today = todayIST();

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO users (
           id, clerk_user_id, name, email, phone, role, status, is_active, created_at, updated_at
         ) VALUES (?1, NULL, ?2, ?3, ?4, ?5, 'invited', 1, ?6, ?6)`,
      )
      .bind(userId, input.name, input.email, input.phone, input.role, now),
  ];

  for (const squadId of squadIds) {
    const hasLead = await hasOtherActiveLeadCoach(db, squadId, userId);
    statements.push(
      db
        .prepare(
          `INSERT INTO coach_assignments (
             id, user_id, squad_id, assignment_role, effective_from, effective_to, created_at, updated_at
           ) VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6, ?6)`,
        )
        .bind(createId('ca'), userId, squadId, hasLead ? 'assistant' : 'lead', today, now),
    );
  }

  statements.push(
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'auth',
      action: 'user.invited',
      entityType: 'user',
      entityId: userId,
      summary: `Invited ${input.name} as ${input.role}`,
      metadata: { role: input.role, squadCount: squadIds.length, invitationId },
      ipAddress,
      createdAt: now,
    }),
  );

  await db.batch(statements);

  const created = await findUserById(db, userId);
  if (!created) throw new AppError(500, 'INTERNAL_ERROR', 'Created user could not be loaded.');
  return { user: created, invitationId };
}

export async function updateStaffUser(
  db: D1Database,
  clerkAdmin: ClerkAdminClient,
  actor: AuthUser,
  targetId: string,
  input: UpdateUserInput,
  ipAddress: string | null,
): Promise<StaffMemberRecord> {
  const target = await findUserById(db, targetId);
  if (!target) {
    throw new AppError(404, 'NOT_FOUND', 'Staff member not found.');
  }

  const nextRole = input.role ?? target.role;
  const nextIsActive = input.isActive ?? target.isActive;
  const nextName = input.name ?? target.name;
  const nextPhone = input.phone ?? target.phone;

  if (target.id === actor.id && !nextIsActive) {
    throw new AppError(422, 'BUSINESS_RULE_VIOLATION', 'You cannot deactivate your own administrator account.');
  }
  if (target.id === actor.id && target.role === 'admin' && nextRole !== 'admin') {
    throw new AppError(422, 'BUSINESS_RULE_VIOLATION', 'You cannot remove your own administrator role.');
  }

  if (target.role === 'admin' && target.isActive && (!nextIsActive || nextRole !== 'admin')) {
    const activeAdmins = await countActiveAdmins(db);
    if (activeAdmins <= 1) {
      throw new AppError(
        422,
        'BUSINESS_RULE_VIOLATION',
        'At least one active administrator account must remain.',
      );
    }
  }

  if (nextRole === 'admin' && input.squadIds !== undefined && input.squadIds.length > 0) {
    throw new AppError(
      422,
      'BUSINESS_RULE_VIOLATION',
      'Administrators cannot be assigned to specific coach squads.',
    );
  }

  if (nextPhone !== target.phone || (!target.isActive && nextIsActive)) {
    const clash = await findActiveUserByPhone(db, nextPhone, target.id);
    if (clash) {
      throw new AppError(409, 'CONFLICT', 'An active staff account already uses this mobile number.', {
        phone: 'This mobile number is already assigned to an active staff member.',
      });
    }
  }

  const requestedSquads =
    input.squadIds !== undefined ? await validateSquads(db, input.squadIds) : undefined;

  const now = nowUTC();
  const today = todayIST();
  const nextStatus = !nextIsActive ? 'deactivated' : target.clerkUserId ? 'active' : 'invited';
  const nextDeactivatedAt = !nextIsActive ? (target.deactivatedAt ?? now) : null;

  const statements: D1PreparedStatement[] = [];
  const activeAssignments = await findActiveCoachAssignments(db, target.id);

  // Close active coach assignments BEFORE changing role away from 'coach' (DB trigger requirement)
  if (target.role === 'coach' && nextRole === 'admin' && activeAssignments.length > 0) {
    statements.push(
      db
        .prepare(
          `UPDATE coach_assignments
           SET effective_to = ?1, updated_at = ?2
           WHERE user_id = ?3 AND effective_to IS NULL`,
        )
        .bind(today, now, target.id),
    );
  }

  statements.push(
    db
      .prepare(
        `UPDATE users
         SET name = ?1, phone = ?2, role = ?3, status = ?4, is_active = ?5,
             deactivated_at = ?6, updated_at = ?7
         WHERE id = ?8`,
      )
      .bind(nextName, nextPhone, nextRole, nextStatus, nextIsActive ? 1 : 0, nextDeactivatedAt, now, target.id),
  );

  if (nextRole === 'coach' && requestedSquads !== undefined) {
    const requestedSet = new Set(requestedSquads);
    const currentSet = new Set(activeAssignments.map((a) => a.squad_id));

    for (const existing of activeAssignments) {
      if (!requestedSet.has(existing.squad_id)) {
        statements.push(
          db
            .prepare(
              `UPDATE coach_assignments
               SET effective_to = ?1, updated_at = ?2
               WHERE id = ?3`,
            )
            .bind(today, now, existing.id),
        );
      }
    }

    for (const squadId of requestedSquads) {
      if (!currentSet.has(squadId)) {
        const hasLead = await hasOtherActiveLeadCoach(db, squadId, target.id);
        statements.push(
          db
            .prepare(
              `INSERT INTO coach_assignments (
                 id, user_id, squad_id, assignment_role, effective_from, effective_to, created_at, updated_at
               ) VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6, ?6)`,
            )
            .bind(createId('ca'), target.id, squadId, hasLead ? 'assistant' : 'lead', today, now),
        );
      }
    }
  }

  const action =
    target.isActive && !nextIsActive
      ? 'user.deactivated'
      : !target.isActive && nextIsActive
        ? 'user.reactivated'
        : 'user.updated';

  const summary =
    action === 'user.deactivated'
      ? `Deactivated staff access for ${nextName}`
      : action === 'user.reactivated'
        ? `Reactivated staff access for ${nextName}`
        : `Updated staff profile for ${nextName}`;

  statements.push(
    buildAuditStatement(db, {
      actorUserId: actor.id,
      actorName: actor.name,
      category: 'auth',
      action,
      entityType: 'user',
      entityId: target.id,
      summary,
      metadata: {
        roleChanged: target.role !== nextRole ? { from: target.role, to: nextRole } : undefined,
        squadsUpdated: requestedSquads !== undefined ? requestedSquads.length : undefined,
      },
      ipAddress,
      createdAt: now,
    }),
  );

  await db.batch(statements);

  // Sync ban/unban state to Clerk immediately so Clerk sessions are also revoked
  if (target.clerkUserId) {
    if (target.isActive && !nextIsActive) {
      await clerkAdmin.banUser(target.clerkUserId);
    } else if (!target.isActive && nextIsActive) {
      await clerkAdmin.unbanUser(target.clerkUserId);
    }
  }

  const updated = await findUserById(db, target.id);
  if (!updated) throw new AppError(500, 'INTERNAL_ERROR', 'Updated user could not be loaded.');
  return updated;
}

export async function resendStaffInvite(
  db: D1Database,
  clerkAdmin: ClerkAdminClient,
  actor: AuthUser,
  targetId: string,
  redirectUrl: string,
  ipAddress: string | null,
): Promise<{ invitationId: string }> {
  const target = await findUserById(db, targetId);
  if (!target) {
    throw new AppError(404, 'NOT_FOUND', 'Staff member not found.');
  }
  if (target.status !== 'invited' || target.clerkUserId !== null) {
    throw new AppError(
      422,
      'BUSINESS_RULE_VIOLATION',
      'Invitations can only be resent to staff members who have not yet accepted their invite.',
    );
  }

  const { invitationId } = await clerkAdmin.inviteUser({
    emailAddress: target.email,
    redirectUrl,
  });

  await buildAuditStatement(db, {
    actorUserId: actor.id,
    actorName: actor.name,
    category: 'auth',
    action: 'user.invite_resent',
    entityType: 'user',
    entityId: target.id,
    summary: `Resent Clerk invitation to ${target.name}`,
    metadata: { invitationId },
    ipAddress,
    createdAt: nowUTC(),
  }).run();

  return { invitationId };
}
