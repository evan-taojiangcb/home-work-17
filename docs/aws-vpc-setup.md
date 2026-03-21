# AWS VPC + 子网 + NAT Gateway 搭建教程

> 目标架构：1 个 VPC，1 个公有子网（放 NAT Gateway），2 个私有子网（放 Lambda），Internet Gateway 出公网。

---

## 零、对照截图验证你的配置

你的 AWS 控制台截图如下，可以逐项核对：

```
Resource map 里显示：

VPC                  Subnets(3)           Route tables(3)      Network Connections(2)
home-work-17-vpc     private-subnet-1     public-rt            home-work-17-igw
10.0.0.0/16          10.0.2.0/24 1a  ──► 1 subnet assoc.  ──► Internet Gateway ✅
                     public-subnet        private-rt
                     10.0.1.0/24 1a  ──► 2 subnet assoc.  ──► home-work-17-nat ✅
                     private-subnet-2     rtb-xxxxx               NAT Gateway
                     10.0.3.0/24 1c       (默认路由表，无关联)
```

**验证结果：✅ 配置正确。**

| 检查项 | 你的配置 | 是否正确 |
|--------|---------|---------|
| VPC CIDR | `10.0.0.0/16` | ✅ |
| 公有子网 | `public-subnet` 10.0.1.0/24，ap-northeast-1a | ✅ |
| 私有子网 1 | `private-subnet-1` 10.0.2.0/24，ap-northeast-1a | ✅ |
| 私有子网 2 | `private-subnet-2` 10.0.3.0/24，**ap-northeast-1c（不同 AZ）** | ✅ |
| `public-rt` | 关联 1 个子网（公有子网） | ✅ |
| `private-rt` | 关联 2 个子网（两个私有子网） | ✅ |
| IGW | `home-work-17-igw` 已连接 | ✅ |
| NAT Gateway | `home-work-17-nat`，Public NAT，1 个弹性 IP | ✅ |
| 多余的默认路由表 | `rtb-xxxxx`（无子网关联）| ✅ 正常，每个 VPC 自带一个默认路由表，忽略即可 |

> **唯一要注意的**：截图里 IGW 显示「Internet routes to 2 public subnets」，这是 AWS 控制台的文案描述，不影响配置正确性，你实际只有 1 个公有子网。

---

## 理解篇：每个组件是什么，为什么要创建它

> 建议先读这部分，再去操作控制台，每一步会更清晰。

---

### 最核心的问题：VPC 是什么，为什么需要它？

想象一下，你在一栋公共办公楼里租了几间房（AWS 服务器），但这栋楼是所有人共享的，任何人都可以走进大厅、敲你的门。

**VPC（Virtual Private Cloud）就是你在这栋公共楼里专门划出的一层楼，装上门禁，只有授权的人和系统才能进来。**

```
没有 VPC（默认情况）：
┌─────────── AWS 公共云 ───────────┐
│  你的 Lambda   你的数据库         │  ← 任何人都能访问
│  别人的服务器   别人的数据库       │
└────────────────────────────────┘

有了 VPC：
┌─────────── AWS 公共云 ───────────┐
│  ┌──── 你的 VPC（私有空间）────┐  │
│  │  Lambda    RDS 数据库      │  │  ← 只有你定义的规则才能进来
│  └────────────────────────────┘  │
│  别人的服务器   别人的数据库       │
└────────────────────────────────┘
```

---

### 什么是子网？为什么要分公有和私有？

子网（Subnet）是 VPC 内部再划分的区域，就像一层楼里分出不同的房间。

**为什么要分不同的房间？因为不同资源的对外需求不同：**

```
公有子网（对外的前台区域）：
- NAT Gateway 住在这里
- 需要能直接和外网通信
- 有路由指向 Internet Gateway（可以出公网）

私有子网（内部工作区域）：
- Lambda 函数住在这里
- 不需要外网直接访问（API Gateway 会代为转发请求）
- 没有路由指向 Internet Gateway（外网进不来）
- 但需要访问外网（调用 GitHub API）→ 所以通过 NAT 间接出网
```

**本项目的 3 个子网：**

| 子网名 | CIDR | 可用区 | 里面放什么 | 能否被外网直接访问 |
|--------|------|--------|-----------|----------------|
| `public-subnet` | 10.0.1.0/24 | 1a | NAT Gateway | 能（有 IGW 路由） |
| `private-subnet-1` | 10.0.2.0/24 | 1a | Lambda | **不能** |
| `private-subnet-2` | 10.0.3.0/24 | 1c | Lambda | **不能** |

