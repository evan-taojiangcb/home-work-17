import { publicProcedure, router } from "../index";
import { githubRouter } from "./githubRouter";
import { postRouter } from "./postRouter";

export const appRouter = router({
  healthCheck: publicProcedure.query(() => {
    return "OK";
  }),
  postRouter: postRouter,
   github: githubRouter,
});
export type AppRouter = typeof appRouter;
