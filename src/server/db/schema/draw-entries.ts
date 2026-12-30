import { integer, pgTable, uuid, varchar, timestamp } from "drizzle-orm/pg-core";

/** One person's entry in a ticket draw. The draw itself belongs to a What's on event. */
export const drawEntries = pgTable("draw_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Id of the What's on event. */
  drawId: varchar("draw_id", { length: 80 }).notNull(),
  userId: uuid("user_id").notNull(),
  email: varchar("email", { length: 255 }).default("").notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  phone: varchar("phone", { length: 24 }).notNull(),
  instagram: varchar("instagram", { length: 30 }).notNull(),
  /** Friends tagged on Instagram, typed in by staff. Each one is a chance to win. */
  tags: integer("tags").default(1).notNull(),
  /** Given by the database, one per entry. Shown as a reference, see drawReference. */
  number: integer("number").generatedAlwaysAsIdentity().notNull(),
  wonAt: timestamp("won_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