---

### 为什么私有子网要建两个，而且必须在不同可用区（AZ）？

**可用区（Availability Zone）** = AWS 同一地区的不同物理数据中心。比如东京（ap-northeast-1）有三个 AZ：1a、1b、1c，分别是三栋不同的建筑物，有独立的电力和网络。

**AWS Lambda 的要求**：当你把 Lambda 配置在 VPC 里，AWS 要求至少指定 2 个不同 AZ 的子网。这是为了：

```
如果只有 1 个 AZ：
  ap-northeast-1a 机房断电 → Lambda 全部挂掉 → 服务中断

有 2 个不同 AZ：
  ap-northeast-1a 机房断电 → Lambda 自动切换到 ap-northeast-1c → 服务继续
```

**你的配置**：`private-subnet-1`（1a）+ `private-subnet-2`（1c），**两个不同 AZ，✅ 正确。**

---

### 路由表是什么？为什么要手动配置？

路由表就是子网的「导航地图」，告诉数据包遇到不同目的地该怎么走。

```
public-rt（公有子网的地图）：
  目的地              走哪条路
  10.0.0.0/16  →  local（VPC 内部直接通信）
  0.0.0.0/0    →  home-work-17-igw（其他所有地址，走 Internet Gateway）

private-rt（私有子网的地图）：
  目的地              走哪条路
  10.0.0.0/16  →  local（VPC 内部直接通信）
  0.0.0.0/0    →  home-work-17-nat（其他所有地址，走 NAT Gateway）
```

**为什么要手动配置而不是自动生成？**  
AWS 只自动生成一条 `local` 路由（VPC 内部通信），其他路由必须自己添加。这是故意的设计——你必须明确声明哪些子网能出网，防止误操作把私有资源暴露到公网。

---

### 用一个比喻理解整体架构

把 AWS VPC 想象成一栋**办公楼**：

```
🌐 互联网（外面的世界）
        │
🚪 大门（Internet Gateway）── 楼的唯一对外出入口
        │
🏢 办公楼本身（VPC）── 你私有的网络空间，外人进不来
  │
  ├── 📦 一楼前台（公有子网）── 对外的区域，来访者先到这里
  │       └── 📮 前台收发室（NAT Gateway）── 代替内部员工收发外部快递
  │
  ├── 🔒 二楼内部办公室（私有子网 1）── Lambda 在这里工作，外人直接进不来
  └── 🔒 三楼内部办公室（私有子网 2）── 另一间，两间是为了避免单点故障
```

---

### 每个组件的作用

#### VPC（Virtual Private Cloud）
**是什么**：你在 AWS 云里圈出的一块私有网络空间，相当于办公楼本身。  
**为什么要创建**：AWS 的所有资源（Lambda、RDS、EC2）默认都在"广场上"，所有人都能访问。创建 VPC 就是给它们建一栋私有楼，划清边界，控制谁能进来。  
**CIDR `10.0.0.0/16`**：这是楼里内部 IP 地址的范围，`/16` 代表有 65535 个内部 IP 可用。

---

#### 子网（Subnet）
**是什么**：VPC 大楼里的不同楼层/区域。每个子网占用 VPC IP 地址段的一部分。  
**为什么要分公有/私有**：
- **公有子网**：连着大门（IGW），里面的资源能直接和外网通信（NAT Gateway 就放这里）
- **私有子网**：没有直通大门，外网无法直接访问，更安全，Lambda 放这里

**为什么私有子网要建 2 个（不同可用区）**：AWS Lambda 要求至少跨 2 个可用区（AZ）部署才能保证高可用。可用区理解为同城的两栋物理数据中心，一栋断电另一栋还能用。

---

#### Internet Gateway（IGW）
**是什么**：VPC 和公网之间的大门，是双向通道。  
**为什么要创建**：没有 IGW，VPC 内的资源完全无法和外网通信，连 NAT Gateway 自身也无法出网。  
**为什么要手动 Attach 到 VPC**：IGW 创建后是独立的，必须"安装"到你的楼上才生效，一个 VPC 只能装一个 IGW。

---

#### 路由表（Route Table）
**是什么**：子网的"导航规则"，决定一个数据包该往哪里走。  
**为什么公有/私有子网各需要一张路由表**：

