/**
 * Draws every picture in public/art, in one style and from the brand colors:
 *
 *   node scripts/draw-art.mjs
 *
 * The files are committed; run this only after changing a drawing. Cards crop
 * the top and bottom, and put a play button in the middle, so people stand to
 * one side and everything that matters is between y = 60 and y = 390.
 */
import { mkdirSync, writeFileSync } from "node:fs";

const OUT = new URL("../public/art/", import.meta.url);
mkdirSync(OUT, { recursive: true });

const C = {
  blue: "#2a6fb0", navy: "#1f5a92", sky: "#a9cbe8", green: "#3f7d5c", sage: "#9dbf9f", moss: "#6f9c77",
  gold: "#f2b463", sand: "#f3e3c8", cream: "#fbf3e4", clay: "#c07a5a", rose: "#d69a8a", plum: "#6d6a9c",
  wood: "#8a5a3c", ink: "#38506b", brown: "#5a3b2a",
};
const SKIN = ["#c98f6b", "#e8b995", "#8d5a3c", "#f0c9a8"];
const HAIR = ["#e4e2de", "#b9b5af", "#f4f1ec", "#77716c"];

const line = (d, color, width, extra = "") =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const fill = (d, color, extra = "") => `<path d="${d}" fill="${color}" ${extra}/>`;
const dot = (x, y, r, color, extra = "") => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" ${extra}/>`;
const box = (x, y, w, h, r, color, extra = "") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${color}" ${extra}/>`;
const at = (x, y, inner, s = 1, more = "") => `<g transform="translate(${x} ${y}) scale(${s}) ${more}">${inner}</g>`;

/* ---------------------------------------------------------------- people -- */

const ARMS = {
  down: [[-46, -166], [-42, -122]], open: [[-72, -232], [-108, -268]], wide: [[-74, -204], [-118, -206]],
  up: [[-60, -262], [-22, -312]], belly: [[-54, -172], [-14, -150]], front: [[-58, -184], [-30, -206]],
  knee: [[-48, -166], [-30, -126]], ball: [[-62, -190], [-20, -186]], push: [[-66, -200], [-96, -236]],
};
const mirror = (points) => points.map(([x, y]) => [-x, y]);
const LEGS = {
  stand: [[-15, -62], [-17, 0]], wide: [[-44, -64], [-62, 0]], sit: [[-24, -66], [-25, 0]],
};

/**
 * Someone facing us, feet at the origin, about 300 tall. `arms` and `legs` are
 * [left, right]: a name above, or the points of the elbow and hand, or of the
 * knee and foot. `drop` lowers the body for sitting; `lean` tilts it.
 */
