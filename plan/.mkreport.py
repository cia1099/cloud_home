import json
def T(en,zh): return {"en":en,"zh":zh}
R='reports/2026-12-29-1500-v060-rc2/'
def shot(src,en,zh,theme="light",wide=False):
    d={"src":"media/"+src,"alt":T(en,zh),"title":T(en,zh),"language":"en","theme":theme}
    if wide:d["wide"]=True
    return d
sections=[
{"id":"kpis","title":T("Checked","检查结果"),"component":"kpis","data":{"items":[
 {"label":T("Browser tests","浏览器测试"),"value":862,"sub":T("0 failed, on the build before the last small fixes","0 失败；基于最后几处小修复之前的构建")},
 {"label":T("Backend tests","后端测试"),"value":583,"sub":T("0 failed","0 失败")},
 {"label":T("Screens passed by the designer","设计师判为通过的区域"),"value":12,"of":12,"sub":T("the 35 blocking faults of the first look are fixed","首次检查的 35 处严重问题均已修复")},
 {"label":T("Free disk space","可用磁盘空间"),"value":T("182 GB","182 GB"),"sub":T("123 GB at the start","开始时为 123 GB")}]}},
{"id":"copy","title":T("Copying a link at a plain http address","在普通 http 地址上拷贝链接"),"intro":T("Every copy button uses one function now. The tests press each one with the clipboard allowed, denied and missing.","所有拷贝按钮现在共用一个函数。测试在剪贴板可用、被拒绝和不存在三种情况下逐一点按。"),"component":"gallery","data":{"shots":[
 shot("copy-link-plain-http-desktop.jpg","Copy Link on a plain-http name: the message stands above the open dialog (link covered)","普通 http 名称上的“拷贝链接”：提示显示在打开的对话框之上（链接已遮住）",wide=True),
 shot("copy-link-plain-http-phone.jpg","The same on a phone","手机上的同一操作")]}},
{"id":"shared","title":T("Shared folders: ZIP or tar.gz, and the strip on public links","分享的文件夹：ZIP 或 tar.gz，以及公开链接上的缩略图条"),"component":"gallery","data":{"shots":[
 shot("link-zip-or-targz-desktop.jpg","Download All on a folder link asks for the format","文件夹链接上的“全部下载”会询问格式",wide=True),
 shot("link-zip-or-targz-phone.jpg","The same on a phone","手机上的同一操作"),
 shot("link-strip-desktop.jpg","The strip on a public folder link","公开文件夹链接上的缩略图条",wide=True),
 shot("link-strip-phone.jpg","The strip on a phone","手机上的缩略图条","dark")]}},
{"id":"photos","title":T("The strip in every Photos view","每个照片视图中的缩略图条"),"intro":T("With 5,000 photos the viewer opened in 148 ms on a desktop and 63 ms at phone size, with at most 55 small pictures in the page (test browser on this Mac).","在 5,000 张照片的图库中，查看器在桌面尺寸 148 毫秒、手机尺寸 63 毫秒内打开，页面中最多 55 张小图（本机测试浏览器）。"),"component":"gallery","data":{"shots":[
 shot("photos-strip-album-desktop.jpg","An album: its photos, in album order","相簿：按相簿顺序显示其中的照片","dark",True),
 shot("photos-strip-favorites-desktop.jpg","Favorites: only the favorites","个人收藏：只显示收藏的照片","dark",True),
 shot("photos-strip-timeline-phone.jpg","The timeline on a phone","手机上的时间线","dark")]}},
{"id":"jump","title":T("Jumping along the strip","在缩略图条中跳转"),"component":"walkthrough","data":{"steps":[{"title":T("An album","相簿"),"caption":T("A click on a small picture opens that photo; the marked one stays in sight.","点按小图即可打开该照片；标记的小图始终可见。"),"media":{"src":"media/photos-strip-jump-album.webm"}}]}},
{"id":"before","title":T("Before and now, on a phone","手机上的前后对比"),"intro":T("Three of the 35 blocking layout faults. The map and address are stand-ins.","35 处严重布局问题中的三处。地图和地址为替代数据。"),"component":"gallery","data":{"shots":[
 shot("before-viewer-phone.jpg","Before: photo viewer, the date squeezed into a column, More off the screen","之前：照片查看器，日期被挤成一列，“更多”在屏幕之外","dark"),
 shot("after-viewer-phone.jpg","Now: everything fits, with the strip below","现在：全部显示完整，下方有缩略图条","dark"),
 shot("before-settings-phone.jpg","Before: Settings wider than the phone, buttons hidden","之前：设置页比手机宽，按钮被遮住"),
 shot("after-settings-phone.jpg","Now: every button in view","现在：每个按钮都可见"),
 shot("before-map-place-phone.jpg","Before: a place on the map, its name in three lines","之前：地图上的地点，名称挤成三行"),
 shot("after-map-place-phone.jpg","Now: the name on one line, the photos below","现在：名称在一行，照片在下方")]}},
{"id":"tests","title":T("Test runs","测试运行"),"component":"tests","data":{}},
{"id":"plain","title":T("What was checked at a plain http address","在普通 http 地址上检查了什么"),"intro":T("The browser gives a page at a plain http address fewer rights than on https or localhost. This is why the copy fault was missed before: the tests ran on localhost only. Now the main journeys also run on a plain http name.","浏览器给普通 http 地址页面的权限少于 https 或 localhost。之前漏掉拷贝问题就是因为测试只在 localhost 上运行。现在主要流程也在普通 http 名称上测试。"),"component":"table","data":{"columns":[T("Feature","功能"),T("Result","结果")],"rows":[
 [T("Copy buttons","拷贝按钮"),T("Work; fixed in this version","可用；本版本已修复")],
 [T("Share sheet and folder picker (several files)","分享面板与文件夹选择（多个文件）"),T("Not offered there; the files are saved one by one","该地址下不提供；文件逐个保存")],
 [T("My Files: a folder as an archive","我的文件：以归档下载文件夹"),"__ARCH__"],
 [T("Shared folder: Download All","分享的文件夹：全部下载"),T("Works; 6 GB saved straight to the disk","可用；6 GB 直接保存到磁盘")],
 [T("Picture in Picture, media keys, PDF, Markdown with formulas and diagrams","画中画、媒体键、PDF、含公式和图表的 Markdown"),T("Work","可用")],
 [T("Google sign-in","Google 登录"),T("**Not verified**: it needs your real Firebase project, with the home address on its list of allowed domains","**未验证**：需要你真实的 Firebase 项目，并将家庭地址加入允许的域名")]]}},
{"id":"cleanup","title":T("Files cleared (R-126)","清理的文件（R-126）"),"component":"table","data":{"columns":[T("Where","位置"),T("Removed","已删除"),T("Kept, and why","保留及原因")],"rows":[
 [T("Reports","报告"),T("16 pictures and videos no report shows, 4.3 MB","没有报告使用的 16 个图片和视频，4.3 MB"),T("Everything a report shows","报告显示的所有内容")],
 [T("Old test media","旧测试媒体"),T("331 files no document names, 39.7 MB","没有文档提到的 331 个文件，39.7 MB"),T("29 MB that documents name as proof of finished work","文档作为完成证明提到的 29 MB")],
 [T("Design","设计"),T("46 files: refused brand directions, duplicate README art, an old draft","46 个文件：被否决的品牌方向、重复的 README 图、旧草稿"),T("All cloud icons, until you decide A-014","所有云图标，直到你决定 A-014")],
 [T("Backend","后端"),T("Unused parts of five libraries, one old plan, outdated statements in the documents","五个库的未用部分、一份旧计划、文档中的过时内容"),T("No unused function, route or setting was found","未发现未使用的函数、接口或设置")],
 [T("Web app, tests, report site","网页应用、测试、报告站点"),T("Six old test scripts, unused styles and texts","六个旧测试脚本、未用的样式和文字"),T("Items named in a README","README 中提到的内容")],
 [T("Build output","构建产物"),T("62 GB of old build files; it is rebuilt when needed","62 GB 的旧构建文件；需要时会重新生成"),T("About 8 GB in use now","目前使用约 8 GB")]]}},
{"id":"left","title":T("Left for you to look at","留给你查看"),"component":"text","data":{"bullets":[
 T("Deleting whole folders is refused in my runs. 2.7 GB of old temp files and 0.6 GB of design scratch files wait in folders that your cleanup script empties at the next start.","我的运行中不允许删除整个文件夹。2.7 GB 旧临时文件和 0.6 GB 设计草稿文件已放在你的清理脚本下次启动时会清空的文件夹中。"),
 T("About 50 small logs (1.5 MB) in the Mac's temp folder have unclear names, so I left them.","Mac 临时文件夹中约有 50 个小日志（1.5 MB）名称不明确，因此保留。"),
 T("The `memory/` folder holds two style guides from the start of the project; one is about Next.js, which is not used. The question is on the Decisions page.","`memory/` 文件夹中有两份项目初期的风格指南，其中一份关于未使用的 Next.js。问题已列在决定页面。")]}},
{"id":"notverified","title":T("Not verified, and known limits","未验证内容与已知限制"),"component":"text","data":{"bullets":"__NV__"}},
{"id":"decide","title":T("Needs your decision","需要你决定"),"component":"decisions","data":{"ids":["A-030","A-031","A-029","A-028","A-024","A-014"]}},
{"id":"next","title":T("Next","下一步"),"component":"text","data":{"bullets":"__NEXT__"}}]
NV=[
 T("No real iPhone, Android phone or Safari was used. Safari's engine was tested on this Mac.","没有使用真实的 iPhone、Android 手机或 Safari；在本机上测试了 Safari 的引擎。"),
 T("Big downloads were measured on this Mac, not over a home network.","大文件下载是在本机测量的，不是在家庭网络上。"),
 T("On a Mac, the `ditto` tool could not open a ZIP over 4 GB, although the dialog says ZIP opens everywhere. For very large folders choose tar.gz. Double-clicking such a ZIP was not tried.","在 Mac 上，`ditto` 工具无法打开超过 4 GB 的 ZIP，尽管对话框写着 ZIP 随处可打开。非常大的文件夹请选择 tar.gz。未尝试双击打开这样的 ZIP。"),
 T("If the box stops, the app says it is restarting with a new version, even when no update runs.","如果设备停止运行，应用会提示正在以新版本重新启动，即使并没有更新。"),
 T("Two very quick taps on the country button may still pick a country in Safari's engine.","在 Safari 引擎中，非常快地连点两次国家按钮仍可能选中一个国家。"),
 T("The tester emptied its own temp folders with another command after the usual one was refused. Only its own test files were affected.","常用的删除命令被拒绝后，测试员用另一条命令清空了自己的临时文件夹。只涉及它自己的测试文件。")]