| 路由表 | 规则 | 含义 |
|--------|------|------|
| `public-rt` | `0.0.0.0/0 → IGW` | 任何去往外网的流量，走 Internet Gateway |
| `private-rt` | `0.0.0.0/0 → NAT` | 任何去往外网的流量，先走 NAT Gateway |

如果不关联路由表，子网就不知道外网流量该怎么走，相当于房间里没有路牌。

---

#### NAT Gateway
**是什么**：私有子网的"代理出口"。私有子网里的 Lambda 要访问外网（如 GitHub API），流量先发给 NAT，NAT 用自己的公网 IP 代为请求，再把结果返回给 Lambda。外网只看到 NAT 的 IP，看不到 Lambda。  
**为什么放在公有子网而不是私有子网**：NAT 自己需要能访问公网（才能帮 Lambda 代理请求），所以自身必须在有 IGW 路由的公有子网里。  
**弹性 IP（Elastic IP）**：NAT Gateway 需要一个固定不变的公网 IP，弹性 IP 就是专门为此分配的固定公网地址。

---

#### 安全组（Security Group）
**是什么**：每个资源（Lambda）自己的防火墙规则，控制"谁能连进来"和"我能连出去哪里"。  
**为什么 Lambda 安全组不设入站规则**：Lambda 不是服务器，不需要别人直接连它；它是被 API Gateway 触发执行的，API Gateway 和 Lambda 之间走 AWS 内部通道，不走 IP。  
**为什么出站要开放所有**：Lambda 需要主动出网——访问 GitHub API（`api.github.com`）、访问数据库——所以出站不能限制。

---

### 完整数据流

一次请求的完整路径（用户调用 `/trpc/github.save`）：

```
用户浏览器
    │  HTTPS 请求
    ▼
API Gateway（AWS 托管，公网可访问）
    │  触发 Lambda 执行
    ▼
Lambda（运行在私有子网 1 或 2）
    │  调用 GitHub API
    ▼
NAT Gateway（公有子网）── 代理出网
    │
    ▼
Internet Gateway
    │
    ▼
github.com/user
    │  返回用户信息
    ▼ （原路返回）
Lambda → Drizzle → PostgreSQL（数据库，同 VPC 私有子网）
    │  写入成功
    ▼
API Gateway → 用户浏览器
```

---

## 架构总览

```
                          Internet
                             │
                    ┌────────▼────────┐
                    │  Internet       │
                    │  Gateway (IGW)  │
                    └────────┬────────┘
                             │
              ┌──────────────▼──────────────────────┐
              │          VPC (10.0.0.0/16)            │
              │                                       │
              │  ┌──────────────────────────────────┐ │
              │  │  公有子网 10.0.1.0/24             │ │
              │  │  ┌──────────────────┐            │ │
              │  │  │  NAT Gateway     │            │ │
              │  │  └──────────────────┘            │ │
              │  └──────────────────────────────────┘ │
              │                                       │
              │  ┌─────────────┐  ┌─────────────────┐ │
              │  │  私有子网1   │  │   私有子网2      │ │
              │  │ 10.0.2.0/24 │  │  10.0.3.0/24    │ │
              │  │  Lambda     │  │  Lambda  + RDS  │ │
              │  └─────────────┘  └─────────────────┘ │
              └─────────────────────────────────────────┘
```

- **公有子网**：有 Internet Gateway 路由，NAT Gateway 部署在这里，弹性 IP 绑在 NAT 上
- **私有子网 1 & 2**：Lambda 运行在这里，出网流量走 NAT Gateway（能访问 GitHub API 等外网），但不对外暴露
- **RDS 数据库**：也放在私有子网里（和 Lambda 同 VPC），Lambda 通过内网 IP 直接连接，不经过 NAT
- **两个私有子网放不同可用区（AZ）**：这是 Lambda 和 RDS 高可用的共同要求

---

## 第一部分：创建 VPC

### 1.1 打开 VPC 控制台

1. 登录 https://console.aws.amazon.com
2. 右上角切换区域，选择你要部署的区域（如 `ap-northeast-1` 东京）
3. 搜索框输入 `VPC`，进入 **VPC 控制台**

---

### 1.2 创建 VPC

1. 左侧菜单点击 **Your VPCs**
2. 右上角点击 **Create VPC**
3. 填写：

   | 字段 | 值 |
   |------|-----|
   | **Resources to create** | VPC only（只创建 VPC，子网手动创建） |
   | **Name tag** | `home-work-17-vpc` |
   | **IPv4 CIDR block** | `10.0.0.0/16` |
   | **IPv6 CIDR block** | No IPv6 CIDR block |
   | **Tenancy** | Default |

