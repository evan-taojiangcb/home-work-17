# Supabase 指南

## 1. Supabase 是什么，它的作用和目的

Supabase 是一个**开源的后端即服务（BaaS）平台**，核心是托管的 PostgreSQL 数据库，并在此之上构建了一整套开箱即用的后端能力。

你可以把它理解为：**一个自带 API、认证、文件存储、实时推送的 PostgreSQL 数据库服务**。

它提供的主要能力：

| 能力 | 说明 |
| --- | --- |
| **PostgreSQL 数据库** | 标准关系型数据库，支持完整 SQL |
| **自动生成 REST / GraphQL API** | 基于表结构自动生成，无需手写接口 |
| **用户认证（Auth）** | 邮箱密码、OAuth（GitHub/Google 等）、MFA |
| **文件存储（Storage）** | 类 S3 的文件存储，支持权限控制 |
| **实时订阅（Realtime）** | 通过 WebSocket 监听数据库变更 |
| **Edge Functions** | 基于 Deno 的轻量级无服务器函数 |

Supabase 最重要的特点是**完全开源、可本地运行**。开发时可以在本机启动一套完整的 Supabase 环境，与生产环境行为一致，不需要联网、不产生费用。

---

## 2. 在这个项目里，Supabase 解决什么问题

这个项目的技术栈是：

```
React Router (前端) → tRPC (类型安全通信) → Hono (服务端) → Drizzle ORM → PostgreSQL
```

**Supabase 在这里扮演的角色只有一个：提供 PostgreSQL 数据库。**

项目并没有使用 Supabase 的 Auth、Storage、Realtime 等其他功能，数据库也不是通过 Supabase 的自动 API 访问，而是通过 **Drizzle ORM** 直接连接 PostgreSQL。

**为什么需要 Supabase 而不是直接装一个 PostgreSQL？**

因为 Supabase 的本地开发环境（通过 `supabase` CLI 启动）相比裸 PostgreSQL 有几个优势：

1. **一条命令启动**：自动拉起 PostgreSQL + Studio 管理界面 + Auth 服务，开箱即用
2. **Studio UI**：内置可视化数据库管理界面（端口 54323），无需额外安装 TablePlus 等工具
3. **与生产环境对齐**：未来部署到 Supabase 云平台时，本地配置可以无缝迁移
4. **邮件测试服务器**：内置 Inbucket（端口 54324），开发时可以捕获所有发送的邮件

**数据流向：**

```
apps/server/.env
    └─ DATABASE_URL
            ↓
packages/env/src/server.ts  ← Zod 校验，缺失时启动报错
            ↓
packages/db/src/index.ts    ← drizzle(DATABASE_URL) 创建 db 客户端
            ↓
packages/api/src/routers/   ← tRPC 路由中 import { db } 进行数据库操作
            ↓
apps/server/src/index.ts    ← Hono 服务暴露 /trpc 端点
            ↓
apps/web/                   ← 前端通过 tRPC client 调用
```

---

## 3. 如何在这个项目里正确理解和使用它

### 第一步：启动本地 Supabase

```bash
cd packages/db
npx supabase start
```

首次运行会拉取 Docker 镜像，之后启动很快。成功后会输出：

```
API URL: http://127.0.0.1:54321
DB URL: postgresql://postgres:postgres@127.0.0.1:54322/postgres
Studio URL: http://127.0.0.1:54323
```

### 第二步：配置环境变量

将 DB URL 写入 `apps/server/.env`：

```env
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
CORS_ORIGIN=http://localhost:5173
NODE_ENV=development
```

### 第三步：定义数据库表结构（Schema）

在 `packages/db/src/schema/index.ts` 中用 Drizzle ORM 语法定义表：

```ts
import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const posts = pgTable("posts", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  content: text("content"),
  createdAt: timestamp("created_at").defaultNow(),
});
```

### 第四步：将 Schema 同步到数据库

```bash
# 在 packages/db 目录下
pnpm db:push       # 直接推送（开发阶段推荐，快）
# 或者
pnpm db:generate   # 生成迁移 SQL 文件
pnpm db:migrate    # 执行迁移文件
```

> **区别**：`db:push` 直接对比当前 schema 与数据库差异并应用，不生成文件，适合开发期间频繁改表。`db:generate` + `db:migrate` 会生成可版本控制的迁移文件，适合生产环境。

### 第五步：在 API 路由中操作数据

在 `packages/api/src/routers/` 下新建路由文件：

```ts
import { db } from "@home-work-17/db";
import { posts } from "@home-work-17/db/schema";
import { publicProcedure, router } from "../index";

export const postRouter = router({
  list: publicProcedure.query(async () => {
    return await db.select().from(posts);
  }),
});
```

然后在 `packages/api/src/routers/index.ts` 中注册：

```ts
import { postRouter } from "./post";

export const appRouter = router({
  healthCheck: publicProcedure.query(() => "OK"),
  post: postRouter,
});
```

### 第六步：可视化查看数据

- **Supabase Studio**：访问 `http://127.0.0.1:54323`，可以直接查看和编辑表数据
- **Drizzle Studio**：在 `packages/db` 目录运行 `pnpm db:studio`，打开 Drizzle 自己的可视化界面

### 停止本地 Supabase

```bash
cd packages/db
npx supabase stop
```

数据默认**保留**，下次 `supabase start` 后仍然存在。如果想清空数据重置：

```bash
npx supabase db reset
```

---

## 总结：心智模型