function person({ arms = ["down", "down"], legs = ["stand", "stand"], drop = 0, lean = 0, shirt = C.blue, pants = C.ink,
  skin = 0, hair = 0, style = "bun", sash = "#fbf8f2", glasses = false } = {}) {
  const limb = (set, value, right) => (typeof value === "string" ? (right ? mirror(set[value]) : set[value]) : value);
  const [armL, armR] = [limb(ARMS, arms[0], false), limb(ARMS, arms[1], true)];
  const [legL, legR] = [limb(LEGS, legs[0], false), limb(LEGS, legs[1], true)];
  const tone = SKIN[skin];
  const grey = HAIR[hair];
  const hip = -118 + drop;
  const leg = ([knee, foot], side) =>
    line(`M${side * 13} ${hip}Q${knee[0]} ${knee[1]} ${foot[0]} ${foot[1] - 10}`, pants, 29) +
    line(`M${foot[0]} ${foot[1] - 4}h${side * 13}`, C.brown, 14);
  const arm = ([elbow, hand], side) =>
    line(`M${side * 27} -208Q${elbow[0]} ${elbow[1]} ${hand[0] * 0.86 + elbow[0] * 0.14} ${hand[1] * 0.86 + elbow[1] * 0.14}`, shirt, 23) +
    dot(hand[0] * 1.06 - elbow[0] * 0.06, hand[1] * 1.06 - elbow[1] * 0.06, 11, tone);
  const head =
    (style === "bun" ? dot(0, -303, 13, grey) : "") +
    (style === "bob" ? box(-33, -290, 66, 58, 28, grey) : `<ellipse cx="0" cy="-268" rx="31" ry="32" fill="${grey}"/>`) +
    box(-10, -246, 20, 32, 9, tone, 'style="filter:brightness(.93)"') +
    `<ellipse cx="0" cy="-261" rx="25" ry="28" fill="${tone}"/>` +
    (style === "bald"
      ? fill("M-25 -268q-7 14 -1 24q-10 -6 -6 -24zM25 -268q7 14 1 24q10 -6 6 -24z", grey) + `<ellipse cx="0" cy="-279" rx="22" ry="14" fill="${tone}"/>`
      : fill("M-26 -266Q-14 -298 0 -297Q14 -298 26 -266Q8 -284 -26 -266Z", grey)) +
    line("M-15 -261q5 5 10 0M5 -261q5 5 10 0", C.brown, 2.4) +
    line("M-9 -248q9 8 18 0", C.brown, 2.4) +
    dot(-16, -251, 4.5, "#d9705a", 'opacity=".28"') + dot(16, -251, 4.5, "#d9705a", 'opacity=".28"') +
    (glasses ? `<g fill="none" stroke="${C.ink}" stroke-width="2"><circle cx="-10" cy="-261" r="8.5"/><circle cx="10" cy="-261" r="8.5"/></g>` : "");
  const torso =
    fill("M-34 -212Q0 -230 34 -212Q38 -160 31 -112Q0 -104 -31 -112Q-38 -160 -34 -212Z", shirt) +
    line("M-12 -221L4 -172M12 -221L-6 -178", sash, 5) + line("M-32 -140Q0 -132 32 -140", sash, 8) + line("M4 -136l7 24M2 -136l-5 21", sash, 5);
  return (
    leg(legL, -1) + leg(legR, 1) +
    `<g transform="translate(0 ${drop}) rotate(${lean} 0 -118)">${torso}${head}${arm(armL, -1)}${arm(armR, 1)}</g>`
  );
}

const chair = (color = C.wood) =>
  line("M-42 -196V0M42 -196V0M-50 -70H50", color, 9) + line("M-40 -188H40M-40 -164H40", color, 8);
const seated = (options = {}) => chair(options.chair) + person({ arms: ["knee", "knee"], legs: ["sit", "sit"], drop: 46, ...options });
const shadow = (w = 80) => `<ellipse cx="0" cy="3" rx="${w}" ry="8" fill="#38506b" opacity=".16"/>`;
const stand = (x, y, s, options, w) => at(x, y, shadow(w) + person(options), s);
const sit = (x, y, s, options) => at(x, y, shadow(70) + seated(options), s);

/* --------------------------------------------------------------- scenery -- */

const sky = (from, to) =>
  `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="800" height="450" fill="url(#g)"/>`;
const sun = (x, y, r, color = C.gold) => dot(x, y, r * 1.45, color, 'opacity=".28"') + dot(x, y, r, color, 'opacity=".75"');
const hills = (a = C.sage, b = C.moss) =>
  fill("M0 300C130 240 250 290 380 264S640 220 800 284V450H0Z", a) + fill("M0 362C170 316 320 366 470 340S700 330 800 356V450H0Z", b);
const cloud = (x, y, s = 1) => at(x, y, fill("M0 0a18 18 0 0 1 18 -22a26 26 0 0 1 48 -4a20 20 0 0 1 28 26z", "#fff", 'opacity=".7"'), s);
const tree = (x, y, s = 1, color = C.green) =>
  at(x, y, line("M0 0V-70M0 -40l18 -18", C.wood, 9) + dot(0, -104, 46, color) + dot(-30, -80, 30, color) + dot(32, -84, 32, color) + dot(-12, -118, 16, "#fff", 'opacity=".12"'), s);
