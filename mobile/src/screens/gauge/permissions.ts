import type { Gauge } from '@/domain';

/**
 * `true` when the current user can delete the gauge for all, by the rules in
 * `backend/firestore.rules`: the creator, the only member, or any member
 * when the creator has no profile anymore. `creatorName` is `null` for a
 * creator with no profile, and `undefined` while it loads.
 */
export function canDeleteGauge(
  gauge: Pick<Gauge, 'members' | 'createdBy'>,
  uid: string | undefined,
  creatorName: string | null | undefined,
): boolean {
  return gauge.createdBy === uid || gauge.members.length === 1 || creatorName === null;
}
