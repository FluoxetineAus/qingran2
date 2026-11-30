# 轻燃 · 私人减脂教练

一个移动端优先、单文件运行的减脂记录 App。核心是「科学热量预算 + 手动饮食记录 + 训练组记录 + 体重趋势 + DeepSeek 教练」。

打开 [index.html](index.html) 即可使用，全部 CSS / JavaScript 已内联，不依赖任何外部资源。

## 界面预览（示例数据）

| 今日 | 教练 |
| --- | --- |
| ![今日](preview/today.png) | ![教练](preview/coach.png) |

| 训练记录 | 我的目标 |
| --- | --- |
| ![训练](preview/session.png) | ![我的](preview/profile.png) |

## 两套主题

| 轻纸（默认） | 经典 2013 |
| --- | --- |
| ![轻纸](preview/theme-modern.png) | ![经典 2013](preview/theme-skeuo.png) |

在「我的 → 外观」随时切换。2013 主题使用皮革、纸张、缝线、金属镶边和高光按钮；两套主题共用同一份数据，切换不会改变任何记录。

## 先看这里

**这是给个人使用的版本。** DeepSeek API Key 会保存在浏览器的 `localStorage` 里，由浏览器直接请求 DeepSeek。只在自己信任的设备、浏览器和网络中使用；不要把填了 Key 的页面交给别人长期使用。导出的备份不包含 Key。

## 怎么运行

### 电脑本机

```bash
cd fit-coach
python3 -m http.server 8080
```

浏览器打开 http://127.0.0.1:8080 。

也可以直接双击 `serve.command`，它会启动服务并打印电脑/手机访问地址。

### iPhone

1. Mac 和 iPhone 连同一个 Wi-Fi。
2. 运行 `./serve.command`，记下它打印的「手机访问」地址。
3. 在 iPhone Safari 打开该地址。
4. 分享 → 添加到主屏幕，使用体验更接近 App。

如果要长期在手机上用，建议把 `index.html` 部署到 Vercel / Cloudflare Pages / GitHub Pages 这类静态托管。部署后同样只自己使用，不要公开分享带 Key 的页面。

> 直接双击 HTML 文件（`file://`）也能打开并记录数据，但换手机、清理浏览器后数据不会自动同步，务必用「我的 → 导出备份」保存 JSON。


## 托管到 GitHub Pages

适合这个 App：纯静态、单文件、HTTPS、免费。

1. 新建一个 GitHub 仓库。免费账号的 Pages 通常需要 **public** 仓库；private 仓库启用 Pages 需要 GitHub Pro/Team。
2. 把 [index.html](index.html) 放到仓库**根目录**，文件名保持 `index.html`。`README.md`、`preview/` 可选；`serve.command` 和 `src/` 不需要上传也能运行。
3. 进入仓库 **Settings → Pages**。
4. **Build and deployment → Source** 选 `Deploy from a branch`，Branch 选 `main`，文件夹选 `/ (root)`，Save。
5. 等 1–2 分钟，访问 `https://<你的用户名>.github.io/<仓库名>/`。
6. 在 iPhone Safari 打开，分享 → 添加到主屏幕；每台设备分别配置一次 API Key。

说明：

- GitHub Pages 提供 HTTPS；已确认 DeepSeek API 接受 GitHub Pages 域名的跨域请求。
- 页面是公开的，但代码里没有 API Key。Key 只保存在你自己的浏览器 `localStorage` 里，访客不会看到。
- 不要把 Key 写进 HTML、README 或提交记录；如果仓库以后加了不受信任的协作者，他们可以修改页面代码并读取访问者的本地 Key，这点要注意。
- 数据按域名隔离。以后换自定义域名或 GitHub 用户名，先「导出备份」，再到新地址导入。
- 如果以后想真正隐藏源码，可以改用 Cloudflare Pages / Vercel 连接私有仓库；想进一步隔离 Key，则加一层服务端代理。

## 配置 DeepSeek 教练

