# 周六作业实现流程

## 作业目标

1. 使用 Hono 开发接口 + 页面，SAM 部署到 AWS
2. 表单页面通过 GitHub Token 获取账户信息，用 Drizzle 完成数据增删
3. SAM 部署，服务与数据库配置在同一 VPC（一个公共子网 + 两个私有子网）
4. 编写 GitHub Actions，配置 IAM 权限实现自动部署

---

## 已完成：本地功能开发

### 数据库 Schema

文件：`packages/db/src/schema/index.ts`

定义了 `github_users` 表，字段：

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | serial | 主键，自增 |
| `login` | text | GitHub 用户名 |
| `name` | text | 显示名 |
| `email` | text | 邮箱 |
| `avatar_url` | text | 头像 URL |
| `bio` | text | 个人简介 |
| `created_at` | timestamp | 写入时间 |

同步到数据库：
```bash
pnpm db:push
```

---

### tRPC API 路由

文件：`packages/api/src/routers/githubRouter.ts`

提供三个接口：

```
github.list    → 查询所有已保存的 GitHub 用户（GET）
github.save    → 传入 token，调用 GitHub API 获取信息并写入数据库（POST）
github.delete  → 传入 id，删除对应记录（POST）
```

数据流：

```
前端表单输入 token
    ↓
tRPC github.save
    ↓
fetch https://api.github.com/user（带 Authorization: Bearer <token>）
    ↓
GitHub 返回用户信息
    ↓
Drizzle INSERT INTO github_users
    ↓
返回插入的记录给前端
```

---

### 前端页面

文件：`apps/web/src/routes/_index.tsx`

功能：
- 输入框填写 GitHub Personal Access Token
- 点击"获取并保存"→ 调用 `github.save`，写入数据库，列表刷新
- 表格展示所有已保存记录（ID / 用户名 / 姓名 / 邮箱 / Bio）
- 每行有"删除"按钮 → 调用 `github.delete`

---

### 本地启动

```bash
# 启动前确认 apps/server/.env 有以下内容：
DATABASE_URL=postgresql://用户名:密码@IP:5432/postgres
CORS_ORIGIN=http://localhost:5174
NODE_ENV=development

# apps/web/.env 有：
VITE_SERVER_URL=http://localhost:3000

# 启动
pnpm dev
```

访问 `http://localhost:5174` 查看页面。

---

## 待完成：SAM 部署到 AWS

### 第一步：准备 Lambda 入口

文件：`apps/server/src/index.ts` 已支持双模式：
- `NODE_ENV !== "production"` → 本地用 `@hono/node-server` 启动
- 生产环境 → 导出 `handler` 供 Lambda 调用

```ts
// Lambda 导出（hono 内置适配器）
export const handler = async (event: any, context: any) => {
  const { handle } = await import("hono/aws-lambda");
  return handle(app)(event, context);
};
```

### 第二步：构建

```bash
pnpm --filter server build
# 产物在 apps/server/dist/index.mjs
```

### 第三步：创建 SAM 模板

在项目根目录创建 `template.yaml`：

```yaml
AWSTemplateFormatVersion: '2010-09-09'
Transform: AWS::Serverless-2016-10-31

Globals:
  Function:
    Timeout: 30
    Runtime: nodejs22.x
    Environment:
      Variables:
        NODE_ENV: production
        DATABASE_URL: !Ref DatabaseUrl
        CORS_ORIGIN: !Ref CorsOrigin

Parameters:
  DatabaseUrl:
    Type: String
  CorsOrigin:
    Type: String
    Default: "*"

Resources:
  ApiFunction:
    Type: AWS::Serverless::Function
    Properties:
      Handler: dist/index.handler
      CodeUri: apps/server/
      Events:
        Api:
          Type: HttpApi
          Properties:
            Path: /{proxy+}
            Method: ANY
        Root:
          Type: HttpApi
          Properties:
            Path: /
            Method: ANY

Outputs:
  ApiUrl:
    Value: !Sub "https://${ServerlessHttpApi}.execute-api.${AWS::Region}.amazonaws.com"
```

### 第四步：首次部署

```bash
sam deploy --guided
# 按提示填写：Stack 名称、Region、DatabaseUrl、CorsOrigin
# 完成后会生成 samconfig.toml，后续直接 sam deploy
```

---

## 待完成：VPC + RDS 配置

### 目标架构

