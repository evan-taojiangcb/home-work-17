# 作业完成流程

> 对应 [作业要求](./作业要求.md)

---

## 任务一：开发接口 + 页面（已完成 ✅）

### 目标
用 Hono 开发后端接口，用 React 开发前端页面。

### 已实现内容

**后端接口（Hono + tRPC）**

| 路由 | 类型 | 说明 |
|------|------|------|
| `GET /` | HTTP | 健康检查，返回 "OK" |
| `github.list` | tRPC query | 查询所有 GitHub 用户 |
| `github.save` | tRPC mutation | 通过 token 获取 GitHub 用户信息并保存 |
| `github.delete` | tRPC mutation | 删除指定 GitHub 用户 |
| `postRouter.list` | tRPC query | 查询所有 posts |

**前端页面**

- 输入 GitHub Personal Access Token → 点击「获取并保存」→ 调用 GitHub API 拿到用户信息 → 写入数据库
- 以表格展示所有已保存的用户（id、用户名、姓名、邮箱、Bio）
- 每行有「删除」按钮

### 关键文件

```
packages/api/src/routers/githubRouter.ts   ← 接口逻辑
apps/web/src/routes/_index.tsx             ← 前端页面
apps/server/src/index.ts                   ← Hono 服务器入口
```

### 本地运行

```bash
pnpm dev
```

- 前端：http://localhost:5173（或 5174）
- 后端：http://localhost:3000

---

## 任务二：GitHub Token 获取用户信息 + Drizzle 增删（已完成 ✅）

### 目标
通过个人 Token 调用 GitHub API，用 Drizzle ORM 完成数据库的增（save）和删（delete）。

### 实现方式

**获取 GitHub 用户信息**（`githubRouter.save`）

```ts
const res = await fetch("https://api.github.com/user", {
  headers: {
    Authorization: `Bearer ${input.token}`,
    "User-Agent": "home-work-17",
  },
})
const user = await res.json()
```

**写入数据库（增）**

```ts
await db.insert(githubUsers).values({
  login: user.login,
  name: user.name,
  avatarUrl: user.avatar_url,
  email: user.email,
  bio: user.bio,
}).returning()
```

**删除数据库记录（删）**

```ts
await db.delete(githubUsers).where(eq(githubUsers.id, input.id))
```

### 数据库表结构

```
github_users
├── id         serial PRIMARY KEY
├── login      text NOT NULL        ← GitHub 用户名
├── name       text                 ← 显示名
├── email      text                 ← 邮箱
├── avatar_url text                 ← 头像
├── bio        text                 ← 简介
└── created_at timestamp DEFAULT NOW()
```

### 获取 GitHub Personal Access Token

1. 打开 https://github.com/settings/tokens
2. Generate new token → Classic
3. 不需要勾选任何 scope（读取自己的公开信息不需要权限）
4. 复制 token，粘贴到页面输入框

### 注意事项

- 数据库 URL 必须使用 `postgres://` 协议（不能用 `postgresql://`），否则 Node.js `pg` 驱动解析错误
- 修改 schema 后必须执行 `pnpm --filter db db:push` 同步到数据库

---

## 任务三：SAM 部署到 AWS + VPC 配置

### 架构图

```
Internet
    ↓
API Gateway（公网入口）
    ↓
Lambda（私有子网 1 / 私有子网 2）—— Hono handler
    ↓
RDS PostgreSQL（私有子网，不对外暴露）
```

VPC 内共 3 个子网：
- **公有子网**（PublicSubnet）：API Gateway 使用，有 Internet Gateway
- **私有子网 1 & 2**（PrivateSubnet1/2）：Lambda 运行在这里，只能通过 NAT 出网

---

### 步骤一：安装 AWS SAM CLI

```bash
brew tap aws/tap
brew install aws-sam-cli

# 确认安装成功
sam --version
```

---

### 步骤二：确认服务端 Handler 导出正确

[apps/server/src/index.ts](../apps/server/src/index.ts) 中已有 Lambda handler 导出：

```ts
import { Hono } from "hono"
import { handle } from "hono/aws-lambda"   // hono 内置，无需额外安装

const app = new Hono()
// ... 路由和中间件 ...

// Lambda 入口（生产环境）
export const handler = handle(app)

// 本地开发（非生产）
if (process.env.NODE_ENV !== "production") {
  const { serve } = await import("@hono/node-server")
  serve({ fetch: app.fetch, port: 3000 })
}
```

> `hono/aws-lambda` 是 hono 包内置的子路径，**不需要单独安装任何包**。

