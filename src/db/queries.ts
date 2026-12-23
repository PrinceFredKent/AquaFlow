import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { drinkLogs, userPreferences, users } from './schema.ts';

export type PreferencesRow = typeof userPreferences.$inferSelect;
export type DrinkLogRow = typeof drinkLogs.$inferSelect;

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null
) {
  try {
    const result = await db
      .insert(users)
      .values({ uid, email, displayName: displayName ?? null })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName: displayName ?? null },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database request failed. Please try again later.', { cause: error });
  }
}

export async function getOrCreatePreferences(userId: number): Promise<PreferencesRow> {
  try {
    const existing = await db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, userId))
      .limit(1);
    if (existing[0]) {
      return existing[0];
    }
    const inserted = await db
      .insert(userPreferences)
      .values({ userId })
      .onConflictDoNothing({ target: userPreferences.userId })
      .returning();
    if (inserted[0]) {
      return inserted[0];
    }
    const fallback = await db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, userId))
      .limit(1);
    return fallback[0];
  } catch (error) {
    console.error('Database preferences fetch failed:', error);
    throw new Error('Database request failed. Please try again later.', { cause: error });
  }
}

export type PreferencesPatch = Partial<
  Omit<typeof userPreferences.$inferInsert, 'userId' | 'updatedAt'>
>;

export async function updatePreferences(
  userId: number,
  patch: PreferencesPatch
): Promise<PreferencesRow> {
  try {
    await getOrCreatePreferences(userId);
    const result = await db
      .update(userPreferences)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(userPreferences.userId, userId))
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database preferences update failed:', error);
    throw new Error('Database request failed. Please try again later.', { cause: error });
  }
}

export async function getLogsForUserDate(
  userId: number,
  dateKey: string
): Promise<DrinkLogRow[]> {
  try {
    return await db
      .select()
      .from(drinkLogs)
      .where(and(eq(drinkLogs.userId, userId), eq(drinkLogs.dateKey, dateKey)))
      .orderBy(desc(drinkLogs.time), desc(drinkLogs.createdAt))
      .limit(500);
  } catch (error) {
    console.error('Database logs query failed:', error);
    throw new Error('Database request failed. Please try again later.', { cause: error });
  }
}

export async function createDrinkLog(
  userId: number,
  entry: {
    id: string;
    dateKey: string;
    type: string;
    amountMl: number;
    time: string;
    note: string;
  }
): Promise<DrinkLogRow> {
  try {
    const result = await db
      .insert(drinkLogs)
      .values({
        id: entry.id,
        userId,
        dateKey: entry.dateKey,
        type: entry.type,
        amountMl: entry.amountMl,
        time: entry.time,
        note: entry.note,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database log insert failed:', error);
    throw new Error('Database request failed. Please try again later.', { cause: error });
  }
}

export async function restoreDrinkLogs(
  userId: number,
  entries: Array<{
    id: string;
    dateKey: string;
    type: string;
    amountMl: number;
    time: string;
    note: string;
  }>
): Promise<DrinkLogRow[]> {
  if (entries.length === 0) return [];
  try {
    return await db
      .insert(drinkLogs)
      .values(
        entries.map((entry) => ({
          id: entry.id,
          userId,
          dateKey: entry.dateKey,
          type: entry.type,
          amountMl: entry.amountMl,
          time: entry.time,
          note: entry.note,
        }))
      )
      .onConflictDoNothing({ target: drinkLogs.id })
      .returning();
  } catch (error) {
    console.error('Database log restore failed:', error);
    throw new Error('Database request failed. Please try again later.', { cause: error });
  }
}

export async function updateDrinkLog(
  userId: number,
  id: string,
  patch: {
    type: string;
    amountMl: number;
    time: string;
    note: string;
  }
): Promise<DrinkLogRow | null> {
  try {
    const result = await db
      .update(drinkLogs)
      .set(patch)
      .where(and(eq(drinkLogs.id, id), eq(drinkLogs.userId, userId)))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Database log update failed:', error);
    throw new Error('Database request failed. Please try again later.', { cause: error });
  }
}

export async function deleteDrinkLog(userId: number, id: string): Promise<DrinkLogRow | null> {
  try {
    const result = await db
      .delete(drinkLogs)
      .where(and(eq(drinkLogs.id, id), eq(drinkLogs.userId, userId)))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Database log delete failed:', error);
    throw new Error('Database request failed. Please try again later.', { cause: error });
  }
}

export async function clearDrinkLogsForDate(
  userId: number,
  dateKey: string
): Promise<DrinkLogRow[]> {
  try {
    return await db
      .delete(drinkLogs)
      .where(and(eq(drinkLogs.userId, userId), eq(drinkLogs.dateKey, dateKey)))
      .returning();
  } catch (error) {
    console.error('Database clear day failed:', error);
    throw new Error('Database request failed. Please try again later.', { cause: error });
  }
}
