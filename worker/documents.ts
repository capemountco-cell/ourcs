// Printable add-ons made by the render worker: the picture book (stills + the story's
// narration) and the stocking card (the poster, and a QR code that opens the movie).

import fontkit from "@pdf-lib/fontkit";
import {
  clip,
  endPath,
  PDFDocument,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
} from "pdf-lib";
import QRCode from "qrcode";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { wrap } from "./plan";

const FONTS = join(import.meta.dir, "fonts");
const INK = rgb(0.1, 0.11, 0.16);
const CREAM = rgb(0.99, 0.97, 0.93);
const RED = rgb(0.62, 0.11, 0.13);
const MUTED = rgb(0.38, 0.36, 0.34);

async function fonts(pdf: PDFDocument) {
  pdf.registerFontkit(fontkit);
  // Fraunces' contextual alternates and ligatures come out mis-spaced through fontkit,
  // so lay text out glyph by glyph.
  const features = { liga: false, clig: false, calt: false, dlig: false, rlig: false, kern: false };
  const load = (f: string) =>
    readFile(join(FONTS, f)).then((b) => pdf.embedFont(b, { subset: true, features }));
  return {
    regular: await load("Fraunces_400Regular.ttf"),
    italic: await load("Fraunces_400Regular_Italic.ttf"),
    bold: await load("Fraunces_600SemiBold.ttf"),
  };
}

/** Draw an image to cover a box (cropping the overflow), like CSS object-fit: cover. */
function cover(page: PDFPage, img: PDFImage, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height);
  const dw = img.width * s;
  const dh = img.height * s;
  page.pushOperators(pushGraphicsState(), rectangle(x, y, w, h), clip(), endPath());
  page.drawImage(img, { x: x + (w - dw) / 2, y: y + (h - dh) / 2, width: dw, height: dh });
  page.pushOperators(popGraphicsState());
}

function centered(
  page: PDFPage,
  text: string,
  y: number,
  font: PDFFont,
  size: number,
  color = INK,
  width = page.getWidth(),
  x0 = 0,
) {
  const w = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: x0 + (width - w) / 2, y, size, font, color });
}

/** Wrap by measured width rather than characters. */
function lines(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const out: string[] = [];
  for (const para of wrap(text, 10_000)) {
    let line = "";
    for (const word of para.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(next, size) > maxWidth) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

export type BookPage = { image: Uint8Array; text: string };

/** Square 8×8 in picture book: cover, one page per story moment, closing page. */
export async function pictureBook(o: {
  title: string;
  tagline: string;
  poster: Uint8Array | null;
  pages: BookPage[];
  starring: string[];
  from: string;
  brand: string;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(o.title);
  pdf.setCreator(o.brand);
  const f = await fonts(pdf);
  const S = 576;

  // Cover
  const c = pdf.addPage([S, S]);
  c.drawRectangle({ x: 0, y: 0, width: S, height: S, color: CREAM });
  if (o.poster) {
    const img = await pdf.embedJpg(o.poster);
    const h = S - 150;
    const w = (img.width / img.height) * h;
    c.drawImage(img, { x: (S - w) / 2, y: 110, width: w, height: h });
  }
  centered(c, o.title, 66, f.bold, fit(o.title, f.bold, 30, S - 80), INK);
  if (o.tagline) centered(c, o.tagline, 40, f.italic, fit(o.tagline, f.italic, 14, S - 80), MUTED);

  // Story pages: picture on top, words below.
  for (const [i, p] of o.pages.entries()) {
    const page = pdf.addPage([S, S]);
    page.drawRectangle({ x: 0, y: 0, width: S, height: S, color: CREAM });
    const img = await pdf.embedJpg(p.image);
    const imgH = S * 0.62;
    cover(page, img, 0, S - imgH, S, imgH);
    let size = 17;
    let ls = lines(p.text, f.regular, size, S - 96);
    while (ls.length * size * 1.4 > S - imgH - 60 && size > 10) {
      size -= 1;
      ls = lines(p.text, f.regular, size, S - 96);
    }
    let y = S - imgH - 38;
    for (const l of ls) {
      page.drawText(l, { x: 48, y, size, font: f.regular, color: INK });
      y -= size * 1.4;
    }
    centered(page, String(i + 1), 18, f.italic, 10, MUTED);
  }

  // Closing page
  const e = pdf.addPage([S, S]);
  e.drawRectangle({ x: 0, y: 0, width: S, height: S, color: CREAM });
  centered(e, "The End", S / 2 + 40, f.bold, 40, RED);
  const made = `Made with love for ${list(o.starring)}`;
  centered(e, made, S / 2 - 10, f.italic, fit(made, f.italic, 15, S - 80), INK);
  if (o.from) centered(e, `from ${o.from}`, S / 2 - 34, f.italic, 15, INK);
  centered(e, o.brand, 40, f.regular, 10, MUTED);
  return pdf.save();
}

/** 5×7 in card, two pages: the poster on the front, the QR code and a note on the back. */
export async function stockingCard(o: {
  title: string;
  poster: Uint8Array | null;
  shareUrl: string;
  starring: string[];
  from: string;
  brand: string;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${o.title}: stocking card`);
  pdf.setCreator(o.brand);
  const f = await fonts(pdf);
  const W = 360;
  const H = 504;

  const front = pdf.addPage([W, H]);
  front.drawRectangle({ x: 0, y: 0, width: W, height: H, color: INK });
  if (o.poster) cover(front, await pdf.embedJpg(o.poster), 0, 0, W, H);

  const back = pdf.addPage([W, H]);
  back.drawRectangle({ x: 0, y: 0, width: W, height: H, color: CREAM });
  back.drawRectangle({
    x: 14,
    y: 14,
    width: W - 28,
    height: H - 28,
    borderColor: RED,
    borderWidth: 1.2,
  });
  centered(back, "Merry Christmas", H - 80, f.bold, 28, RED);
  const forLine = `A movie starring ${list(o.starring)}`;
  centered(back, forLine, H - 110, f.italic, fit(forLine, f.italic, 13, W - 70), INK);
  const qr = await QRCode.toBuffer(o.shareUrl, {
    type: "png",
    margin: 1,
    width: 720,
    errorCorrectionLevel: "M",
    color: { dark: "#1a1c29", light: "#fdf8ee" },
  });
  const q = await pdf.embedPng(qr);
  const qs = 190;
  back.drawImage(q, { x: (W - qs) / 2, y: H - 140 - qs, width: qs, height: qs });
  centered(back, "Scan to watch your movie", H - 165 - qs, f.regular, 13, INK);
  const short = o.shareUrl.replace(/^https?:\/\//, "");
  centered(back, short, H - 184 - qs, f.regular, fit(short, f.regular, 8.5, W - 60), MUTED);
  if (o.from)
    centered(
      back,
      `With love, ${o.from}`,
      70,
      f.italic,
      fit(`With love, ${o.from}`, f.italic, 15, W - 70),
      INK,
    );
  centered(back, o.brand, 34, f.regular, 9, MUTED);
  return pdf.save();
}

function fit(text: string, font: PDFFont, size: number, max: number) {
  let s = size;
  while (s > 6 && font.widthOfTextAtSize(text, s) > max) s -= 0.5;
  return s;
}

function list(names: string[]) {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}
