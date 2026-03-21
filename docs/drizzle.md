# Drizzle ORM 介绍

> 官方文档：https://orm.drizzle.team/docs/overview

## 什么是 Drizzle ORM

Drizzle 是一个 **TypeScript 优先、无头（Headless）的 ORM**，让你用 TypeScript 定义数据库 Schema，并以接近原生 SQL 的方式操作数据库。

> "如果你懂 SQL，你就懂 Drizzle。"

其他 ORM（如 Prisma、TypeORM）往往把你从 SQL 抽象出去，需要同时学习框架 API 和 SQL，形成双重学习负担。Drizzle 反其道而行之：**拥抱 SQL，以类 SQL 的 API 操作数据**，让你写 TypeScript 但感觉像在写 SQL。

---

## 核心特性

| 特性 | 说明 |
|------|------|
| **TypeScript 原生** | Schema 用 TS 定义，查询结果类型自动推断 |
| **类 SQL 查询 API** | `.select().from().where().leftJoin()` — 所见即所得 |
| **关系查询 API** | `.findMany({ with: { posts: true } })` — 便捷嵌套查询 |
| **零依赖** | 核心包没有任何运行时依赖，包体积极小 |
| **Serverless 友好** | 永远只生成 1 条 SQL 查询，适配无服务器场景 |
| **自动迁移** | `drizzle-kit` 工具自动生成 SQL 迁移文件 |
| **多数据库支持** | PostgreSQL、MySQL、SQLite、CockroachDB、SingleStore 等 |

---

## Schema 定义

用 TypeScript 代码描述数据库表结构，Drizzle 会从中推断出完整的 TypeScript 类型：

```ts
// packages/db/src/schema/index.ts
import { pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core'

export const posts = pgTable('posts', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  content: text('content'),
  createdAt: timestamp('created_at').defaultNow(),
})

export const githubUsers = pgTable('github_users', {
  id: serial('id').primaryKey(),
  login: text('login').notNull(),
  name: text('name'),
  email: text('email'),
  avatarUrl: text('avatar_url'),
  bio: text('bio'),
  createdAt: timestamp('created_at').defaultNow(),
})
```

Drizzle 会自动推断：
- `id` → `number`
- `login` → `string`（NOT NULL）
- `name` → `string | null`（可空）
- `createdAt` → `Date | null`

---

## 查询 API

### 类 SQL 风格（SQL-like）

```ts
import { db } from '@home-work-17/db'
import { githubUsers } from '@home-work-17/db/schema'
import { eq } from 'drizzle-orm'

// SELECT * FROM github_users
const users = await db.select().from(githubUsers)

// SELECT * FROM github_users WHERE id = 1
const user = await db.select().from(githubUsers).where(eq(githubUsers.id, 1))

// INSERT
const [inserted] = await db
  .insert(githubUsers)
  .values({ login: 'evan', name: 'Evan' })
  .returning() // 返回插入后的完整行

// DELETE WHERE id = 1
await db.delete(githubUsers).where(eq(githubUsers.id, 1))

// UPDATE
await db
  .update(githubUsers)
  .set({ name: 'New Name' })
  .where(eq(githubUsers.id, 1))
```

### 关系查询风格（Relational）

适合有关联关系的表，自动处理 JOIN：

```ts
const result = await db.query.users.findMany({
  with: {
    posts: true, // 一并查询用户的所有 posts
  },
})
// result[0].posts 是类型安全的 Post[]
```

---

## 数据库迁移

Drizzle 提供 `drizzle-kit` 工具管理 Schema 变更：

```bash
# 检查 Schema 变更，生成 SQL 迁移文件
pnpm drizzle-kit generate

# 直接将 Schema 推送到数据库（开发阶段常用）
pnpm drizzle-kit push

# 执行迁移文件（生产环境）
pnpm drizzle-kit migrate

# 打开可视化 Schema 浏览器
pnpm drizzle-kit studio
```

迁移配置文件：

```ts
// packages/db/drizzle.config.ts
export default defineConfig({
  schema: './src/schema',
  out: './src/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL || '',
  },
})
```

---

## 与 Prisma 对比

| | Drizzle | Prisma |
|--|---------|--------|
| Schema 语言 | TypeScript | 专有 `.prisma` DSL |
| 代码生成 | ❌ 无需 | ✅ 必须运行 generate |
| 查询风格 | 类 SQL | 对象式 API |
| Bundle 体积 | 极小（零依赖） | 较大（包含引擎） |
| Serverless | 优秀 | 有连接数问题 |
| 关系查询 | 支持 | 支持（更易用） |
| 原生 SQL | 完整支持 | 有限支持 |
| 学习曲线 | 低（会 SQL 即可）| 中（需学 Prisma API）|

---

## 在本项目中的使用

### 数据库连接

```ts
// packages/db/src/index.ts
// 通过 DATABASE_URL 连接到 PostgreSQL（本地是 Supabase，生产是 AWS RDS 或 Supabase 云）
```

### 在 tRPC Router 中使用

```ts
// packages/api/src/routers/githubRouter.ts

// 查询所有用户
list: publicProcedure.query(async () => {
  return await db.select().from(githubUsers)
})

// 插入新用户
save: publicProcedure
  .input(z.object({ token: z.string() }))
  .mutation(async ({ input }) => {
    const [inserted] = await db
      .insert(githubUsers)
      .values({ login: user.login, ... })
      .returning()
    return inserted
  })

// 删除用户
delete: publicProcedure
  .input(z.object({ id: z.number() }))
  .mutation(async ({ input }) => {
    await db.delete(githubUsers).where(eq(githubUsers.id, input.id))
    return { success: true }
  })
```

### 数据流图

```
Schema 定义 (TypeScript)
        ↓ drizzle-kit push
PostgreSQL 数据库表
        ↑
Drizzle ORM 查询
        ↑
tRPC Procedure
        ↑
React 前端（TanStack Query）
```

---

## 为什么选择 Drizzle

1. **TypeScript 全链路**：Schema → 查询 → 结果，类型全程推断，无需任何手动声明
2. **Serverless 优化**：零依赖 + 永远单条 SQL，完美适配 AWS Lambda 冷启动
3. **SQL 透明**：不隐藏 SQL 逻辑，复杂查询完全可控，便于 DBA 审查
4. **无代码生成**：修改 Schema 后无需额外步骤，TypeScript 编译器直接感知变化
