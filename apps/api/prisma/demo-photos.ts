import sharp from "sharp";

/**
 * Desenhos que fazem o papel das fotos na demonstração: são ilustrações, e parecem
 * ilustrações. Entram pelo mesmo caminho de uma foto enviada pela tela.
 */

const PAPER = "#f3f5fd";
const GRID = "#dde2f5";
const INK = "#26358c";
const STEEL = "#c9cfe6";
const DARK = "#5a6187";
const RED = "#c0262d";

const sheet = (content: string) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" width="1200" height="900">
  <defs>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M40 0H0V40" fill="none" stroke="${GRID}" stroke-width="2"/>
    </pattern>
  </defs>
  <rect width="1200" height="900" fill="${PAPER}"/>
  <rect width="1200" height="900" fill="url(#grid)"/>
  <g stroke="${INK}" stroke-width="9" stroke-linejoin="round" stroke-linecap="round">${content}</g>
</svg>`;

/** Pastilha vista de lado: a chapa de aço e, por cima, o material que gasta. */
const pad = (thickness: number, color: string) => {
  const top = 560 - thickness;
  return sheet(`
    <path d="M250 560h700l40 70H210z" fill="${STEEL}"/>
    <path d="M250 560h700l40 70H210z M330 630v50h90v-50 M780 630v50h90v-50" fill="none"/>
    <rect x="300" y="${top}" width="600" height="${thickness}" rx="8" fill="${color}"/>
    <path d="M600 ${top}v${thickness}" stroke-width="6"/>
    <g stroke="${RED}" stroke-width="7" fill="none">
      <path d="M985 ${top}h90 M985 560h90"/>
      <path d="M1040 ${top - 80}v62m-16-22 16 22 16-22 M1040 640v-62m-16 22 16-22 16 22"/>
    </g>`);
};

const scratches = [150, 178, 214, 236, 262]
  .map((radius) => `<circle cx="600" cy="450" r="${radius}" stroke="${RED}" stroke-width="5"/>`)
  .join("");
const holes = Array.from({ length: 5 }, (_, index) => {
  const angle = (index / 5) * 2 * Math.PI - Math.PI / 2;
  const [x, y] = [600 + 78 * Math.cos(angle), 450 + 78 * Math.sin(angle)];
  return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="15" fill="${PAPER}" stroke-width="6"/>`;
}).join("");

const teeth = Array.from(
  { length: 15 },
  (_, index) => `<path d="M${135 + index * 64} 470v62h34v-62" fill="${DARK}" stroke-width="7"/>`,
).join("");

const DRAWINGS = {
  wornPad: pad(34, RED),
  newPad: pad(150, DARK),
  scratchedDisc: sheet(`
    <circle cx="600" cy="450" r="330" fill="${STEEL}"/>
    <g fill="none">${scratches}</g>
    <circle cx="600" cy="450" r="128" fill="#e6e9f6"/>
    ${holes}
    <circle cx="600" cy="450" r="34" fill="${PAPER}"/>`),
  crackedBelt: sheet(`
    <path d="M90 360h1020v112H90z" fill="${DARK}"/>
    ${teeth}
    <g stroke="${RED}" fill="none" stroke-width="8">
      <path d="M330 366l18 34-14 30 16 36 M560 366l-16 38 20 28-12 34 M790 366l14 30-18 36 18 34"/>
      <circle cx="560" cy="418" r="112" stroke-width="7"/>
    </g>`),
};

export type Drawing = keyof typeof DRAWINGS;

export const drawPhoto = (drawing: Drawing): Promise<Buffer> =>
  sharp(Buffer.from(DRAWINGS[drawing])).png().toBuffer();