const leaf = (x, y, turn, color = C.green, s = 1) => at(x, y, fill("M0 0C14 -16 14 -40 0 -58C-14 -40 -14 -16 0 0Z", color), s, `rotate(${turn})`);
const plant = (x, y, s = 1) =>
  at(x, y, leaf(0, -34, -38, C.moss, 1.2) + leaf(0, -34, 38, C.moss, 1.2) + leaf(0, -34, -14, C.green, 1.5) + leaf(0, -34, 16, C.green, 1.4) + fill("M-26 -38H26L20 0H-20Z", C.clay), s);
const room = (wall, floor) => `<rect width="800" height="450" fill="${wall}"/><rect y="340" width="800" height="110" fill="${floor}"/><rect y="334" width="800" height="7" fill="#fff" opacity=".55"/>`;
const windowPane = (x, y, w, h, view) =>
  `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${view}</svg><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="none" stroke="#fff" stroke-width="11"/>` +
  line(`M${x + w / 2} ${y}v${h}M${x} ${y + h / 2}h${w}`, "#fff", 6);
const dayView = box(0, 0, 400, 300, 0, "#cfe3f3") + dot(130, 60, 26, C.gold) + fill("M0 130Q80 90 180 124T400 110V300H0Z", C.sage);
const mat = (x, y, w, color = C.blue) => `<ellipse cx="${x}" cy="${y + 7}" rx="${w / 2}" ry="17" fill="#38506b" opacity=".18"/>` + fill(`M${x - w / 2 + 28} ${y - 14}H${x + w / 2 - 28}L${x + w / 2} ${y + 10}H${x - w / 2}Z`, color);
const waves = (x, y, color, n = 3) => Array.from({ length: n }, (_, i) => line(`M${x} ${y + i * 26}q24 -18 48 0t48 0t48 0`, color, 6, `opacity="${0.9 - i * 0.2}"`)).join("");
const rings = (x, y, color, radii) => radii.map((r, i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${color}" stroke-width="5" opacity="${0.75 - i * 0.18}"/>`).join("");
const turn = (x, y, r, color) => line(`M${x - r} ${y}a${r} ${r} 0 1 1 ${r * 0.6} ${r * 0.8}`, color, 5) + line(`M${x - r * 0.4 + 11} ${y + r * 0.8 - 11}l-11 11l13 8`, color, 5);
const stones = (x, y, s = 1) => at(x, y, [[0, 60, 20, "#8d9aa5"], [-4, 46, 17, "#a9b4bc"], [5, 34, 14, "#7f8c97"], [0, 22, 11, "#b9c2c9"]].map(([dx, rx, ry, c], i) => `<ellipse cx="${dx}" cy="${-18 - [0, 33, 60, 83][i]}" rx="${rx}" ry="${ry}" fill="${c}"/>`).join(""), s);
const tick = (x, y, s = 1, color = "#fff") => at(x, y, line("M-12 0l9 10l17 -20", color, 7), s);
const calendar = (x, y, done) =>
  box(x, y, 210, 190, 16, "#fff") + fill(`M${x} ${y + 44}V${y + 16}a16 16 0 0 1 16 -16H${x + 194}a16 16 0 0 1 16 16V${y + 44}Z`, C.clay) + line(`M${x + 52} ${y - 9}v22M${x + 158} ${y - 9}v22`, C.brown, 8) +
  Array.from({ length: 20 }, (_, i) => dot(x + 29 + (i % 5) * 38, y + 69 + Math.floor(i / 5) * 33, 11.5, i < done ? C.green : "#e5dccd") + (i < done ? tick(x + 28 + (i % 5) * 38, y + 69 + Math.floor(i / 5) * 33, 0.42) : "")).join("");
const sprout = (x, y, h) => line(`M${x} ${y}V${y - h}`, C.green, 6) + Array.from({ length: Math.ceil(h / 34) }, (_, i) => leaf(x, y - h + i * 32 + 4, -52, C.moss, 0.62) + leaf(x, y - h + i * 32 + 4, 52, C.green, 0.62)).join("");

const DAWN = sky("#f7dfbd", C.cream);
const MORNING = sky("#d5e7f5", "#fbf6ea");

const F = { mei: { hair: 0, skin: 0 }, sam: { style: "bald", hair: 1, skin: 1, shirt: C.green, pants: "#4c4a44" }, ada: { style: "bob", hair: 0, skin: 2, shirt: C.clay, pants: "#4a5a50" }, tom: { style: "short", hair: 2, skin: 3, shirt: C.navy, pants: "#6b635a", glasses: true }, rosa: { style: "bob", hair: 3, skin: 1, shirt: C.plum, pants: "#3f4a5a" } };

/* -------------------------------------------------------------- pictures -- */

const art = {
  // Videos, named after their address.
  "video-seated-balance-and-breathing": room("#f6e8d2", "#d9b993") + windowPane(90, 84, 230, 180, dayView) + plant(390, 372, 1.2) + sit(590, 384, 1.12, { ...F.mei, arms: ["belly", "belly"] }),
  "video-soft-hands-gentle-joint-mobility": room("#f5ddd0", "#cf9f86") + dot(585, 190, 150, "#fff", 'opacity=".35"') + turn(462, 170, 30, C.clay) + turn(716, 170, 30, C.clay) + plant(170, 372, 1.6) + sit(585, 384, 1.12, { ...F.ada, arms: ["push", "push"] }),
  "video-standing-tall-wall-supported-stances": room("#dbe8f2", "#b9c7d2") + box(690, 0, 110, 341, 0, "#a9c3d8") + box(682, 0, 10, 341, 0, "#fff") + windowPane(110, 84, 210, 170, dayView) + stand(590, 384, 1.02, { ...F.tom, arms: ["down", [[62, -212], [94, -226]]] }),
  "video-qigong-morning-flow": DAWN + sun(560, 190, 112) + hills() + tree(130, 340, 1.25) + stand(560, 390, 0.98, { ...F.mei, arms: ["up", "up"], legs: ["wide", "wide"] }, 100),
  "video-tai-chi-weight-shifts": MORNING + sun(170, 130, 48) + cloud(300, 120) + hills("#b7d0b4", C.moss) + tree(90, 360, 1.1) + stand(570, 390, 1.04, { ...F.sam, arms: [[[-72, -186], [-112, -214]], [[58, -176], [22, -166]]], legs: [[[-72, -70], [-66, 0]], [[40, -62], [84, 0]]], lean: -5, drop: 16 }, 120),
  "video-how-to-fall-safely": room("#f3e6c9", "#cda869") + mat(580, 384, 400, C.blue) + line("M400 166Q470 78 560 96", C.wood, 7, 'stroke-dasharray="4 18"') + line("M426 144l-28 24l36 8", C.wood, 7) + at(590, 384, person({ ...F.rosa, arms: [[[-66, -160], [-84, -112]], [[52, -170], [58, -138]]], legs: [[[60, -96], [84, 0]], [[96, -108], [116, 0]]], drop: 96, lean: -24 }), 1.12),
  "video-evening-wind-down": room("#4f4d78", "#6b4f5e") + windowPane(96, 80, 230, 180, box(0, 0, 400, 300, 0, "#2f3560") + dot(150, 56, 26, "#f6e7bd") + dot(162, 48, 24, "#2f3560") + [30, 70, 200, 180, 60].map((x, i) => dot(x, 30 + i * 22, 2.5, "#fff")).join("")) + dot(730, 190, 92, C.gold, 'opacity=".22"') + line("M730 384V200", C.wood, 8) + fill("M694 204L712 142H748L766 204Z", C.gold) + sit(560, 384, 1.12, { ...F.tom, shirt: "#8fa9c9", arms: ["knee", "knee"], chair: "#b08a6a" }),
  "video-three-calm-breaths": sky("#d6e9dc", "#f7f4e6") + rings(560, 210, C.green, [120, 165, 210]) + [0, 1, 2].map((i) => dot(130 + i * 78, 226, 18 + i * 9, C.green, `opacity="${0.35 + i * 0.22}"`)).join("") + `<rect y="352" width="800" height="98" fill="${C.sage}"/>` + sit(560, 390, 1.1, { ...F.sam, shirt: C.blue, arms: ["belly", "belly"] }),
  "video-the-eight-silken-breaths": sky("#cfe6df", "#fbf3e4") + hills("#a8cbb9", "#7fae98") + [0, 1, 2, 3].map((i) => line(`M${40 + i * 12} ${120 + i * 44}C220 ${20 + i * 56} 330 ${250 + i * 18} 470 ${150 + i * 24}`, [C.rose, C.gold, C.sky, C.blue][i], 11, 'opacity=".8"') + line(`M650 ${150 + i * 24}C700 ${70 + i * 40} 740 ${190 + i * 30} 820 ${110 + i * 46}`, [C.rose, C.gold, C.sky, C.blue][i], 11, 'opacity=".8"')).join("") + stand(560, 390, 1.02, { ...F.ada, shirt: "#fbf8f2", sash: C.clay, pants: C.ink, arms: ["wide", "wide"], legs: ["wide", "wide"] }, 100),
  "video-getting-up-from-the-floor": room("#f3e6c9", "#cda869") + mat(500, 384, 420, C.green) + at(650, 384, chair(), 1.05) + at(530, 384, person({ ...F.sam, shirt: C.blue, arms: ["down", [[60, -186], [88, -150]]], legs: [[[-58, -34], [-92, -4]], [[52, -84], [48, 0]]], drop: 50, lean: 8 }), 1.12) + line("M330 330V206M306 232l24 -28l24 28", C.wood, 8, 'opacity=".7"'),
  "video-steady-on-the-stairs": room("#efe3cf", "#c9ab84") + [0, 1, 2, 3, 4].map((i) => box(330 + i * 98, 344 - i * 46, 480, 300, 4, ["#b98d63", "#c39a71", "#cda67f", "#d7b38e", "#e0c09d"][i])).join("") + line("M340 250L770 48", C.wood, 13) + [0, 1, 2, 3].map((i) => line(`M${384 + i * 98} ${230 - i * 46}V${344 - i * 46}`, C.wood, 7)).join("") + at(525, 298, person({ ...F.mei, arms: ["down", [[56, -176], [66, -138]]], legs: [[[-16, -56], [-18, 0]], [[46, -88], [58, -44]]], lean: 3 }), 0.74) + plant(180, 372, 1.5),
  "video-loosen-hips-and-knees": room("#f5ddd0", "#cf9f86") + windowPane(96, 84, 210, 170, dayView) + at(690, 384, chair(), 1.05) + stand(560, 384, 1.02, { ...F.rosa, arms: ["belly", [[66, -186], [98, -186]]], legs: [[[-62, -108], [-46, -46]], "stand"] }) + turn(462, 270, 26, C.clay),
  "video-spiral-mobility-masterclass": sky("#f3d2c0", "#fbf3e4") + line("M560 220m0 0c18 -26 58 -4 46 34c-14 44 -84 42 -100 -10c-20 -68 56 -122 124 -94c86 36 92 148 16 196c-100 62 -230 -10 -234 -122", C.clay, 12, 'opacity=".38"') + `<rect y="356" width="800" height="94" fill="${C.rose}" opacity=".7"/>` + leaf(140, 300, -20, C.moss, 1.9) + leaf(170, 304, 24, C.green, 1.7) + leaf(120, 304, -58, C.green, 1.4) + stand(560, 390, 1.02, { ...F.tom, arms: ["open", [[74, -176], [104, -140]]], legs: ["wide", "stand"], lean: 6 }, 90),
  "video-walking-like-water": MORNING + sun(640, 110, 44) + fill("M0 262Q200 220 420 252T800 236V450H0Z", C.sage) + fill("M0 330C160 300 300 372 470 340S700 320 800 346V450H0Z", C.sky) + waves(60, 372, "#fff", 2) + waves(560, 392, "#fff", 2) + tree(110, 286, 0.95) + stones(700, 330, 0.7) + stand(520, 350, 0.92, { ...F.ada, arms: [[[-60, -178], [-76, -140]], [[56, -190], [72, -170]]], legs: [[[-34, -58], [-52, -2]], [[34, -64], [44, 0]]], lean: 2 }),

  // Journal posts.
  "post-chair-exercises": room("#f6e8d2", "#d9b993") + dot(400, 190, 210, "#fff", 'opacity=".28"') + sit(180, 384, 0.98, { ...F.sam, arms: ["knee", "knee"] }) + sit(400, 384, 0.98, { ...F.mei, arms: ["wide", "wide"] }) + sit(620, 384, 0.98, { ...F.ada, arms: ["up", "up"], drop: 46 }),
  "post-fall-safely": room("#f3e6c9", "#cda869") + mat(400, 384, 540, C.blue) + at(330, 384, person({ ...F.mei, arms: [[[-60, -170], [-72, -126]], [[64, -200], [92, -218]]], legs: [[[44, -92], [62, 0]], [[78, -98], [96, 0]]], drop: 92, lean: -6 }), 1.08) + stand(520, 384, 1, { ...F.tom, arms: [[[-52, -176], [-86, -152]], "down"], lean: -10 }),
  "post-calming-breath": sky("#cfe6df", "#fbf3e4") + rings(290, 190, "#fff", [96, 132, 168]) + waves(480, 130, C.green, 4) + leaf(700, 150, 60, C.moss, 0.9) + leaf(660, 300, 100, C.green, 0.8) + `<rect y="352" width="800" height="98" fill="${C.sage}"/>` + sit(290, 390, 1.1, { ...F.rosa, arms: ["belly", "belly"] }),
  "post-ninety-days": sky("#f7dfbd", C.cream) + sun(560, 190, 120) + calendar(130, 110, 18) + `<rect y="370" width="800" height="80" fill="${C.sage}"/>` + stand(560, 394, 1.02, { ...F.mei, arms: ["open", "open"] }),
  "post-consistency": MORNING + sun(690, 116, 46) + fill("M0 352Q400 312 800 350V450H0Z", C.moss) + [[130, 38], [240, 70], [350, 104], [460, 140], [570, 178], [680, 214]].map(([x, h]) => sprout(x, 346, h)).join(""),
  "post-soft-hands": room("#f5ddd0", "#cf9f86") + windowPane(90, 84, 200, 160, dayView) + sit(540, 390, 1.12, { ...F.ada, arms: ["front", "front"] }) + box(519, 194, 42, 34, 9, "#fff") + line("M561 202q17 7 0 18", "#fff", 6) + turn(430, 172, 24, C.clay) + turn(676, 172, 24, C.clay),

  // Focus areas; also the fallback for anything without a picture.
  "focus-balance": sky("#cfe1f1", "#fbf6ea") + sun(180, 130, 46) + hills("#b7d0b4", C.moss) + stones(230, 384, 1.25) + stand(560, 390, 1.02, { ...F.tom, arms: ["wide", "wide"], legs: [[[-58, -100], [-20, -58]], "stand"] }),
  "focus-breathing": sky("#cfe6df", "#fbf3e4") + rings(560, 200, "#fff", [110, 150, 190]) + waves(120, 150, C.green, 4) + `<rect y="352" width="800" height="98" fill="${C.sage}"/>` + sit(560, 390, 1.1, { ...F.mei, arms: ["ball", "ball"] }),
  "focus-joint-health": sky("#f5d9c9", "#fbf3e4") + turn(420, 168, 34, C.clay) + turn(700, 168, 34, C.clay) + `<rect y="352" width="800" height="98" fill="${C.rose}" opacity=".75"/>` + plant(180, 388, 1.7) + stand(560, 390, 1.02, { ...F.ada, shirt: C.green, arms: ["wide", "wide"] }),
  "focus-safety": sky("#f6e3b8", "#fbf6ea") + at(220, 214, fill("M0 -104L88 -72V-6C88 54 44 92 0 112C-44 92 -88 54 -88 -6V-72Z", C.blue) + fill("M0 -80L66 -56V-6C66 40 34 70 0 86Z", "#fff", 'opacity=".16"') + tick(-2, 4, 3.1)) + `<rect y="352" width="800" height="98" fill="#d9b978"/>` + at(680, 390, chair(), 1.02) + stand(550, 390, 1.02, { ...F.sam, arms: ["down", [[66, -188], [98, -188]]] }),
  "journal": sky("#e3ecf4", "#fbf3e4") + sun(400, 150, 74) + fill("M0 330Q400 290 800 330V450H0Z", C.sage) + fill("M400 372Q300 316 176 342V188Q300 164 400 216Q500 164 624 188V342Q500 316 400 372Z", "#fff") + line("M400 216V368", "#ddd4c6", 6) + [0, 1, 2, 3].map((i) => line(`M214 ${222 + i * 28}Q300 ${206 + i * 28} 368 ${238 + i * 28}M432 ${238 + i * 28}Q500 ${206 + i * 28} 586 ${222 + i * 28}`, "#c9d6e2", 6)).join("") + leaf(690, 340, 24, C.green, 1.4) + leaf(690, 340, -24, C.moss, 1.4) + leaf(110, 340, 20, C.green, 1.2) + leaf(110, 340, -26, C.moss, 1.3),

  // Home and About pages.
  "feature-balance": DAWN + sun(400, 180, 118) + hills() + tree(110, 350, 1.05) + tree(710, 346, 0.85, C.moss) + stand(400, 392, 1.02, { ...F.sam, arms: ["open", "open"], legs: [[[-58, -100], [-20, -58]], "stand"] }),
  "feature-safety": room("#e2edf5", "#bfd0dc") + dot(300, 200, 150, "#fff", 'opacity=".5"') + sit(290, 390, 1.1, { ...F.rosa, arms: ["knee", "knee"] }) + box(450, 96, 210, 252, 18, C.wood) + box(466, 116, 178, 216, 8, "#fff") + box(516, 80, 78, 34, 10, C.ink) + [0, 1, 2].map((i) => dot(498, 164 + i * 58, 18, C.green) + tick(496, 164 + i * 58, 0.72) + line(`M534 ${157 + i * 58}h84M534 ${173 + i * 58}h54`, "#c9d6e2", 8)).join(""),
  "feature-community": sky("#f3dcd2", "#fbf6ea") + sun(400, 150, 90) + hills("#b7d0b4", C.moss) + stand(230, 392, 0.94, { ...F.tom, arms: ["open", [[58, -176], [80, -150]]] }) + stand(570, 392, 0.94, { ...F.ada, arms: [[[-58, -176], [-80, -150]], "open"] }) + stand(400, 398, 0.98, { ...F.mei, arms: [[[-56, -180], [-86, -152]], [[56, -180], [86, -152]]] }) + at(400, 78, fill("M0 24C-34 0 -26 -28 -9 -26Q-2 -25 0 -16Q2 -25 9 -26C26 -28 34 0 0 24Z", "#cf6f5c")),
  "pillar-accessible": sky("#dbe8f2", "#fbf6ea") + box(250, 74, 300, 300, 26, C.ink) + box(268, 92, 264, 264, 12, "#fff") + `<path d="M304 218L338 128H350L384 218M316 190H372" fill="none" stroke="${C.navy}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>` + `<circle cx="432" cy="190" r="27" fill="none" stroke="${C.navy}" stroke-width="13"/>` + line("M461 164V218", C.navy, 13) + box(298, 252, 204, 32, 10, C.blue) + box(298, 298, 204, 32, 10, "#dbe8f2") + line("M600 170q26 46 0 92M632 146q44 70 0 140M664 124q62 92 0 184", C.blue, 9, 'opacity=".55"') + box(92, 172, 116, 78, 16, C.green) + fill("M116 246l-4 30l34 -28z", C.green) + line("M116 200h68M116 222h44", "#fff", 8),
  "pillar-progress": DAWN + sun(590, 140, 58) + fill("M0 380C200 372 300 330 420 270S640 170 800 176V450H0Z", C.sage) + fill("M0 420C240 412 380 372 520 312S700 250 800 252V450H0Z", C.moss) + [[70, 392, 1], [170, 380, 0.94], [262, 352, 0.88], [346, 316, 0.8], [424, 276, 0.74]].map(([x, y, s]) => `<ellipse cx="${x}" cy="${y}" rx="${36 * s}" ry="${12 * s}" fill="#fff" opacity=".85"/>`).join("") + stand(530, 240, 0.52, { ...F.mei, arms: ["open", "open"] }, 50) + tree(700, 200, 0.75),
  "about": DAWN + sun(400, 170, 104) + hills() + tree(50, 350, 1.15) + tree(752, 350, 1.05, C.moss) + [[160, F.sam], [280, F.ada], [400, F.mei], [520, F.tom], [640, F.rosa]].map(([x, who], i) => (i === 1 || i === 3 ? sit(x, 390, 0.84, { ...who, arms: ["up", "up"] }) : stand(x, 392, 0.86, { ...who, arms: ["up", "up"] }))).join(""),
};

/* ------------------------------------------ the team: their field, not them -- */

const badge = (from, to, inner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="400" height="400" fill="url(#g)"/><circle cx="320" cy="80" r="120" fill="#fff" opacity=".08"/><circle cx="60" cy="350" r="110" fill="#fff" opacity=".07"/>${inner}</svg>`;
const W = "#fff";
const team = {
  "team-design": badge(C.blue, C.navy, box(92, 112, 176, 150, 16, W) + box(92, 112, 176, 32, 14, C.sky) + box(112, 162, 62, 78, 8, C.gold) + line("M192 172h54M192 198h54M192 224h34", "#b9cbdc", 10) + at(268, 238, fill("M-14 -96H14V44L0 76L-14 44Z", C.gold) + fill("M-14 44L0 76L14 44Z", C.sand) + box(-14, -112, 28, 24, 8, C.rose), 1, "rotate(40)")),
  "team-instructor": badge("#4f8f6c", "#2f6b4c", fill("M112 120L160 96L200 150L240 96L288 120L272 300H128Z", W) + line("M160 98L214 214M240 98L186 214", "#cfdcd4", 11) + box(124, 212, 152, 26, 6, C.ink) + line("M196 228l-26 66M206 228l24 62", C.ink, 18)),
  "team-health": badge("#d08468", "#a65a42", fill("M200 304C84 226 88 126 146 118Q184 114 200 152Q216 114 254 118C312 126 316 226 200 304Z", W) + line("M118 208H168L184 172L208 244L224 208H282", "#c0573d", 12)),
  "team-communication": badge("#5f8fc4", "#34619a", box(84, 106, 178, 122, 26, W) + fill("M118 222l-6 48l52 -46z", W) + line("M116 146h112M116 176h112M116 204h64", "#a9c3de", 11) + box(196, 208, 126, 84, 22, C.gold) + fill("M292 288l8 34l-40 -34z", C.gold) + [230, 259, 288].map((x) => dot(x, 250, 8, W)).join("")),
  "team-impact": badge("#d3a04a", "#a06f1c", [[104, 72], [162, 112], [220, 146], [278, 190]].map(([x, h]) => box(x - 20, 296 - h, 42, h, 8, W)).join("") + line("M96 196L158 156L214 128L290 78M254 76h38v36", W, 13)),
  "team-education": badge("#7f7bb2", "#55528a", fill("M200 104L326 158L200 212L74 158Z", W) + fill("M128 194V250Q200 296 272 250V194L200 226Z", W, 'opacity=".85"') + line("M312 164V238", C.gold, 9) + dot(312, 250, 15, C.gold)),
  "team-software": badge("#3f6f8f", "#274b66", box(76, 100, 248, 176, 18, W) + box(94, 118, 212, 140, 8, "#274b66") + line("M158 158l-32 30l32 30M242 158l32 30l-32 30", C.sky, 13) + line("M214 150L188 226", C.gold, 13) + fill("M170 276H230L242 314H158Z", W) + line("M144 316H256", W, 13)),
};

for (const [name, body] of Object.entries(art)) {
  writeFileSync(new URL(`${name}.svg`, OUT), `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">${body}</svg>\n`);
}
for (const [name, svg] of Object.entries(team)) writeFileSync(new URL(`${name}.svg`, OUT), `${svg}\n`);
console.log(`Drew ${Object.keys(art).length + Object.keys(team).length} pictures.`);
