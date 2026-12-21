import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runOverdueJob, runReminderJob } from '../src/jobs/scheduler';
import { bearer, createTestContext, setupActiveGroup, type TestContext } from './helpers';

describe('Tâches planifiées (retards et rappels)', () => {
  let ctx: TestContext;
  beforeEach(async () => {
    ctx = await createTestContext();
  });
  afterEach(async () => {
    await ctx.close();
  });

  it('marque les cotisations en retard, notifie membres et responsable, puis déduplique', async () => {
    const fx = await setupActiveGroup(ctx);
    await ctx.db.query(
      `UPDATE contribution_periods SET due_date = CURRENT_DATE - 1 WHERE cycle_id = $1 AND period_number = 1`,
      [fx.cycleId],
    );
    await ctx.db.query(
      `UPDATE contributions SET due_date = CURRENT_DATE - 1 WHERE cycle_id = $1 AND due_date = (SELECT due_date + 1 FROM contribution_periods WHERE cycle_id = $1 AND period_number = 1)`,
      [fx.cycleId],
    );
    // Mark period 1 contributions explicitly (due date in the past).
    await ctx.db.query(
      `UPDATE contributions c SET due_date = CURRENT_DATE - 1
       FROM contribution_periods cp
       WHERE cp.id = c.contribution_period_id AND cp.cycle_id = $1 AND cp.period_number = 1`,
      [fx.cycleId],
    );
    await ctx.db.query(
      `UPDATE turns SET scheduled_date = CURRENT_DATE - 1 WHERE cycle_id = $1 AND turn_number = 1`,
      [fx.cycleId],
    );

    const marked = await runOverdueJob(ctx.db, ctx.env);
    expect(marked).toBe(5);

    const lateContribs = await ctx.db.query<any>(`SELECT status FROM contributions WHERE cycle_id = $1 AND status = 'LATE'`, [fx.cycleId]);
    expect(lateContribs.rows).toHaveLength(5);

    const marieNotifs = await ctx.db.query<any>(
      `SELECT * FROM notifications WHERE user_id = $1 AND type = 'CONTRIBUTION_LATE'`,
      [fx.marie.id],
    );
    expect(marieNotifs.rows).toHaveLength(2);
    const ownerNotifs = await ctx.db.query<any>(
      `SELECT * FROM notifications WHERE user_id = $1 AND type = 'CONTRIBUTION_LATE'`,
      [fx.owner.id],
    );
    // The owner gets 1 alert for his own head + 4 owner alerts (Marie 2, Jean 1, Esther 1).
    expect(ownerNotifs.rows).toHaveLength(5);
    expect(ownerNotifs.rows.filter((n) => String(n.title).includes('Retard'))).toHaveLength(4);

    // Second run: nothing new, no duplicate notification.
    expect(await runOverdueJob(ctx.db, ctx.env)).toBe(0);
    const marieAgain = await ctx.db.query<any>(
      `SELECT count(*)::int AS c FROM notifications WHERE user_id = $1 AND type = 'CONTRIBUTION_LATE'`,
      [fx.marie.id],
    );
    expect(marieAgain.rows[0].c).toBe(2);

    // The group detail shows the late status for the member.
    const detail = await ctx.api.get(`/api/v1/groups/${fx.groupId}`).set('Authorization', bearer(fx.owner.token));
    expect(detail.body.data.cycle.myNextDue.status).toBe('LATE');
    const marieDetail = await ctx.api.get(`/api/v1/groups/${fx.groupId}`).set('Authorization', bearer(fx.marie.token));
    expect(marieDetail.body.data.cycle.myNextDue.status).toBe('LATE');
  });

  it('envoie les rappels une seule fois pour les échéances proches et les tours à venir', async () => {
    const fx = await setupActiveGroup(ctx);
    // Put period 1 / turn 1 due today.
    await ctx.db.query(
      `UPDATE contribution_periods SET due_date = CURRENT_DATE WHERE cycle_id = $1 AND period_number = 1`,
      [fx.cycleId],
    );
    await ctx.db.query(
      `UPDATE contributions SET due_date = CURRENT_DATE WHERE cycle_id = $1 AND status = 'TO_PAY'
       AND contribution_period_id IN (SELECT id FROM contribution_periods WHERE cycle_id = $1 AND period_number = 1)`,
      [fx.cycleId],
    );
    await ctx.db.query(
      `UPDATE turns SET scheduled_date = CURRENT_DATE WHERE cycle_id = $1 AND turn_number = 1`,
      [fx.cycleId],
    );

    const sent = await runReminderJob(ctx.db, ctx.env);
    // 5 contributions due soon + 1 turn approaching.
    expect(sent).toBe(6);

    const reminders = await ctx.db.query<any>(`SELECT user_id FROM notifications WHERE type = 'REMINDER'`);
    expect(reminders.rows).toHaveLength(5);
    const turnNotifs = await ctx.db.query<any>(`SELECT user_id FROM notifications WHERE type = 'TURN_APPROACHING'`);
    expect(turnNotifs.rows).toHaveLength(1);
    expect(turnNotifs.rows[0].user_id).toBe(fx.owner.id);

    expect(await runReminderJob(ctx.db, ctx.env)).toBe(0);

    // Nothing due beyond 2 days stays silent: shift dates to +5 days.
    await ctx.db.query(
      `UPDATE contribution_periods SET due_date = CURRENT_DATE + 5 WHERE cycle_id = $1 AND period_number = 1`,
      [fx.cycleId],
    );
    await ctx.db.query(
      `UPDATE contributions SET due_date = CURRENT_DATE + 5 WHERE cycle_id = $1 AND status = 'TO_PAY'
       AND contribution_period_id IN (SELECT id FROM contribution_periods WHERE cycle_id = $1 AND period_number = 1)`,
      [fx.cycleId],
    );
    expect(await runReminderJob(ctx.db, ctx.env)).toBe(0);
  });
});
