try { await importModule("GitHub Sync").sync() } catch (e) {}

const TICKERS = ["NVDA", "MSFT", "GOOGL", "META", "AMZN", "AVGO"]
const BG = new Color("#E6DEFF")
const INK = new Color("#1F1147")
const MUTED = new Color("#6E5FA6")
const UP = { fg: new Color("#0E6B32"), bg: new Color("#C9F0D6"), line: new Color("#1F9D55") }
const DOWN = { fg: new Color("#A1231B"), bg: new Color("#FFD6D2"), line: new Color("#E5484D") }

const LAYOUTS = {
  small: { count: 4, font: 13, price: false, spark: null, pill: 64, gap: 5 },
  medium: { count: 6, font: 12, price: true, spark: new Size(64, 14), pill: 62, gap: 1 },
  large: { count: 6, font: 15, price: true, spark: new Size(92, 22), pill: 72, gap: 9, hero: true },
}

async function fetchQuote(symbol) {
  try {
    const req = new Request(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?range=1d&interval=15m`)
    req.headers = { "User-Agent": "Mozilla/5.0" }
    const r = (await req.loadJSON()).chart.result[0]
    const price = r.meta.regularMarketPrice
    const prev = r.meta.chartPreviousClose ?? r.meta.previousClose
    const closes = (r.indicators.quote[0].close ?? []).filter(v => v != null)
    return { symbol, price, prev, closes, change: ((price - prev) / prev) * 100 }
  } catch (e) {
    return { symbol, price: null }
  }
}

const tone = change => (change >= 0 ? UP : DOWN)
const pct = change => `${change >= 0 ? "+" : ""}${change.toFixed(2)}%`

function sparkline(q, size) {
  const ctx = new DrawContext()
  ctx.size = size
  ctx.opaque = false
  ctx.respectScreenScale = true
  const pts = q.closes.length > 1 ? q.closes : [q.prev, q.price]
  const lo = Math.min(q.prev, ...pts)
  const hi = Math.max(q.prev, ...pts)
  const y = v => 2 + (1 - (v - lo) / (hi - lo || 1)) * (size.height - 4)
  ctx.setFillColor(new Color(INK.hex, 0.15))
  ctx.fillRect(new Rect(0, y(q.prev), size.width, 1))
  const path = new Path()
  pts.forEach((v, i) => {
    const p = new Point((i / (pts.length - 1)) * size.width, y(v))
    i ? path.addLine(p) : path.move(p)
  })
  ctx.addPath(path)
  ctx.setStrokeColor(tone(q.change).line)
  ctx.setLineWidth(1.5)
  ctx.strokePath()
  return ctx.getImage()
}

function addText(stack, text, font, color) {
  const t = stack.addText(text)
  t.font = font
  t.textColor = color
  return t
}

function addPill(stack, q, layout) {
  const pill = stack.addStack()
  pill.size = new Size(layout.pill, 0)
  pill.backgroundColor = tone(q.change).bg
  pill.cornerRadius = 8
  pill.setPadding(1, 0, 1, 0)
  pill.addSpacer()
  addText(pill, pct(q.change), Font.boldMonospacedSystemFont(layout.font - 1), tone(q.change).fg)
  pill.addSpacer()
}

function addHeader(w) {
  const h = w.addStack()
  h.centerAlignContent()
  addText(h, "AI stocks", Font.boldSystemFont(15), INK)
  h.addSpacer()
  const df = new DateFormatter()
  df.useShortTimeStyle()
  addText(h, df.string(new Date()), Font.mediumSystemFont(11), MUTED)
}

function addHero(w, quotes) {
  const valid = quotes.filter(q => q.price !== null)
  if (!valid.length) return
  const avg = valid.reduce((s, q) => s + q.change, 0) / valid.length
  const up = valid.filter(q => q.change >= 0).length

  const hero = w.addStack()
  hero.bottomAlignContent()
  const left = hero.addStack()
  left.layoutVertically()
  addText(left, "Average today", Font.mediumSystemFont(12), MUTED)
  addText(left, pct(avg), Font.boldSystemFont(42), tone(avg).fg)
  hero.addSpacer()
  const right = hero.addStack()
  right.layoutVertically()
  addText(right, `${up} up`, Font.boldSystemFont(13), UP.fg)
  addText(right, `${valid.length - up} down`, Font.boldSystemFont(13), DOWN.fg)
}

function addRow(w, q, layout) {
  const row = w.addStack()
  row.centerAlignContent()
  row.url = `https://finance.yahoo.com/quote/${q.symbol}`
  addText(row, q.symbol, Font.boldSystemFont(layout.font), INK)
  row.addSpacer()
  if (q.price === null) {
    addText(row, "—", Font.mediumMonospacedSystemFont(layout.font), MUTED)
    return
  }
  if (layout.spark) {
    row.addImage(sparkline(q, layout.spark)).imageSize = layout.spark
    row.addSpacer(8)
  }
  if (layout.price) {
    const price = row.addStack()
    price.size = new Size(layout.font * 5, 0)
    price.addSpacer()
    addText(price, q.price.toFixed(2), Font.mediumMonospacedSystemFont(layout.font), INK)
    row.addSpacer(8)
  }
  addPill(row, q, layout)
}

async function buildWidget() {
  const family = config.widgetFamily ?? "large"
  const layout = LAYOUTS[family] ?? LAYOUTS.medium
  const quotes = await Promise.all(TICKERS.slice(0, layout.count).map(fetchQuote))

  const w = new ListWidget()
  w.backgroundColor = BG
  w.setPadding(12, 14, 12, 14)
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000)

  addHeader(w)
  w.addSpacer(layout.hero ? 10 : 6)
  if (layout.hero) {
    addHero(w, quotes)
    w.addSpacer(14)
  }
  quotes.forEach((q, i) => {
    if (i) w.addSpacer(layout.gap)
    addRow(w, q, layout)
  })
  w.addSpacer()
  return w
}

const widget = await buildWidget()
if (config.runsInWidget) {
  Script.setWidget(widget)
} else {
  await widget.presentLarge()
}
Script.complete()
