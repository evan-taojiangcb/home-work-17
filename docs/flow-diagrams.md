# 项目全流程图解

> 每一步的关键因素和数据流向

---

## 一、整体架构图

```
┌─────────────────────────────────────────────────────────────────┐
│                        开发者本地                                 │
│                                                                  │
│   VS Code                                                        │
│   ├── apps/web       (React 前端)                                │
│   ├── apps/server    (Hono 后端)                                 │
│   ├── packages/api   (tRPC 路由)                                 │
│   └── packages/db    (Drizzle Schema)                            │
│                           │                                      │
│                      git push main                               │
└───────────────────────────┼──────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│                    GitHub Actions (CI/CD)                        │
│                                                                  │
│   触发条件：push to main                                          │
│   ① pnpm install                                                 │
│   ② pnpm --filter server build   → dist/index.mjs               │
│   ③ sam build                    → .aws-sam/                     │
│   ④ sam deploy                   → 部署到 AWS                    │
└───────────────────────────┼──────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│                         AWS 云端                                  │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                   VPC (10.0.0.0/16)                     │    │
│  │                                                         │    │
│  │  公有子网 ──── NAT Gateway ──── Internet Gateway ──── 🌐 │    │
│  │                                                         │    │
│  │  私有子网1 ┐                                             │    │
│  │           ├── Lambda (Hono) ←── API Gateway (公网入口)  │    │
│  │  私有子网2 ┘       │                                     │    │
│  │                   │ 内网直连                              │    │
│  │              RDS PostgreSQL                              │    │
│  └─────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────┘
```

---

## 二、用户操作一次请求的完整流程

### 场景：用户输入 GitHub Token 点击「获取并保存」

```
用户浏览器
    │
    │  1. 填入 token，点击按钮
    │
    ▼
React 前端 (apps/web)
    │
    │  2. useMutation → trpc.github.save.mutate({ token })
    │     ↳ 本质是 POST /trpc/github.save
    │
    ▼
API Gateway (AWS)
    │
    │  3. 收到 HTTP 请求，触发 Lambda
    │     关键：API Gateway 是公网入口，地址格式：
    │     https://xxxxxx.execute-api.ap-northeast-1.amazonaws.com
    │
    ▼
Lambda → Hono (apps/server)
    │
    │  4. Hono 路由 /trpc/* → tRPC 处理器
    │     关键：hono/aws-lambda 适配器把 Lambda Event 转成 Hono Request
    │
    ▼
tRPC githubRouter.save (packages/api)
    │
    │  5. fetch("https://api.github.com/user", {
    │       headers: { Authorization: `Bearer ${token}` }
    │     })
    │     ↳ 出网路径：Lambda → NAT Gateway → IGW → 公网 → GitHub
    │     关键：Lambda 在私有子网，必须通过 NAT 才能访问外网
    │
    ▼
GitHub API
    │
    │  6. 返回用户信息 { login, name, email, avatar_url, bio }
    │
    ▼
Drizzle ORM
    │
    │  7. db.insert(githubUsers).values({...})
    │     ↳ 连接路径：Lambda → VPC 内网 → RDS PostgreSQL
    │     关键：Lambda 和 RDS 在同一 VPC，走内网，不经过 NAT
    │     连接字符串：postgres://...rds.amazonaws.com:5432/postgres?sslmode=no-verify
    │
    ▼
数据库写入成功
    │
    │  8. 返回插入的记录
    │
    ▼
前端收到响应 → queryClient.invalidateQueries() → 列表自动刷新
```

---

## 三、GitHub Actions 部署流程

```
开发者 git push origin main
    │
    ▼
GitHub 检测到 push 事件
    │
    ▼
读取 .github/workflows/deploy.yml
    │
    ▼
启动 ubuntu-latest 虚拟机
    │
    ├─ Step 1: actions/checkout@v4
    │   关键：检出代码，后续步骤才有文件可操作
    │
    ├─ Step 2: pnpm/action-setup@v4
    │   关键：安装 pnpm 包管理器
    │
    ├─ Step 3: actions/setup-node@v4
    │   关键：安装 Node.js 20，启用 pnpm 缓存（加速后续构建）
    │
    ├─ Step 4: pnpm install --frozen-lockfile
    │   关键：按 pnpm-lock.yaml 精确安装依赖，保证可重现
    │
    ├─ Step 5: pnpm --filter server build
    │   关键：tsdown 打包 → apps/server/dist/index.mjs
    │         Lambda 只认 dist/ 目录下的产物
    │
    ├─ Step 6: aws-actions/configure-aws-credentials@v4
    │   关键：用 GitHub Secrets 里的 IAM 密钥获取 AWS 操作权限
    │         AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY → 临时凭证
    │
    ├─ Step 7: aws-actions/setup-sam@v2
    │   关键：安装 AWS SAM CLI
    │
    ├─ Step 8: sam build
    │   关键：读取 template.yaml，把 dist/ 打包成 Lambda 部署格式
    │         输出到 .aws-sam/build/
    │
    └─ Step 9: sam deploy
        关键：把 .aws-sam/build/ 上传到 S3，CloudFormation 创建/更新：
              - VPC + 子网 + IGW + NAT Gateway + 路由表
              - Lambda 函数
              - API Gateway
              注入环境变量：DATABASE_URL, CORS_ORIGIN（来自 GitHub Secrets）
```

