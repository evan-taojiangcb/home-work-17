# 用 AWS Application Composer 可视化创建 SAM template.yaml

AWS Application Composer 是一个拖拽式可视化工具，可以在网页上设计架构，自动生成 SAM `template.yaml`。

---

## 第一步：打开 Application Composer

1. 打开浏览器，访问：  
   👉 https://console.aws.amazon.com/composer

2. 确保右上角区域选择正确（如 `ap-northeast-1` 东京）

3. 点击 **「Create new project」** 新建项目

---

## 第二步：认识界面布局

```
┌──────────────┬───────────────────────────────┬──────────────────┐
│  左侧资源面板  │          画布区域（拖拽）        │  右侧属性面板      │
│  Resource    │                               │  Properties      │
│  palette     │   [资源卡片]──连线──[资源卡片]   │  （点击卡片显示）   │
└──────────────┴───────────────────────────────┴──────────────────┘
```

- **左侧**：所有可用的 AWS 资源（Lambda、API Gateway、S3 等）
- **中间画布**：拖入资源后，用连线表示资源之间的关系
- **右侧**：点击某个资源后，在这里配置它的属性（名称、内存、环境变量等）
- **顶部工具栏**：Template 按钮可随时预览自动生成的 YAML

---

## 第三步：添加 Lambda 函数

1. 在左侧面板搜索 `Lambda` 或展开 **Compute** 分类

2. 将 **AWS Lambda Function** 拖入画布中央

3. 点击 Lambda 卡片，在右侧属性面板填写：

   | 属性 | 填写值 |
   |------|--------|
   | **Logical ID** | `ApiFunction` |
   | **Runtime** | `nodejs20.x` |
   | **Handler** | `index.handler` |
   | **Code URI** | `apps/server/dist/` |
   | **Timeout** | `30` |
   | **Memory Size** | `256` |

4. 展开 **Environment Variables**，点击 `Add environment variable`，添加：

   | 键 | 值 |
   |----|-----|
   | `NODE_ENV` | `production` |
   | `DATABASE_URL` | `!Ref DatabaseUrl`（先填占位符，后面改 YAML） |
   | `CORS_ORIGIN` | `!Ref CorsOrigin` |

---

## 第四步：添加 API Gateway

1. 在左侧面板搜索 `HTTP API` 或展开 **API Gateway** 分类

2. 将 **AWS::Serverless::HttpApi** 拖入画布

3. 点击 ApiGateway 卡片，填写：

   | 属性 | 填写值 |
   |------|--------|
   | **Logical ID** | `HttpApi` |

4. 在 **CORS** 配置中（展开 CorsConfiguration）：

   | 属性 | 值 |
   |------|-----|
   | **AllowOrigins** | `!Ref CorsOrigin` |
   | **AllowMethods** | `GET, POST, OPTIONS` |
   | **AllowHeaders** | `Content-Type` |

---

## 第五步：连接 Lambda 和 API Gateway

**方法一：在画布上连线**

1. 鼠标移到 Lambda 卡片边缘，出现连接点（小圆圈）
2. 拖动连接到 API Gateway 卡片
3. 弹出配置框，填写：
   - **Path**：`/{proxy+}`
   - **Method**：`ANY`
4. 再重复一次，添加根路径：
   - **Path**：`/`
   - **Method**：`ANY`

**方法二：直接在 Lambda 右侧面板的 Events 里添加**

1. 点击 Lambda 卡片 → 右侧面板 → 展开 **Events**
2. 点 `Add event source`
3. 类型选 `HttpApi`，Path 填 `/{proxy+}`，Method 填 `ANY`，ApiId 填 `!Ref HttpApi`

---

## 第六步：预览并导出 template.yaml

1. 点击顶部工具栏的 **「Template」** 标签

2. 可以看到自动生成的 YAML 内容

3. 此时 YAML 已经包含 Lambda + API Gateway 的基础配置

4. 点击 **「Download」** 按钮，或直接复制 YAML 内容

---

## 第七步：手动补充 VPC、Parameters 等高级配置

> Application Composer 的网页 UI 不支持直接配置 VPC 子网、NAT Gateway 等网络资源，需要手动补充。

将下载的 template.yaml 放到项目根目录，然后在文件开头添加 `Parameters`，末尾添加 VPC 相关资源。

完整的 template.yaml 见 [homework-workflow.md](./homework-workflow.md#步骤四创建-sam-templateyaml) 中的任务三步骤四。

---

## 第八步：同步回 Application Composer（可选）

Application Composer 支持双向同步——你也可以把本地写好的 YAML 上传回去查看可视化结果：

1. 点击顶部工具栏 **「Upload template」**
2. 选择本地的 `template.yaml`
3. 画布会自动渲染出架构图（仅展示 SAM 支持的资源，VPC 子网等低层资源只显示在 YAML 里）

---

## 快捷路径（推荐）

如果不想手动拖拽，直接用已写好的 template.yaml：

```bash
# 项目根目录，复制文档里的 YAML 内容创建文件
# 然后上传到 Application Composer 查看可视化架构

# 或直接部署，跳过可视化
pnpm --filter server build
sam build
sam deploy --guided
```

---

## VS Code 版本（Application Composer 插件）

如果不想开浏览器，也可以在 VS Code 里直接用：

1. 打开 VS Code 扩展市场，搜索 `AWS Application Composer`
2. 安装插件
3. 右键点击 `template.yaml` → **「Open with Application Composer」**
4. 即可在编辑器内直接可视化编辑，保存时自动同步 YAML

---

## 总结对比

| 方式 | 优点 | 缺点 |
|------|------|------|
| 网页 Application Composer | 直觉拖拽，适合入门 | VPC 等资源需手动补充 YAML |
| 直接写 template.yaml | 完整控制，VPC/子网全配置 | 需要了解 CloudFormation 语法 |
| VS Code 插件 | 不离开编辑器，实时同步 | 与网页版功能相同，VPC 同样受限 |

**推荐做法**：用网页 Application Composer 生成 Lambda + API Gateway 的基础骨架，然后在本地 YAML 文件里手动补充 VPC、Parameters、Outputs 等内容。