1. 在 [DeepSeek 开放平台](https://platform.deepseek.com/api_keys) 创建 API Key。
2. 打开 App 的「教练」或「我的 → DeepSeek 教练」。
3. 填入 Key，模型默认 `deepseek-chat`，保存。
4. 可以先点「测试连接」确认 Key 和网络正常。

说明：

- 浏览器直接连接 `api.deepseek.com`，不经过第三方服务器；Key 只存在当前浏览器的 `localStorage`。
- `deepseek-chat` 响应快、价格低，适合日常教练；`deepseek-reasoner` 更慢，适合复杂复盘。
- 教练会收到：当前时间、身体档案、当日饮食、当日步数/睡眠/饮水、近 7 天体重和训练摘要、最近 3 次力量训练表现、今日计划。不会收到 API Key。
- 教练上下文会带上当前日期、时间、时段和时区，能判断早饭/午饭/晚饭、训练时机和睡前建议。
- 网页关闭后无法主动推送提醒。这是纯 Web App 的边界，不是配置问题。

## 它怎么算热量

1. 用 Mifflin-St Jeor 公式计算基础代谢（BMR）。
2. 乘以活动系数得到公式 TDEE。
3. 按你选的减脂速度计算缺口，但**缺口最多为 TDEE 的 20%**。
4. 设置每日热量安全下限（女性 1200 kcal / 男性 1500 kcal）。
5. 蛋白质按体重 × 1.6–1.8 g 计算，脂肪设最低值，剩余给碳水。
6. 记录满 10 天以上、且摄入数据相对完整后，用近 14 天「平均摄入 + 体重变化」反推实际 TDEE，显示在「我的 → 热量目标」里作为校准参考。

运动消耗**不会**加回饮食预算。手环或心率估算的消耗误差很大，减脂效果以 7 日均线体重、腰围和饮食执行度为准。

## 怎么记录

- **饮食**：内置常见中式食物/外食的参考营养值，支持搜索、收藏、最近记录、克数调整、自定义食物和手动输入。点击已记录的食物可以改份量。
- **训练**：按你的器械与每周天数生成计划；每个动作自动带出上次重量，点每组的 ✓ 完成，自动开始组间休息。支持自由训练、添加动作、RPE 和备注。
- **有氧**：只记录项目、时长、RPE；平均心率/距离为选填，不用来算热量。
- **手环**：小米手环/iPhone 步数不做自动同步。每天从 Mi Fitness 抄一次步数、睡眠、静息心率即可，30 秒完成。纯 Web App 在 iPhone 上拿不到 HealthKit 或小米手环的原始数据，这是技术边界，不是偷懒。
- **体重/腰围**：看 7 日均线，不追单日波动。
- **目标微调**：「我的 → 热量目标」可用 −100/+100 微调每日预算；手动目标仍受安全下限和 TDEE 上限约束，修改身体档案会恢复公式计算。
- **两套主题**：「我的 → 外观」随时切换「轻纸」和「经典 2013」拟物主题；主题会保存在本机，记录不受影响。

## 数据与备份

- 全部数据保存在浏览器 `localStorage`，不上传。
- 「我的 → 导出备份」会下载一个 JSON 文件，**不包含 API Key**；换手机或清理 Safari 前先导出。
- 导入备份会覆盖当前数据。
- iOS 可能会清理不常用网页的本地存储；添加到主屏幕、定期导出备份更稳。

## 开发和构建

```bash
# 修改 src/ 后重新生成单文件
node build.mjs
```

文件结构：

```
fit-coach/
├── index.html          # 最终单文件（直接使用）
├── build.mjs           # 把 CSS/JS 内联进 index.html
├── serve.command       # 本机/局域网静态服务
├── README.md
└── src/
    ├── index.html
    ├── styles.css
    ├── data.js         # 食物库、动作库、方案、教练提示词
    └── app.js          # 计算、渲染、训练、DeepSeek 对话
```

## 安全与边界

- 营养值是常见参考值，品牌、做法、外卖份量都会造成差异；AI 的饮食估算同样只能当参考。
- 本工具用于日常健康管理，不替代医生或注册营养师。
- 如有伤病、孕产、慢性病、进食障碍史或持续失眠/情绪问题，先咨询专业人士。
- 不建议在减脂期长期把热量吃到基础代谢以下；App 会给出下限和提示，但最终判断需要结合个人情况。
