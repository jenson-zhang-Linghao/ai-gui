# 从点击到保存，完整交互示例

[协议中心](README.md) · [兼容性检查](conformance.md) · [MDL 页面标记](mdl.md) · [MDSP 服务端处理](mdsp.md) · [可执行测试](../../tests/protocol-example.test.ts)

示例业务服务只有一条用户记录。为便于阅读，`ctx_list` 等短字符串代表服务端生成的页面上下文。本例的编号和上下文只对这一轮示例有效。下列 HTTP 报文省略主机、长度等传输头。测试用真实的 MarkdownBrowser 读取这些响应，逐项比对它生成的请求。

## 1. 读取初始页

```http
GET /mdui/page HTTP/1.1
Accept: text/markdown
```

```http
HTTP/1.1 200 OK
Content-Type: text/markdown; charset=utf-8
X-Page-Version: 1

# 用户管理
/users · v1 · view=ctx_list

101 张三 [编辑][4]

[4]: action:user.edit?id=101 "click"
```

解释器向 Agent 展示以下正文。编号 4 由本页分配，101 是用户的业务 ID。

```md
# 用户管理
/users · v1

101 张三 [编辑](click:4)
```

## 2. 点击编辑

Agent 选择 `click(4)`。解释器查阅第 4 条引用，将动作和目标发送到固定的业务接口。

```http
POST /mdui/action HTTP/1.1
Content-Type: application/json
Accept: text/markdown

{"version":1,"view":"ctx_list","action":"user.edit","params":{"id":"101"}}
```

```http
HTTP/1.1 200 OK
Content-Type: text/markdown; charset=utf-8
X-Page-Version: 2

成功 · 正在编辑 张三

# 编辑用户
/users · v2 · view=ctx_edit

:::form edit
[name:text] 姓名 = "张三" (必填)
[保存][3]  [取消][4]
:::

[3]: action:user.save?id=101 "submit"
[4]: action:user.cancel?id=101 "click"
```

`:::form edit` 和 `:::` 限定保存操作的字段范围。现在 4 已改为取消。解释器替换上一页的全部引用，向 Agent 展示新正文。

```md
# 编辑用户
/users · v2

:::form edit
[name:text] 姓名 = "张三" (必填)
[保存](submit:3)  [取消](click:4)
:::
```

## 3. 校验失败

为演示失败分支，先提交 `submit(3, { name: "" })`。后端校验必填字段，保留已提交的业务状态，返回带错误回执的编辑页。

```http
POST /mdui/action HTTP/1.1
Content-Type: application/json
Accept: text/markdown

{"version":2,"view":"ctx_edit","action":"user.save","params":{"id":"101"},"fields":{"name":""}}
```

```http
HTTP/1.1 400 Bad Request
Content-Type: text/markdown; charset=utf-8
X-Page-Version: 2

失败 · 姓名为必填项

# 编辑用户
/users · v2 · view=ctx_retry

:::form edit
[name:text] 姓名 = "张三" (必填)
[保存][3]  [取消][4]
:::

[3]: action:user.save?id=101 "submit"
[4]: action:user.cancel?id=101 "click"
```

## 4. 修正并保存

Agent 选择 `submit(3, { name: "张三丰" })`。版本仍为 2，解释器使用最新响应中的 `ctx_retry`。输入和保存一次发送。提交的字段来自 `edit`，请求不携带表单名。

```http
POST /mdui/action HTTP/1.1
Content-Type: application/json
Accept: text/markdown

{"version":2,"view":"ctx_retry","action":"user.save","params":{"id":"101"},"fields":{"name":"张三丰"}}
```

```http
HTTP/1.1 200 OK
Content-Type: text/markdown; charset=utf-8
X-Page-Version: 3

成功 · 已更新 张三丰 (#101)

# 用户管理
/users · v3 · view=ctx_saved

101 张三丰 [编辑][4]

[4]: action:user.edit?id=101 "click"
```

调用方从回执确认执行成功，从新页面核对结果。整个过程没有获取 HTML、控件清单或服务端处理函数。