4. 点击 **Create VPC**

> `/16` 表示这个 VPC 内可以划分 65535 个 IP 地址（10.0.0.1 ~ 10.0.255.254），子网从这个范围内再细分。

---

### 1.3 开启 DNS 主机名（必须）

VPC 创建好后，需要开启 DNS hostname，否则 Lambda 内部无法解析域名：

1. 选中刚创建的 VPC `home-work-17-vpc`
2. 点击 **Actions → Edit VPC settings**
3. 勾选 **Enable DNS hostnames**
4. 点击 **Save**

---

## 第二部分：创建子网

### 2.1 创建公有子网（Public Subnet）

1. 左侧菜单点击 **Subnets**
2. 右上角点击 **Create subnet**
3. **VPC ID** 选择 `home-work-17-vpc`
4. 填写子网信息：

   | 字段 | 值 |
   |------|-----|
   | **Subnet name** | `public-subnet` |
   | **Availability Zone** | 选第一个可用区，如 `ap-northeast-1a` |
   | **IPv4 subnet CIDR block** | `10.0.1.0/24` |

5. 点击 **Create subnet**

> `/24` 表示这个子网内有 256 个 IP（10.0.1.0 ~ 10.0.1.255，实际可用 251 个）

---

### 2.2 创建私有子网 1（Private Subnet 1）

继续创建第二个子网（**同一个 VPC**，不同 AZ）：

1. 点击 **Create subnet**，VPC 还是选 `home-work-17-vpc`
2. 填写：

   | 字段 | 值 |
   |------|-----|
   | **Subnet name** | `private-subnet-1` |
   | **Availability Zone** | `ap-northeast-1a`（和公有子网同 AZ） |
   | **IPv4 subnet CIDR block** | `10.0.2.0/24` |

3. 点击 **Create subnet**

---

### 2.3 创建私有子网 2（Private Subnet 2）

1. 点击 **Create subnet**，VPC 还是 `home-work-17-vpc`
2. 填写：

   | 字段 | 值 |
   |------|-----|
   | **Subnet name** | `private-subnet-2` |
   | **Availability Zone** | `ap-northeast-1c`（**换一个 AZ**，Lambda 高可用要求） |
   | **IPv4 subnet CIDR block** | `10.0.3.0/24` |

3. 点击 **Create subnet**

---

### 2.4 开启公有子网的「自动分配公网 IP」

公有子网里的资源（如 NAT Gateway）需要有公网 IP：

1. 选中 `public-subnet`
2. 点击 **Actions → Edit subnet settings**
3. 勾选 **Enable auto-assign public IPv4 address**
4. 点击 **Save**

---

## 第三部分：创建 Internet Gateway（IGW）

Internet Gateway 是 VPC 连接公网的门户，没有它，VPC 完全隔离。

### 3.1 创建 IGW

1. 左侧菜单点击 **Internet gateways**
2. 点击 **Create internet gateway**
3. 填写：

   | 字段 | 值 |
   |------|-----|
   | **Name tag** | `home-work-17-igw` |

4. 点击 **Create internet gateway**

---

### 3.2 将 IGW 附加到 VPC

IGW 创建后默认是 Detached 状态，必须手动附加：

1. 选中刚创建的 IGW `home-work-17-igw`
2. 点击 **Actions → Attach to VPC**
3. 选择 `home-work-17-vpc`
4. 点击 **Attach internet gateway**

> 状态变为 `attached` 即成功。

---

## 第四部分：创建路由表

路由表决定子网的流量走向。公有子网的流量走 IGW，私有子网的流量走 NAT Gateway。

### 4.1 创建公有子网路由表

1. 左侧菜单点击 **Route tables**
2. 点击 **Create route table**
3. 填写：

   | 字段 | 值 |
   |------|-----|
   | **Name** | `public-rt` |
   | **VPC** | `home-work-17-vpc` |

4. 点击 **Create route table**

---

### 4.2 给公有路由表添加 IGW 路由

1. 选中 `public-rt`
2. 点击下方选项卡 **Routes → Edit routes**
3. 点击 **Add route**，填写：

   | 字段 | 值 |
   |------|-----|
   | **Destination** | `0.0.0.0/0`（所有目的地） |
   | **Target** | Internet Gateway → 选 `home-work-17-igw` |

4. 点击 **Save changes**

---

### 4.3 将公有路由表关联到公有子网

