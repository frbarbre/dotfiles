const API = "https://api.github.com/repos/frbarbre/dotfiles/contents/scriptable"
const fm = FileManager.local()
const dir = module.filename.replace(/\/[^/]+$/, "")

async function sync() {
  const req = new Request(API)
  req.headers = { Accept: "application/vnd.github+json" }
  const files = await req.loadJSON()
  if (!Array.isArray(files)) throw new Error(files.message ?? "Unexpected GitHub response")
  const names = []
  for (const f of files) {
    if (f.type !== "file" || !f.name.endsWith(".js")) continue
    const r = new Request(f.download_url)
    const code = await r.loadString()
    if (r.response.statusCode !== 200) continue
    fm.writeString(fm.joinPath(dir, f.name), code)
    names.push(f.name.replace(/\.js$/, ""))
  }
  return names
}

let names = []
let status
try {
  names = await sync()
  status = `Synced ${names.length} scripts`
} catch (e) {
  status = `Sync failed: ${e.message}`
}

if (config.runsInWidget) {
  const w = new ListWidget()
  w.backgroundColor = new Color("#1C1C1E")
  const title = w.addText("GitHub Sync")
  title.font = Font.boldSystemFont(13)
  title.textColor = Color.white()
  w.addSpacer(4)
  const s = w.addText(status)
  s.font = Font.systemFont(11)
  s.textColor = new Color("#8E8E93")
  const df = new DateFormatter()
  df.useShortTimeStyle()
  const t = w.addText(df.string(new Date()))
  t.font = Font.systemFont(9)
  t.textColor = new Color("#8E8E93")
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000)
  Script.setWidget(w)
} else {
  const a = new Alert()
  a.title = status
  a.message = names.join("\n")
  a.addAction("OK")
  await a.present()
}
Script.complete()
