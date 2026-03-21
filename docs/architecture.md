# 项目架构总览

## 技术栈一览

```
┌─────────────────────────────────────┐
│           前端 (React Router)         │
│   TailwindCSS + shadcn/ui + React    │
│   TanStack Query + tRPC Client       │
└──────────────┬──────────────────────┘
               │  HTTP (tRPC Batch Link)
               │  /trpc/*
┌──────────────▼──────────────────────┐
│         后端 (Hono on AWS Lambda)     │
│   CORS 中间件 + Logger 中间件          │
│   tRPC Server Adapter                │
└──────────────┬──────────────────────┘
               │  SQL (Drizzle ORM)
┌──────────────▼──────────────────────┐
│      PostgreSQL (Supabase / RDS)     │
│   posts 表 + github_users 表          │
└─────────────────────────────────────┘
```

---

## Monorepo 结构

项目使用 **Turborepo + pnpm workspaces** 管理多包。

```
home-work-17/
├── apps/
│   ├── server/          # Hono 后端服务 + AWS Lambda 入口
│   └── web/             # React Router 前端应用
└── packages/
    ├── api/             # tRPC 路由定义（server/web 共用）
    ├── db/              # Drizzle Schema + 数据库连接
    ├── env/             # 类型安全环境变量（@t3-oss/env-core）
    ├── ui/              # 共享 UI 组件（shadcn/ui）
    └── config/          # 共享 tsconfig 基础配置
```

### 包依赖关系

```
apps/web
  ├── @home-work-17/api      ← tRPC 类型 (AppRouter)
  ├── @home-work-17/ui       ← UI 组件
  └── @home-work-17/env      ← 前端环境变量

apps/server
  ├── @home-work-17/api      ← tRPC Router 实现
  └── @home-work-17/env      ← 服务端环境变量

packages/api
  └── @home-work-17/db       ← 数据库操作

packages/db
  └── (直接连接 PostgreSQL)
```

---

## 核心技术说明

| 技术 | 版本 | 作用 | 文档 |
|------|------|------|------|
| **React Router** | v7 | 前端路由与页面渲染 | - |
| **TailwindCSS** | v4 | 原子化 CSS 样式 | - |
| **shadcn/ui** | latest | 无样式 UI 组件库 | - |
| **TanStack Query** | v5 | 客户端数据请求与缓存 | - |
| **Hono** | latest | 轻量后端 Web 框架 | [docs/hono.md](./hono.md) |
| **tRPC** | v11 | 端到端类型安全 API | [docs/trpc.md](./trpc.md) |
| **Drizzle ORM** | v0.x | TypeScript ORM + 迁移工具 | [docs/drizzle.md](./drizzle.md) |
| **PostgreSQL** | - | 关系型数据库 | - |
| **Supabase** | - | 本地开发 PostgreSQL 环境 | [docs/supabase.md](./supabase.md) |
| **Turborepo** | v2 | Monorepo 构建缓存与编排 | - |
| **pnpm** | v9 | 包管理器（workspace 支持）| - |

---

## API 路由结构

所有 API 通过 tRPC 暴露，挂载在 `/trpc/*` 路径下：

```
appRouter
├── healthCheck              → query   → 返回 "OK"
├── postRouter
│   └── list                 → query   → 查询所有 posts
└── github
    ├── list                 → query   → 查询所有 github_users
    ├── save(token: string)  → mutation → 调用 GitHub API 后插入数据库
    └── delete(id: number)   → mutation → 删除指定 github_user
```

---

## 数据库 Schema

### posts 表

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | serial | PRIMARY KEY | 自增主键 |
| `title` | text | NOT NULL | 标题 |
| `content` | text | - | 内容（可空）|
| `created_at` | timestamp | DEFAULT NOW() | 创建时间 |

### github_users 表

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | serial | PRIMARY KEY | 自增主键 |
| `login` | text | NOT NULL | GitHub 用户名 |
| `name` | text | - | GitHub 显示名（可空）|
| `email` | text | - | GitHub 邮箱（可空）|
| `avatar_url` | text | - | 头像图片 URL（可空）|
| `bio` | text | - | 个人简介（可空）|
| `created_at` | timestamp | DEFAULT NOW() | 入库时间 |

---

## 环境变量

### 服务端 (`apps/server/.env`)

| 变量名 | 类型 | 说明 |
|--------|------|------|
| `DATABASE_URL` | string | PostgreSQL 连接字符串 |
| `CORS_ORIGIN` | URL | 允许的前端域名，如 `http://localhost:5173` |
| `NODE_ENV` | enum | `development` \| `production` \| `test` |

### 前端 (`apps/web/.env`)

| 变量名 | 类型 | 说明 |
|--------|------|------|
| `VITE_SERVER_URL` | string | 后端服务地址，如 `http://localhost:3000` |

---

## 本地开发启动

```bash
# 安装依赖
pnpm install

# 启动 Supabase 本地数据库
pnpm --filter db supabase:start

# 推送 Schema 到数据库
pnpm --filter db db:push

# 启动所有服务（前端 + 后端）
pnpm dev
```

- 前端：http://localhost:5173
- 后端：http://localhost:3000
- Supabase Studio：http://localhost:54323

---

## 请求完整链路（以"保存 GitHub 用户"为例）

```
1. 用户在前端输入 GitHub Token，点击「获取并保存」

2. 前端调用
   save.mutate({ token: 'ghp_xxx' })
   → trpc.github.save.mutationOptions()

3. TanStack Query + tRPC 客户端将请求序列化为：
   POST http://localhost:3000/trpc/github.save
   Body: { "token": "ghp_xxx" }

4. Hono 服务器接收请求
   → CORS 中间件放行
   → trpcServer 中间件处理
   → 路由到 githubRouter.save

5. tRPC 执行 Zod 验证
   → input.token 必须是 string ✅

6. Procedure 逻辑执行
   → 调用 https://api.github.com/user
   → 获取用户信息（login, name, email, avatarUrl, bio）

7. Drizzle ORM 执行插入
   → INSERT INTO github_users (...) VALUES (...) RETURNING *

8. 返回插入的用户行

9. 前端 onSuccess 回调触发
   → queryClient.invalidateQueries(github.list)
   → 重新查询列表，UI 自动更新
```

---

## 相关文档

- [Hono 介绍](./hono.md) — 后端框架
- [tRPC 介绍](./trpc.md) — 端到端类型安全 API
- [Drizzle ORM 介绍](./drizzle.md) — TypeScript ORM
- [Supabase 介绍](./supabase.md) — 本地数据库环境
- [作业要求](./作业要求.md) — 本项目的作业说明
