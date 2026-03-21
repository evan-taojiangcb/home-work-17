import { db } from "@home-work-17/db";
import { publicProcedure, router } from "../index";
import { githubUsers } from "@home-work-17/db/schema";
import z from "zod";
import { eq } from "drizzle-orm";

export const githubRouter = router({
  // search all github users
  list: publicProcedure.query(async () => {
    const res = await db.select().from(githubUsers);
    return res;
  }),
  save: publicProcedure
    .input(z.object({ token: z.string() }))
    .mutation(async ({ input }) => {
      const res = await fetch("https://api.github.com/user", {
        headers: {
          Authorization: `Bearer ${input.token}`,
          "User-Agent": "home-work-17",
        },
      });
      if (!res.ok) throw new Error("Invalid token");
      const user: any = await res.json();
      console.log("Github user info:", user);
      const [inserted] = await db
        .insert(githubUsers)
        .values({
          login: user.login,
          name: user.name,
          githubId: String(user.id),
          avatarUrl: user.avatar_url,
          email: user.email,
          bio: user.bio,
        })
        .returning();
      return inserted;
    }),

    delete:publicProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
        await db.delete(githubUsers).where(eq(githubUsers.id, input.id));
      return { success: true };
    }),
});
