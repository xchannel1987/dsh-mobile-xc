#!/usr/bin/env node
/* 验证：移动端隐藏面板入口的「取消固定」图钉（.hHd-Xa_panelUnpin）
 * 真实 CSS 跑 Chromium：vendor CSS 取自已安装 dsh-client-ui-sidebar bundle 的 css 模板，
 * 插件 CSS 取自 src/client/styles/misc.css.ts 的 MISC_CSS（与构建同源）。
 *  ① 390 + 插件：图钉 display:none、不占位、入口 40x40、右上角命中行按钮
 *  ② 390 无插件（对照）：图钉可见且命中图钉（证明误触真实存在）
 *  ③ 1440 + 插件：图钉仍按 vendor 显示
 */
import { spawn } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

const VENDOR = "C:/Users/zhiqiang.jiang/AppData/Roaming/npm/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-sidebar/lib/client.js"
const BT = String.fromCharCode(96)

function findBrowser() {
  const c = [process.env.DSH_PROBE_CHROME,
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Google/Chrome/Application/chrome.exe"].filter(Boolean)
  for (const x of c) if (existsSync(x)) return x
  throw new Error("no browser")
}

const vendorText = readFileSync(VENDOR, "utf8")
const marker = "const css=" + BT
const cssStart = vendorText.indexOf(marker)
if (cssStart < 0) throw new Error("vendor css literal not found")
let i = cssStart + marker.length
let vendorCss = ""
for (; i < vendorText.length; i++) {
  if (vendorText[i] === BT && vendorText[i - 1] !== String.fromCharCode(92)) break
  vendorCss += vendorText[i]
}

const misc = await import(pathToFileURL(resolve("src/client/styles/misc.css.ts")).href)
const pluginCss = misc.MISC_CSS
if (!pluginCss.includes(".hHd-Xa_panelList .hHd-Xa_panelUnpin")) throw new Error("pin rule missing from MISC_CSS")

const HEAD = "<!doctype html><html><head><meta charset=utf-8>"
const ROW1 = "<div class=\"hHd-Xa_panelEntry hHd-Xa_panelEntryWide\"><button type=button class=\"hHd-Xa_panelRow\" aria-label=\"插件\"><span class=\"hHd-Xa_panelGlyph\"><svg width=18 height=18><circle cx=9 cy=9 r=8/></svg></span><span class=\"hHd-Xa_panelTitle hHd-Xa_wide\">插件</span></button></div>"
const ROW2 = "<div class=\"hHd-Xa_panelEntry hHd-Xa_panelEntryWide\"><button type=button class=\"hHd-Xa_panelRow\" aria-label=\"自动化任务\"><span class=\"hHd-Xa_panelGlyph\"><svg width=18 height=18><circle cx=9 cy=9 r=8/></svg></span><span class=\"hHd-Xa_panelTitle hHd-Xa_wide\">自动化任务</span></button><button type=button class=\"hHd-Xa_panelUnpin\" aria-label=\"从侧边栏取消固定自动化任务\"><svg width=14 height=14><circle cx=7 cy=7 r=6/></svg></button></div>"

function buildHtml(withPlugin) {
  return HEAD
    + "<style>" + vendorCss + "</style>"
    + (withPlugin ? "<style>" + pluginCss + "</style>" : "")
    + "</head><body style=\"margin:0\">"
    + "<nav class=\"hHd-Xa_panelList\" aria-label=\"全局面板\">" + ROW1 + ROW2 + "</nav>"
    + "</body></html>"
}

const PROBE = [
  "(function() {",
  "  var entries = [].slice.call(document.querySelectorAll(\".hHd-Xa_panelEntry\"));",
  "  var entry = entries.filter(function(e){ return e.querySelector(\".hHd-Xa_panelUnpin\") })[0];",
  "  var row = entry.querySelector(\".hHd-Xa_panelRow\");",
  "  var pin = entry.querySelector(\".hHd-Xa_panelUnpin\");",
  "  var rr = row.getBoundingClientRect();",
  "  var pr = pin.getBoundingClientRect();",
  "  var cs = getComputedStyle(pin);",
  "  function at(x, y) { var el = document.elementFromPoint(x, y); var p = el && el.closest ? el.closest(\".hHd-Xa_panelUnpin\") : null; return p ? \"PIN\" : (el ? el.tagName : \"none\") }",
  "  return { rowW: Math.round(rr.width), rowH: Math.round(rr.height), pinDisplay: cs.display, pinOpacity: cs.opacity, pinW: Math.round(pr.width), pinH: Math.round(pr.height), pinX: Math.round(pr.x - rr.x), pinY: Math.round(pr.y - rr.y), hitCenterRight: at(rr.x + rr.width * 0.78, rr.y + rr.height * 0.3), hitTopRight: at(rr.x + rr.width - 10, rr.y + 10) }",
  "})()"
].join("")

async function waitPort(port, ms) { const t0 = Date.now(); for (;;) { try { const r = await fetch("http://127.0.0.1:" + port + "/json/version"); if (r.ok) return } catch {} if (Date.now() - t0 > ms) throw new Error("timeout"); await new Promise(r => setTimeout(r, 200)) } }

const results = []
const check = (label, ok, detail) => { results.push(ok); console.log((ok ? "PASS" : "FAIL") + "  " + label + (detail ? "  [" + detail + "]" : "")) }

const port = 9900 + Math.floor(Math.random() * 90)
const child = spawn(findBrowser(), ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--remote-debugging-port=" + port, "--user-data-dir=" + mkdtempSync(join(tmpdir(), "dsh-xc-pin-")), "about:blank"], { stdio: "ignore" })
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
  const run = async (width, withPlugin) => {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 2, mobile: width < 1024 })
    await send("Page.setDocumentContent", { frameId, html: buildHtml(withPlugin) })
    await new Promise(r => setTimeout(r, 500))
    return await evalJs(PROBE)
  }
  console.log("vendor css bytes:", vendorCss.length, "| plugin css bytes:", pluginCss.length)
  const m = await run(390, true)
  console.log("① 390 + plugin:", JSON.stringify(m))
  check("390px 图钉被隐藏（display:none）", m.pinDisplay === "none", "display=" + m.pinDisplay)
  check("390px 图钉不占位（0 宽）", m.pinW === 0, m.pinW + "x" + m.pinH)
  check("390px 入口仍是 40x40 图标按钮", m.rowW === 40 && m.rowH === 40, m.rowW + "x" + m.rowH)
  check("390px 右上角命中行按钮而非图钉", m.hitCenterRight !== "PIN" && m.hitTopRight !== "PIN", m.hitCenterRight + " / " + m.hitTopRight)
  const c = await run(390, false)
  console.log("② 390 无插件（对照）:", JSON.stringify(c))
  check("对照：图钉压在入口右上角", c.pinW === 28 && c.pinY <= 4, "pin=" + c.pinW + "x" + c.pinH + " @" + c.pinX + "," + c.pinY)
  check("对照：该热区原本命中图钉（误触来源）", c.hitCenterRight === "PIN" || c.hitTopRight === "PIN", c.hitCenterRight + " / " + c.hitTopRight)
  const d = await run(1440, true)
  console.log("③ 1440 + plugin:", JSON.stringify(d))
  check("桌面图钉保留（不受影响）", d.pinDisplay !== "none" && d.pinW === 28, "display=" + d.pinDisplay + " w=" + d.pinW)
} finally {
  try { ws && ws.close() } catch {}
  try { child.kill() } catch {}
}
const failed = results.filter(x => !x).length
console.log(failed === 0 ? "ALL PASS (" + results.length + ")" : failed + " FAILED")
process.exit(failed === 0 ? 0 : 1)