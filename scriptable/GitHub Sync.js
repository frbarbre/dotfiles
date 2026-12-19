const API = "https://api.github.com/repos/frbarbre/dotfiles/contents/scriptable"
const INTERVAL = 30 * 60 * 1000
const fm = FileManager.local()
const dir = module.filename.replace(/\/[^/]+$/, "")
const stamp = fm.joinPath(fm.cacheDirectory(), "github-sync-last")

async function sync({ force = false } = {}) {
  if (!force && fm.fileExists(stamp) && Date.now() - Number(fm.readString(stamp)) < INTERVAL) return null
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
  fm.writeString(stamp, String(Date.now()))
  return names
}

module.exports = { sync }

if (Script.name() === "GitHub Sync") {
  ;(async () => {
    const a = new Alert()
    try {
      const names = await sync({ force: true })
      a.title = `Synced ${names.length} scripts`
      a.message = names.join("\n")
    } catch (e) {
      a.title = "Sync failed"
      a.message = e.message
    }
    a.addAction("OK")
    await a.present()
    Script.complete()
  })()
}