---

### 步骤三：构建产物

SAM 需要打包好的 JS 文件，先执行构建：

```bash
pnpm --filter server build
# 输出到 apps/server/dist/index.mjs
```

---

### 步骤四：创建 SAM template.yaml

在项目根目录创建 `template.yaml`：

```yaml
AWSTemplateFormatVersion: '2010-09-09'
Transform: AWS::Serverless-2016-10-31
Description: home-work-17 Hono API on Lambda + VPC

Parameters:
  DatabaseUrl:
    Type: String
    Description: PostgreSQL 连接字符串（postgres://...）
    NoEcho: true
  CorsOrigin:
    Type: String
    Description: 前端域名，如 https://example.com

Globals:
  Function:
    Timeout: 30
    MemorySize: 256
    Runtime: nodejs20.x
    Architectures:
      - x86_64
    Environment:
      Variables:
        NODE_ENV: production
        DATABASE_URL: !Ref DatabaseUrl
        CORS_ORIGIN: !Ref CorsOrigin

Resources:

  # ────────── VPC ──────────
  VPC:
    Type: AWS::EC2::VPC
    Properties:
      CidrBlock: 10.0.0.0/16
      EnableDnsSupport: true
      EnableDnsHostnames: true
      Tags:
        - Key: Name
          Value: home-work-17-vpc

  # 公有子网（API Gateway / NAT Gateway 用）
  PublicSubnet:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref VPC
      CidrBlock: 10.0.1.0/24
      AvailabilityZone: !Select [0, !GetAZs '']
      MapPublicIpOnLaunch: true
      Tags:
        - Key: Name
          Value: public-subnet

  # 私有子网 1（Lambda）
  PrivateSubnet1:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref VPC
      CidrBlock: 10.0.2.0/24
      AvailabilityZone: !Select [0, !GetAZs '']
      Tags:
        - Key: Name
          Value: private-subnet-1

  # 私有子网 2（Lambda 多 AZ 高可用）
  PrivateSubnet2:
    Type: AWS::EC2::Subnet
    Properties:
      VpcId: !Ref VPC
      CidrBlock: 10.0.3.0/24
      AvailabilityZone: !Select [1, !GetAZs '']
      Tags:
        - Key: Name
          Value: private-subnet-2

  # Internet Gateway（公有子网出网）
  InternetGateway:
    Type: AWS::EC2::InternetGateway

  VPCGatewayAttachment:
    Type: AWS::EC2::VPCGatewayAttachment
    Properties:
      VpcId: !Ref VPC
      InternetGatewayId: !Ref InternetGateway

  # 公有子网路由表
  PublicRouteTable:
    Type: AWS::EC2::RouteTable
    Properties:
      VpcId: !Ref VPC

  PublicRoute:
    Type: AWS::EC2::Route
    DependsOn: VPCGatewayAttachment
    Properties:
      RouteTableId: !Ref PublicRouteTable
      DestinationCidrBlock: 0.0.0.0/0
      GatewayId: !Ref InternetGateway

  PublicSubnetRouteTableAssociation:
    Type: AWS::EC2::SubnetRouteTableAssociation
    Properties:
      SubnetId: !Ref PublicSubnet
      RouteTableId: !Ref PublicRouteTable

  # NAT Gateway（让私有子网的 Lambda 能出网访问 GitHub API）
  NatEIP:
    Type: AWS::EC2::EIP
    Properties:
      Domain: vpc

  NatGateway:
    Type: AWS::EC2::NatGateway
    Properties:
      AllocationId: !GetAtt NatEIP.AllocationId
      SubnetId: !Ref PublicSubnet

  # 私有子网路由表（通过 NAT 出网）
  PrivateRouteTable:
    Type: AWS::EC2::RouteTable
    Properties:
      VpcId: !Ref VPC

  PrivateRoute:
    Type: AWS::EC2::Route
    Properties:
      RouteTableId: !Ref PrivateRouteTable
      DestinationCidrBlock: 0.0.0.0/0
      NatGatewayId: !Ref NatGateway

  PrivateSubnet1RouteTableAssociation:
    Type: AWS::EC2::SubnetRouteTableAssociation
    Properties:
      SubnetId: !Ref PrivateSubnet1
      RouteTableId: !Ref PrivateRouteTable

  PrivateSubnet2RouteTableAssociation:
    Type: AWS::EC2::SubnetRouteTableAssociation
    Properties:
      SubnetId: !Ref PrivateSubnet2
      RouteTableId: !Ref PrivateRouteTable

  # ────────── 安全组 ──────────
  LambdaSecurityGroup:
    Type: AWS::EC2::SecurityGroup
    Properties:
      GroupDescription: Lambda 安全组（允许所有出站）
      VpcId: !Ref VPC
      SecurityGroupEgress:
        - IpProtocol: -1
          CidrIp: 0.0.0.0/0

  # ────────── Lambda 函数 ──────────
  ApiFunction:
    Type: AWS::Serverless::Function
    Properties:
      FunctionName: home-work-17-api
      Handler: index.handler
      CodeUri: apps/server/dist/
      VpcConfig:
        SubnetIds:
          - !Ref PrivateSubnet1
          - !Ref PrivateSubnet2
        SecurityGroupIds:
          - !Ref LambdaSecurityGroup
      Events:
        ApiGateway:
          Type: HttpApi
          Properties:
            ApiId: !Ref HttpApi
            Path: /{proxy+}
            Method: ANY
        RootPath:
          Type: HttpApi
          Properties:
            ApiId: !Ref HttpApi
            Path: /
            Method: ANY

  # ────────── API Gateway ──────────
  HttpApi:
    Type: AWS::Serverless::HttpApi
    Properties:
      CorsConfiguration:
        AllowOrigins:
          - !Ref CorsOrigin
        AllowMethods:
          - GET
          - POST
          - OPTIONS
        AllowHeaders:
          - Content-Type

Outputs:
  ApiUrl:
    Description: API Gateway 地址（填入前端 VITE_SERVER_URL）
    Value: !Sub "https://${HttpApi}.execute-api.${AWS::Region}.amazonaws.com"
```

