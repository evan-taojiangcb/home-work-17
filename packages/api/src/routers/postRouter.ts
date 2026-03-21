import { db } from "@home-work-17/db";
import { posts } from "@home-work-17/db/schema";
import { publicProcedure, router } from "../index";

export const postRouter = router({
  list: publicProcedure.query(async () => {
    return await db.select().from(posts);
  }),
});