在这个项目里，把 Supabase 理解为一个**带管理界面的本地 PostgreSQL 服务**就够了。

- **你不需要用** Supabase 的 JS SDK（`@supabase/supabase-js`）
- **你不需要用** Supabase 的自动 REST API
- **你只需要** 一个运行中的 PostgreSQL 连接地址，通过 `DATABASE_URL` 传递给 Drizzle ORM

所有数据库操作都通过 **Drizzle ORM** 完成，Supabase 只是提供那个 PostgreSQL 实例。

---

## 常见问题解答

### Q1：我在另一台电脑的 Docker 里已经有 PostgreSQL，能直接用吗？

**完全可以。** Supabase 不是必须的，它只是个便利工具。

只需要把 `apps/server/.env` 里的 `DATABASE_URL` 改成指向那台机器即可：

```env
# 指向另一台机器的 Docker PostgreSQL
DATABASE_URL=postgresql://用户名:密码@192.168.1.100:5432/数据库名
```

需要确认两件事：
1. 那台机器的 Docker 容器端口已对外暴露（`docker run -p 5432:5432 ...`）
2. 防火墙允许从你当前机器访问那个 IP 的 5432 端口

这样你就完全不需要 `supabase start`，Drizzle 会直接连到那个 PostgreSQL。

---

### Q2：`db:generate` + `db:migrate` 是什么，后续怎么用？

这是**数据库版本控制**机制，核心思想是：把每次改表的 SQL 操作记录成文件，提交到 Git，让所有环境（本地/CI/生产）都按相同顺序执行。

**工作流程：**

```
你修改 schema/index.ts（改了表结构）
        ↓
pnpm db:generate
        ↓
自动生成文件：packages/db/src/migrations/0001_add_users_table.sql
        ↓
git commit（把迁移文件也提交进去）
        ↓
pnpm db:migrate（执行所有未跑过的迁移文件）
        ↓
Drizzle 在数据库里的 __drizzle_migrations 表里记录"已执行"
        ↓
下次 migrate，跳过已执行的，只跑新的
```

**实际举例：**

```bash
# 1. 你在 schema/index.ts 加了一个 users 表
# 2. 生成迁移文件
pnpm db:generate
# → 生成 src/migrations/0000_create_users.sql

# 3. 又加了一个 posts 表
pnpm db:generate
# → 生成 src/migrations/0001_create_posts.sql

# 4. 执行所有迁移（本地 or GitHub Actions or 上线前）
pnpm db:migrate
# → 按顺序执行 0000、0001，已执行过的跳过
```

**什么时候用哪个：**

| 场景 | 命令 |
| --- | --- |
| 本地开发，频繁改表 | `db:push`（快，不留文件） |
| 准备提交代码、上线 | `db:generate` → commit → `db:migrate` |
| 生产环境 CI/CD 部署前 | `db:migrate`（只执行新迁移） |

---

### Q3：能用 SAM 把服务部署到 AWS VPC 里吗？Supabase 怎么处理？

**可以，但 Supabase 只用于本地开发，生产环境换成 Amazon RDS。**

Supabase 本质是一个 PostgreSQL，AWS 上对应的服务是 **Amazon RDS for PostgreSQL**。Drizzle ORM 完全不关心背后是 Supabase 还是 RDS，连接方式完全相同，只是 `DATABASE_URL` 不同。

**环境对应关系：**

| 环境 | 数据库 | DATABASE_URL 格式 |
| --- | --- | --- |
| 本地开发 | Supabase / Docker PostgreSQL | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |
| AWS 生产 | Amazon RDS PostgreSQL | `postgresql://用户:密码@xxx.rds.amazonaws.com:5432/dbname` |

**你的作业目标架构（VPC 三子网方案）：**

```
                        Internet
                           │
                    ┌──────▼──────┐
                    │   公共子网    │  ← API Gateway / Lambda Function URL
                    │  (Public)   │    NAT Gateway（供 Lambda 访问外网）
                    └──────┬──────┘
                           │ VPC 内网
           ┌───────────────┼───────────────┐
    ┌──────▼──────┐                 ┌──────▼──────┐
    │  私有子网 1  │                 │  私有子网 2  │
    │  Lambda     │                 │  Lambda     │
    │ (Hono API)  │                 │ (备用/多AZ)  │
    └──────┬──────┘                 └──────┬──────┘
           │                               │
           └───────────────┬───────────────┘
                    ┌──────▼──────┐
                    │  私有子网 3  │
                    │  RDS        │
                    │ PostgreSQL  │
                    └─────────────┘
```

**关键点：**

1. **Hono 运行在 Lambda** — 使用 `@hono/aws-lambda` 适配器包装
2. **Lambda 配置 VPC** — SAM template 里给 Lambda 指定私有子网和安全组
3. **RDS 在私有子网** — 只允许来自 Lambda 安全组的 5432 端口连接
4. **DATABASE_URL 存 Secrets Manager** — Lambda 通过环境变量注入，不硬编码
5. **Lambda 访问 GitHub API（外网）** — 需要通过 NAT Gateway，否则私有子网无法访问公网

**作业实现路线：**

```
本地开发：Supabase 本地实例
    ↓ db:generate（生成迁移文件，提交 git）
    ↓ GitHub Actions 触发
    ↓ sam build && sam deploy
    ↓ 部署前 db:migrate（连接 RDS 执行迁移）
    ↓ Lambda 上线，连接 RDS
```
