import { createContext } from "@home-work-17/api/context";
import { appRouter } from "@home-work-17/api/routers/index";
import { env } from "@home-work-17/env/server";
import { trpcServer } from "@hono/trpc-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";


const app = new Hono();
app.use(logger());
app.use("/*", cors({ origin: env.CORS_ORIGIN, allowMethods: ["GET", "POST", "OPTIONS"] }));
app.use("/trpc/*", trpcServer({
  router: appRouter,
  createContext: (_opts, context) => createContext({ context }),
  onError: ({ error }) => {
    const cause = (error.cause as any)?.cause ?? error.cause ?? error;
    console.error("[tRPC Error] root cause:", cause?.message ?? cause);
  },
}));
app.get("/", (c) => c.text("OK"));

// 本地开发
if (process.env.NODE_ENV !== "production") {
  const { serve } = await import("@hono/node-server");
  serve({ fetch: app.fetch, port: 3000 }, (info) => {
    console.log(`Server is running on http://localhost:${info.port}`);
  });
}

// Lambda 导出
export const handler = async (event: any, context: any) => {
  const { handle } = await import("hono/aws-lambda");  // ✅ 正确
  return handle(app)(event, context);
};