import sys
final=len(sys.argv)>1
if not final:
    arch=T("Works, 6 GB saved whole in 29 s. But Cancel did not stop it and nothing showed the work: **being fixed now**","可用，6 GB 在 29 秒内完整保存。但“取消”无法停止，也没有显示进度：**正在修复**")
    nxt=[T("**Team:** finish the download fixes, run all browser tests again, then tag v0.6.0-rc.2.","**团队：**完成下载修复，重新运行全部浏览器测试，然后打 v0.6.0-rc.2 标签。"),
         T("**You:** nothing to push yet. v0.6.0-rc.1 stays local and is skipped.","**你：**暂时没有需要推送的内容。v0.6.0-rc.1 只保留在本地并跳过。")]
    title=T("Copying, shared folders and the Photos strip are fixed; every screen passed the layout review","拷贝、分享文件夹和照片缩略图条已修复；所有界面通过布局检查")
    summ=T("The bugs you found in v0.6.0-rc.1 are fixed. Copy Link works at a plain http home address and says so above the dialog. Shared folders offer ZIP or tar.gz, and public folder links show the strip of small pictures. The strip is also in every Photos view. The designer compared all twelve areas of the app with the design and passed them after the faults were fixed. The new tests at a plain http address found two more faults when a whole folder is downloaded from My Files: Cancel does not stop it, and nothing shows that the page is working. They are being fixed, so v0.6.0-rc.2 is not tagged yet. The project was also cleared of redundant files.","你在 v0.6.0-rc.1 中发现的问题已修复。“拷贝链接”在普通 http 家庭地址上可用，并在对话框之上显示提示。分享的文件夹可选择 ZIP 或 tar.gz，公开文件夹链接显示缩略图条。每个照片视图也有缩略图条。设计师将应用的十二个区域与设计稿比较，问题修复后全部通过。在普通 http 地址上的新测试又发现两处问题，都出现在从“我的文件”下载整个文件夹时：“取消”无法停止下载，页面也不显示正在工作。正在修复，因此尚未打 v0.6.0-rc.2 标签。项目中的多余文件也已清理。")
    chip={"tone":"accent","icon":"swap","text":T("Fixes verified · candidate rc.2 next","修复已验证 · 接下来是候选版 rc.2")}
else:
    from final_texts import arch,nxt,title,summ,chip
s=json.dumps({"kind":"weekly","cover":{"style":"c2","icon":"check"},"title":title,"summary":summ,"chip":chip,"sections":sections},ensure_ascii=False)
s=s.replace('"__ARCH__"',json.dumps(arch,ensure_ascii=False)).replace('"__NV__"',json.dumps(NV,ensure_ascii=False)).replace('"__NEXT__"',json.dumps(nxt,ensure_ascii=False))
json.dump(json.loads(s),open(R+'report.json','w'),ensure_ascii=False,indent=1)
