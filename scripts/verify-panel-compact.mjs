#!/usr/bin/env node
/* 验证：抽屉面板入口「图标精简展示」开关（config.compactPanelIcons / html[data-xc-panel-compact]）
 *
 * 用真实 CSS 跑 Chromium：
 *   - vendor 侧栏 CSS：从已安装 dsh-client-ui-sidebar 的 bundle 提取 SidebarRoot.module.css
 *   - vendor 工作区 CSS：从 dsh-client-ui-workspace bundle 提取全部 module.css（行高亮/对齐参照）
 *   - 插件 CSS：import src/client/styles/misc.css.ts 的 MISC_CSS（与构建产物同源）
 * DOM 按 dsh 0.3.x vendor 渲染结构建模：panelRow = glyph + title + trailing（空 span）；
 * 可取消固定的入口另有绝对定位的 panelUnpin；「更多」无 trailing/pin；工作区含 projectRow。
 *
 * 断言：
 *  ① 390px 精简开（默认）：三入口仍一行 40x40 图标钮；16px 图标左缘 = 工作区文件夹图标左缘 20px
 *     （修复前 trailing 的 min-width:31px 把图标推到 7.5px）；文字/trailing/图钉全部隐藏；
 *     点三入口右上角热区都命中行按钮并触发各自 click，图钉点击计数为 0。
 *  ② 390px 精简关（无属性）：恢复 vendor 默认整行图标+文字（宽行、标题可见），图钉照 vendor 显示。
 *  ③ 1023px 精简开仍生效；1440px 带属性也保持 vendor 整行原状（桌面零影响）。
 */
import { spawn } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync } from "node:fs"
import { tmpdir, homedir } from "node:os"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

const BT = String.fromCharCode(96)
const DSH_PKGS = process.env.DSH_PROBE_PACKAGES || join(process.env.APPDATA || join(homedir(), "AppData", "Roaming"), "npm", "node_modules", "@deepseek-ai", "dsh", "node_modules", "@deepseek-ai")
const SIDEBAR_JS = join(DSH_PKGS, "dsh-client-ui-sidebar", "lib", "client.js")
const WORKSPACE_JS = join(DSH_PKGS, "dsh-client-ui-workspace", "lib", "client.js")

function extractModuleCss(text, key) {
  const s = text.indexOf(key)
  if (s < 0) throw new Error("css module not found: " + key)
  const marker = "text:context=>" + BT
  const p = text.indexOf(marker, s)
  if (p < 0 || p - s > 600) throw new Error("css template not found: " + key)
  let i = p + marker.length, out = ""
  for (; i < text.length; i++) { if (text[i] === BT && text[i - 1] !== String.fromCharCode(92)) break; out += text[i] }
  return out
}
function extractAllModuleCss(text) {
  const re = /"([^"]+\.module\.css)":\{text:context=>/g
  let out = "", m
  while ((m = re.exec(text))) out += "\n" + extractModuleCss(text, m[0].slice(0, -":{text:context=>".length))
  return out
}

const sidebarCss = extractModuleCss(readFileSync(SIDEBAR_JS, "utf8"), '"src/client/SidebarRoot.module.css"')
const workspaceCss = extractAllModuleCss(readFileSync(WORKSPACE_JS, "utf8"))
const misc = await import(pathToFileURL(resolve("src/client/styles/misc.css.ts")).href)
const pluginCss = misc.MISC_CSS
for (const rule of [
  "html[data-xc-panel-compact] .hHd-Xa_panelList {",
  "html[data-xc-panel-compact] .hHd-Xa_panelList .hHd-Xa_panelTrailing {",
  "html[data-xc-panel-compact] .hHd-Xa_panelList .hHd-Xa_panelUnpin {",
]) { if (!pluginCss.includes(rule)) throw new Error("compact rule missing from MISC_CSS: " + rule) }

