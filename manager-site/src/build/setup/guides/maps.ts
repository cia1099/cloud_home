import type { Guide } from '../types.ts';

export const MAPS: Guide = {
  slug: 'maps',
  wiki: 'Setup-Maps',
  title: ['Maps: where your photos were taken', '地图：照片拍摄地点'],
  lede: [
    'Photos has a Map view that shows where pictures were taken, and a By Place grouping. By Place needs nothing. The Map needs a browser key from a map provider (Google Maps or AMap), kept in one small file on the box. This page tells you what to get, where to put it and how to check it. The box and its tests were run against stand-in map services only; a run with your real keys has not been done yet, so wherever a step below could not be confirmed live it says so.',
    '“照片”有一个“地图”视图，显示照片在哪里拍的，还有“按地点”分组。“按地点”不需要任何设置。“地图”需要地图服务商（Google 地图或高德地图）的浏览器密钥，放在设备上的一个小文件里。本页讲该准备什么、放在哪里、怎么检查。设备及其测试只用模拟的地图服务跑过，还没有用你的真实密钥实际运行过；下面凡是无法实机确认的步骤，都会注明。',
  ],
  blurb: ['Map keys for the Photos Map view: the file, the four settings, the key restrictions and a check. Works once keys are in; real providers not tested live yet.', '“照片”地图视图所需的密钥：文件、四个设置、密钥限制和检查方法。配好密钥就能用；真实服务商尚未实机测试。'],
  availability: 'works',
  approvedBy: ['A-016', 'R-099'],
  sections: [
    {
      id: 'before',
      title: ['What it is for, what it costs, and what stays private', '用途、费用，以及哪些信息保持私密'],
      blocks: [
        {
          list: [
            ['The Map view shows your photos as pins on a map, and a place card with directions when you click a spot. With no provider configured, Photos has no Map view at all, but By Date and By Place work as always.', '“地图”视图把照片显示为地图上的图钉，点击某处会出现带路线的地点卡片。没有配置任何服务商时，“照片”里根本不出现“地图”视图，“按日期”和“按地点”照常可用。'],
            ['Your browser, not the box, loads the map from the provider and places the pins itself. The box never sends photo coordinates to any third party. The provider does see the area you look at and any spot you click for its name or directions. Before the map is first turned on, Photos says this in one sentence and asks.', '地图由你的浏览器（不是设备）从服务商载入，图钉也由浏览器自己摆放。设备绝不会把照片坐标发给任何第三方。服务商能看到你查看的区域，以及你点按以获取名称或路线的位置。第一次打开地图之前，“照片”会用一句话说明这一点并征求同意。'],
            ['Google Maps may bill for map loads beyond its free monthly allowance, and needs a billing account. The owner approved using it in [A-016](id:A-016). Set a budget alert in the Google Cloud console. Directions open the provider’s own website or app through a plain link, so no paid directions service is used.', '超过每月免费额度后，Google 地图可能按地图加载次数收费，并且需要绑定结算账户。所有者已在 [A-016](id:A-016) 批准使用。请在 Google Cloud 控制台里设置预算提醒。“路线”只是一个指向服务商网站或应用的普通链接，不使用任何收费的路线服务。'],
            ['Apple Maps is only offered as a Directions link on Apple devices, with no key. An embedded Apple map is not built (it waits for an active Apple Developer membership).', 'Apple 地图只在 Apple 设备上作为“路线”链接提供，不需要密钥。内嵌的 Apple 地图尚未实现（要等 Apple 开发者会员资格生效）。'],
          ],
        },
      ],
    },
    {
      id: 'get',
      title: ['Get it from the provider', '在服务商一侧获取'],
      steps: [
        {
          id: 'google',
          title: ['Google Maps: a browser key', 'Google 地图：浏览器密钥'],
          body: [
            ['In the Google Cloud console, enable the Maps JavaScript API and create an API key. Optionally create a Map ID (it enables advanced markers; without one the page uses Google’s demo Map ID, which is what lets dark mode work).', '在 Google Cloud 控制台启用 Maps JavaScript API 并创建 API 密钥。也可以另建一个地图 ID（用于高级标记；没有时页面使用 Google 的演示地图 ID，深色模式正是靠它）。'],
            ['This key is handed to every browser that opens Photos, so anyone using the box can see it. That is normal for a browser key, and it is why you must restrict it: under Application restrictions choose Websites (HTTP referrers) and list the exact origins people open the box from, with a path wildcard, for example `http://box.local:8080/*`. A pattern needs the scheme, the host and the port if there is one.', '这个密钥会交给每个打开“照片”的浏览器，用设备的人都能看到。浏览器密钥本来如此，所以必须加限制：在“应用限制”里选“网站（HTTP 引荐来源）”，并列出大家打开设备所用的确切来源，带路径通配符，例如 `http://box.local:8080/*`。写法要有协议、主机，有端口的还要带端口。'],
            ['Do not list a LAN address that the router hands out automatically (for example `192.168.1.20`): it can change, and the map then stops working. Use a name that stays put, such as the `.local` name of the box (`http://box.local:8080/*`), or reserve a fixed address for the box in your router and list that. List one entry per way people open the box (name or address, `http` or `https`).', '不要写路由器自动分配的局域网地址（例如 `192.168.1.20`）：它可能变，一变地图就失效。请用不会变的名称，例如设备的 `.local` 名称（`http://box.local:8080/*`），或者在路由器里为设备保留一个固定地址再写那个地址。大家有几种打开方式（名称或地址、`http` 或 `https`），就各写一条。'],
            ['Entries for the box address (the `http://` scheme is optional in Google’s list, the port and the `/*` are not): `127.0.0.1:8080/*` and `localhost:8080/*` for opening the box on the machine it runs on, and `<name>.local:8080/*` for the box’s own name on your network (replace `<name>` and `8080` with yours). The bare name needs its own entry: `*.<name>.local:8080/*` does not match `<name>.local`, because the wildcard needs at least one label before the dot.', '设备地址的条目（Google 的列表里 `http://` 可省略，端口和 `/*` 不能省）：在设备本机上打开用 `127.0.0.1:8080/*` 和 `localhost:8080/*`；在局域网里用设备自己的名称 `<name>.local:8080/*`（把 `<name>` 和 `8080` 换成你的）。裸名称要单独写一条：`*.<name>.local:8080/*` 匹配不到 `<name>.local`，因为通配符前面至少要有一段标签。'],
          ],
        },
        {
          id: 'amap',
          title: ['AMap (高德): a key and a security code', '高德地图：密钥和安全密钥'],
          body: [
            ['In the AMap open platform console, create an application and add a Web (JS API) key for JS API 2.0. AMap then shows two values: the key, and the security code (jscode).', '在高德开放平台控制台创建应用，并添加用于 JS API 2.0 的“Web 端（JS API）”Key。随后高德会给出两个值：Key，以及安全密钥（jscode）。'],
            ['The key goes to browsers like Google’s. The security code is a secret: it stays on the box, and the box adds it to AMap web-service calls through its own proxy at `/api/v1/maps/amap/service` (signed-in users only, fixed target `restapi.amap.com`). It never reaches the page. AMap counts as set up only when both the key and the security code are in the file.', 'Key 会像 Google 的一样交给浏览器。安全密钥是秘密：它只留在设备上，由设备通过自己的代理 `/api/v1/maps/amap/service`（仅限已登录用户，固定访问 `restapi.amap.com`）附加到高德的 Web 服务请求上，绝不进入页面。只有 Key 和安全密钥都写进文件，才算配置好了高德。'],
            ['AMap restricts a key by a domain whitelist that you set on the key in the AMap console, not by a referrer pattern. Add the host people open the box from; the same advice applies: a stable name or a reserved address, not one from the router’s automatic list. How AMap writes a port in that list was not verified.', '高德通过你在控制台里为这个 Key 设置的域名白名单限制来源，不是引荐来源通配符。把大家打开设备所用的主机加进去；建议同上：用稳定的名称或保留的固定地址，不要用路由器自动分配的地址。高德白名单里端口怎么写，尚未核实。'],
          ],
        },
      ],
    },
    {
      id: 'put',
      title: ['Put it on the box', '放到设备上'],
      secret: true,
      blocks: [
        ['Create `~/.config/cloud_home/maps.env` on the computer that runs the box, and lock it: `mkdir -p ~/.config/cloud_home`, create the file, then `chmod 600 ~/.config/cloud_home/maps.env`. The mode matters: if anyone but you can read the file, the box ignores the whole file, so a key that others can read is never used.', '在运行设备的那台电脑上创建 `~/.config/cloud_home/maps.env` 并锁住：先 `mkdir -p ~/.config/cloud_home`，创建文件，再执行 `chmod 600 ~/.config/cloud_home/maps.env`。权限很关键：只要除你之外的人能读这个文件，设备就会整份忽略，所以别人读得到的密钥永远不会被使用。'],
        { code: ['MAPS_GOOGLE_API_KEY=<your-google-browser-key>', 'MAPS_GOOGLE_MAP_ID=<optional-google-map-id>', 'MAPS_AMAP_KEY=<your-amap-key>', 'MAPS_AMAP_SECURITY_CODE=<your-amap-security-code>'] },
        {
          list: [
            ['`MAPS_GOOGLE_API_KEY`: the Maps JavaScript API browser key. Google counts as set up when this is present.', '`MAPS_GOOGLE_API_KEY`：Maps JavaScript API 的浏览器密钥。有它，Google 就算配置好了。'],
            ['`MAPS_GOOGLE_MAP_ID`: optional, for advanced markers.', '`MAPS_GOOGLE_MAP_ID`：可选，用于高级标记。'],
            ['`MAPS_AMAP_KEY`: the AMap JS API 2.0 browser key.', '`MAPS_AMAP_KEY`：高德 JS API 2.0 的浏览器 Key。'],
            ['`MAPS_AMAP_SECURITY_CODE`: the AMap security code (jscode), used by the box only. Needed together with the key.', '`MAPS_AMAP_SECURITY_CODE`：高德的安全密钥（jscode），只由设备使用。必须与 Key 同时存在。'],
          ],
        },
        ['Use only the providers you want and leave the other lines out. Blank values count as missing. Unlike the other settings files, the box reads this one itself, so you do not load it into the environment. It reads the file when it starts: restart the box after every edit.', '只配你想用的服务商，其他行不用写。空值视为没有。和其他设置文件不同，这个文件由设备自己读取，不需要加载到环境变量里。设备只在启动时读取：每次编辑后都要重启。'],
        ['If the file is missing, the box starts normally and there is simply no map. If it cannot be parsed, the box ignores it. Do not paste the keys into a chat, an issue or a report.', '没有这个文件时，设备照常启动，只是没有地图。文件无法解析时设备会忽略它。不要把密钥贴进聊天、议题或报告。'],
        ['For the installed service the file is read from the service user’s home folder, which on Linux is `/opt/cloud_home`: that is `/opt/cloud_home/.config/cloud_home/maps.env`, owned by the `cloudhome` user, mode 600. This follows from how the box finds the file (`$HOME`) and from how the installer creates the user; it has not been tried on a real install, and on macOS it was not checked at all. See also [Settings files and how to load them](setup:env-files).', '已安装的服务从服务用户的主文件夹读取这个文件，在 Linux 上是 `/opt/cloud_home`：即 `/opt/cloud_home/.config/cloud_home/maps.env`，属主为 `cloudhome` 用户，权限 600。这是根据设备查找文件的方式（`$HOME`）和安装脚本创建用户的方式推出来的，尚未在真实安装上试过，macOS 上则完全没有核实。另见[设置文件与加载方法](setup:env-files)。'],
      ],
    },
    {
      id: 'check',
      title: ['Check it works', '检查是否正常'],
      steps: [
        {
          title: ['Read the start-up log', '看启动日志'],
          body: [['After the restart the log has one line at info level: `maps.config_loaded` (“Map providers loaded from the maps.env file”). If you see `maps.config_unsafe_mode` or `maps.config_unreadable` instead, see the table below.', '重启后日志里会有一行 info 级别的 `maps.config_loaded`（“已从 maps.env 读取地图服务商配置”）。如果看到的是 `maps.config_unsafe_mode` 或 `maps.config_unreadable`，见下面的表格。']],
        },
        {
          title: ['Open Photos', '打开“照片”'],
          body: [
            ['Sign in and open Photos. The view switch now has three choices: By Date, By Place and Map. Choose Map: a card asks “See where your photos were taken”, with Turn On Map and Not Now. Choose Turn On Map, and the map loads with your geotagged photos as pins. Nothing is loaded from a provider before you do.', '登录并打开“照片”。视图切换里现在有三项：“按日期”“按地点”“地图”。选“地图”：会出现“查看照片的拍摄地点”卡片，带“开启地图”和“暂不”两个按钮。点“开启地图”，地图就会载入，带位置的照片显示为图钉。在你点之前不会向服务商载入任何东西。'],
            ['The choice is remembered on this device only, so another phone or browser asks again.', '这个选择只记在当前设备上，换一部手机或浏览器会再问一次。'],
          ],
        },
        {
          title: ['Settings', '“设置”'],
          body: [
            ['In Settings, under Photos, the switch “Show photos on a map” appears. With both providers configured there is also a “Map provider” choice (Google Maps or AMap); with only one configured, that one is used and Settings says which. With none configured it says “No map provider is set up”.', '在“设置”的“照片”下会出现“在地图上显示照片”开关。两个服务商都配置了，还会有“地图提供方”选项（Google 地图或高德地图）；只配了一个，就用那一个，“设置”里会写明是哪一个。一个都没配时会显示“尚未设置地图提供方”。'],
            ['The provider choice belongs to your account: it is saved on the box and follows you to your other phones and browsers. (The “Turn On Map” consent above stays per device.)', '地图提供方的选择属于你的账户：保存在设备上，会跟着你到其他手机和浏览器。（上面的“开启地图”同意仍然只记在当前设备上。）'],
            ['When both are configured and you have not chosen, Google Maps is used, except AMap when the interface language is 简体中文. Once you choose, your choice wins whatever the language.', '两个都配置了而你还没选择时，默认用 Google 地图；界面语言为简体中文时则默认用高德地图。一旦你选择，就以你的选择为准，与语言无关。'],
            ['AMap map labels stay in Simplified Chinese even when the interface is 繁體中文: this is a limit of the provider, not a setting you can change.', '即使界面语言是繁體中文，高德地图上的地图标注也仍是简体中文：这是服务商的限制，无法通过设置更改。'],
          ],
        },
        {
          title: ['Ask the box which providers it has', '问设备它有哪些服务商'],
          body: [
            ['While signed in, open `http://<box-address>:8080/api/v1/maps/config` in the same browser (or use curl with a Bearer token). It lists only the configured providers, with their browser keys. The AMap security code is never in this answer. An empty `providers` list means no map.', '登录状态下，在同一个浏览器里打开 `http://<设备地址>:8080/api/v1/maps/config`（或用 curl 带上 Bearer 令牌）。它只列出已配置的服务商和它们的浏览器密钥。这个答案里永远没有高德的安全密钥。`providers` 为空就表示没有地图。'],
            { code: ['curl -H "Authorization: Bearer <token>" http://<box-address>:8080/api/v1/maps/config'] },
          ],
        },
      ],
    },
    {
      id: 'fails',
      title: ['If it fails', '失败了怎么办'],
      faq: [
        [['Photos has no Map view, and Settings says “No map provider is set up”', '“照片”里没有“地图”视图，“设置”里写着“尚未设置地图提供方”'], ['No provider is configured. Check that the file is at `~/.config/cloud_home/maps.env` of the user who runs the box, that the box was restarted after the edit, and the log line (`maps.config_loaded`, or one of the two messages below). For AMap, both the key and the security code must be present. Meanwhile By Place works: it needs no key.', '没有配置任何服务商。检查文件是否在运行设备的那个用户的 `~/.config/cloud_home/maps.env`、编辑后是否重启过，以及日志那一行（`maps.config_loaded`，或下面两条之一）。用高德时 Key 和安全密钥都要有。这期间“按地点”仍可用，它不需要密钥。']],
        [['The log says `maps.config_unsafe_mode`', '日志里是 `maps.config_unsafe_mode`'], ['The file can be read by someone besides you, so the whole file was ignored (warn level). Run `chmod 600 ~/.config/cloud_home/maps.env` and restart.', '这个文件除你之外还有别人能读，所以整份被忽略（warn 级别）。执行 `chmod 600 ~/.config/cloud_home/maps.env` 并重启。']],
        [['The log says `maps.config_unreadable`', '日志里是 `maps.config_unreadable`'], ['The file could not be read or parsed, so it was ignored (warn level). Write one `NAME=value` per line, no spaces around the equals sign, and close any quote you open.', '文件读不出来或解析失败，所以被忽略（warn 级别）。每行写一个 `名称=值`，等号两边不要空格，打开的引号要闭合。']],
        [['Only one provider is listed, or there is no choice in Settings', '只列出一个服务商，或“设置”里没有可选项'], ['Google needs `MAPS_GOOGLE_API_KEY`. AMap needs both `MAPS_AMAP_KEY` and `MAPS_AMAP_SECURITY_CODE`; a missing or blank security code leaves AMap out. Look at `/api/v1/maps/config` to see what the box has.', 'Google 需要 `MAPS_GOOGLE_API_KEY`。高德需要 `MAPS_AMAP_KEY` 和 `MAPS_AMAP_SECURITY_CODE` 两个；安全密钥缺失或为空，高德就不会出现。看一下 `/api/v1/maps/config`，就知道设备读到了什么。']],
        [['A grey or blank Google map, or a Google message about the key or the page', 'Google 地图是灰的或空白，或 Google 提示密钥或页面有问题'], ['Usually the key’s HTTP referrer list does not match the address in your browser bar (wrong host, a changed LAN address, `http` versus `https`, a missing port), or the Maps JavaScript API is not enabled for the key, or billing is not set up. Google writes the reason into the browser’s developer console. Fix the key in the Google Cloud console; changes can take a few minutes. Not verified against real Google.', '通常是密钥的 HTTP 引荐来源列表与浏览器地址栏里的地址不一致（主机不对、局域网地址变了、`http` 与 `https` 不同、缺了端口），或者这个密钥没有启用 Maps JavaScript API，或者没有设置结算。Google 会把原因写进浏览器开发者控制台。到 Google Cloud 控制台修改密钥；生效可能要几分钟。尚未用真实的 Google 核实。']],
        [['A blank AMap map, or a map without names', '高德地图空白，或没有名称'], ['Check that `MAPS_AMAP_SECURITY_CODE` is set (it must belong to the same key), that the host you open the box from is in the key’s domain whitelist, and that the key is the Web (JS API) type. Not verified against real AMap.', '检查 `MAPS_AMAP_SECURITY_CODE` 是否已设置（必须与该 Key 配套）、你打开设备所用的主机是否在 Key 的域名白名单里，以及 Key 是不是“Web 端（JS API）”类型。尚未用真实的高德核实。']],
        [['“The map can’t be shown”', '“无法显示地图”'], ['The page could not load the provider’s script: you are offline, a content blocker stopped it, or the provider cannot be reached from this network (Google Maps is often blocked in mainland China; AMap needs access to `webapi.amap.com`). Press Try Again, or choose By Place, which still works.', '页面无法载入服务商的脚本：你离线、被内容拦截器挡住，或当前网络访问不了该服务商（Google 地图在中国大陆经常打不开；高德需要能访问 `webapi.amap.com`）。点“重试”，或改用仍然可用的“按地点”。']],
        [['The place card has no name or address (“The address couldn’t be found”)', '地点卡片上没有名称和地址（“无法获取地址”）'], ['The address lookup is done by the provider in the browser. For AMap it goes through the box’s proxy, which answers 404 when AMap is not configured, 400 for an invalid path and 502 when the box cannot reach AMap. The photos and pins still work.', '地址查询由浏览器里的服务商完成。高德的查询要经过设备的代理：高德未配置时代理返回 404，路径无效返回 400，设备访问不到高德则返回 502。照片和图钉仍然可用。']],
      ],
    },
  ],
};
