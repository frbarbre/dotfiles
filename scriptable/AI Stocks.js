// AI Stocks — a simple Scriptable widget
try { await importModule("GitHub Sync").sync() } catch (e) {}

const TICKERS = ["NVDA", "MSFT", "GOOGL", "META", "AMZN", "AVGO"]
const GREEN = new Color("#34C759")
const RED = new Color("#FF453A")
const GREY = new Color("#8E8E93")

async function fetchQuote(symbol) {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?range=1d&interval=1d`
    const req = new Request(url)
    req.headers = { "User-Agent": "Mozilla/5.0" }
    const json = await req.loadJSON()
    const meta = json.chart.result[0].meta
    const price = meta.regularMarketPrice
    const prev = meta.chartPreviousClose ?? meta.previousClose
    return { symbol, price, change: ((price - prev) / prev) * 100 }
  } catch (e) {
    return { symbol, price: null, change: null }
  }
}

async function buildWidget() {
  const family = config.widgetFamily ?? "medium"
  const isSmall = family === "small"
  const symbols = isSmall ? TICKERS.slice(0, 5) : TICKERS
  const quotes = await Promise.all(symbols.map(fetchQuote))

  const w = new ListWidget()
  const bg = new LinearGradient()
  bg.colors = [new Color("#1C1C1E"), new Color("#000000")]
  bg.locations = [0, 1]
  w.backgroundGradient = bg
  w.setPadding(12, 14, 12, 14)

  const title = w.addText("AI stocks")
  title.font = Font.boldSystemFont(13)
  title.textColor = Color.white()
  w.addSpacer(6)

  for (const q of quotes) {
    const row = w.addStack()
    row.centerAlignContent()
    const sym = row.addText(q.symbol)
    sym.font = Font.semiboldMonospacedSystemFont(12)
    sym.textColor = Color.white()
    row.addSpacer()
    if (q.price === null) {
      const na = row.addText("—")
      na.font = Font.mediumMonospacedSystemFont(12)
      na.textColor = GREY
    } else {
      if (!isSmall) {
        const p = row.addText(q.price.toFixed(2))
        p.font = Font.mediumMonospacedSystemFont(12)
        p.textColor = Color.white()
        row.addSpacer(10)
      }
      const sign = q.change >= 0 ? "+" : ""
      const c = row.addText(`${sign}${q.change.toFixed(2)}%`)
      c.font = Font.mediumMonospacedSystemFont(12)
      c.textColor = q.change >= 0 ? GREEN : RED
    }
    w.addSpacer(2)
  }

  w.addSpacer()
  const df = new DateFormatter()
  df.useShortTimeStyle()
  const footer = w.addText(`Updated ${df.string(new Date())}`)
  footer.font = Font.systemFont(9)
  footer.textColor = GREY
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000)
  return w
}

const widget = await buildWidget()
if (config.runsInWidget) {
  Script.setWidget(widget)
} else {
  await widget.presentMedium()
}
Script.complete()
