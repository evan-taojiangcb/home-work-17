# Hono 介绍

> 官方文档：https://hono.dev/docs/

## 什么是 Hono

Hono（日语「炎」，意为火焰 🔥）是一个**小巧、简洁、超快**的 Web 框架，构建于 Web 标准 API 之上。

它的设计目标是：**在任何 JavaScript 运行时上，用同一套代码运行**。

```ts
import { Hono } from 'hono'

const app = new Hono()
app.get('/', (c) => c.text('Hello Hono!'))

export default app
```

---

## 核心特性

| 特性 | 说明 |
|------|------|
| **超快** 🚀 | 使用 `RegExpRouter`，用单个大正则匹配路由，不做线性遍历，极速 |
| **轻量** 🪶 | `hono/tiny` 预设压缩后不到 14KB，零依赖 |
| **多运行时** 🌍 | 同一套代码可运行在 Cloudflare Workers、Deno、Bun、AWS Lambda、Node.js 等 |
| **内置中间件** 🔋 | CORS、日志、认证、缓存、压缩等开箱即用 |
| **优秀的 DX** 😃 | 完整 TypeScript 支持，路径参数自动推断为字面量类型 |

---

## 支持的运行时

Hono 基于 Web 标准（`Request` / `Response` / Fetch API），因此可以无缝运行在：

- Cloudflare Workers / Cloudflare Pages
- AWS Lambda / Lambda@Edge
- Vercel / Netlify（Edge Functions）
- Deno / Bun
- Fastly Compute
- Node.js（通过 `@hono/node-server` 适配器）

---

## 与 Express 对比

| | Hono | Express |
|--|------|---------|
| 核心体积 | ~14KB | ~572KB |
| 依赖数量 | 0 | 多个 |
| 运行时 | 多运行时（含边缘） | 仅 Node.js |
| Web 标准 API | ✅ 原生 | ❌ 不兼容 |
| TypeScript 支持 | 原生内置 | 需要 `@types/express` |
| 路由性能 | 极高（RegExpRouter） | 较高 |
| 冷启动 | 极快（适合 Serverless） | 相对慢 |

---

## 内置中间件（常用）

Hono 内置了大量中间件，无需安装额外包：

```ts
import { logger } from 'hono/logger'     // 请求日志
import { cors } from 'hono/cors'         // 跨域
import { jwt } from 'hono/jwt'           // JWT 认证
import { cache } from 'hono/cache'       // 缓存
import { compress } from 'hono/compress' // 响应压缩
import { etag } from 'hono/etag'         // ETag
import { secureHeaders } from 'hono/secure-headers' // 安全响应头
```

---

## 典型用法

### 基础路由

```ts
const app = new Hono()

app.get('/posts', (c) => c.json({ posts: [] }))
app.post('/posts', async (c) => {
  const body = await c.req.json()
  return c.json({ created: body }, 201)
})
app.delete('/posts/:id', (c) => {
  const id = c.req.param('id') // 类型安全：string
  return c.json({ deleted: id })
})
```

### 中间件链

```ts
app.use(logger())
app.use('/*', cors({ origin: 'https://example.com' }))
app.use('/admin/*', jwt({ secret: 'my-secret' }))
```

### 挂载子路由

```ts
const api = new Hono()
api.get('/users', ...)
api.post('/users', ...)

app.route('/api', api)
```

---

## 在本项目中的使用

本项目使用 Hono 作为服务端框架，挂载了以下中间件和路由：

```ts
// apps/server/src/index.ts

const app = new Hono()

app.use(logger())                        // 打印所有请求日志
app.use('/*', cors({ ... }))             // 允许前端跨域访问
app.use('/trpc/*', trpcServer({ ... }))  // 挂载 tRPC 处理器
app.get('/', (c) => c.text('OK'))        // 健康检查接口
```

### 双模式启动

Hono 的 `fetch` 方法天然兼容 Web 标准，因此可以无缝适配两种环境：

**本地开发（Node.js）**

```ts
import { serve } from '@hono/node-server'
serve({ fetch: app.fetch, port: 3000 })
```

**AWS Lambda 生产部署**

```ts
import { handle } from 'hono/aws-lambda'
export const handler = handle(app)
```

---

## 为什么选择 Hono

1. **Serverless 友好**：零冷启动开销，体积极小，完美适配 AWS Lambda
2. **Web 标准**：未来迁移到 Cloudflare Workers 或 Bun 等环境无需改代码
3. **tRPC 生态支持**：`@hono/trpc-server` 提供原生集成，几行代码完成接入
4. **TypeScript 优先**：路由、中间件、上下文全部类型推断，无需额外配置