1. 还是在 `public-rt` 页面
2. 点击 **Subnet associations → Edit subnet associations**
3. 勾选 `public-subnet`
4. 点击 **Save associations**

---

## 第五部分：创建 NAT Gateway

NAT Gateway 让私有子网（Lambda）能访问外网（如 GitHub API），同时不暴露自己的 IP。

### 5.1 申请弹性 IP（Elastic IP）

NAT Gateway 需要一个固定的公网 IP：

1. 左侧菜单点击 **Elastic IPs**
2. 点击 **Allocate Elastic IP address**
3. 保持默认，点击 **Allocate**
4. 记下这个 IP，用于下一步

---

### 5.2 创建 NAT Gateway

1. 左侧菜单点击 **NAT gateways**
2. 点击 **Create NAT gateway**
3. 填写：

   | 字段 | 值 |
   |------|-----|
   | **Name** | `home-work-17-nat` |
   | **Subnet** | `public-subnet`（**必须放在公有子网！**） |
   | **Connectivity type** | Public |
   | **Elastic IP allocation ID** | 选择刚才申请的弹性 IP |

4. 点击 **Create NAT gateway**

> ⚠️ NAT Gateway 创建需要约 **1~2 分钟**，等 Status 变为 `Available` 再继续。

> 💰 **注意费用**：NAT Gateway 按小时计费（约 $0.045/小时），不用时记得删除。

---

### 5.3 创建私有子网路由表

私有子网的出网流量需要走 NAT：

1. 左侧菜单点击 **Route tables**
2. 点击 **Create route table**
3. 填写：

   | 字段 | 值 |
   |------|-----|
   | **Name** | `private-rt` |
   | **VPC** | `home-work-17-vpc` |

4. 点击 **Create route table**

---

### 5.4 给私有路由表添加 NAT 路由

1. 选中 `private-rt`
2. 点击 **Routes → Edit routes → Add route**
3. 填写：

   | 字段 | 值 |
   |------|-----|
   | **Destination** | `0.0.0.0/0` |
   | **Target** | NAT Gateway → 选 `home-work-17-nat` |

4. 点击 **Save changes**

---

### 5.5 将私有路由表关联到两个私有子网

1. 在 `private-rt` 页面
2. 点击 **Subnet associations → Edit subnet associations**
3. 勾选 `private-subnet-1` 和 `private-subnet-2`（两个都选）
4. 点击 **Save associations**

---

## 第六部分：创建安全组

安全组是 Lambda 函数的防火墙，控制进出流量。

### 6.1 创建 Lambda 安全组

1. 左侧菜单点击 **Security groups**
2. 点击 **Create security group**
3. 填写：

   | 字段 | 值 |
   |------|-----|
   | **Security group name** | `lambda-sg` |
   | **Description** | `Lambda function security group` |
   | **VPC** | `home-work-17-vpc` |

4. **Inbound rules**（入站规则）：不添加任何规则（Lambda 由 API Gateway 触发，不需要开入站端口）

5. **Outbound rules**（出站规则）：保持默认（允许所有出站，Lambda 需要出网访问 GitHub API 和数据库）

6. 点击 **Create security group**

---

## 第七部分：验证网络配置

至此，VPC 网络配置完成。做最后确认：

### 验证清单

| 项目 | 预期状态 |
|------|--------|
| VPC `home-work-17-vpc` | Available，DNS Hostnames 已开启 |
| `public-subnet` | 关联 `public-rt`，已开启自动公网 IP |
| `private-subnet-1` | 关联 `private-rt` |
| `private-subnet-2` | 关联 `private-rt`，不同 AZ |
| IGW `home-work-17-igw` | Attached 到 VPC |
| `public-rt` | 路由 0.0.0.0/0 → IGW，关联公有子网 |
| NAT `home-work-17-nat` | Available，位于公有子网 |
| `private-rt` | 路由 0.0.0.0/0 → NAT，关联两个私有子网 |
| 安全组 `lambda-sg` | 允许所有出站，无入站规则 |

---

## 第八部分：记录 ID 供 SAM 使用

手动创建 VPC 后，如果 SAM template.yaml 选择使用**已有 VPC**（而不是 SAM 自动创建），需要记下这些 ID：

1. 进入 **VPC 控制台 → Your VPCs** → 记下 `home-work-17-vpc` 的 **VPC ID**（格式：`vpc-xxxxxxxxxxxxxxxxx`）

