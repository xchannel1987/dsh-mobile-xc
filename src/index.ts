/**
 * dsh-mobile-xc — Host half（M5：PWA 面）。
 * 经 webServer 精确路由提供，不改任何 vendor 文件：
 *  /sw.js（no-cache，版本更新即时生效）、/manifest.webmanifest（遮蔽 dist 自带那份）、
 *  /pwa/icon-{192,512,180}.png（官方黑鲸鱼栅格化，immutable 缓存）、tapIndex 注入 SW 注册脚本。
 */
import type { Context } from '@deepseek-ai/cordis'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { HEAD_EXTRA, MANIFEST_JSON, SW_SOURCE } from './pwa.ts'
import z from '@deepseek-ai/schemastery'

export const name = 'dsh-mobile-xc'
export const inject = ['webServer'] as const

const ICON_SIZES = ['192', '512', '180'] as const

/**
 * 插件配置命名空间（设置 -> 插件 -> dsh-mobile-xc 配置卡）。
 * DSH >= 0.1.7 起，设置命名空间 id 恒等于「profile 条目 id」，而条目 id 由本插件
 * bundle 补丁 cordis.patch.yml 的 `insert[].id` 决定——两者必须一致（客户端
 * configForms.get(ns) 按此 id 查命名空间），因此该文件里的 id 也必须是 dsh-mobile-xc。
 */
export const XC_SETTINGS_NS = 'dsh-mobile-xc'

/**
 * DSH 0.3.x 的 volatile 配置热更新契约（对齐 dsh-power-xc 0.1.11 的兼容修复）：
 *  - 设置服务只把含 volatile 字段的 Config 投影为可配置命名空间；
 *  - 字段必须用 schemastery >= 3.20 的原生 .volatile()（等价 meta.volatile=true），
 *    宿主 loader 才能识别并写入运行中的 fiber 配置；本插件 0.6.18 及以前打包的是 3.18.1，
 *    宿主虽然会把值写进 profile，但运行期仍停留在旧值（实测：关闭「抽屉图标精简展示」后
 *    约 3 秒又被宿主旧快照推回开启）。0.6.19 起改用 3.20.0 原生 .volatile()，需重启 DSH
 *    让宿主加载新的 lib/index.js 后热更新才生效。
 * 依赖已升级 @deepseek-ai/schemastery ^3.20.0，字段统一写 .default(...).volatile()。
 */

/**
 * 移动端配置 schema：滑动开抽屉 / dshmarket 兼容修复 / PWA / 抽屉刷新按钮 / 页头横向滑动 / 轮次导航 / 抽屉图标精简展示。
 */
export const XcSettings = z.object({
  swipeEnabled: z.boolean().default(true).volatile(),
  dshmarketNavFix: z.boolean().default(true).volatile(),
  pwaEnabled: z.boolean().default(true).volatile(),
  drawerRefresh: z.boolean().default(false).volatile(),
  headerScroll: z.boolean().default(true).volatile(),
  turnRail: z.boolean().default(true).volatile(),
  compactPanelIcons: z.boolean().default(true).volatile(),
})

/**
 * 插件 Config：DSH >= 0.1.7 由宿主插件「导出的 Config」声明设置命名空间
 * （命名空间 id = profile 条目 id = XC_SETTINGS_NS）；旧版 ctx.settings.register
 * 接口已移除，客户端改经 configForms.get(ns) 读写。
 */
export const Config = XcSettings

interface ResFace {
  writeHead(code: number, headers?: Record<string, string>): void
  end(body?: string | Buffer): void
}

interface WsFace {
  register(options: {
    kind: 'exact'
    path: string
    handler: (req: unknown, res: ResFace) => void
  }): void
  tapIndex(fn: (html: string) => string): void
}

/** 以 effect 生命周期注册路由（回调恒返回 disposer，满足 cordis SyncEffect）。 */
const route = (effect: Context['effect'], label: string, fn: () => void): void => {
  effect(() => {
    fn()
    return () => {}
  }, label)
}

const readIcon = (size: string) =>
  readFile(fileURLToPath(new URL('../assets/pwa/icon-' + size + '.png', import.meta.url)))

export function apply(ctx: Context): void {
  // 设置命名空间由导出的 Config（volatile 字段）+ bundle 补丁的条目 id 声明，
  // 无需运行时注册（DSH >= 0.1.7 已移除 ctx.settings.register）。
  // 客户端经 configForms.get('dsh-mobile-xc') 读写，见 src/client/index.ts。

  const ws = (ctx as unknown as { webServer?: WsFace }).webServer
  if (ws === undefined) return
  const effect = ctx.effect.bind(ctx)

  route(effect, 'dsh-mobile-xc: /sw.js', () => ws.register({
    kind: 'exact',
    path: '/sw.js',
    handler: (_req: unknown, res: ResFace) => {
      res.writeHead(200, {
        'content-type': 'text/javascript; charset=utf-8',
        'cache-control': 'no-cache',
      })
      res.end(SW_SOURCE)
    },
  }))

  route(effect, 'dsh-mobile-xc: /manifest.webmanifest', () => ws.register({
    kind: 'exact',
    path: '/manifest.webmanifest',
    handler: (_req: unknown, res: ResFace) => {
      res.writeHead(200, { 'content-type': 'application/manifest+json' })
      res.end(MANIFEST_JSON)
    },
  }))

  for (const size of ICON_SIZES) {
    route(effect, 'dsh-mobile-xc: /pwa/icon-' + size + '.png', () => ws.register({
      kind: 'exact',
      path: '/pwa/icon-' + size + '.png',
      handler: async (_req: unknown, res: ResFace) => {
        try {
          const body = await readIcon(size)
          res.writeHead(200, {
            'content-type': 'image/png',
            'cache-control': 'public, max-age=31536000, immutable',
          })
          res.end(body)
        } catch {
          res.writeHead(404)
          res.end()
        }
      },
    }))
  }

  route(effect, 'dsh-mobile-xc: pwa index tap', () => ws.tapIndex((html: string) => {
    if (html.includes('data-dsh-xc-pwa')) return html
    if (!html.includes('</head>')) return html + HEAD_EXTRA
    return html.replace('</head>', HEAD_EXTRA + '</head>')
  }))
}