---

## 四、SAM template.yaml 资源依赖关系

```
template.yaml 里定义的资源，CloudFormation 按依赖顺序创建：

Parameters
  ├── DatabaseUrl   ← sam deploy --parameter-overrides 传入
  └── CorsOrigin    ← sam deploy --parameter-overrides 传入

Resources（创建顺序由依赖关系决定）

  第一层（无依赖）：
  ├── VPC
  └── InternetGateway

  第二层（依赖 VPC）：
  ├── PublicSubnet      (10.0.1.0/24, AZ-a)
  ├── PrivateSubnet1    (10.0.2.0/24, AZ-a)
  ├── PrivateSubnet2    (10.0.3.0/24, AZ-c)
  ├── VPCGatewayAttachment  (把 IGW 附加到 VPC)
  ├── PublicRouteTable
  ├── PrivateRouteTable
  └── LambdaSecurityGroup

  第三层（依赖上一层）：
  ├── NatEIP            (弹性 IP，给 NAT 用)
  ├── PublicRoute       (0.0.0.0/0 → IGW)
  └── PublicSubnetRouteTableAssociation

  第四层（依赖 NatEIP + PublicSubnet）：
  └── NatGateway        (部署在公有子网，使用弹性 IP)

  第五层（依赖 NatGateway）：
  ├── PrivateRoute      (0.0.0.0/0 → NAT)
  └── PrivateSubnetRouteTableAssociation (x2)

  第六层（依赖子网 + 安全组）：
  ├── HttpApi           (API Gateway)
  └── ApiFunction       (Lambda，VpcConfig 指定私有子网)

Outputs:
  └── ApiUrl  ← 部署成功后输出，填入前端 VITE_SERVER_URL
```

---

## 五、环境变量流向图

```
                    ┌─────────────────────────────┐
                    │   开发者本地                   │
                    │   apps/server/.env           │
                    │   DATABASE_URL=postgres://   │ ← 本地 PostgreSQL
                    │   CORS_ORIGIN=localhost:5174 │
                    └─────────────────────────────┘

                    ┌─────────────────────────────┐
                    │   GitHub 仓库 Secrets        │
                    │   AWS_ACCESS_KEY_ID          │
                    │   AWS_SECRET_ACCESS_KEY      │
                    │   AWS_REGION                 │
                    │   DATABASE_URL  ←────────────┼── RDS 连接字符串
                    │   CORS_ORIGIN   ←────────────┼── 前端线上域名
                    └──────────────┬──────────────┘
                                   │ deploy.yml 读取
                                   ▼
                    ┌─────────────────────────────┐
                    │   sam deploy                 │
                    │   --parameter-overrides      │
                    │   DatabaseUrl=${{ secrets }} │
                    │   CorsOrigin=${{ secrets }}  │
                    └──────────────┬──────────────┘
                                   │ CloudFormation 注入
                                   ▼
                    ┌─────────────────────────────┐
                    │   Lambda 运行时环境变量        │
                    │   DATABASE_URL=rds://...     │ ← 只有 Lambda 才有
                    │   CORS_ORIGIN=https://...   │
                    │   NODE_ENV=production        │
                    └─────────────────────────────┘
```

---

## 六、关键配置/关键因素汇总

| 步骤 | 关键配置 | 如果缺失会怎样 |
|------|---------|-------------|
| **VPC 创建** | 开启 DNS Hostnames | Lambda 内部无法解析域名 |
| **NAT Gateway** | 必须在**公有子网** | Lambda 无法访问 GitHub API |
| **私有子网** | 必须跨 **2 个不同 AZ** | Lambda 部署报错 |
| **RDS 安全组** | 入站只允许 `lambda-sg` 的 5432 | 数据库暴露在公网 |
| **RDS 连接字符串** | 必须加 `?sslmode=no-verify` | pg 驱动证书验证失败 |
| **Lambda handler** | `hono/aws-lambda` 适配器 | Lambda 无法解析 HTTP 请求 |
| **DATABASE_URL 协议** | 必须 `postgres://`（不能 `postgresql://`） | pg 驱动把协议名当数据库名 |
| **SAM CodeUri** | 指向 `apps/server/dist/` | Lambda 找不到入口文件 |
| **IAM 权限** | 包含 CloudFormation + Lambda + EC2 + S3 | GitHub Actions 部署失败 |
| **GitHub Secrets** | `DATABASE_URL` 含真实 RDS 地址 | 生产环境连不上数据库 |

---

## 七、网络流量路径对比

```
┌───────────────────────────────────────────────────────────┐
│ 流量类型           │ 路径                    │ 是否走 NAT │
├───────────────────────────────────────────────────────────┤
│ 用户 → API         │ 公网 → API Gateway      │ 否（API GW 是托管服务）│
│ API Gateway → Lambda│ AWS 内部通道           │ 否         │
│ Lambda → GitHub API │ 私有子网→NAT→IGW→公网 │ ✅ 是      │
│ Lambda → RDS        │ VPC 内网直连           │ ❌ 否      │
└───────────────────────────────────────────────────────────┘
```

> **核心原则**：只有需要访问**外网**的流量才走 NAT（访问 GitHub API）。  
> Lambda 和 RDS 在同一 VPC 内，走内网直连，延迟低、不计 NAT 费用。
