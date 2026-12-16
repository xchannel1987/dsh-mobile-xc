/**
 * panel-compact — 抽屉面板入口「图标精简展示」的状态层（样式见 styles/misc.css.ts）。
 *
 * 只维护一个 html 属性（不写 inline style）：
 *   html[data-xc-panel-compact]  功能总闸 = config.compactPanelIcons（默认开）
 *     - 存在：≤1023px 下 misc.css 把「插件 / 自动化任务 / 更多」压成一行 40px 纯图标按钮，
 *       隐藏文字、右侧 trailing 与「取消固定」图钉，图标与工作区文件夹图标对齐；
 *     - 缺席：上述规则整体不命中 → 恢复宿主默认三行「图标 + 文字」列表（图钉按 vendor 规则显示）。
 *
 * 属性随 reconciler 周期与配置变化（index.ts 的 onConfigChange → core.note(['*'])）同步；
 * 关闭插件/卸载时摘除，桌面（≥1024px）不命中任何样式、零残留。
 */
import type { ReconcilerTask } from '../core/reconciler-core.ts'
import { getConfig } from '../config.ts'

/** html 级功能总闸属性。 */
export const PANEL_COMPACT_ATTR = 'data-xc-panel-compact'

export function createPanelCompactTask(): ReconcilerTask {
  return {
    name: 'panel-compact',
    scopes: ['*'],
    ensure() {
      const html = document.documentElement
      if (getConfig().compactPanelIcons) html.setAttribute(PANEL_COMPACT_ATTR, '')
      else html.removeAttribute(PANEL_COMPACT_ATTR)
    },
    dispose() {
      document.documentElement.removeAttribute(PANEL_COMPACT_ATTR)
    },
  }
}
