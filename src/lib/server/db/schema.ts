import { pgTable, text } from "drizzle-orm/pg-core";

export const todos = pgTable("todos", {
  description: text("description"),
});
