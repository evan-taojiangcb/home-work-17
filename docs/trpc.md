# tRPC 介绍

> 官方文档：https://trpc.io/docs/

## 什么是 tRPC

tRPC（TypeScript Remote Procedure Call）是一个让你**无需任何 Schema 定义或代码生成，就能构建端到端类型安全 API** 的库。

它的核心理念是：**TypeScript 的类型推断就是你的 API 契约**。

传统方案中，前后端需要额外维护：
- REST：手写 API 文档（Swagger/OpenAPI）
- GraphQL：维护 `.graphql` Schema 文件，并运行代码生成

tRPC 省去了这一切。后端定义的函数，前端直接调用，类型自动同步，**改了后端签名，前端编译立刻报错**。

---

## 核心特性

| 特性 | 说明 |
|------|------|
| **零 Schema** | 不需要写 OpenAPI、GraphQL Schema，TypeScript 类型即契约 |
| **无代码生成** | 不需要运行 codegen，修改即时生效 |
| **端到端类型安全** | 从数据库到前端 UI，全链路类型推断 |
| **请求批处理** | 同时发出的多个请求自动合并为一条 HTTP 请求 |
| **零运行时依赖** | 客户端包体积极小 |
| **框架无关** | 支持 Express、Fastify、Hono、Next.js 等服务端适配器 |
| **实时订阅** | 支持 WebSocket 实现 Subscriptions |

---

## 核心概念

### Router（路由）

Router 是一组 Procedure 的集合，类似 Express 的 Router：

```ts
import { router } from '../index'
import { githubRouter } from './githubRouter'

export const appRouter = router({
  healthCheck: publicProcedure.query(() => 'OK'),
  github: githubRouter,
})

// 导出类型供客户端使用
export type AppRouter = typeof appRouter
```

### Procedure（过程）

Procedure 是 tRPC 中的最小单元，分三种类型：

| 类型 | 说明 | 对应操作 |
|------|------|---------|
| `query` | 读取数据（幂等）| 类似 HTTP GET |
| `mutation` | 写入/修改数据 | 类似 HTTP POST/PUT/DELETE |
| `subscription` | 实时数据流 | 类似 WebSocket |

```ts
// query：查询
list: publicProcedure.query(async () => {
  return await db.select().from(githubUsers)
})

// mutation：写入（带输入验证）
save: publicProcedure
  .input(z.object({ token: z.string() }))
  .mutation(async ({ input }) => {
    // input.token 是类型安全的 string
    const user = await fetchGithubUser(input.token)
    return await db.insert(githubUsers).values(user)
  })
```

### Input Validation（输入验证）

tRPC 使用 **Zod** 在运行时验证输入，同时自动推断 TypeScript 类型：

```ts
.input(z.object({
  token: z.string(),
  page: z.number().optional().default(1),
}))
```

前端传入不合法数据时，tRPC 会自动返回错误，不会执行 mutation 逻辑。

### Context（上下文）

Context 是每个请求执行时共享的对象，通常存放认证信息、数据库连接等：

```ts
// packages/api/src/context.ts
export async function createContext({ context }: CreateContextOptions) {
  return {
    session: null, // 可在此解析 JWT，获取当前用户
  }
}
```

---

## 与其他方案对比

| | tRPC | REST (OpenAPI) | GraphQL |
|--|------|----------------|---------|
| 类型安全 | 自动推断 | 需要 codegen | 需要 codegen |
| Schema 维护 | 无需 | 需要 | 需要 |
| 代码生成 | 无需 | 可需要 | 通常需要 |
| 灵活查询 | ❌（固定字段） | ❌ | ✅ |
| 学习曲线 | 低（TypeScript 即文档） | 低 | 中高 |
| 运行时验证 | ✅ Zod | 需额外配置 | ✅ |
| 实时订阅 | ✅ WebSocket | ❌ | ✅ |
| 适用场景 | 全栈 TypeScript 项目 | 公开 API | 复杂数据图 |

> tRPC 最适合**前后端都是 TypeScript**的全栈项目，如果需要对外提供公开 API 给第三方调用，REST 更合适。

---

## 在本项目中的使用

### 服务端（packages/api）

```
packages/api/src/
├── index.ts         ← 初始化 tRPC，导出 router、publicProcedure
├── context.ts       ← 定义每次请求的 context
└── routers/
    ├── index.ts         ← 根 Router（appRouter）
    ├── githubRouter.ts  ← github.list / github.save / github.delete
    └── postRouter.ts    ← postRouter.list
```

**挂载到 Hono**

```ts
// apps/server/src/index.ts
app.use('/trpc/*', trpcServer({
  router: appRouter,
  createContext: (_opts, context) => createContext({ context }),
}))
```

### 客户端（apps/web）

```ts
// apps/web/src/utils/trpc.ts
const trpcClient = createTRPCClient<AppRouter>({
  links: [httpBatchLink({ url: `${env.VITE_SERVER_URL}/trpc` })],
})

export const trpc = createTRPCOptionsProxy<AppRouter>({
  client: trpcClient,
  queryClient,
})
```

**在组件中使用**

```tsx
// 查询
const { data: users } = useQuery(trpc.github.list.queryOptions())

// 写入
const save = useMutation(trpc.github.save.mutationOptions({
  onSuccess: () => queryClient.invalidateQueries(...),
}))

// 调用
save.mutate({ token: 'ghp_xxx' })
```

由于 `AppRouter` 类型从服务端导出并在客户端引用，**修改服务端的任何输入输出类型，客户端会立即得到 TypeScript 编译错误提示**，彻底避免前后端接口不同步的问题。

---

## 请求批处理工作原理

使用 `httpBatchLink` 时，在同一个 JavaScript 事件循环 tick 内发出的多个请求，会被自动合并为**一条 HTTP POST 请求**：

```
// 前端同时发出两个请求
trpc.github.list.queryOptions()
trpc.postRouter.list.queryOptions()

// 实际只发一条 HTTP 请求
POST /trpc/github.list,postRouter.list
```

服务端并行处理后，一次性返回所有结果。这在页面初始加载时非常有效，可以减少请求数量，降低延迟。
