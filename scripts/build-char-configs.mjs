// Build pose-locked outfit configs for each character: img2img from the SAME base
// the face library came from, denoise 0.72, each char's identity preserved, only
// the outfit line swapped. Emits scripts/sprite-configs/{char}-poselock.json.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "sprite-configs");
const Q = ["masterpiece, best quality, highres, anime style, visual novel sprite, game cg", "cel shading, clean lineart, sharp focus"];
const HEAD = ["(solo:1.5), 1girl, one person", "white background, simple background, transparent background, png"];

const NEG = [
  "low quality, worst quality, blurry, deformed, extra fingers, bad anatomy, text, watermark, signature",
  "multiple girls, 2girls, multiple characters, split screen, mirror, reflection, duo",
  "ugly, duplicate, extra limbs, poorly drawn face, mutation, bad proportions",
  "reference sheet, multiple views, character sheet, expression sheet",
  "collage, grid, panels, borders, frames",
  "props, furniture, background objects",
  "shadow, cast shadow, drop shadow",
  "hat, headwear, headdress, cap, bonnet, hood, hair accessory on top",
  "back view, from behind, facing away, rear view",
  "close-up, portrait, full body",
  "sitting, kneeling",
  "background, grey background, gradient background, colored background",
  "child, loli, young", "chibi, glasses, headphones", "male, man, boy",
];

// Shared neck-down garment lines (sleeve-aware so the base sleeves don't bleed).
const OUTFITS = {
  casual: "casual outfit, fitted crop top, high-waisted denim shorts, bare arms",
  school: "school uniform, sailor uniform, white blouse, blue pleated skirt, red neckerchief",
  cheerleader: "cheerleader outfit, fitted crop top, pleated cheer skirt, holding pom poms",
  nurse: "nurse outfit, white nurse dress, short puffy sleeves, red cross emblem",
  vampire: "gothic vampire dress, black and crimson dress, corset bodice, lace frills",
  cowgirl: "cowgirl outfit, plaid tied crop shirt, denim short shorts, belt buckle, bare arms",
  maid: "maid outfit, black dress, white frilled apron, puffy short sleeves, white wrist cuffs",
  "bikini-front": "string bikini, two piece swimsuit, bare shoulders, bare arms, bare midriff, cleavage",
  formal: "elegant evening gown, off-shoulder dress, bare shoulders, satin formal dress",
  "school-skimpy": "revealing school uniform, cropped tied blouse, bare midriff, micro pleated skirt",
  "cheer-extreme": "skimpy cheerleader outfit, sleeveless crop top, bare midriff, micro cheer skirt, holding pom poms",
  cow: "cow print bikini, black and white cow pattern, bare shoulders, bare arms, bare midriff",
  demon: "succubus outfit, strapless black mini dress, bare shoulders, bare arms, small bat wings",
  clown: "colorful clown dress, ruffled collar, pom pom buttons, rainbow striped dress, puffy short sleeves",
  flamenco: "flamenco dancer dress, red ruffled dress, off-shoulder, layered ruffles",
  "gyaru-extreme": "skimpy gyaru outfit, tube top, micro skirt, bare midriff, bare arms",
  "nurse-skimpy": "revealing nurse outfit, cropped nurse top, bare midriff, micro skirt, red cross",
};

const BASE14 = ["casual","school","cheerleader","nurse","vampire","cowgirl","maid","bikini-front","formal","school-skimpy","cheer-extreme","cow","demon","clown"];

// identity = the per-character lines between HEAD and the outfit slot; accessory = after outfit.
const CHARS = {
  merrick: {
    input: "merrick-newbase.png", seed: 55960,
    identity: ["dark brown skin, smooth skin", "long black hair, hair past waist, straight hair", "green eyes, long eyelashes", "pretty face, mature face", "mature female, adult, tall, large breasts, slender waist, curvy", "cowboy shot, looking at viewer, standing, hand on hip"],
    accessory: ["gold hoop earrings, jade pendant necklace"],
    outfits: [...BASE14, "flamenco"],
  },
  kurisu: {
    input: "kurisu-newbase.png", seed: 55700,
    identity: ["fair skin, smooth skin", "long chestnut auburn hair, wavy hair, hair between eyes", "blue violet eyes, long eyelashes", "pretty face, mature face, detailed face, detailed eyes", "mature female, adult, slender, medium breasts, slender waist", "cowboy shot, looking at viewer, standing"],
    accessory: [],
    outfits: [...BASE14],
  },
  suzuka: {
    input: "suzuka-base.png", seed: 92001,
    identity: ["tan skin, tanlines, sun-kissed skin, smooth even skin", "long brown hair, light brown hair, wavy hair, gyaru", "brown eyes, gyaru makeup, thick eyelashes, eyeshadow", "pretty face, cute face, japanese, detailed face, detailed eyes", "mature female, adult, curvy, medium-large breasts, slender waist, thick thighs", "cowboy shot, looking at viewer, standing, hand on hip"],
    accessory: ["gold hoop earrings, choker, long nails"],
    outfits: [...BASE14.filter((o) => o !== "clown"), "gyaru-extreme", "nurse-skimpy"],
  },
  marin: {
    input: "marin-base.png", seed: 55979,
    identity: ["tanned skin, sun-kissed skin, smooth skin", "long blonde hair, dark roots, gradient hair, wavy hair, gyaru", "amber eyes, thick eyelashes, eyeshadow", "pretty face, mature face, detailed face, detailed eyes, freckles", "mature female, adult, tall, large breasts, slender waist, curvy, thick thighs", "cowboy shot, looking at viewer, standing, hand on hip"],
    accessory: ["gold hoop earrings, gold choker, layered necklaces, long nails"],
    outfits: [...BASE14.filter((o) => o !== "clown"), "gyaru-extreme", "nurse-skimpy"],
  },
  ticia: {
    input: "ticia-base.png", seed: 70301,
    identity: ["pale skin, porcelain skin, flawless pale skin, smooth even skin", "long straight black hair, jet black hair, very long hair, hair past waist", "dark brown eyes, intense eyes, piercing gaze, long eyelashes", "red lips, red lipstick, refined elegant face, defined jawline, detailed face, detailed beautiful eyes", "mature female, adult, tall, curvy, large breasts, slender waist, wide hips, thick thighs", "cowboy shot, looking at viewer, standing, hands clasped in front, chin up, regal composed"],
    accessory: ["dark nails, black choker"],
    outfits: [...BASE14.filter((o) => o !== "clown")],
  },
};

for (const [char, c] of Object.entries(CHARS)) {
  const jobs = c.outfits.map((o) => ({
    name: `${char}-v3-${o}-d72`, mode: "img2img", input: c.input, denoise: 0.72, seed: c.seed,
    positive: [...HEAD, ...c.identity, OUTFITS[o], ...c.accessory, ...Q],
  }));
  const cfg = { prefix: `${char}-v3`, outputDir: `public/sprites/${char}-regen`, positive: HEAD, negative: NEG, jobs };
  const out = join(DIR, `${char}-poselock.json`);
  writeFileSync(out, JSON.stringify(cfg, null, 2));
  console.log(`${char}: ${jobs.length} outfits -> ${out}`);
}