2. 进入 **Subnets** → 分别记下：
   - `private-subnet-1` 的 **Subnet ID**（`subnet-xxxxxxxxxxxxxxxxx`）
   - `private-subnet-2` 的 **Subnet ID**

3. 进入 **Security Groups** → 记下 `lambda-sg` 的 **Security Group ID**（`sg-xxxxxxxxxxxxxxxxx`）

然后在 `template.yaml` 的 Lambda VpcConfig 里填入：

```yaml
VpcConfig:
  SubnetIds:
    - subnet-xxxxxxxxxxxxxxxxx   # private-subnet-1 的 ID
    - subnet-xxxxxxxxxxxxxxxxx   # private-subnet-2 的 ID
  SecurityGroupIds:
    - sg-xxxxxxxxxxxxxxxxx       # lambda-sg 的 ID
```

---

## 第七部分（+）：创建 RDS 数据库（PostgreSQL）

> 这一步是「把数据库也配置在同一个 VPC 里」的关键。RDS 放在私有子网，Lambda 通过 VPC 内网直连数据库，不走公网，安全且低延迟。

---

### 为什么要用 RDS 而不是外部数据库

| 方式 | 当前开发环境 | 生产（作业要求） |
|------|------------|----------------|
| 数据库位置 | 本地 `192.168.0.105` | AWS RDS（私有子网内） |
| 网络路径 | Lambda → NAT → 公网 → 本地 | Lambda → VPC 内网 → RDS（不走公网） |
| 安全性 | 数据库暴露在公网 | 数据库完全不对外 |
| 延迟 | 高（国际链路） | 极低（同 AZ 约 1ms） |

---

### 7.1 创建 RDS 安全组

RDS 需要一个独立安全组，只允许来自 Lambda 安全组的连接：

1. 进入 **VPC 控制台 → Security groups → Create security group**
2. 填写：

   | 字段 | 值 |
   |------|-----|
   | **Security group name** | `rds-sg` |
   | **Description** | `RDS PostgreSQL security group` |
   | **VPC** | `home-work-17-vpc` |

3. **Inbound rules** 点击 **Add rule**：

   | 字段 | 值 |
   |------|-----|
   | **Type** | `PostgreSQL` |
   | **Protocol** | TCP（自动填入） |
   | **Port range** | `5432`（自动填入） |
   | **Source** | Custom → 选择 `lambda-sg`（Lambda 的安全组 ID） |

   > 这条规则的含义：只有来自 `lambda-sg` 的流量才能连接 RDS 5432 端口，其他所有来源都拒绝。

4. **Outbound rules**：保持默认（全允许出站）

5. 点击 **Create security group**

---

### 7.2 创建 DB 子网组（Subnet Group）

RDS 要求一个「子网组」，用来指定数据库可以部署在哪些子网。这是 RDS 特有的要求：

1. 搜索框输入 `RDS`，进入 **RDS 控制台**
2. 左侧菜单点击 **Subnet groups**
3. 点击 **Create DB subnet group**
4. 填写：

   | 字段 | 值 |
   |------|-----|
   | **Name** | `home-work-17-db-subnet-group` |
   | **Description** | `DB subnet group for home-work-17` |
   | **VPC** | `home-work-17-vpc` |

5. **Add subnets** 部分：
   - Availability Zones 选 `ap-northeast-1a` 和 `ap-northeast-1c`
   - Subnets 选 `private-subnet-1` 和 `private-subnet-2`

   > ⚠️ RDS 也要求跨 2 个 AZ 的子网组，即使只启动单实例也是必须的。

6. 点击 **Create**

---

### 7.3 创建 RDS PostgreSQL 实例

1. RDS 控制台左侧点击 **Databases → Create database**

2. **Choose a database creation method**：Standard create

3. **Engine options**：
   - Engine type：**PostgreSQL**
   - Engine Version：选最新的（如 `PostgreSQL 16.x`）

4. **Templates**：选 **Free tier**（免费套餐，学习用）

   > ⚠️ Free tier 每月提供 750 小时 db.t3.micro 免费额度，够用。

5. **Settings**：

   | 字段 | 值 |
   |------|-----|
   | **DB instance identifier** | `home-work-17-db` |
   | **Master username** | `postgres` |
   | **Master password** | 自定义一个强密码，如 `MySecurePass123!` |
   | **Confirm password** | 重复输入 |

6. **Instance configuration**：
   - DB instance class：`db.t3.micro`（Free tier 只能选这个）

