# KANJIDIC2 日语读音数据

`kanji-readings.json` 为 KANJIDIC2 的派生数据，只保留日语音读（on）、训读（kun）、名乘（names），没有保留其他索引或释义。版权属于 James William Breen 和 Electronic Dictionary Research and Development Group（EDRDG）。本数据按 **CC BY-SA 4.0** 分发，软件代码的许可证不因此改变。

- 项目与字段文档：https://www.edrdg.org/wiki/KANJIDIC_Project.html
- 原始 XML：https://www.edrdg.org/kanjidic/kanjidic2.xml.gz
- EDRDG 授权说明：https://www.edrdg.org/edrdg/licence.html （本目录附完整 HTML 副本）
- CC BY-SA 4.0：https://creativecommons.org/licenses/by-sa/4.0/
- 文档副本：`KANJIDIC-DOCUMENTATION.html`

修改方式：提取 `literal`、`reading r_type="ja_on"`、`reading r_type="ja_kun"`、`nanori` 并去重，保留上游顺序。点号表示后面的部分为送假名，连字符表示接头／接尾读法。字典日期与下载日期保存在 JSON 顶层。

维护时每月至少运行一次 `npm run update:readings` 从官方数据更新，然后重启服务。此过程不发送歌词或账号信息，只下载公共字典和说明文件。软件离线查询随包提供的快照；词典读音是字级参考，不保证穷尽歌词特殊读法、方言、熟字训、连浊或所有人名读法。


# JMdict 片假名英文标注数据

词条位于 src/data/katakana-english.json，来源于 EDRDG 官方 JMdict_e.gz。版权归 EDRDG / James William Breen，派生数据按 CC BY-SA 4.0 分发；软件代码的许可不因此改变。随包附 JMDICT-DOCUMENTATION.html 与 EDRDG-LICENCE.html，应用使用说明界面提供官方来源及许可链接。

提取方式：仅保留片假名词；优先使用完整英语 lsource；没有显式来源时使用英文首释义并去除括号解释。排除明确的非英语词源、拟声拟态、部分专名，以及日语本土词的片假名写法；按常见程度及正字优先排列，保留最多八个候选。候选是学习参考，无法只靠片假名判断语境中的原英文，用户可按词修正／隐藏。未收录词不进行机器翻译猜测。

每月至少运行一次 npm run update:english 从 https://www.edrdg.org/pub/Nihongo/JMdict_e.gz 更新，然后重新 npm run build 并重启；普通用户离线使用包内快照。原始下载 URL、下载时间和许可保存在 JSON 元数据中。解析逻辑位于 scripts/english-dictionary.mjs，可直接复现派生过程。官方项目说明：https://www.edrdg.org/wiki/JMdict-EDICT_Dictionary_Project.html
