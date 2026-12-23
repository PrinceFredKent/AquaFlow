import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userPreferences = pgTable('user_preferences', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  unit: text('unit').notNull().default('ml'),
  goalMl: integer('goal_ml').notNull().default(2500),
  useHydrationFactor: boolean('use_hydration_factor').notNull().default(true),
  selectedDrinkType: text('selected_drink_type').notNull().default('water'),
  theme: text('theme').notNull().default('system'),
  weatherAutoAdjust: boolean('weather_auto_adjust').notNull().default(true),
  weatherSource: text('weather_source').notNull().default('preset'),
  weatherLocationName: text('weather_location_name').notNull().default('Kampala'),
  weatherLat: real('weather_lat').notNull().default(0.3476),
  weatherLon: real('weather_lon').notNull().default(32.5825),
  weatherTempC: real('weather_temp_c').notNull().default(22),
  weatherHumidity: integer('weather_humidity').notNull().default(82),
  weatherCondition: text('weather_condition').notNull().default('Light rain'),
  weatherCode: integer('weather_code').notNull().default(61),
  timerEnabled: boolean('timer_enabled').notNull().default(true),
  timerBaseIntervalMin: integer('timer_base_interval_min').notNull().default(60),
  timerIntervalMs: integer('timer_interval_ms').notNull().default(3000000),
  timerLastDrinkAt: bigint('timer_last_drink_at', { mode: 'number' }),
  timerNextDrinkAt: bigint('timer_next_drink_at', { mode: 'number' }),
  timerPaused: boolean('timer_paused').notNull().default(false),
  timerPausedRemainingMs: integer('timer_paused_remaining_ms'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const drinkLogs = pgTable(
  'drink_logs',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    dateKey: text('date_key').notNull(),
    type: text('type').notNull(),
    amountMl: integer('amount_ml').notNull(),
    time: text('time').notNull(),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('drink_logs_user_date_idx').on(table.userId, table.dateKey)]
);

export const usersRelations = relations(users, ({ one, many }) => ({
  preferences: one(userPreferences, {
    fields: [users.id],
    references: [userPreferences.userId],
  }),
  drinkLogs: many(drinkLogs),
}));

export const userPreferencesRelations = relations(userPreferences, ({ one }) => ({
  user: one(users, {
    fields: [userPreferences.userId],
    references: [users.id],
  }),
}));

export const drinkLogsRelations = relations(drinkLogs, ({ one }) => ({
  user: one(users, {
    fields: [drinkLogs.userId],
    references: [users.id],
  }),
}));
