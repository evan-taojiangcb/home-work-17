# Drizzle Studio 介绍

> 官方文档：https://orm.drizzle.team/drizzle-studio/overview
> 在线访问：https://local.drizzle.studio

## 什么是 Drizzle Studio

Drizzle Studio 是 **Drizzle ORM 官方内置的可视化数据库管理界面**。

它读取你项目中的 `drizzle.config.ts` 配置，自动连接数据库，并以图形化界面呈现你的所有表数据，支持直接在浏览器中增删改查，不需要安装任何额外软件。

> 你可以把它理解为：**专门为 Drizzle 项目定制的 TablePlus / pgAdmin**，但完全免费、零配置、启动一条命令。

---

## 核心功能

| 功能 | 说明 |
|------|------|
| **表格浏览** | 以分页表格展示所有表的数据，支持排序和过滤 |
| **增删改查** | 直接在 UI 点击编辑、新增、删除行，无需写 SQL |
| **SQL Console** | 内置 SQL 控制台，可执行任意原生 SQL 语句 |
| **Schema 浏览器** | 可视化展示所有表的字段类型、约束关系 |
| **Drizzle Runner** | 直接在界面中运行 Drizzle ORM 的查询代码 |
| **特殊值支持** | 明确区分 `null` 和空字符串，支持 boolean、bigint、JSON |
| **多数据库** | 支持 PostgreSQL、MySQL、SQLite |

---

## 启动方式

项目中已配置好脚本，直接运行：

```bash
pnpm --filter db db:studio
```

等价于：

```bash
cd packages/db && npx drizzle-kit studio
```

启动后终端会输出：

```
Drizzle Studio is up and running on https://local.drizzle.studio
```

浏览器打开 **https://local.drizzle.studio** 即可看到界面。

> Studio 服务默认运行在本机 `127.0.0.1`，数据不会离开你的电脑，界面域名 `local.drizzle.studio` 是 Drizzle 官方的静态托管页面，会通过 WebSocket 连接到本地服务，无需联网操作数据。

---

## 自定义端口

如果 4983 端口被占用，可以指定端口：

```bash
npx drizzle-kit studio --port 3333
```

查看详细 SQL 日志（调试时有用）：

```bash
npx drizzle-kit studio --verbose
```

允许局域网内其他设备访问（如在虚拟机/Docker 中）：

```bash
npx drizzle-kit studio --host 0.0.0.0
```

---

## 在本项目中的配置

Studio 读取 [packages/db/drizzle.config.ts](../packages/db/drizzle.config.ts) 来获取数据库连接信息：

```ts
export default defineConfig({
  schema: './src/schema',   // 读取表结构定义
  out: './src/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL || '',  // 从 apps/server/.env 读取
  },
})
```

> `drizzle.config.ts` 里有 `dotenv.config({ path: '../../apps/server/.env' })`，所以它会自动读取你的 `DATABASE_URL`，不需要额外配置。

---

## 界面说明

```
左侧栏
├── 📊 Schema: public
│   ├── github_users   ← 点击查看表数据
│   └── posts
├── 💻 SQL Console     ← 执行原始 SQL
├── 🔬 Drizzle Runner  ← 运行 Drizzle 查询代码
└── 📐 Schema          ← 查看表结构和字段定义
```

---

## 与其他数据库工具对比

| | Drizzle Studio | TablePlus | pgAdmin | Supabase Studio |
|--|----------------|-----------|---------|-----------------|
| 安装要求 | 无（内置）| 需要安装 App | 需要安装 | 需要 Docker |
| 启动方式 | 一条命令 | 手动配置连接 | 手动配置连接 | `supabase start` |
| 价格 | 免费 | 部分付费 | 免费 | 免费（本地）|
| Drizzle Schema 感知 | ✅ 完全支持 | ❌ | ❌ | ❌ |
| SQL Console | ✅ | ✅ | ✅ | ✅ |
| 数据编辑 | ✅ | ✅ | ✅ | ✅ |
| 适用场景 | Drizzle 项目专用 | 通用 | PostgreSQL 专用 | Supabase 项目 |

---

## 当前项目中可查看的表

启动后，在左侧 Schema 面板中可以看到：

- **`github_users`** — 通过 GitHub Token 保存的用户信息（login、name、email、bio、avatar_url）
- **`posts`** — 帖子表（title、content）

可以直接在 Studio 里插入测试数据，无需通过前端表单。