7. **Storage**：
   - Storage type：`gp2`
   - Allocated storage：`20` GB（最小值，Free tier 范围内）
   - 取消勾选 **Enable storage autoscaling**（避免意外费用）

8. **Connectivity**：

   | 字段 | 值 |
   |------|-----|
   | **Compute resource** | Don't connect to an EC2 compute resource |
   | **VPC** | `home-work-17-vpc` |
   | **DB subnet group** | `home-work-17-db-subnet-group` |
   | **Public access** | **No**（⚠️ 必须选 No，不对外暴露） |
   | **VPC security group** | Choose existing → 选 `rds-sg` |
   | **Availability Zone** | No preference |

9. **Database authentication**：Password authentication（默认）

10. **Additional configuration**：
    - Initial database name：`postgres`（填上，否则不会自动建库）
    - 其余保持默认

11. 点击 **Create database**

> ⏳ RDS 创建需要约 **3~5 分钟**。

---

### 7.4 获取 RDS 连接地址

RDS 创建完成后：

1. 点击数据库实例 `home-work-17-db`
2. 在 **Connectivity & security** 标签页找到 **Endpoint**，格式如：
   ```
   home-work-17-db.xxxxxxxxxxxx.ap-northeast-1.rds.amazonaws.com
   ```
3. 记下这个地址，拼出连接字符串：
   ```
   postgres://postgres:MySecurePass123!@home-work-17-db.xxxxxxxxxxxx.ap-northeast-1.rds.amazonaws.com:5432/postgres
   ```

---

### 7.5 把连接字符串填入 SAM 部署参数

**方式一：直接写入 `samconfig.toml`**

```toml
[default.deploy.parameters]
parameter_overrides = "DatabaseUrl=postgres://postgres:MySecurePass123!@home-work-17-db.xxxx.ap-northeast-1.rds.amazonaws.com:5432/postgres CorsOrigin=https://your-domain.com"
```

**方式二：部署时手动传入（更安全，密码不写文件）**

```bash
sam deploy \
  --parameter-overrides \
    "DatabaseUrl=postgres://postgres:MySecurePass123!@home-work-17-db.xxxx.ap-northeast-1.rds.amazonaws.com:5432/postgres" \
    "CorsOrigin=https://your-domain.com"
```

**方式三：GitHub Actions Secrets（生产推荐）**

将连接字符串存入 GitHub Secret `DATABASE_URL`，workflow 里用 `${{ secrets.DATABASE_URL }}` 注入。

---

### 7.6 同步数据库 Schema 到 RDS

RDS 是全新的空数据库，需要把表结构推上去：

> ⚠️ RDS 在私有子网里，本地机器无法直接连接。需要临时允许公网访问，或者用以下方式：

**临时方案（开发阶段）**：在 `samconfig.toml` 里把 `DATABASE_URL` 换成 RDS 地址，然后在 Lambda 第一次执行时触发 `db:push`，或者直接在 Lambda 代码里执行迁移。

**推荐方案**：先手动把 RDS 的 Public access 临时开启，本地执行一次 `db:push`，之后再关掉：

```bash
# 修改 apps/server/.env 里的 DATABASE_URL 为 RDS 地址
DATABASE_URL=postgres://postgres:MySecurePass123!@home-work-17-db.xxxx.ap-northeast-1.rds.amazonaws.com:5432/postgres

# 推送 schema
pnpm --filter db db:push
```

---

### 完整数据流（含 RDS）

```
用户浏览器
    │
    ▼
API Gateway（公网）
    │ 触发
    ▼
Lambda（私有子网 1 or 2）
    │                    │
    │ 访问 GitHub API    │ 查询/写入数据库
    ▼                    ▼
NAT Gateway          RDS PostgreSQL
    │               （同 VPC 私有子网，内网直连）
    ▼
github.com
```

> Lambda → RDS 这条路走的是 **VPC 内网**，延迟极低，不需要经过 NAT。

---

## 附：快速删除（避免产生费用）

实验结束后，按以下顺序删除（有依赖关系，顺序不能错）：

```
1. 删除 RDS 实例（有存储费用）
   → RDS → Databases → 选中 → Actions → Delete
   → 取消勾选「Create final snapshot」→ 确认删除

2. 等 RDS 状态变为 Deleted（约 2~3 分钟）

3. 删除 NAT Gateway（按小时计费）
   → VPC → NAT Gateways → 选中 → Actions → Delete NAT gateway

4. 等 NAT Gateway 状态变为 Deleted（约 1 分钟）

5. 释放 Elastic IP
   → Elastic IPs → 选中 → Actions → Release Elastic IP address

6. 删除 VPC（会自动删除关联的子网、路由表、安全组、IGW）
   → Your VPCs → 选中 → Actions → Delete VPC
   → 勾选确认，点击 Delete
```