```
公共子网 (10.0.1.0/24)
  └── NAT Gateway（Lambda 访问 GitHub API 出公网用）

私有子网1 (10.0.2.0/24)  ap-northeast-1a
  └── Lambda（Hono API）

私有子网2 (10.0.3.0/24)  ap-northeast-1c
  └── Lambda（备用 AZ）+ RDS PostgreSQL
```

### 操作步骤

1. **在 AWS Console 创建 VPC**（或用已有的），记录 VPC ID
2. **创建三个子网**，分配 CIDR
3. **创建 RDS PostgreSQL**，放在私有子网2，安全组只允许来自 Lambda 安全组的 5432 入站
4. **创建 NAT Gateway**，放在公共子网，私有子网路由表指向它
5. **更新 template.yaml**，给 Lambda 配置 VPC：

```yaml
Parameters:
  VpcId:
    Type: AWS::EC2::VPC::Id
  PrivateSubnet1:
    Type: AWS::EC2::Subnet::Id
  PrivateSubnet2:
    Type: AWS::EC2::Subnet::Id

Resources:
  LambdaSecurityGroup:
    Type: AWS::EC2::SecurityGroup
    Properties:
      GroupDescription: Lambda SG
      VpcId: !Ref VpcId

  ApiFunction:
    Type: AWS::Serverless::Function
    Properties:
      # ...原有配置...
      VpcConfig:
        SubnetIds:
          - !Ref PrivateSubnet1
          - !Ref PrivateSubnet2
        SecurityGroupIds:
          - !Ref LambdaSecurityGroup
```

6. `DATABASE_URL` 改成 RDS 连接地址，存入 AWS Secrets Manager 或 SSM Parameter Store

---

## 待完成：GitHub Actions 自动部署

### IAM 用户配置

在 AWS Console：
1. 创建 IAM 用户（如 `github-actions-deployer`）
2. 生成 Access Key
3. 附加以下权限策略：

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "cloudformation:*",
        "lambda:*",
        "apigateway:*",
        "s3:*",
        "iam:PassRole",
        "iam:GetRole",
        "iam:CreateRole",
        "iam:AttachRolePolicy",
        "ec2:DescribeVpcs",
        "ec2:DescribeSubnets",
        "ec2:DescribeSecurityGroups",
        "ec2:CreateSecurityGroup",
        "ec2:AuthorizeSecurityGroupIngress"
      ],
      "Resource": "*"
    }
  ]
}
```

### GitHub Secrets 配置

在仓库 Settings → Secrets and variables → Actions 添加：

| 名称 | 值 |
|------|----|
| `AWS_ACCESS_KEY_ID` | IAM 用户的 Access Key ID |
| `AWS_SECRET_ACCESS_KEY` | IAM 用户的 Secret Access Key |
| `DATABASE_URL` | RDS 连接地址 |
| `CORS_ORIGIN` | 前端域名，如 `https://your-domain.com` |

### 工作流文件

创建 `.github/workflows/deploy.yml`：

```yaml
name: Deploy

on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: pnpm/action-setup@v4
        with:
          version: 10

      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm

      - uses: aws-actions/setup-sam@v2

      - uses: aws-actions/configure-aws-credentials@v4
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: ap-northeast-1

      - name: Install dependencies
        run: pnpm install

      - name: Run migrations
        run: pnpm db:migrate
        env:
          DATABASE_URL: ${{ secrets.DATABASE_URL }}

      - name: Build server
        run: pnpm --filter server build

      - name: Deploy with SAM
        run: |
          sam deploy \
            --no-confirm-changeset \
            --no-fail-on-empty-changeset \
            --parameter-overrides \
              DatabaseUrl=${{ secrets.DATABASE_URL }} \
              CorsOrigin=${{ secrets.CORS_ORIGIN }}
```

---

## 完整执行顺序

```
① pnpm db:push                    本地同步表结构
② pnpm dev                        本地测试功能
③ pnpm --filter server build      构建产物
④ sam deploy --guided             首次部署到 AWS（不加 VPC）
⑤ AWS Console 创建 VPC / RDS      配置生产数据库
⑥ 更新 template.yaml 加 VPC      重新 sam deploy
⑦ 配置 GitHub Secrets             填入 IAM Key 和 DB 地址
⑧ git push main                   触发 GitHub Actions 自动部署
```

## GitHub Personal Access Token 获取方式

1. 打开 https://github.com/settings/tokens
2. 点击 **Generate new token (classic)**
3. 勾选 `read:user`、`user:email` 权限
4. 生成后复制，粘贴到页面表单里使用

> Token 只显示一次，请妥善保存。
