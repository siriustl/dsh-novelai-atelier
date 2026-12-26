# NovelAI Atelier 快速使用

在 DeepSeek Harness 会话里直接描述要画的角色，也可以打开右侧「NovelAI 生图工作台」手写提示词、添加参考图或重绘局部。两边共用资料库和画廊。

## 开始创作

在工作台「设置」里保存官方或中转接口，确认要用的接口标有「Agent 默认」。令牌在本机保存，调用时发往对应接口。需要查询余额时用 `nai_check_credits`。

用户明确要求生图时，读取 `prompting` 和所用模型的 `v5` 或 `v4.5` 指南，按需求调用 `nai_generate_image`，等待并展示成图。画多人互动时加读 `composition`，复用角色或画师时加读 `characters-artists`。按张依次调用，不必先建草稿、报价或校验。

例如，用户要一张《原神》芙宁娜在甜品店吃蛋糕的方形头像，可以把这组参数交给 `nai_generate_image`。

```json
{"prompt":"1girl, solo, furina (genshin impact), genshin impact, portrait, cafe, strawberry cake, holding fork, looking at viewer, smile","width":1024,"height":1024}
```

在 Danbooru 搜索用 `furina_(genshin_impact)`，写进提示词时保留括号，把下划线换成空格。用户指定画师时，将带 `artist:` 前缀的标签放进主提示词。已有画师串保留原顺序和权重。未指定画师时不要自行添加。更多用法见[角色与画师](characters-artists.md)。

多人图把场景、人数和风格放在主提示词里，分别在角色槽中写每个人的身份、外貌和动作。`precise_references` 支持 V5 与 V4.5，V5 还能指定服装参考。`vibes` 仅支持 V4.5，两种参考不可混用。用户指定了模型时保留其选择。模板和参数用 `nai_get_presets` 查询。

## 编辑和草稿

`nai_edit_image` 用 `operation` 选择 `img2img`、`inpaint`、`outpaint`、`enhance`、`upscale`、`augment` 或 `encode_vibe`，配 `image_path`、`prompt` 和更多 `request` 字段。局部重绘加 `mask_path`（白重绘、黑保留），导演工具加 `tool`。`nai_prepare_image` 本地裁切、缩放或做遮罩，不生图、不联网。完整操作字段按需用 `nai_get_presets({"operation":"inpaint"})`。

用 `nai_draft({"action":"list"})` 找草稿，再 `nai_draft({"action":"read","draft_id":"实际ID"})` 读内容和版本；更新时调用 `nai_draft({"action":"update","draft_id":"实际ID","base_revision":3,"prompt":"1girl, solo, witch, silver hair, short hair, yellow eyes, closed eyes, smile, portrait"})`。保存不生图，冲突时重新读取。生成和编辑参数可平铺或放 `request`，重复字段以内层为准。

`nai_quote` 只在需要费用信息时调用，不是生成前置步骤；`offline:true` 本地校验参数。生成与远程编辑可能付费，遵循用户意图，未知费用不当作0。未知 POST 不手动重试；`nai_image_info({"action":"operation","record_path":"C:/images/receipt.json"})` 查看已有回执。`action:"recover"` 配 `source_path` 恢复可用请求，`action:"inspect"` 配 `path` 检查元数据与透明度，都不生图。

## 记住可复用资料

用户要求保存角色、画师、风格或预设时，先用 `nai_library_read` 按名称和类型查重，再用 `nai_library_save` 保存。同人角色可以用中文名检索，主提示词保留角色标签和作品限定词。原创角色可以保存发色、瞳色和标志性饰品。两类角色都能保存换装或形态，创建分支时用 `kind:"branch"`，把角色本体的 ID 填入 `parent_id`。

```json
{"name":"芙宁娜","kind":"character","prompt":"furina (genshin impact), genshin impact"}
```

```json
{"name":"露娜","kind":"character","prompt":"silver hair, short hair, yellow eyes, crescent moon pin"}
```

将此对象传给 `nai_library_save`。角色用 `kind:"character"`，画师用 `artist`，风格用 `preset`。更新先 `nai_library_read({"id":"实际资料ID"})`，再传已读 `expected_revision`；删除用 `nai_library_save({"action":"delete","id":"实际资料ID","expected_revision":2})`。省略字段保留，数组整体替换。

`nai_draft({"action":"apply_library","draft_id":"实际草稿ID","base_revision":3,"entry_id":"实际资料ID","expected_entry_revision":2})` 可直接把资料填入指定草稿：复用继承/画师权重/预设角色，检查版本与锁，不生图、不切换活动草稿。角色默认新增角色槽，可用 `target_slot:0` 指定已有槽；单人主提示词可从资料精读的 `composed_prompt` 显式填入。资料编辑器提供分支继承开关、词组负面词和合成预览。

`nai_gallery_read({"query":"silver hair","model":"nai-diffusion-5-full","limit":10})` 可按关键词、模型、角色、画师、计划、状态和日期查找历史作品；默认只回摘要与图片路径。`character_id` / `artist_id` 按资料标签匹配作品提示词（角色取主提示词第一个 tag，画师取主提示词，忽略大小写，两个都传则需同时命中），不看来源记录。仅当用户明确要求查看或恢复完整来源配方时设 `include_recipe:true`。只换当前草稿底图时保留其提示词/参数，只更新图片路径，保留已有 `img2img/inpaint/outpaint/enhance/upscale` 编辑模式，其他模式切换 `img2img`，不能误用来源配方。`nai_gallery_curate` 收藏或归档作品；工作台 UI 负责浏览、导入导出和队列管理。Agent 没有持久队列提交、暂停或取消工具。仅在用户要求定时生图时用 `nai_schedule_save`（桥接 DSH 原生定时任务，支持 `save`/`list`/`view`/`run`/`delete`）；未明确授权立即启用时设 `active:false`。

详细流程见 [工作台协作](workbench.md)。历史图像与费用观察仅按其证据范围解读，不能保证当前账户或新请求，见 [来源说明](sources.md)。
