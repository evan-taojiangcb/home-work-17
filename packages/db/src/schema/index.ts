import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const posts = pgTable("posts", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  content: text("content"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Example of another table for Github users
export const githubUsers = pgTable('github_users',{
    id: serial("id").primaryKey(),
    login: text("login").notNull(), // Github login name
    githubId: text("github_id").notNull(), // Github user ID as string
    name: text("name"), // Github display name
    email: text("email"), // Github email (if available)
    avatarUrl: text("avatar_url"), // URL to the user's avatar image
    bio: text("bio"), // User's bio from Github
    createdAt: timestamp("created_at").defaultNow(), // Timestamp of when the user was added to the database
})