---

### 步骤五：创建 samconfig.toml（保存部署参数）

```toml
# samconfig.toml（放在项目根目录）
version = 0.1

[default.deploy.parameters]
stack_name          = "home-work-17"
resolve_s3          = true
s3_prefix           = "home-work-17"
region              = "ap-northeast-1"        # 按需修改
confirm_changeset   = false
capabilities        = "CAPABILITY_IAM"
parameter_overrides = "DatabaseUrl=postgres://user:pass@your-rds-host:5432/postgres CorsOrigin=https://your-frontend-domain.com"
```

---

### 步骤六：构建并部署

```bash
# 1. 构建 JS 产物
pnpm --filter server build

# 2. SAM 打包构建（把 dist/ 打包成 Lambda 可执行格式）
sam build

# 3. 首次部署（会引导填写参数，之后存入 samconfig.toml）
sam deploy --guided

# 后续部署（直接读取 samconfig.toml）
sam deploy
```

部署成功后输出：

```
Outputs:
ApiUrl = https://xxxxxxxxxx.execute-api.ap-northeast-1.amazonaws.com
```

---

### 步骤七：配置前端环境变量

把上面的 `ApiUrl` 填入 `apps/web/.env.production`：

```bash
VITE_SERVER_URL=https://xxxxxxxxxx.execute-api.ap-northeast-1.amazonaws.com
```

---

## 任务四：GitHub Actions 自动部署

### 步骤一：创建 IAM 用户并配置权限

**1. 进入 AWS IAM 控制台**  
https://console.aws.amazon.com/iam/

**2. 创建用户**  
Users → Create user → 用户名填 `github-actions-deployer`