function findBrowser() {
  const c = [process.env.DSH_PROBE_CHROME, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"].filter(Boolean)
  for (const x of c) if (existsSync(x)) return x
  throw new Error("no browser")
}
async function waitPort(port, ms) { const t0 = Date.now(); for (;;) { try { const r = await fetch("http://127.0.0.1:" + port + "/json/version"); if (r.ok) return } catch {} if (Date.now() - t0 > ms) throw new Error("timeout"); await new Promise(r => setTimeout(r, 200)) } }

const SVG = "<svg width=16 height=16 viewBox=\"0 0 16 16\" aria-hidden=true><rect x=1 y=1 width=14 height=14 rx=3 /></svg>"
const TRAIL = "<span class=\"hHd-Xa_panelTrailing\" id=\"t\"></span>"
const rowHtml = (label, extra = "") => "<button type=button class=\"hHd-Xa_panelRow\" aria-label=\"" + label + "\"><span class=\"hHd-Xa_panelGlyph\" aria-hidden=true>" + SVG + "</span><span class=\"hHd-Xa_panelTitle hHd-Xa_wide\">" + label + "</span>" + extra + "</button>"
const entry = (inner) => "<div class=\"hHd-Xa_panelEntry hHd-Xa_panelEntryWide\">" + inner + "</div>"
const PIN = "<button type=button class=\"hHd-Xa_panelUnpin\" aria-label=\"从侧边栏取消固定自动化任务\"><svg width=14 height=14><circle cx=7 cy=7 r=6 /></svg></button>"
const panels = "<nav class=\"hHd-Xa_panelList\" aria-label=\"全局面板\">"
  + entry(rowHtml("插件", TRAIL))
  + entry(rowHtml("自动化任务", TRAIL) + PIN)
  + "<div class=\"hHd-Xa_moreAnchor\">" + rowHtml("更多") + "</div>"
  + "</nav>"
const workspaces = "<div class=\"hHd-Xa_regionArea\"><div class=\"bhn1Oq_root\"><div class=\"bhn1Oq_listArea\"><div class=\"bhn1Oq_treeBody bhn1Oq_wide\"><div class=\"bhn1Oq_list\" role=tree>"
  + "<div class=\"bhn1Oq_groupSection\" style=\"--dsh-workspace-indent:0px\"><div class=\"YDXeBa_projectRow\" role=treeitem aria-expanded=true>"
  + "<span class=\"YDXeBa_slot YDXeBa_folder\">" + SVG + "</span><span class=\"YDXeBa_projectText\"><span class=\"YDXeBa_title\">dsh-mobile-xc</span></span>"
  + "<span class=\"YDXeBa_rowActions\"><button class=\"YDXeBa_iconButton\" aria-label=new>" + SVG + "</button></span></div></div>"
  + "</div></div></div></div></div></div>"
function buildHtml({ plugin = true, compact = false } = {}) {
  return [
    "<!doctype html><html" + (compact ? " data-xc-panel-compact" : "") + "><head><meta charset=utf-8>",
    "<style>" + sidebarCss + "</style>",
    "<style>" + workspaceCss + "</style>",
    "<style>html,body{margin:0;height:100%;font:14px system-ui}.hHd-Xa_root{width:320px;height:844px;--dsw-alias-label-primary:#111;--dsw-alias-label-tertiary:#777}.YDXeBa_slot svg{display:block}</style>",
    plugin ? "<style>" + pluginCss + "</style>" : "",
    "</head><body><div class=\"hHd-Xa_root\"><div class=\"hHd-Xa_scrollRegion\"><div class=\"hHd-Xa_scrollArea\">" + panels + workspaces,
    "<script>window.__hits={rows:{},pins:0};[].slice.call(document.querySelectorAll(\".hHd-Xa_panelRow\")).forEach(function(r){r.addEventListener(\"click\",function(){var l=r.getAttribute(\"aria-label\");window.__hits.rows[l]=(window.__hits.rows[l]||0)+1})});[].slice.call(document.querySelectorAll(\".hHd-Xa_panelUnpin\")).forEach(function(p){p.addEventListener(\"click\",function(e){e.stopPropagation();window.__hits.pins++})});</script>",
    "</div></div></div></body></html>"
  ].join("\n")
}

const PROBE = [
  "(function(){",
  "function box(el){ if(!el) return null; var r=el.getBoundingClientRect(); return {x:+r.x.toFixed(1), right:+r.right.toFixed(1), y:+r.y.toFixed(1), w:+r.width.toFixed(1), h:+r.height.toFixed(1), cx:+(r.x+r.width/2).toFixed(1)} }",
  "function disp(el){ return el ? getComputedStyle(el).display : \"absent\" }",
  "var rows=[].slice.call(document.querySelectorAll(\".hHd-Xa_panelList .hHd-Xa_panelRow\"));",
  "var ws=document.querySelector(\".YDXeBa_projectRow\");",
  "return {",
  "  hover: matchMedia(\"(hover:hover)\").matches,",
  "  rows: rows.map(function(r){ var b=box(r); var pin=r.parentElement.querySelector(\".hHd-Xa_panelUnpin\"); var t=r.querySelector(\".hHd-Xa_panelTitle\"); var tr=r.querySelector(\".hHd-Xa_panelTrailing\"); var hitEl=document.elementFromPoint(b.right-10,b.y+10); return { label:r.getAttribute(\"aria-label\"), btn:b, glyph:box(r.querySelector(\".hHd-Xa_panelGlyph\")), titleDisplay:disp(t), titleW:box(t).w, trailingDisplay:disp(tr), trailingW:tr?box(tr).w:0, pinDisplay:disp(pin), pinW:pin?box(pin).w:0, hitRight: hitEl&&hitEl.closest&&hitEl.closest(\".hHd-Xa_panelUnpin\")?\"PIN\":\"ROW\" } }),",
  "  ws: { row:box(ws), folder:box(ws.querySelector(\".YDXeBa_folder\")), title:box(ws.querySelector(\".YDXeBa_title\")) },",
  "  hits: JSON.parse(JSON.stringify(window.__hits))",
  "}",
  "})()"
].join("")

const results = []
const check = (label, ok, detail = "") => { results.push(ok); console.log((ok ? "PASS" : "FAIL") + "  " + label + (detail ? "  [" + detail + "]" : "")) }
const near = (a, b, eps = 0.6) => Math.abs(a - b) <= eps

const port = 9900 + Math.floor(Math.random() * 90)
const child = spawn(findBrowser(), ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--remote-debugging-port=" + port, "--user-data-dir=" + mkdtempSync(join(tmpdir(), "dsh-xc-panel-")), "about:blank"], { stdio: "ignore" })
let ws = null
try {
  await waitPort(port, 20000)
  const pages = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json()
  ws = new WebSocket(pages.find(t => t.type === "page").webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("ws")) })
  let id = 0
  const pending = new Map()
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id !== undefined) { const f = pending.get(m.id); pending.delete(m.id); f && f(m) } }
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, m => m.error ? rej(new Error(method + ":" + JSON.stringify(m.error))) : res(m.result)); ws.send(JSON.stringify({ id: i, method, params })) })
  const evalJs = async e => (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result?.value
  await send("Runtime.enable"); await send("Page.enable")
  const frameId = (await send("Page.getFrameTree")).frameTree.frame.id
  const load = async (width, opts) => {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 2, mobile: width < 1024 })
    await send("Page.setDocumentContent", { frameId, html: buildHtml(opts) })
    await new Promise(r => setTimeout(r, 450))
    return await evalJs(PROBE)
  }
  const tap = async (x, y) => {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y })
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 })
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 })
    await new Promise(r => setTimeout(r, 120))
  }

  /* ---------- ① 390px 精简开（默认） ---------- */
  const on = await load(390, { plugin: true, compact: true })
  console.log("① 390 compact ON:", JSON.stringify(on))
  const wsFolder = on.ws.folder
  check("390 精简开：三个入口同处一行（y 相同、从左到右）", on.rows.length === 3 && on.rows.every(r => near(r.btn.y, on.rows[0].btn.y)) && on.rows[0].btn.x < on.rows[1].btn.x && on.rows[1].btn.x < on.rows[2].btn.x, on.rows.map(r => r.label + "@" + r.btn.x).join(" "))
  check("390 精简开：入口为 40x40 方形图标按钮", on.rows.every(r => near(r.btn.w, 40) && near(r.btn.h, 40)), on.rows.map(r => r.btn.w + "x" + r.btn.h).join(" "))
  check("390 精简开：按钮互不重叠且间距 8px", on.rows.every((r, i) => i === 0 || near(r.btn.x - on.rows[i - 1].btn.right, 8)), on.rows.map(r => r.btn.x + ".." + r.btn.right).join(" "))
  check("390 精简开：首图标左缘与工作区文件夹图标左缘对齐（20px），三图标 16px 等距排列", near(on.rows[0].glyph.x, wsFolder.x) && on.rows.every(r => near(r.glyph.w, 16)) && on.rows.every((r, i) => i === 0 || near(r.glyph.x - on.rows[i - 1].glyph.x, 48)), "icons=" + on.rows.map(r => r.glyph.x).join(",") + " wsFolder=" + wsFolder.x)
  check("390 精简开：首图标中心与工作区文件夹图标中心对齐（28px）", near(on.rows[0].glyph.cx, wsFolder.cx), "cx=" + on.rows.map(r => r.glyph.cx).join(",") + " wsCx=" + wsFolder.cx)
  check("390 精简开：文字、trailing、图钉全部隐藏", on.rows.every(r => r.titleDisplay === "none" && r.trailingDisplay === "none" && r.pinDisplay === "none" || r.pinDisplay === "absent"), JSON.stringify(on.rows.map(r => [r.label, r.titleDisplay, r.trailingDisplay, r.pinDisplay])))
  check("390 精简开：右上角热区命中行按钮而非图钉", on.rows.every(r => r.hitRight === "ROW"), on.rows.map(r => r.label + ":" + r.hitRight).join(" "))
  for (const i of [0, 1, 2]) {
    const r = on.rows[i]
    await tap(r.btn.right - 10, r.btn.y + 10)
  }
  const hitsOn = await evalJs("JSON.parse(JSON.stringify(window.__hits))")
  check("390 精简开：真实点击三入口右上角都触发各自按钮、图钉 0 次", hitsOn.pins === 0 && hitsOn.rows["插件"] === 1 && hitsOn.rows["自动化任务"] === 1 && hitsOn.rows["更多"] === 1, JSON.stringify(hitsOn))

  /* ---------- ② 390px 精简关（无属性） ---------- */
  const off = await load(390, { plugin: true, compact: false })
  console.log("② 390 compact OFF:", JSON.stringify(off))
  check("390 精简关：恢复 vendor 整行宽（>=200px，非 40px 方形）", off.rows.every(r => r.btn.w >= 200), off.rows.map(r => r.btn.w).join(","))
  check("390 精简关：文字标题恢复显示", off.rows.every(r => r.titleDisplay !== "none" && r.titleW > 0), off.rows.map(r => r.titleDisplay + "/" + r.titleW).join(" "))
  const offAuto = off.rows.find(r => r.label === "自动化任务")
  check("390 精简关：图钉恢复 vendor 显示（28px）", offAuto.pinDisplay !== "none" && near(offAuto.pinW, 28), offAuto.pinDisplay + " w=" + offAuto.pinW)
  check("390 精简关：图标仍与工作区对齐（vendor 原本即对齐）", off.rows.every(r => near(r.glyph.x, wsFolder.x)), off.rows.map(r => r.glyph.x).join(","))

  /* ---------- ③ 断点：1023 生效 / 1440 桌面零影响 ---------- */
  const edge = await load(1023, { plugin: true, compact: true })
  check("1023 精简开仍生效：40x40 + 首图标对齐工作区 + 图钉隐藏", edge.rows.every(r => near(r.btn.w, 40) && near(r.btn.h, 40)) && near(edge.rows[0].glyph.x, edge.ws.folder.x) && near(edge.rows[0].glyph.cx, edge.ws.folder.cx) && edge.rows.every(r => r.pinDisplay === "none" || r.pinDisplay === "absent"), edge.rows.map(r => r.btn.w + "@" + r.glyph.x + "/pin=" + r.pinDisplay).join(" "))
  const desk = await load(1440, { plugin: true, compact: true })
  console.log("③ 1440 compact attr:", JSON.stringify(desk))
  check("1440 桌面带属性也不受影响：vendor 整行 + 文字 + 图钉", desk.rows.every(r => r.btn.w >= 200 && r.titleDisplay !== "none") && desk.rows.find(r => r.label === "自动化任务").pinDisplay !== "none", desk.rows.map(r => r.btn.w + "/" + r.titleDisplay).join(" "))
} finally {
  try { ws && ws.close() } catch {}
  try { child.kill() } catch {}
}
const failed = results.filter(x => !x).length
console.log(failed === 0 ? "ALL PASS (" + results.length + ")" : failed + " FAILED")
process.exit(failed === 0 ? 0 : 1)
