import fs from "node:fs";
import path from "node:path";
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import { BRAND, FORMATS, WEEKLY_SCHEDULE, buildPrompt } from "./content.js";
import { PREVIEW_PLANS } from "./preview-samples.js";

const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 80;
const C = BRAND.colors;

// PREVIEW=1 renders sample carousels locally with placeholder photos:
// no Gemini, Unsplash or Google Drive calls. Good for checking the design.
const PREVIEW = process.env.PREVIEW === "1";

// ---------------------------------------------------------------------------
// Fonts
// ---------------------------------------------------------------------------

// Each font gets its own alias so the right weight is always used.
function registerFont(spec, alias) {
  const file = path.resolve("assets", spec.file);
  if (!fs.existsSync(file)) {
    console.warn(`Font file missing: assets/${spec.file} (falling back to a system font)`);
    return "sans-serif";
  }
  GlobalFonts.registerFromPath(file, alias);
  return alias;
}
const FAMILY = {
  heading: registerFont(BRAND.fonts.heading, "Berri Heading"),
  body: registerFont(BRAND.fonts.body, "Berri Body"),
  bodyBold: registerFont(BRAND.fonts.bodyBold, "Berri Body Bold"),
};
console.log("Fonts:", FAMILY);

function font(kind, size) {
  const fallback = kind === "heading" ? "serif" : "sans-serif";
  return `${size}px "${FAMILY[kind]}", ${fallback}`;
}

// The font files only include Latin characters. Anything else (emoji, arrows,
// maths symbols) would show up as an empty box, so swap or remove it.
const REPLACEMENTS = {
  "→": "to", "←": "from", "⇒": "to", "≈": "about ", "~": "about ", "≥": "at least ",
  "≤": "up to ", "✓": "", "✔": "", "✗": "", "•": "", "▪": "", "★": "",
};
function sanitizeText(text) {
  let out = String(text);
  for (const [from, to] of Object.entries(REPLACEMENTS)) out = out.split(from).join(to);
  // Keep: Basic Latin, Latin-1, general punctuation (quotes, dashes), euro, trademark, minus.
  out = out.replace(/[^\u0000-ÿŒœ -⁯€™−\n]/gu, "");
  out = out.replace(/[ \t]{2,}/g, " ").replace(/ +\n/g, "\n").trim();
  // Typewriter quotes look clumsy in the heading font, so use curly ones.
  return out
    .replace(/(^|[\s(\[])"/g, "$1\u201C")
    .replace(/"/g, "\u201D")
    .replace(/(^|[\s(\[])'/g, "$1\u2018")
    .replace(/'/g, "\u2019");
}

// ---------------------------------------------------------------------------
// Topic selection
// ---------------------------------------------------------------------------

// history.json is the main record of what has been posted:
//   used:  topics used so far in each format's current cycle
//   posts: the last 60 posts, each { date (Toronto YYYY-MM-DD), format, topic, trigger }
const MAX_POSTS = 60;

function readHistory() {
  const filePath = path.resolve("history.json");
  if (!fs.existsSync(filePath)) return { used: {}, posts: [] };
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
  return {
    used: parsed.used && typeof parsed.used === "object" ? parsed.used : {},
    posts: Array.isArray(parsed.posts) ? parsed.posts.filter((p) => p && p.date && p.format && p.topic) : [],
  };
}

function saveHistory(data) {
  const out = { used: data.used, posts: data.posts.slice(-MAX_POSTS) };
  fs.writeFileSync(path.resolve("history.json"), JSON.stringify(out, null, 2) + "\n");
}

const TIME_ZONE = "America/Toronto";
const WEEKDAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

// Read the weekday name in Toronto directly. No date text is parsed back into
// a date, so the server's own time zone and Node version can't change the answer.
function torontoWeekday(date = new Date()) {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, weekday: "short" }).format(date);
  const index = WEEKDAY_INDEX[name];
  if (index === undefined) throw new Error(`Could not work out weekday (got "${name}")`);
  return index;
}

// Today's date in Toronto as YYYY-MM-DD (for folder names).
function torontoDateTag(date = new Date()) {
  return date.toLocaleDateString("en-CA", { timeZone: TIME_ZONE });
}

// Pick today's format. Stops with a clear error instead of guessing.
function todaysFormat(date = new Date()) {
  const override = (process.env.FORMAT || "").trim();
  if (override) {
    if (!FORMATS[override]) {
      throw new Error(`Unknown FORMAT "${override}". Valid formats: ${Object.keys(FORMATS).join(", ")}`);
    }
    return { formatKey: override, manual: true };
  }
  const weekday = torontoWeekday(date);
  const formatKey = WEEKLY_SCHEDULE[weekday];
  if (!formatKey || !FORMATS[formatKey]) {
    throw new Error(`The weekly schedule has no valid format for weekday ${weekday} (got "${formatKey}")`);
  }
  return { formatKey, manual: false };
}

// Drive folder names cut the topic at 40 characters, so topics are compared on
// their first 40 characters everywhere.
function topicKey(topic) {
  return String(topic).slice(0, 40).trim().toLowerCase();
}

// A topic counts as used if it is in history.json (this cycle or the post log)
// or in a Drive folder name. Unused topics go first, in list order. Once every
// topic has been used, the one used longest ago comes back first.
function pickNextTopic(formatKey, history, driveFolders = []) {
  const topics = FORMATS[formatKey].topics;
  const lastUsed = new Map(); // topic key -> most recent date it was used
  const mark = (topic, date = "0000-00-00") => {
    const k = topicKey(topic);
    if (!lastUsed.has(k) || lastUsed.get(k) < date) lastUsed.set(k, date);
  };
  for (const t of history.used[formatKey] || []) mark(t);
  for (const p of history.posts) if (p.format === formatKey) mark(p.topic, p.date);
  for (const f of driveFolders) if (f.format === formatKey) mark(f.topic, f.date);

  const fresh = topics.filter((t) => !lastUsed.has(topicKey(t)));
  if (fresh.length > 0) return { topic: fresh[0], cycleReset: false };
  const oldestFirst = [...topics].sort((a, b) => lastUsed.get(topicKey(a)).localeCompare(lastUsed.get(topicKey(b))));
  return { topic: oldestFirst[0], cycleReset: true };
}

// ---------------------------------------------------------------------------
// Content generation (Gemini)
// ---------------------------------------------------------------------------

async function generateCarouselPlan(formatKey, topic) {
  const { GoogleGenAI, Type } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY?.trim() });
  const models = ["gemini-3.5-flash-lite", "gemini-3.6-flash"];
  const attemptsPerModel = 2;
  const prompt = buildPrompt(formatKey, topic);

  const schemaConfig = {
    responseMimeType: "application/json",
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        topic: { type: Type.STRING },
        hook: { type: Type.STRING },
        caption: { type: Type.STRING },
        hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
        slides: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING },
              body: { type: Type.STRING },
              photo_query: { type: Type.STRING },
            },
            required: ["headline", "body", "photo_query"],
          },
        },
      },
      required: ["topic", "hook", "caption", "hashtags", "slides"],
    },
  };

  let lastError;
  for (const model of models) {
    for (let attempt = 1; attempt <= attemptsPerModel; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          // Newer Gemini models "think" before answering, which can take over a minute
          config: { ...schemaConfig, abortSignal: AbortSignal.timeout(120000) },
        });
        const parsed = JSON.parse(response.text);
        if (!Array.isArray(parsed.slides) || parsed.slides.length < 5) {
          throw new Error(`Expected 5 slides, got ${parsed.slides?.length}`);
        }
        return normalizePlan(parsed, formatKey, topic);
      } catch (err) {
        lastError = err;
        const msg = err?.message || String(err);
        console.warn(`[${model}] attempt ${attempt}/${attemptsPerModel} failed: ${msg}`);
        if (msg.includes("404")) break;
        await new Promise((r) => setTimeout(r, 3000 * attempt + Math.random() * 1000));
      }
    }
  }
  if (lastError && typeof lastError === "object") lastError.source = "gemini";
  throw lastError;
}