> 如果删除 VPC 报错，通常是因为 RDS 或 NAT Gateway 还没有完全删除，等几分钟再试。

---

## 常见问题

**Q：创建几个子网，CIDR 怎么选？**  
A：本项目用 3 个子网：公有 `10.0.1.0/24`，私有1 `10.0.2.0/24`，私有2 `10.0.3.0/24`。每个 `/24` 提供 256 个 IP，足够用。

**Q：为什么私有子网要放 2 个不同 AZ？**  
A：AWS Lambda 配置 VPC 时要求至少 2 个不同可用区的子网，否则部署时会报错。

**Q：NAT Gateway 和 Internet Gateway 有什么区别？**  
A：IGW 是双向的（公有子网资源可以直接与外网通信）；NAT Gateway 是单向的（私有子网资源可以访问外网，但外网不能主动连进来），更安全。

**Q：Lambda 放在私有子网里能访问数据库吗？**  
A：能。RDS 也在 VPC 私有子网里，Lambda 通过内网 IP 直连，不走 NAT，延迟约 1~2ms。

**Q：RDS 和 Lambda 必须在同一个子网吗？**  
A：不需要。只要在同一个 VPC 里，不同私有子网之间可以直接通信（VPC 内部路由自动处理）。

**Q：本地怎么连接 RDS（调试用）？**  
A：RDS 设置 Public access = No 时本地无法直连。调试时可以临时改为 Yes，或者用 SSH 隧道通过跳板机连接。

**Q：费用大概多少？**  
A：NAT Gateway 约 $0.045/小时，RDS db.t3.micro Free tier 免费（每月 750 小时）。不用时及时删除。

---

## 排障记录：Lambda 无法访问公网（api.github.com 超时）

### 现象

`github.save` 接口调用后 Lambda 日志报：

```
Connect Timeout Error (attempted address: api.github.com:443, timeout: 10000ms)
```

### 根因分析

检查路由表后发现两张路由表的默认路由**配反了**：

| 路由表 | 错误配置 | 正确配置 |
|--------|---------|---------|
| `public-rt`（公有子网） | `0.0.0.0/0 → NAT Gateway` ❌ | `0.0.0.0/0 → IGW` ✅ |
| `private-rt`（私有子网） | `0.0.0.0/0 → IGW` ❌ | `0.0.0.0/0 → NAT Gateway` ✅ |

**为什么错了就不通？**

NAT Gateway 本身是放在公有子网里的，它出公网依赖 `public-rt` 里的 IGW 路由。如果 `public-rt` 也指向 NAT Gateway，就会形成死循环：

```
Lambda → NAT Gateway → NAT Gateway → NAT Gateway → ...（死循环，永远出不去）
```

正确的链路应该是：

```
Lambda（私有子网）
  → private-rt: 0.0.0.0/0 → NAT Gateway
  → public-rt:  0.0.0.0/0 → IGW
  → api.github.com ✅
```

### 修复命令

```bash
# 1. 修复 private-rt：默认路由改为 NAT Gateway
aws ec2 replace-route \
  --region ap-northeast-1 \
  --route-table-id rtb-081d18472e1cf0d25 \
  --destination-cidr-block 0.0.0.0/0 \
  --nat-gateway-id nat-004b5921330a748ec

# 2. 修复 public-rt：默认路由改为 IGW
aws ec2 replace-route \
  --region ap-northeast-1 \
  --route-table-id rtb-06ae562cb1b75879a \
  --destination-cidr-block 0.0.0.0/0 \
  --gateway-id igw-0f8b743f16623b6fd
```

### 验证

```bash
# 查看 private-rt，应看到 NatGatewayId 有值
aws ec2 describe-route-tables --region ap-northeast-1 --no-cli-pager \
  --route-table-ids rtb-081d18472e1cf0d25 \
  --query 'RouteTables[0].Routes' --output table

# 查看 public-rt，应看到 GatewayId = igw-xxx
aws ec2 describe-route-tables --region ap-northeast-1 --no-cli-pager \
  --route-table-ids rtb-06ae562cb1b75879a \
  --query 'RouteTables[0].Routes' --output table
```
