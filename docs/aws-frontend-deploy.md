# 前端 Web 部署教程（S3 + GitHub Actions）

> **注意**：当前账号（AWS Educate）暂不支持创建 CloudFront，先直接用 S3 静态网站托管（HTTP）跑通流程，待账号验证后再补充 CloudFront。

## 整体架构

```
用户浏览器
  ↓ HTTP
S3 静态网站托管（存放 React 打包产物：HTML / JS / CSS）
  ↓ 调用 API
Lambda（已部署，https://2f71hizh6d.execute-api.ap-northeast-1.amazonaws.com）
  ↓
RDS PostgreSQL（私有子网）
```

---

## 第一步：创建 S3 Bucket（存放前端文件）

1. 打开 AWS 控制台 → 搜索 **S3** → 点击「Create bucket」
2. 填写：
   - **Bucket name**：`home-work-17-web`
   - **AWS Region**：`ap-northeast-1`（东京，和后端一致）
3. **Block Public Access 设置**（重要）：
   - 取消勾选「Block all public access」
   - 勾选弹出的确认框（「I acknowledge...」）
4. 其余保持默认 → 点击「Create bucket」

### 1.1 开启静态网站托管

1. 进入刚创建的 bucket → 点击「Properties」标签
2. 滚动到最底部 → 找到「Static website hosting」→ 点击「Edit」
3. 选择「Enable」
4. **Index document**：填 `index.html`
5. **Error document**：填 `index.html`（SPA 路由需要，所有 404 都回退到 index.html）
6. 点击「Save changes」
7. 页面底部会出现一个「Bucket website endpoint」，先复制保存起来（格式如 `http://home-work-17-web.s3-website-ap-northeast-1.amazonaws.com`）

### 1.2 设置 Bucket Policy（允许公开读取）

1. 点击「Permissions」标签 → 找到「Bucket policy」→ 点击「Edit」
2. 粘贴以下内容（把 `home-work-17-web` 替换为你的 bucket 名）：

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublicReadGetObject",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::home-work-17-web/*"
    }
  ]
}
```

3. 点击「Save changes」

---

> ~~**第二步：创建 CloudFront Distribution**~~（跳过，账号待验证后补充）

---

## 第三步：配置前端环境变量（指向 Lambda API）

在项目中创建 `apps/web/.env.production` 文件：

```bash
# apps/web/.env.production
VITE_SERVER_URL=https://2f71hizh6d.execute-api.ap-northeast-1.amazonaws.com
```

> 这个文件会在 `pnpm build` 时被读取，把 API 地址打进前端 JS bundle。

同时更新后端 CORS 白名单，允许 S3 网站端点跨域：

```bash
sam deploy \
  --parameter-overrides \
  'DatabaseUrl=postgres://postgres:MySecurePass123!@home-work-17-db.cjegcos44h98.ap-northeast-1.rds.amazonaws.com:5432/postgres?sslmode=no-verify' \
  'CorsOrigin=http://home-work-17-web.s3-website-ap-northeast-1.amazonaws.com'
```

---

## 第四步：本地验证打包（先手动测一次）

```bash
# 在项目根目录执行
pnpm --filter web build
```

打包成功后会生成 `apps/web/build/client/` 目录（里面是 HTML/JS/CSS 静态文件）。

手动上传到 S3 验证：

```bash
aws s3 sync apps/web/build/client/ s3://home-work-17-web/ --delete
```

然后打开 S3 网站端点 `http://home-work-17-web.s3-website-ap-northeast-1.amazonaws.com` 看是否能正常访问。

---

## 第五步：创建 IAM 用户（给 GitHub Actions 用）

> GitHub Actions 需要 AWS 凭证才能执行 `sam deploy` 和 `aws s3 sync`。

1. 打开 AWS 控制台 → 搜索 **IAM** → 左侧点击「Users」→ 点击「Create user」
2. **User name**：填 `github-actions-deployer`
3. 点击「Next」→ 选「Attach policies directly」
4. 搜索并勾选以下策略：
   - `AmazonS3FullAccess`（用于上传前端文件）
   - `AWSCloudFormationFullAccess`（SAM 用 CloudFormation 部署后端）
   - `AWSLambda_FullAccess`（创建/更新 Lambda 函数）
   - `IAMFullAccess`（SAM 创建 Lambda 执行角色时需要）
   - `AmazonAPIGatewayAdministrator`（创建/更新 API Gateway）
5. 点击「Next」→「Create user」

### 5.1 生成 Access Key

1. 点击刚创建的用户 `github-actions-deployer`
2. 点击「Security credentials」标签
3. 滚动到「Access keys」→ 点击「Create access key」
4. 选「Application running outside AWS」→ 点击「Next」→「Create access key」
5. **立即复制保存**「Access key ID」和「Secret access key」（页面关闭后无法再查看）

---

## 第六步：配置 GitHub Secrets

1. 打开你的 GitHub 仓库 → 点击「Settings」→ 左侧「Secrets and variables」→「Actions」
2. 点击「New repository secret」，依次添加以下 4 个：

| Secret 名称 | 值 |
|---|---|
| `AWS_ACCESS_KEY_ID` | IAM 用户的 Access key ID |
| `AWS_SECRET_ACCESS_KEY` | IAM 用户的 Secret access key |
| `DATABASE_URL` | `postgres://postgres:MySecurePass123!@home-work-17-db.cjegcos44h98.ap-northeast-1.rds.amazonaws.com:5432/postgres?sslmode=no-verify` |
| `CORS_ORIGIN` | `http://home-work-17-web.s3-website-ap-northeast-1.amazonaws.com` |

---

## 第七步：创建 GitHub Actions Workflow

文件路径：`.github/workflows/deploy.yml`（代码中已创建，push 到 main 分支自动触发）

workflow 会自动完成：
1. 安装依赖
2. 打包后端 → SAM 部署到 Lambda
3. 打包前端 → 上传到 S3

---

## 验证清单

完成以上步骤后，逐项检查：

- [ ] S3 Bucket 已创建，静态托管已开启
- [ ] Bucket Policy 已设置，允许公开读取
- [ ] `apps/web/.env.production` 已创建，填入 Lambda URL
- [ ] 后端 CORS 已更新为 S3 网站端点地址
- [ ] 本地 `pnpm --filter web build` 打包成功
- [ ] 手动 `aws s3 sync` 上传后，S3 网站端点能正常打开
- [ ] IAM 用户已创建，Access Key 已保存
- [ ] GitHub Secrets 4 个全部配置（`AWS_ACCESS_KEY_ID`、`AWS_SECRET_ACCESS_KEY`、`DATABASE_URL`、`CORS_ORIGIN`）
- [ ] push 代码后 GitHub Actions 执行成功

---

## 常见问题

**Q：前端访问 API 报 CORS 错误？**  
A：后端 `CorsOrigin` 环境变量没有更新为 S3 网站端点地址，重新执行第三步的 `sam deploy`。

**Q：页面刷新 404？**  
A：S3 静态托管的 Error document 没有设为 `index.html`，检查第一步的 1.1 节。

**Q：更新文件后浏览器还是旧版本？**  
A：强制刷新浏览器（Ctrl+Shift+R / Cmd+Shift+R），S3 静态托管没有 CDN 缓存，直接生效。