function normalizePlan(parsed, formatKey, topic) {
  const tags = (Array.isArray(parsed.hashtags) ? parsed.hashtags : [])
    .map((tag) => String(tag).trim().replace(/^#+/, "").replace(/\s+/g, ""))
    .filter(Boolean)
    .map((t) => `#${t.toLowerCase()}`);
  const unique = [...new Set(["#berriapp", ...tags])].slice(0, 5);

  return {
    ...parsed,
    topic,
    format: formatKey,
    hashtags: unique,
    slides: parsed.slides.slice(0, 5).map((s) => {
      // Models sometimes send a literal backslash-n instead of a newline
      const headline = sanitizeText(String(s.headline || "").replace(/\\n/g, " "));
      return {
        // Sentence case: if the model shouted in ALL CAPS, calm it down
        headline: headline === headline.toUpperCase() && /[A-Z]{4}/.test(headline)
          ? headline.charAt(0) + headline.slice(1).toLowerCase()
          : headline,
        body: sanitizeText(String(s.body || "").replace(/\\n/g, "\n").replace(/\*/g, "")),
        photo_query: String(s.photo_query || "healthy meal").trim(),
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Photos (Unsplash)
// ---------------------------------------------------------------------------

const BACKUP_PHOTO_QUERIES = ["healthy meal prep", "food flat lay", "healthy breakfast", "grocery haul vegetables"];

function appendUtmParams(rawUrl, appName = "berri-carousel-bot") {
  if (!rawUrl) return "https://unsplash.com";
  const sep = rawUrl.includes("?") ? "&" : "?";
  return `${rawUrl}${sep}utm_source=${encodeURIComponent(appName)}&utm_medium=referral`;
}

async function fetchUnsplashPhoto(query, index, usedIds) {
  const accessKey = process.env.UNSPLASH_ACCESS_KEY?.trim();
  if (!accessKey) throw new Error("Missing UNSPLASH_ACCESS_KEY environment variable.");

  const candidateQueries = [query, ...BACKUP_PHOTO_QUERIES].filter(Boolean);
  let photo = null;

  for (const q of candidateQueries) {
    const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(
      q
    )}&per_page=10&orientation=landscape&content_filter=high`;
    const res = await fetch(url, { headers: { Authorization: `Client-ID ${accessKey}` } });
    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(`Unsplash request failed (${res.status}) for query "${q}": ${errBody}`);
    }
    const results = (await res.json()).results || [];
    // Avoid showing the same photo twice in one carousel
    const fresh = results.filter((p) => !usedIds.has(p.id));
    if (fresh.length > 0) {
      photo = fresh[index % fresh.length];
      break;
    }
  }

  const imageUrl = photo?.urls?.regular || photo?.urls?.full;
  if (!imageUrl) throw new Error(`No Unsplash photo found for "${query}" or backup queries`);
  usedIds.add(photo.id);

  if (photo.links?.download_location) {
    await fetch(photo.links.download_location, {
      headers: { Authorization: `Client-ID ${accessKey}` },
    }).catch(() => {});
  }

  const imgRes = await fetch(imageUrl);
  if (!imgRes.ok) throw new Error(`Failed to download Unsplash image (${imgRes.status})`);

  const photographerName = photo.user?.name || "Unsplash Photographer";
  const profileUrl = appendUtmParams(photo.user?.links?.html || "https://unsplash.com");
  return {
    buffer: Buffer.from(await imgRes.arrayBuffer()),
    creditLine: `Slide ${index + 1}: Photo by ${photographerName} on Unsplash (${profileUrl})`,
  };
}

// Which slides get a photo. The last slide (call to action) never does.
function slideWantsPhoto(formatKey, slideNum, totalSlides) {
  if (slideNum === totalSlides) return false;
  if (slideNum === 1) return true;
  return FORMATS[formatKey].photos === "all";
}

// ---------------------------------------------------------------------------
// Slide rendering
// ---------------------------------------------------------------------------

// Split a paragraph into words. Words wrapped in *asterisks* are "highlighted"
// (drawn in the brand colour). The asterisks themselves are never drawn.
function tokenize(para) {
  const out = [];
  let inHl = false;
  for (const raw of para.trim().split(/\s+/).filter(Boolean)) {
    let w = raw;
    const opens = w.startsWith("*");
    if (opens) { inHl = true; w = w.replace(/^\*+/, ""); }
    const closes = /\*+([.,!?:;)]*)$/.test(w);
    w = w.replace(/\*+([.,!?:;)]*)$/, "$1").replace(/\*/g, "");
    if (w) out.push({ w, hl: inHl });
    if (closes) inHl = false;
  }
  return out;
}

// Wrap text (respecting explicit \n line breaks) to a max width.
function wrapLines(ctx, text, maxWidth) {
  const out = [];
  for (const para of String(text).split("\n")) {
    const words = tokenize(para);
    if (words.length === 0) continue;
    const label = para.trim().endsWith(":");
    let parts = [];
    let first = true;
    const textOf = (ps) => ps.map((p) => p.w).join(" ");
    for (const word of words) {
      const test = [...parts, word];
      if (ctx.measureText(textOf(test)).width > maxWidth && parts.length) {
        out.push({ text: textOf(parts), parts, paraStart: first, label });
        first = false;
        parts = [word];
      } else {
        parts = test;
      }
    }
    out.push({ text: textOf(parts), parts, paraStart: first, paraEnd: true, label });
  }
  return out;
}

// Shrink font size until the block fits within maxHeight.
function fitBlock(ctx, kind, text, maxWidth, maxHeight, startSize, minSize, lineRatio, opts = {}) {
  const paraCount = String(text).split("\n").filter((p) => p.trim()).length;
  const bullets = opts.bullets && paraCount >= 2;
  for (let size = startSize; size >= minSize; size -= 2) {
    ctx.font = font(kind, size);
    const indent = bullets ? Math.round(size * 0.9) : 0;
    const lines = wrapLines(ctx, text, maxWidth - indent);
    const tooWide = lines.some((l) => ctx.measureText(l.text).width > maxWidth - indent);
    const lh = Math.round(size * lineRatio);
    const paraGap = Math.round(size * (bullets ? 0.45 : 0.35));
    const paras = lines.filter((l) => l.paraEnd).length;
    const height = lines.length * lh + Math.max(0, paras - 1) * paraGap;
    if ((height <= maxHeight && !tooWide) || size === minSize) {
      return { kind, size, lines, lh, paraGap, height, indent, bullets };
    }
  }
}

function drawBlock(ctx, block, x, y, color, accentColor) {
  ctx.font = font(block.kind, block.size);
  const space = ctx.measureText(" ").width;
  let cy = y;
  for (const line of block.lines) {
    if (block.bullets && line.paraStart && !line.label) {
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.arc(x + block.size * 0.22, cy + block.size * 0.5, block.size * 0.15, 0, Math.PI * 2);
      ctx.fill();
    }
    // Lines ending in ":" are little labels ("Per serving, roughly:"): no bullet, no indent
    let cx = x + (block.bullets && !line.label ? block.indent : 0);
    for (const part of line.parts) {
      ctx.fillStyle = part.hl ? accentColor : color;
      ctx.fillText(part.w, cx, cy);
      cx += ctx.measureText(part.w).width + space;
    }
    cy += block.lh + (line.paraEnd ? block.paraGap : 0);
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function brandGradient(ctx, x0, x1, from = C.accent, to = C.accentLight) {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, from);
  g.addColorStop(1, to);
  return g;
}

// Soft warm glow behind cards and photos, like the cards on berriapp.ca.
function withGlow(ctx, drawShape, fill) {
  ctx.save();
  ctx.shadowColor = "rgba(202,129,97,0.16)";
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = fill;
  drawShape();
  ctx.fill();
  ctx.restore();
}

// Photo cropped to fill a rounded frame. Without a photo (preview mode or a
// failed download) it draws a soft peach placeholder.
function drawPhotoFrame(ctx, img, x, y, w, h, r) {
  withGlow(ctx, () => roundRect(ctx, x, y, w, h, r), C.accentSoft);
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  if (img) {
    const scale = Math.max(w / img.width, h / img.height);
    const iw = img.width * scale;
    const ih = img.height * scale;
    ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  } else {
    const g = ctx.createRadialGradient(x + w / 2, y + h / 2, 10, x + w / 2, y + h / 2, w * 0.6);
    g.addColorStop(0, "#F2E4DA");
    g.addColorStop(1, "#E8CEBD");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = C.textSubtle;
    ctx.font = font("body", 28);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("food photo from Unsplash goes here", x + w / 2, y + h / 2);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
  }
  ctx.restore();
}

function drawHeader(ctx, slideNum, totalSlides) {
  ctx.textBaseline = "alphabetic";
  const baseline = 108;
  ctx.font = font("heading", 60);
  const w = ctx.measureText(BRAND.name).width;
  ctx.fillStyle = brandGradient(ctx, MARGIN, MARGIN + w);
  ctx.textAlign = "left";
  ctx.fillText(BRAND.name, MARGIN, baseline);
  ctx.font = font("body", 28);
  ctx.textAlign = "right";
  ctx.fillStyle = C.textSubtle;
  ctx.fillText(`${slideNum}/${totalSlides}`, WIDTH - MARGIN, baseline - 6);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
}

// Four-point sparkle, like the one in the pill on berriapp.ca.
function drawSparkle(ctx, cx, cy, r, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx, cy, cx + r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy + r);
  ctx.quadraticCurveTo(cx, cy, cx - r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy - r);
  ctx.stroke();
}

function drawPill(ctx, text, x, y) {
  ctx.font = font("bodyBold", 25);
  const label = text.split("").join(" "); // a touch of letter spacing
  const icon = 30;
  const w = ctx.measureText(label).width + 48 + icon;
  const h = 54;
  ctx.fillStyle = C.surface;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  drawSparkle(ctx, x + 24 + 10, y + h / 2, 11, C.accentText);
  ctx.fillStyle = C.accentText;
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + 24 + icon, y + h / 2 + 1);
  ctx.textBaseline = "top";
  return h;
}

// Five dots at the bottom so people know there is more to swipe.
function drawProgressDots(ctx, slideNum, totalSlides, y) {
  const gap = 26;
  const startX = WIDTH / 2 - ((totalSlides - 1) * gap) / 2;
  for (let i = 0; i < totalSlides; i++) {
    ctx.fillStyle = i + 1 === slideNum ? C.accent : "rgba(60,48,42,0.15)";
    ctx.beginPath();
    ctx.arc(startX + i * gap, y, i + 1 === slideNum ? 8 : 6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawArrow(ctx, x, y, color, len = 44) {
  // The fonts have no arrow glyph, so draw the arrow by hand
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x - len, y);
  ctx.lineTo(x, y);
  ctx.moveTo(x - 13, y - 13);
  ctx.lineTo(x, y);
  ctx.lineTo(x - 13, y + 13);
  ctx.stroke();
}

function drawSwipe(ctx, y) {
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  ctx.font = font("bodyBold", 28);
  ctx.fillStyle = C.accentText;
  const ax = WIDTH - MARGIN;
  ctx.fillText("Swipe", ax - 60, y);
  drawArrow(ctx, ax, y, C.accentText);
  ctx.textAlign = "left";
  ctx.font = font("body", 28);
  ctx.fillStyle = C.textSubtle;
  ctx.fillText(BRAND.url, MARGIN, y);
  ctx.textBaseline = "top";
}

// Headline + short gradient rule + body, starting at y.
function drawTextStack(ctx, headline, body, x, y) {
  drawBlock(ctx, headline, x, y, C.text, C.accentStrong);
  y += headline.height + 24;
  ctx.fillStyle = brandGradient(ctx, x, x + 80);
  roundRect(ctx, x, y, 80, 5, 2.5);
  ctx.fill();
  y += 5 + 32;
  if (body) drawBlock(ctx, body, x, y, C.textMuted, C.accent);
}

function stackHeight(headline, body) {
  return headline.height + 24 + 5 + 32 + (body ? body.height : 0);
}

const HEAD_LH = 1.05; // Cormorant has tall ascenders, so lines can sit close

async function renderSlidePng(photoBuffer, slide, slideNum, totalSlides, formatKey) {
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext("2d");
  const fmt = FORMATS[formatKey];
  const isCover = slideNum === 1;
  const isCta = slideNum === totalSlides;
  const hasPhoto = slideWantsPhoto(formatKey, slideNum, totalSlides);
  const img = photoBuffer ? await loadImage(photoBuffer) : null;
  const textW = WIDTH - MARGIN * 2;

  if (isCta) {
    // Call to action: peach glow background, like the hero card on the site.
    const bg = ctx.createRadialGradient(WIDTH / 2, HEIGHT * 0.42, 50, WIDTH / 2, HEIGHT * 0.42, HEIGHT * 0.8);
    bg.addColorStop(0, "#F4E6DC");
    bg.addColorStop(1, "#E8CEBD");
    ctx.fillStyle = bg;
  } else {
    ctx.fillStyle = C.background;
  }
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  drawHeader(ctx, slideNum, totalSlides);
  ctx.textBaseline = "top";

  if (isCta) {
    const headline = fitBlock(ctx, "heading", slide.headline, textW, 460, 124, 76, HEAD_LH);
    const body = slide.body ? fitBlock(ctx, "body", slide.body, textW, 300, 40, 30, 1.45) : null;
    const blockH = stackHeight(headline, body);
    const top = 200;
    const bottom = HEIGHT - 280;
    const y = top + Math.max(0, (bottom - top - blockH) / 2);
    drawTextStack(ctx, headline, body, MARGIN, y);
    // Button in the brand's gradient style ("Open Berri" on the site)
    ctx.font = font("heading", 50);
    const label = BRAND.url;
    const bw = textW;
    const bh = 112;
    const bx = MARGIN;
    const by = HEIGHT - 220;
    withGlow(ctx, () => roundRect(ctx, bx, by, bw, bh, 30), brandGradient(ctx, bx, bx + bw, C.accentStrong, C.accent));
    ctx.fillStyle = C.onAccent;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    const lw = ctx.measureText(label).width;
    ctx.fillText(label, WIDTH / 2 - 30, by + bh / 2 - 2);
    ctx.textAlign = "left";
    drawArrow(ctx, WIDTH / 2 - 30 + lw / 2 + 70, by + bh / 2, C.onAccent, 34);
    return canvas.toBuffer("image/png");
  }

  if (isCover) {
    // Long titles get more room: the photo shrinks until the text fits.
    const photoTop = 160;
    const zoneBottom = HEIGHT - 140;
    const pillH = 54;
    let photoH, zoneTop, headline, body;
    for (photoH = hasPhoto ? 590 : 0; ; photoH -= 40) {
      zoneTop = hasPhoto ? photoTop + photoH + 52 : 260;
      const avail = zoneBottom - zoneTop - pillH - 30;
      headline = fitBlock(ctx, "heading", slide.headline, textW, avail * 0.68, 112, 68, HEAD_LH);
      body = slide.body
        ? fitBlock(ctx, "body", slide.body, textW, avail - headline.height - 38, 34, 27, 1.42)
        : null;
      const used = headline.height + 38 + (body ? body.height : 0);
      if (used <= avail || !hasPhoto || photoH <= 400) break;
    }
    if (hasPhoto) drawPhotoFrame(ctx, img, MARGIN, photoTop, textW, photoH, 40);
    let y = zoneTop;
    drawPill(ctx, fmt.tag, MARGIN, y);
    y += pillH + 30;
    drawBlock(ctx, headline, MARGIN, y, C.text, C.accentStrong);
    y += headline.height + 38;
    if (body) drawBlock(ctx, body, MARGIN, y, C.textMuted, C.accent);
    drawSwipe(ctx, HEIGHT - 72);
    return canvas.toBuffer("image/png");
  }

  // Inner slides
  const footerY = HEIGHT - 70;
  if (hasPhoto) {
    // Photo band on top, text below.
    const photoTop = 160;
    const photoH = 360;
    drawPhotoFrame(ctx, img, MARGIN, photoTop, textW, photoH, 36);
    const zoneTop = photoTop + photoH + 56;
    const zoneBottom = footerY - 56;
    const headline = fitBlock(ctx, "heading", slide.headline, textW, 200, 84, 60, HEAD_LH);
    const body = slide.body
      ? fitBlock(ctx, "body", slide.body, textW, zoneBottom - zoneTop - headline.height - 61, 38, 27, 1.42, { bullets: true })
      : null;
    drawTextStack(ctx, headline, body, MARGIN, zoneTop);
  } else {
    // Plain brand card: soft white card with a warm glow.
    const cardX = MARGIN;
    const cardY = 160;
    const cardW = WIDTH - cardX * 2;
    const cardH = footerY - 50 - cardY;
    withGlow(ctx, () => roundRect(ctx, cardX, cardY, cardW, cardH, 44), C.surface);

    const pad = 64;
    const innerX = cardX + pad;
    const innerW = cardW - pad * 2;
    const pillH = 54;
    const innerTop = cardY + pad;
    const innerBottom = cardY + cardH - pad;
    const avail = innerBottom - innerTop - pillH - 44;
    const headline = fitBlock(ctx, "heading", slide.headline, innerW, Math.min(300, avail * 0.4), 96, 64, HEAD_LH);
    const body = slide.body
      ? fitBlock(ctx, "body", slide.body, innerW, avail - headline.height - 61, 42, 28, 1.42, { bullets: true })
      : null;
    const blockH = pillH + 44 + stackHeight(headline, body);
    // Centre the text in the card, but never above the top padding.
    let y = innerTop + Math.max(0, (innerBottom - innerTop - blockH) / 2);
    drawPill(ctx, fmt.tag, innerX, y);
    y += pillH + 44;
    drawTextStack(ctx, headline, body, innerX, y);
  }
  drawProgressDots(ctx, slideNum, totalSlides, footerY);
  return canvas.toBuffer("image/png");
}

// Five slides side by side in one image, for checking the design at a glance.
async function renderOverview(pngBuffers, outFile) {
  const scale = 0.32;
  const w = Math.round(WIDTH * scale);
  const h = Math.round(HEIGHT * scale);
  const gap = 24;
  const canvas = createCanvas(gap + pngBuffers.length * (w + gap), h + gap * 2);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#E9E4DE";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < pngBuffers.length; i++) {
    const img = await loadImage(pngBuffers[i]);
    ctx.drawImage(img, gap + i * (w + gap), gap, w, h);
  }
  fs.writeFileSync(outFile, canvas.toBuffer("image/png"));
}

// ---------------------------------------------------------------------------
// Google Drive
// ---------------------------------------------------------------------------

async function getDriveClient() {
  const { google } = await import("googleapis");
  const clientId = process.env.GDRIVE_CLIENT_ID?.trim();
  const clientSecret = process.env.GDRIVE_CLIENT_SECRET?.trim();
  const refreshToken = process.env.GDRIVE_REFRESH_TOKEN?.trim();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Missing GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET, or GDRIVE_REFRESH_TOKEN.");
  }
  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
  oauth2Client.setCredentials({ refresh_token: refreshToken });
  return google.drive({ version: "v3", auth: oauth2Client });
}

async function createDriveSubfolder(drive, parentId, folderName) {
  const res = await drive.files.create({
    requestBody: { name: folderName, mimeType: "application/vnd.google-apps.folder", parents: [parentId] },
    fields: "id",
  });
  return res.data.id;
}

// All carousel folders inside the main Drive folder (not ones in the trash).
async function listDriveFolders(drive, parentId) {
  const folders = [];
  let pageToken;
  do {
    const res = await drive.files.list({
      q: `'${parentId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
      fields: "nextPageToken, files(id, name)",
      pageSize: 1000,
      pageToken,
    });
    folders.push(...(res.data.files || []));
    pageToken = res.data.nextPageToken;
  } while (pageToken);
  return folders;
}

const UPLOADING_SUFFIX = " (uploading)";

// "2026-12-22 - Berri - MYTH vs FACT - Only Dairy Gives You Calcium" -> parts
function parseDriveFolderName(name) {
  const m = String(name).match(/^(\d{4}-\d{2}-\d{2}) - Berri - (.+?) - (.+?)( \(uploading\))?$/);
  if (!m) return null;
  const format = Object.keys(FORMATS).find((k) => FORMATS[k].tag === m[2]) || null;
  return { date: m[1], format, topic: m[3].trim(), uploading: Boolean(m[4]) };
}

async function renameDriveFile(drive, fileId, name) {
  await drive.files.update({ fileId, requestBody: { name }, fields: "id" });
}

async function trashDriveFile(drive, fileId) {
  await drive.files.update({ fileId, requestBody: { trashed: true }, fields: "id" });
}

async function uploadFileToDrive(drive, filePath, mimeType, folderId) {
  await drive.files.create({
    requestBody: { name: path.basename(filePath), parents: [folderId] },
    media: { mimeType, body: fs.createReadStream(filePath) },
    fields: "id",
  });
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function renderCarousel(plan, localDir, { fetchPhotos }) {
  fs.mkdirSync(localDir, { recursive: true });
  const files = [];
  const pngs = [];
  const photoCredits = [];
  const usedPhotoIds = new Set();
  const total = plan.slides.length;

  for (let i = 0; i < total; i++) {
    let photoBuf = null;
    if (fetchPhotos && slideWantsPhoto(plan.format, i + 1, total)) {
      let photo;
      try {
        photo = await fetchUnsplashPhoto(plan.slides[i].photo_query, i, usedPhotoIds);
      } catch (err) {
        if (err && typeof err === "object") err.source = "unsplash";
        throw err;
      }
      photoBuf = photo.buffer;
      photoCredits.push(photo.creditLine);
    }
    const png = await renderSlidePng(photoBuf, plan.slides[i], i + 1, total, plan.format);
    const outFile = path.join(localDir, `slide-${i + 1}.png`);
    fs.writeFileSync(outFile, png);
    pngs.push(png);
    files.push({ filePath: outFile, mimeType: "image/png" });
  }

  const fullCaption = `${plan.caption.trim()}\n\n${plan.hashtags.join(" ")}`;
  const captionFile = path.join(localDir, "caption.txt");
  fs.writeFileSync(
    captionFile,
    [
      `Format: ${FORMATS[plan.format].tag}`,
      `Topic: ${plan.topic}`,
      `Hook: ${plan.hook || ""}`,
      "",
      "===== CAPTION (copy from here) =====",
      fullCaption,
      "===== END CAPTION =====",
      "",
      "Before posting:",
      "- Read the numbers once. They should be rough and sensible for the serving size.",
      "Posting tips:",
      "- Reply to every comment in the first hour.",
      "- Share the post to your Story with a poll or question sticker.",
      "",
      "Photo Credits:",
      ...(photoCredits.length ? photoCredits : ["(none)"]),
      "",
      "Slide Texts:",
      ...plan.slides.map((s, i) => `${i + 1}. ${s.headline} | ${s.body.replace(/\n/g, " / ")}`),
      "",
    ].join("\n")
  );
  files.push({ filePath: captionFile, mimeType: "text/plain" });
  return { files, pngs };
}

async function runPreview() {
  const wanted = process.env.FORMAT;
  const plans = wanted ? PREVIEW_PLANS.filter((p) => p.format === wanted) : PREVIEW_PLANS;
  if (plans.length === 0) {
    throw new Error(`No preview sample for FORMAT=${wanted}. Samples: ${PREVIEW_PLANS.map((p) => p.format).join(", ")}`);
  }
  for (const sample of plans) {
    const plan = normalizePlan(sample, sample.format, sample.topic);
    const dir = path.resolve("preview_output", plan.format);
    const { pngs } = await renderCarousel(plan, dir, { fetchPhotos: false });
    await renderOverview(pngs, path.join(dir, "overview.png"));
    console.log(`Preview written to ${dir}`);
  }
}

function isForced() {
  return ["true", "1", "yes"].includes((process.env.FORCE || "").trim().toLowerCase());
}

async function main() {
  if (PREVIEW) return runPreview();

  const now = new Date();
  const today = torontoDateTag(now);
  const trigger = process.env.GITHUB_EVENT_NAME || "local";
  const force = isForced();
  const history = readHistory();
  const { formatKey, manual } = todaysFormat(now);

  // Check Drive before making anything (this also catches an expired Drive
  // sign-in early, before any Gemini quota is used).
  const folderId = process.env.GDRIVE_FOLDER_ID?.trim();
  if (!folderId) throw new Error("Missing GDRIVE_FOLDER_ID environment variable.");
  const drive = await getDriveClient();
  const allFolders = await listDriveFolders(drive, folderId);

  // Leftovers from a run that was cut off part-way through uploading
  for (const f of allFolders.filter((f) => parseDriveFolderName(f.name)?.uploading)) {
    console.log(`Moving an unfinished upload folder to the Drive trash: "${f.name}"`);
    await trashDriveFile(drive, f.id);
  }
  const driveFolders = allFolders.map((f) => parseDriveFolderName(f.name)).filter((f) => f && !f.uploading);

  const torontoTime = now.toLocaleString("en-CA", { timeZone: TIME_ZONE, dateStyle: "short", timeStyle: "short" });
  const weekdayName = Object.keys(WEEKDAY_INDEX)[torontoWeekday(now)];
  const status = (topicText) =>
    `Toronto time: ${torontoTime} | Weekday: ${weekdayName} | Trigger: ${trigger} | ` +
    `Format: ${formatKey}${manual ? " (manual override)" : ""} | Topic: ${topicText}`;

  // Stop if today has already been posted, unless "force" was ticked.
  const inHistory = history.posts.find((p) => p.date === today);
  const inDrive = driveFolders.find((f) => f.date === today);
  if ((inHistory || inDrive) && !force) {
    console.log(status("(none, already posted today)"));
    const where = inHistory
      ? `history.json already has a post for ${today} ("${inHistory.topic}")`
      : `Google Drive already has a folder for ${today} ("${inDrive.topic}")`;
    console.log(`Nothing to do: ${where}. To make another one anyway, run the workflow by hand and tick "force".`);
    return;
  }

  const { topic, cycleReset } = pickNextTopic(formatKey, history, driveFolders);
  console.log(status(topic) + (force ? " | Force: yes" : ""));
  if (force && (inHistory || inDrive)) console.log(`"force" is ticked, so making another post for ${today}.`);

  const plan = await generateCarouselPlan(formatKey, topic);
  const localDir = path.resolve("tmp_output", today);
  const { files } = await renderCarousel(plan, localDir, { fetchPhotos: true });

  // Upload into a folder marked "(uploading)", then give it its real name.
  // If anything fails, the half-finished folder goes to the Drive trash.
  const folderName = `${today} - Berri - ${FORMATS[plan.format].tag} - ${plan.topic.slice(0, 40).trim()}`;
  const subfolderId = await createDriveSubfolder(drive, folderId, folderName + UPLOADING_SUFFIX);
  try {
    for (const item of files) {
      await uploadFileToDrive(drive, item.filePath, item.mimeType, subfolderId);
    }
    await renameDriveFile(drive, subfolderId, folderName);
  } catch (err) {
    try {
      await trashDriveFile(drive, subfolderId);
      console.warn("Upload failed, so the unfinished Drive folder was moved to the trash.");
    } catch (cleanupErr) {
      console.warn(`Upload failed, and the unfinished folder could not be trashed: ${cleanupErr?.message || cleanupErr}`);
    }
    throw err;
  }

  const prev = history.used[formatKey] || [];
  history.used[formatKey] = cycleReset ? [topic] : [...prev, topic];
  history.posts.push({ date: today, format: formatKey, topic, trigger });
  saveHistory(history);

  console.log(`Uploaded ${plan.format} carousel "${plan.topic}" to Drive folder "${folderName}".`);
}

// A plain-English line for the errors that come up most often.
function explainError(err) {
  const text = [
    err?.message,
    err?.name,
    err?.response?.data?.error,
    err?.response?.data?.error_description,
    typeof err === "string" ? err : "",
  ].join(" ");
  if (/invalid_grant/i.test(text)) {
    return (
      "The Google Drive sign-in (the GDRIVE_REFRESH_TOKEN secret) has expired or been revoked. " +
      'In Google Cloud, check that the OAuth app is set to "In production" (not "Testing", where tokens expire after 7 days), ' +
      "then make a new refresh token in the OAuth Playground and paste it into the GDRIVE_REFRESH_TOKEN secret."
    );
  }
  if (err?.source === "gemini") {
    if (/\b429\b|RESOURCE_EXHAUSTED|quota|rate limit/i.test(text)) {
      return (
        "Gemini (the AI that writes the posts) said too many requests, or the free daily limit has been used up. " +
        "Nothing is broken. The next try, about 2 hours from now, will try again. If it happens every day, check your usage in Google AI Studio."
      );
    }
    if (/\b503\b|UNAVAILABLE|overloaded|high demand/i.test(text)) {
      return "Gemini's servers were too busy to answer. Nothing is wrong with your setup. The next try, about 2 hours from now, should work.";
    }
    if (/AbortError|aborted|timed? ?out/i.test(text)) {
      return "Gemini took more than 2 minutes to answer, so the bot gave up. This is usually Gemini being slow. The next try, about 2 hours from now, should work.";
    }
    return "Gemini (the AI that writes the posts) returned an error. If it says the API key is invalid, check the GEMINI_API_KEY secret.";
  }
  if (err?.source === "unsplash" || /unsplash/i.test(text)) {
    if (/\b401\b/.test(text) || /Missing UNSPLASH_ACCESS_KEY/.test(text)) {
      return "Unsplash (the photo site) did not accept the key. Check the UNSPLASH_ACCESS_KEY secret.";
    }
    if (/\b403\b|\b429\b|rate limit/i.test(text)) {
      return "Unsplash's hourly photo limit was reached. It resets within an hour. The next try, about 2 hours from now, should work.";
    }
    return "The bot could not get a photo from Unsplash (the photo site). This is usually a short outage, and the next try, about 2 hours from now, should work.";
  }
  return null;
}

main().catch((err) => {
  console.error(err);
  const meaning = explainError(err);
  if (meaning) {
    console.error(`\nWHAT THIS MEANS: ${meaning}`);
    // Also shows as a note at the top of the run's page on GitHub
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=What this means::${meaning}`);
  }
  process.exit(1);
});
