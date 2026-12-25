import type { Env } from '../config/env';
import type { Db } from '../database/driver';
import { notify } from '../shared/events';
import { logger } from '../shared/logger';

/**
 * Mark unpaid contributions past their due date as LATE, and alert the member
 * and the group owner. No financial penalty is invented: late rules belong to
 * the group conditions.
 */
export async function runOverdueJob(db: Db, env: Env): Promise<number> {
  let marked = 0;
  const due = await db.query<any>(
    `SELECT c.id, c.user_id, c.cycle_id, c.expected_amount, c.confirmed_amount, c.currency,
            cy.group_id, g.name AS group_name, g.owner_id, cp.period_number
     FROM contributions c
     JOIN contribution_periods cp ON cp.id = c.contribution_period_id
     JOIN cycles cy ON cy.id = c.cycle_id
     JOIN groups g ON g.id = cy.group_id
     WHERE c.status IN ('TO_PAY', 'FAILED')
       AND c.due_date < CURRENT_DATE
       AND cy.status = 'ACTIVE'`,
  );
  if (due.rows.length > 0) {
    const ids = due.rows.map((r: any) => r.id);
    await db.query(
      `UPDATE contributions SET status = 'LATE', updated_at = now()
       WHERE id = ANY($1::uuid[]) AND status IN ('TO_PAY', 'FAILED')`,
      [ids],
    );
  }
  for (const row of due.rows) {
    marked += 1;
    const remaining = Math.max(0, Number(row.expected_amount) - Number(row.confirmed_amount));
    await notify(db, env, {
      userId: row.user_id,
      type: 'CONTRIBUTION_LATE',
      title: 'Cotisation en retard',
      message: `Ta cotisation du tour ${row.period_number} pour « ${row.group_name} » est en retard (${remaining.toLocaleString('fr-FR')} ${row.currency}).`,
      titleEn: 'Late contribution',
      messageEn: `Your contribution for round ${row.period_number} in “${row.group_name}” is late (${remaining.toLocaleString('en-US')} ${row.currency}).`,
      data: { contributionId: row.id, groupId: row.group_id, cycleId: row.cycle_id },
      dedupeKey: `late:${row.id}`,
    });
    if (row.owner_id !== row.user_id) {
      await notify(db, env, {
        userId: row.owner_id,
        type: 'CONTRIBUTION_LATE',
        title: 'Retard de cotisation',
        message: `Un membre n’a pas payé sa cotisation du tour ${row.period_number} pour « ${row.group_name} ».`,
        titleEn: 'Late contribution',
        messageEn: `A member has not paid their contribution for round ${row.period_number} in “${row.group_name}”.`,
        data: { contributionId: row.id, groupId: row.group_id, cycleId: row.cycle_id },
        dedupeKey: `late-owner:${row.id}`,
      });
    }
  }
  return marked;
}

/**
 * Reminders: contributions due within 2 days, and turns approaching for the
 * beneficiary. Deduplicated by business key (one reminder per contribution/turn).
 */
export async function runReminderJob(db: Db, env: Env): Promise<number> {
  let sent = 0;
  const dueSoon = await db.query<any>(
    `SELECT c.id, c.user_id, c.expected_amount, c.confirmed_amount, c.currency, c.due_date,
            cp.period_number, cy.id AS cycle_id, cy.group_id, g.name AS group_name
     FROM contributions c
     JOIN contribution_periods cp ON cp.id = c.contribution_period_id
     JOIN cycles cy ON cy.id = c.cycle_id
     JOIN groups g ON g.id = cy.group_id
     WHERE cy.status = 'ACTIVE'
       AND c.status IN ('TO_PAY', 'FAILED', 'PARTIALLY_PAID')
       AND c.due_date >= CURRENT_DATE
       AND c.due_date <= CURRENT_DATE + 2
       AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.dedupe_key = 'reminder:' || c.id)`,
  );
  for (const row of dueSoon.rows) {
    const due = Math.max(0, Number(row.expected_amount) - Number(row.confirmed_amount));
    await notify(db, env, {
      userId: row.user_id,
      type: 'REMINDER',
      title: 'Cotisation à venir',
      message: `Ta cotisation pour « ${row.group_name} » arrive à échéance le ${row.due_date instanceof Date ? row.due_date.toISOString().slice(0, 10) : String(row.due_date).slice(0, 10)} (${due.toLocaleString('fr-FR')} ${row.currency}).`,
      titleEn: 'Upcoming contribution',
      messageEn: `Your contribution for “${row.group_name}” is due on ${row.due_date instanceof Date ? row.due_date.toISOString().slice(0, 10) : String(row.due_date).slice(0, 10)} (${due.toLocaleString('en-US')} ${row.currency}).`,
      data: { contributionId: row.id, groupId: row.group_id, cycleId: row.cycle_id },
      dedupeKey: `reminder:${row.id}`,
    });
    sent += 1;
  }

  const turnsSoon = await db.query<any>(
    `SELECT t.id, t.turn_number, t.beneficiary_user_id, t.scheduled_date, cy.id AS cycle_id, cy.group_id, g.name AS group_name
     FROM turns t
     JOIN cycles cy ON cy.id = t.cycle_id
     JOIN groups g ON g.id = cy.group_id
     WHERE cy.status = 'ACTIVE'
       AND t.status IN ('UPCOMING', 'IN_PROGRESS')
       AND t.scheduled_date IS NOT NULL
       AND t.scheduled_date >= CURRENT_DATE
       AND t.scheduled_date <= CURRENT_DATE + 2
       AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.dedupe_key = 'turn-approaching:' || t.id)`,
  );
  for (const row of turnsSoon.rows) {
    await notify(db, env, {
      userId: row.beneficiary_user_id,
      type: 'TURN_APPROACHING',
      title: 'Ton tour approche',
      message: `Ton tour ${row.turn_number} pour « ${row.group_name} » est prévu le ${row.scheduled_date instanceof Date ? row.scheduled_date.toISOString().slice(0, 10) : String(row.scheduled_date).slice(0, 10)}.`,
      titleEn: 'Your round is coming up',
      messageEn: `Your round ${row.turn_number} for “${row.group_name}” is scheduled for ${row.scheduled_date instanceof Date ? row.scheduled_date.toISOString().slice(0, 10) : String(row.scheduled_date).slice(0, 10)}.`,
      data: { turnId: row.id, groupId: row.group_id, cycleId: row.cycle_id },
      dedupeKey: `turn-approaching:${row.id}`,
    });
    sent += 1;
  }
  return sent;
}

/** In-process scheduler for the MVP (no external queue required). */
export function startScheduler(db: Db, env: Env): () => void {
  const run = async () => {
    try {
      await runOverdueJob(db, env);
      await runReminderJob(db, env);
    } catch (error) {
      logger.error('scheduler_job_failed', { error: error instanceof Error ? error.message : String(error) });
    }
  };
  void run();
  const timer = setInterval(run, 60_000);
  timer.unref?.();
  return () => clearInterval(timer);
}
