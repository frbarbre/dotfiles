try { await importModule("GitHub Sync").sync() } catch (e) {}

const BG = new Color("#DCEBFF")
const INK = new Color("#0B2545")
const MUTED = new Color("#4A6A92")
const PILL = new Color("#FFFFFF", 0.7)
const NAMES = ["Mochi", "Biscuit", "Pickle", "Noodle", "Waffles", "Pepper", "Tofu", "Maple", "Bean", "Clementine", "Pudding", "Ziggy", "Olive", "Nugget", "Juniper", "Toast"]

const LAYOUTS = {
  small: { image: new Size(130, 80), name: 16, side: false },
  medium: { image: new Size(126, 126), name: 24, side: true },
  large: { image: new Size(306, 236), name: 26, side: false },
}

function titleCase(s) {
  return s.replace(/\b\w/g, c => c.toUpperCase())
}

// A stalled image host would otherwise outlast the widget's run time and blank it
function request(url) {
  const req = new Request(url)
  req.timeoutInterval = 10
  return req
}

function nameFor(url) {
  let h = 0
  for (const c of url) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return NAMES[h % NAMES.length]
}

async function randomDog() {
  const { message: url } = await request("https://dog.ceo/api/breeds/image/random").loadJSON()
  const [breed, sub] = url.split("/breeds/")[1].split("/")[0].split("-")
  return { url, kind: "🐶 Dog", breed: titleCase(sub ? `${sub} ${breed}` : breed) }
}

async function randomCat() {
  const [cat] = await request("https://api.thecatapi.com/v1/images/search?mime_types=jpg,png").loadJSON()
  return { url: cat.url, kind: "🐱 Cat", breed: "House cat" }
}

// Crops to fill and downsizes, since full-size photos can exceed the widget memory limit
function cover(img, size) {
  const { width, height } = img.size
  const s = Math.max(size.width / width, size.height / height)
  const ctx = new DrawContext()
  ctx.size = size
  ctx.respectScreenScale = true
  ctx.drawImageInRect(img, new Rect((size.width - width * s) / 2, (size.height - height * s) / 2, width * s, height * s))
  return ctx.getImage()
}

function addText(stack, text, font, color) {
  const t = stack.addText(text)
  t.font = font
  t.textColor = color
  t.lineLimit = 1
  t.minimumScaleFactor = 0.7
  return t
}

function addPill(stack, text) {
  const pill = stack.addStack()
  pill.backgroundColor = PILL
  pill.cornerRadius = 9
  pill.setPadding(3, 8, 3, 8)
  addText(pill, text, Font.semiboldSystemFont(11), INK)
}

function addDetails(stack, pet, layout) {
  addText(stack, "Pet break", Font.mediumSystemFont(12), MUTED)
  stack.addSpacer(2)
  addText(stack, pet.name, Font.boldSystemFont(layout.name), INK)
  addText(stack, pet.breed, Font.mediumSystemFont(13), MUTED)
}

async function buildWidget() {
  const family = config.widgetFamily ?? "large"
  const layout = LAYOUTS[family] ?? LAYOUTS.small

  const w = new ListWidget()
  w.backgroundColor = BG
  w.setPadding(14, 14, 14, 14)
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000)

  try {
    const pet = Math.random() < 0.5 ? await randomDog() : await randomCat()
    pet.name = nameFor(pet.url)
    const img = await request(pet.url).loadImage()
    w.url = pet.url

    const body = w.addStack()
    if (layout.side) {
      body.centerAlignContent()
    } else {
      body.layoutVertically()
    }
    const photo = body.addImage(cover(img, layout.image))
    photo.imageSize = layout.image
    photo.cornerRadius = 16
    body.addSpacer(layout.side ? 14 : 10)

    const details = body.addStack()
    details.layoutVertically()
    if (family === "small") {
      addText(details, pet.name, Font.boldSystemFont(layout.name), INK)
      addText(details, pet.breed, Font.mediumSystemFont(11), MUTED)
    } else {
      addDetails(details, pet, layout)
      details.addSpacer(8)
      addPill(details, pet.kind)
    }
  } catch (e) {
    w.addSpacer()
    addText(w, "🐾 No pets right now", Font.semiboldSystemFont(13), MUTED)
  }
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
