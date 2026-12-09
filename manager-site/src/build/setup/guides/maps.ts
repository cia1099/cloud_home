import type { Guide } from '../types.ts';
import { lockFile } from './common.ts';

export const MAPS: Guide = {
  slug: 'maps',
  wiki: 'Setup-Maps',
  title: ['Maps: where your photos were taken (coming)', '地图：照片拍摄地点（即将推出）'],
  lede: [
    'Photos will get a map view and a grouping by place. The map needs a key from a map provider (Google Maps or AMap first; Apple Maps later). This page lists what you will be asked for, so you can prepare. Nothing here works yet, and every setting name below is a placeholder.',
    '“照片”将有地图视图和按地点分组。地图需要地图服务商（先支持 Google 地图和高德地图，Apple 地图稍后）的密钥。本页列出届时需要你提供的东西，方便你提前准备。目前这里的一切都还不能用，下面所有设置名都只是占位。',
  ],
  blurb: ['Map keys for Photos. Planned (R-099): placeholders only, nothing works yet.', '“照片”地图所需的密钥。已规划（R-099）：只有占位内容，暂时都不能用。'],
  availability: 'coming',
  approvedBy: ['R-099'],
  status: {
    title: ['Coming, not built yet', '即将推出，尚未实现'],
    text: [
      'Requirement R-099 is planned and not built. This page will be completed, with the final setting names and a check, when the feature ships. Grouping photos by place will work without any map key; only the map itself needs one.',
      '需求 R-099 已规划但尚未实现。功能上线时，本页会补全最终的设置名和检查方法。按地点分组不需要任何地图密钥，只有地图本身需要。',
    ],
  },
  sections: [
    {
      id: 'before',
      title: ['What it is for, and what stays private', '用途，以及哪些信息保持私密'],
      blocks: [
        {
          list: [
            ['The map shows your photos as pins on a map. Only the browser of the person looking loads the map tiles from the provider and places the pins itself.', '地图把照片显示为地图上的图钉。只有查看者的浏览器会从服务商加载地图图块并自己放置图钉。'],
            ['The box never sends photo coordinates to any third party. Settings will say this in one sentence before the map is first turned on.', '设备绝不会把照片坐标发给任何第三方。第一次打开地图之前，“设置”里会用一句话说明这一点。'],
            ['The map only appears once you have configured at least one provider. Apple Maps waits until the Apple Developer membership is active again.', '只有配置了至少一个服务商，地图才会出现。Apple 地图要等 Apple 开发者会员资格重新生效后再做。'],
          ],
        },
      ],
    },
    {
      id: 'get',
      title: ['Get it from the provider', '在服务商一侧获取'],
      steps: [
        {
          title: ['Google Maps: a browser key', 'Google 地图：浏览器密钥'],
          body: [
            ['A key for the Maps JavaScript API, created in the Google Cloud console. A browser key is visible to anyone who opens the page, so it must be restricted to your own addresses (HTTP referrer restriction). Google may bill for map loads, so watch the usage limits; using it will need your approval first.', '在 Google Cloud 控制台创建 Maps JavaScript API 的密钥。浏览器密钥任何打开页面的人都看得到，所以必须限制只能在你自己的地址上使用（HTTP 引荐来源限制）。Google 可能按地图加载次数收费，请留意用量上限；使用前需要先得到你的批准。'],
            ['Restrict it to the addresses you open the box from. Like Firebase, a bare IP address on your home network is often not accepted as a referrer: open the box by a name instead.', '把它限制在你打开设备所用的地址上。和 Firebase 一样，家庭网络里的纯 IP 地址通常不被接受为来源：请改用名字打开设备。'],
          ],
        },
        {
          title: ['AMap (高德): a key and a security code', '高德地图：密钥和安全密钥'],
          body: [
            ['AMap gives a web key and a security code. The key may be in the page like Google’s; the security code is a secret and stays on the box, used through a server-side proxy, never in the page.', '高德会给出一个 Web 密钥和一个安全密钥。密钥可以像 Google 的一样出现在页面里；安全密钥是秘密，只留在设备上，通过服务端代理使用，绝不进入页面。'],
          ],
        },
      ],
    },
    {
      id: 'put',
      title: ['Put it on the box', '放到设备上'],
      secret: true,
      blocks: [
        lockFile('maps.env'),
        ['The setting names are not fixed yet. Expect one line per value, something like this (placeholders, not final):', '设置名尚未确定。大致是每个值一行，类似这样（占位符，非最终）：'],
        { code: ['<to-be-fixed: Google Maps browser key>=<your-browser-key>', '<to-be-fixed: AMap key>=<your-amap-key>', '<to-be-fixed: AMap security code>=<your-amap-security-code>'] },
        ['The box starts normally without this file. How to load it is the same as for the other files: see [Settings files and how to load them](setup:env-files).', '没有这个文件，设备也能正常启动。加载方法和其他文件一样：见[设置文件与加载方法](setup:env-files)。'],
      ],
    },
    {
      id: 'check',
      title: ['Check it works', '检查是否正常'],
      blocks: [['To be written when the feature ships. Expect: a Map view in Photos, and, when both providers are configured, a choice between them in Settings.', '功能上线时补写。预期：“照片”里出现“地图”视图；两个服务商都配置后，可以在“设置”里选择用哪一个。']],
    },
    {
      id: 'fails',
      title: ['If it fails', '失败了怎么办'],
      blocks: [['To be written when the feature ships.', '功能上线时补写。']],
    },
  ],
};
