try { await importModule("GitHub Sync").sync() } catch (e) {}

const MAX_SIDE = 700

function titleCase(s) {
  return s.replace(/\b\w/g, c => c.toUpperCase())
}

async function randomDog() {
  const { message: url } = await new Request("https://dog.ceo/api/breeds/image/random").loadJSON()
  const [breed, sub] = url.split("/breeds/")[1].split("/")[0].split("-")
  return { url, label: `🐶 ${titleCase(sub ? `${sub} ${breed}` : breed)}` }
}

async function randomCat() {
  const [cat] = await new Request("https://api.thecatapi.com/v1/images/search?mime_types=jpg,png").loadJSON()
  return { url: cat.url, label: "🐱 Cat" }
}

// Full-size photos can exceed the widget memory limit and blank the widget
function prepare(img) {
  const { width, height } = img.size
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height))
  const w = width * scale
  const h = height * scale
  const ctx = new DrawContext()
  ctx.size = new Size(w, h)
  ctx.opaque = true
  ctx.drawImageInRect(img, new Rect(0, 0, w, h))
  ctx.setFillColor(new Color("#000000", 0.35))
  ctx.fillRect(new Rect(0, h * 0.7, w, h * 0.3))
  return ctx.getImage()
}

async function buildWidget() {
  const w = new ListWidget()
  w.backgroundColor = new Color("#1C1C1E")
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000)

  try {
    const pet = Math.random() < 0.5 ? await randomDog() : await randomCat()
    const img = await new Request(pet.url).loadImage()
    w.backgroundImage = prepare(img)
    w.url = pet.url

    w.addSpacer()
    const label = w.addText(pet.label)
    label.font = Font.boldSystemFont(14)
    label.textColor = Color.white()
    label.shadowColor = new Color("#000000", 0.6)
    label.shadowRadius = 3
  } catch (e) {
    w.addSpacer()
    const err = w.addText("🐾 No pets right now")
    err.font = Font.mediumSystemFont(13)
    err.textColor = new Color("#8E8E93")
    w.addSpacer()
  }
  return w
}

const widget = await buildWidget()
if (config.runsInWidget) {
  Script.setWidget(widget)
} else {
  await widget.presentLarge()
}
Script.complete()