**3. 附加权限策略**（直接附加以下 JSON 内联策略）：

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "cloudformation:*",
        "lambda:CreateFunction",
        "lambda:UpdateFunctionCode",
        "lambda:UpdateFunctionConfiguration",
        "lambda:GetFunction",
        "lambda:DeleteFunction",
        "lambda:AddPermission",
        "lambda:RemovePermission",
        "lambda:GetFunctionConfiguration",
        "lambda:TagResource",
        "apigateway:*",
        "s3:CreateBucket",
        "s3:PutObject",
        "s3:GetObject",
        "s3:ListBucket",
        "s3:DeleteObject",
        "iam:CreateRole",
        "iam:AttachRolePolicy",
        "iam:DetachRolePolicy",
        "iam:DeleteRole",
        "iam:GetRole",
        "iam:PassRole",
        "iam:TagRole",
        "ec2:DescribeVpcs",
        "ec2:DescribeSubnets",
        "ec2:DescribeSecurityGroups",
        "ec2:CreateSecurityGroup",
        "ec2:DeleteSecurityGroup",
        "ec2:AuthorizeSecurityGroupIngress",
        "ec2:AuthorizeSecurityGroupEgress",
        "ec2:CreateVpc",
        "ec2:DeleteVpc",
        "ec2:CreateSubnet",
        "ec2:DeleteSubnet",
        "ec2:CreateInternetGateway",
        "ec2:AttachInternetGateway",
        "ec2:DetachInternetGateway",
        "ec2:DeleteInternetGateway",
        "ec2:CreateRouteTable",
        "ec2:CreateRoute",
        "ec2:AssociateRouteTable",
        "ec2:AllocateAddress",
        "ec2:CreateNatGateway",
        "ec2:DescribeNatGateways",
        "ec2:ModifyVpcAttribute",
        "ec2:DescribeAvailabilityZones",
        "ec2:CreateTags"
      ],
      "Resource": "*"
    }
  ]
}
```

**4. 创建 Access Key**  
Security credentials → Create access key → 选择 CI/CD → 复制 Key ID 和 Secret

---

### 步骤二：配置 GitHub Secrets

进入 GitHub 仓库 → **Settings → Secrets and variables → Actions → New repository secret**：

| Secret 名称 | 值 |
|------------|-----|
| `AWS_ACCESS_KEY_ID` | IAM 用户的 Access Key ID |
| `AWS_SECRET_ACCESS_KEY` | IAM 用户的 Secret Access Key |
| `AWS_REGION` | 如 `ap-northeast-1` |
| `DATABASE_URL` | `postgres://user:pass@host:5432/postgres` |
| `CORS_ORIGIN` | 前端域名，如 `https://example.com` |

---

### 步骤三：创建 workflow 文件

创建 `.github/workflows/deploy.yml`：

```yaml
name: Deploy to AWS

on:
  push:
    branches:
      - main          # 推送到 main 分支时自动部署

jobs:
  deploy:
    name: Build & Deploy
    runs-on: ubuntu-latest

    steps:
      # 1. 拉取代码
      - name: Checkout
        uses: actions/checkout@v4

      # 2. 安装 pnpm
      - name: Setup pnpm
        uses: pnpm/action-setup@v4
        with:
          version: 9

      # 3. 安装 Node.js（使用 pnpm store 缓存）
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: pnpm

      # 4. 安装项目依赖
      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      # 5. 构建 server（输出 apps/server/dist/）
      - name: Build server
        run: pnpm --filter server build

      # 6. 配置 AWS 凭证
      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v4
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: ${{ secrets.AWS_REGION }}

      # 7. 安装 SAM CLI
      - name: Setup SAM CLI
        uses: aws-actions/setup-sam@v2
        with:
          use-installer: true

      # 8. SAM 构建
      - name: SAM Build
        run: sam build

      # 9. SAM 部署（使用 GitHub Secrets 注入参数）
      - name: SAM Deploy
        run: |
          sam deploy \
            --no-confirm-changeset \
            --no-fail-on-empty-changeset \
            --parameter-overrides \
              "DatabaseUrl=${{ secrets.DATABASE_URL }}" \
              "CorsOrigin=${{ secrets.CORS_ORIGIN }}"
```

---

### 步骤四：触发部署

推送代码到 `main` 分支，Actions 自动执行：

```bash
git add .
git commit -m "deploy: add SAM template and GitHub Actions"
git push origin main
```

在 GitHub 仓库的 **Actions** 标签页可以看到实时日志。

---

### 完整部署流程总结

```
代码推送 main
    ↓
GitHub Actions 触发
    ↓
pnpm install → pnpm --filter server build
    ↓
sam build（打包 Lambda zip）
    ↓
sam deploy（上传到 S3 → 更新 CloudFormation → 更新 Lambda）
    ↓
API Gateway URL 更新完成
```

---

## 调试工具

| 工具 | 用途 | 启动方式 |
|------|------|---------|
| VS Code Debug Server | 服务端断点调试 | `F5` → 选 Debug Server |
| Drizzle Studio | 可视化数据库管理 | `pnpm --filter db db:studio` |
| tRPC 直接测试 | 手动测接口 | `curl http://localhost:3000/trpc/github.list?batch=1&input=%7B%7D` |

## 常见问题

| 问题 | 原因 | 解决 |
|------|------|------|
| `database "postgresql" does not exist` | URL 协议写错 | 改用 `postgres://` 而非 `postgresql://` |
| `column "email" does not exist` | schema 改了但没同步数据库 | 运行 `pnpm --filter db db:push` |
| `github.list` 返回 500 | 数据库连接失败 | 检查 `.env` 中 `DATABASE_URL` 是否正确 |
| Chrome DevTools JSON 404 | Chrome 自动探测请求 | 忽略，不影响功能 |

