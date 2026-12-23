// Фигура атлета: одна цельная сетка на скелете (skin.ts), цвета мышц и красная подсветка работающих.
import { Bone, BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial, Skeleton, SkinnedMesh, Vector3, type Material } from 'three';
import { ANIMS, type AnimId } from '../logic/poses';
import { PALM } from '../logic/rig';
import type { Load } from '../logic/muscles';
import type { Anatomy } from './athlete';
import type { Body3 } from './body';
import { BONES } from './bones';
import type { BodyMesh } from './shape';
import { COLORS, GROUPS } from './parts';
import { frontOf, Skin, V3, type HandAt } from './skin';

const PALETTE = COLORS.map((c) => new Color(c));

/** Тело человека: своя форма вместо скелета, цвета мышц те же. */
export class OwnBody {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;

  constructor(a: Anatomy) {
    const g = new BufferGeometry();
    for (const k of ['position', 'normal', 'aGrow']) g.setAttribute(k, new BufferAttribute(new Float32Array(a.pos.length), 3));
    for (const k of ['aCloth', 'aHeat']) g.setAttribute(k, new BufferAttribute(new Float32Array(a.pos.length / 3), 1));
    g.setAttribute('aPaint', new BufferAttribute(a.paint, 4));
    g.setAttribute('aLine', new BufferAttribute(a.line, 2));
    g.setIndex(new BufferAttribute(a.idx, 1));
    this.mesh = new Mesh(g, makeBodyMat(true));
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** k — доля прироста мышц: 0 — как сейчас. */
  show(b: BodyMesh, k: number) {
    own.uGrow.value = k;
    const put = (name: string, x: Float32Array<ArrayBuffer>) => {
      const at = this.mesh.geometry.getAttribute(name) as BufferAttribute;
      if (at.array === x) return;
      at.array = x;
      at.needsUpdate = true;
    };
    put('position', b.pos);
    put('normal', b.nrm);
    put('aCloth', b.cloth);
    put('aGrow', b.grow);
    put('aHeat', b.heat);
  }
}

function toGeometry(a: Anatomy): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(a.pos, 3));
  g.setAttribute('normal', new BufferAttribute(a.nrm, 4, true));
  g.setAttribute('aPaint', new BufferAttribute(a.paint, 4));
  g.setAttribute('aLine', new BufferAttribute(a.line, 2));
  g.setAttribute('skinIndex', new BufferAttribute(a.bones, 4));
  g.setAttribute('skinWeight', new BufferAttribute(a.weights, 4, true));
  g.setIndex(new BufferAttribute(a.idx, 1));
  return g;
}

// ---------- Материал ----------
/** Работающие мышцы: основные — ярко-красные, помощники — светлее. */
const RED = new Color('#e01a10');
const RED2 = new Color('#f2705c');
const flags = () => ({ value: new Array<number>(GROUPS.length).fill(0) });
const hot = { uMain: flags(), uAlso: flags(), uRed: { value: RED }, uRed2: { value: RED2 }, uPal: { value: PALETTE }, uCalm: { value: 0 } };

/** Ровный цвет тела человека: глина, а не чья-то кожа. */
const clay = new Color('#d9c5b2');
const CLAY = `#define CLAY ${[clay.r, clay.g, clay.b].map((x) => x.toFixed(4)).join(', ')}`;

/** Шорты: ткань с кантом по краю. Работающие мышцы под ней чуть просвечивают красным. */
const SHORTS = `float cpx = max(fwidth(vCloth), 1e-3);
float fab = smoothstep(-cpx, cpx, vCloth);
float edge = fab * (1.0 - smoothstep(0.3, 0.3 + cpx, vCloth));
vec3 fabric = mix(vec3(0.085, 0.105, 0.125), vec3(0.16, 0.19, 0.22), edge);
body = mix(body, mix(fabric, uRed, vHeat * 0.4), fab);`;

/** Прирост мышц у тела человека. */
const own = { uGrow: { value: 0 } };

/**
 * Какие мышцы подсветить и насколько ярко. У разминки и растяжки подсветки нет.
 * calm — остальные мышцы почти без цвета: на схеме спереди и сзади важны только красные.
 */
export function setHot(load: Load, calm = false) {
  hot.uCalm.value = calm ? 1 : 0;
  GROUPS.forEach((g, i) => {
    const v = load[g] ?? 0;
    hot.uMain.value[i] = Math.max(0, v * 2 - 1);
    hot.uAlso.value[i] = v > 0 ? 1 : 0;
  });
}

/** Материал тела: цвет своей мышцы, светлые сухожилия, волокна, бороздки по краям и мягкая тень в углублениях. */
export function makeBodyMat(skin = false): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: skin ? 0.62 : 0.5, metalness: 0 });
  // У тела человека рельеф под кожей: бороздки мягче, волокон нет.
  const relief = skin ? 0.1 : 1;
  if (skin) m.customProgramCacheKey = () => 'skin';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, hot, skin ? own : null);
    const n = GROUPS.length;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
${skin ? CLAY : ''}
attribute vec4 aPaint;
attribute vec2 aLine;
${skin ? 'attribute vec3 aGrow;\nattribute float aCloth;\nattribute float aHeat;\nuniform float uGrow;\nvarying float vCloth;\nvarying float vHeat;' : ''}
uniform float uMain[${n}];
uniform float uAlso[${n}];
uniform vec3 uRed;
uniform vec3 uRed2;
uniform vec3 uPal[${PALETTE.length}];
uniform float uCalm;
varying vec4 vCol;
varying vec4 vSkin;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
${skin ? 'transformed += aGrow * uGrow;\nvCloth = aCloth;\nvHeat = aHeat * smoothstep(0.0, 0.6, uGrow);' : ''}
int pc = int(aPaint.x + 0.5);
int pg = int(aPaint.y + 0.5) - 1;
float hotA = pg >= 0 ? uMain[pg] : 0.0;
float hotB = pg >= 0 ? uAlso[pg] : 0.0;
vec3 rest = ${skin ? 'vec3(CLAY)' : 'mix(uPal[pc], uPal[0] * 0.93, pc > 1 ? uCalm * 0.86 : 0.0)'};
vCol = vec4(mix(mix(rest, uRed2, hotB * 0.92), uRed, hotA * 0.96), max(hotA, hotB * 0.35));
vSkin = vec4(aPaint.zw / 255.0, aLine.x / 400.0, aLine.y * ${(1.5 / 255).toFixed(6)});`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
${skin ? `${CLAY}\nvarying float vCloth;\nvarying float vHeat;` : ''}
uniform vec3 uRed;
uniform vec3 uPal[${PALETTE.length}];
varying vec4 vCol;
varying vec4 vSkin;
vec3 bumpNormal(vec3 pos, vec3 n, vec2 dh, float fd) {
  vec3 sx = dFdx(pos);
  vec3 sy = dFdy(pos);
  vec3 r1 = cross(sy, n);
  vec3 r2 = cross(n, sx);
  float det = dot(sx, r1) * fd;
  vec3 gr = sign(det) * (dh.x * r1 + dh.y * r2);
  return normalize(abs(det) * n - gr);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float belly = smoothstep(0.12, 0.8, vSkin.x);
${skin ? 'vec3 body = mix(vec3(CLAY), uRed, vHeat * 0.62);' : 'vec3 body = mix(uPal[0], vCol.rgb, belly);'}
// Бороздка по краю мышцы. Вдали становится шире, но бледнее — не рябит.
float px = max(fwidth(vSkin.w), 1e-4);
float cw = max(0.16, px * 0.9);
float crease = exp(-vSkin.w * vSkin.w / (cw * cw)) * (0.16 / cw);
// Волокна вдоль мышцы.
float fa = vSkin.z * 12.0;
float fFade = (1.0 - smoothstep(0.6, 1.9, fwidth(fa))) * belly * smoothstep(0.05, 0.35, vSkin.w);
float fLine = ${skin ? '0.0' : '0.6 * sin(fa) + 0.4 * sin(fa * 2.3 + 1.7)'};
body *= 1.0 + 0.045 * fLine * fFade;
${skin ? 'float bare = 1.0 - smoothstep(1.0, 1.5, -vCloth);' : ''}
body *= 1.0 - ${(0.3 * relief).toFixed(3)} * crease${skin ? ' * bare' : ''};
body *= mix(vec3(0.5, 0.42, 0.44), vec3(1.0), ${skin ? '1.0 - 0.3 * bare * (1.0 - smoothstep(0.15, 0.95, vSkin.y))' : 'smoothstep(0.15, 0.95, vSkin.y)'});
${skin ? SHORTS : ''}
diffuseColor.rgb = body;`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uRed * ' + (skin ? 'vHeat * 0.05' : 'vCol.a * belly * 0.2') + ';')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
float fh = 0.012 * fLine * fFade;
normal = bumpNormal(-vViewPosition, normal, vec2(dFdx(fh), dFdy(fh)), faceDirection);`,
      );
  };
  return m;
}

// ---------- Кисти ----------
/**
 * Как держит кисть: flat — ладонь на опоре, open — раскрытая у бедра, остальные — хват,
 * слово говорит, куда смотрит ладонь: fwd — вперёд, back — к себе, sup — к плечу, in — друг к другу, feet — к ногам, hip — к тазу. sides — раскрытые ладони по бокам рюкзака,
 * foot — рука держит свою стопу сзади, clasp — руки сцеплены в замок.
 */
type Hold = 'flat' | 'wall' | 'open' | 'fwd' | 'back' | 'sup' | 'in' | 'feet' | 'hip' | 'sides' | 'foot' | 'clasp';
const HOLD: Partial<Record<AnimId, Hold>> = {
  pushIncline: 'flat',
  pushKnee: 'flat',
  pushFull: 'flat',
  pushDecline: 'flat',
  pike: 'flat',
  pikeHigh: 'flat',
  plank: 'flat',
  sidePlank: 'flat',
  sChild: 'flat',
  rowOne: 'in',
  wallPush: 'wall',
  sQuad: 'wall',
  sChest: 'clasp',
  rowTwo: 'in',
  squatGoblet: 'sides',
  pressStand: 'sides',
  cableRow: 'in',
  pullup: 'fwd',
  pullNeg: 'fwd',
  pulldown: 'fwd',
  seatedPress: 'fwd',
  benchDb: 'feet',
  lateral: 'hip',
  rdl: 'back',
  curl: 'sup',
};
/** Высота опоры под ладонью. */
const REST: Partial<Record<AnimId, number>> = { pushIncline: 42, pushKnee: 1.2, pushFull: 1.2, pike: 1.2, plank: 1.2, sidePlank: 1.2, sChild: 1.2, rowOne: 25 };

/** Где сейчас рукоятка в каждой руке и куда она направлена: по ним ставятся снаряды. */
export const grips = [0, 1].map(() => ({ at: new Vector3(), axis: new Vector3(0, 0, 1) }));

/** Скелет, которому матрицы костей считает skin.ts: дерево костей не нужно. */
class FlatSkeleton extends Skeleton {
  constructor(private from: Float32Array) {
    super(Array.from({ length: BONES }, () => new Bone()));
    this.computeBoneTexture();
  }
  override update() {
    this.boneMatrices!.set(this.from);
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
  }
}

export class Figure {
  root = new Group();
  readonly skin: Skin;
  readonly mesh: SkinnedMesh;

  constructor(body: Anatomy, mat: Material) {
    this.skin = new Skin(body.fingers);
    this.mesh = new SkinnedMesh(toGeometry(body), mat);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.bind(new FlatSkeleton(this.skin.out), this.mesh.matrixWorld);
    this.root.add(this.mesh);
  }

  pose(b: Body3, id: AnimId) {
    this.skin.pose(b, ANIMS[id].view === 'front', (i, df, foreFront) => holdAt(i, id, b, df, foreFront));
  }
}

/** Как держать кисть i в этом упражнении. Заодно запоминает, где рукоятка. */
function holdAt(i: 0 | 1, id: AnimId, b: Body3, df: Vector3, foreFront: Vector3): HandAt {
  const wr = V3(b.wr[i]);
  const up = V3(b.up);
  const fwd = V3(b.fwd);
  const inward = V3(b.sh[1 - i]).sub(V3(b.sh[i])).normalize();
  let hold = HOLD[id] ?? 'open';
  // У каждой руки своё дело: боковая планка, растяжка у стены, тяга с опорой на стул.
  if ((hold === 'flat' && wr.y > (REST[id] ?? 0) + 9) || (hold === 'wall' && wr.x < 18)) hold = 'open';
  if (id === 'rowOne' && i === 1) hold = 'flat';
  if (id === 'sQuad' && i === 0) hold = 'foot';
  const y = df.clone();
  let palm: Vector3;
  if (hold === 'flat' || hold === 'wall') {
    // Ладонь лежит на опоре: пальцы вдоль предплечья, а если оно стоит отвесно — в сторону головы. У стены — вверх.
    const down = hold === 'flat' ? new Vector3(0, -1, 0) : new Vector3(1, 0, 0);
    if (hold === 'wall') y.set(0, 1, 0);
    else {
      y.y = 0;
      y.addScaledVector(up.clone().setY(0), 1.2).normalize();
    }
    // Основание ладони толще пальцев, поэтому кисть чуть наклонена.
    const t = (PALM.tilt * Math.PI) / 180;
    palm = down.clone().multiplyScalar(Math.cos(t)).addScaledVector(y, -Math.sin(t));
    y.multiplyScalar(Math.cos(t)).addScaledVector(down, Math.sin(t));
  } else if (hold === 'foot') {
    // Ладонь сбоку на стопе, пальцы обхватывают подъём.
    y.copy(V3(b.fn[i]));
    palm = inward.clone().addScaledVector(y, -inward.dot(y)).normalize();
  } else if (hold === 'clasp') {
    // Ладони друг к другу, пальцы переплетены.
    y.addScaledVector(inward, -y.dot(inward)).normalize();
    palm = inward.clone();
  } else {
    const medial = new Vector3().crossVectors(df, foreFront).multiplyScalar(inward.dot(V3(b.lat)) < 0 ? -1 : 1);
    const hint: Record<Exclude<Hold, 'flat' | 'wall' | 'foot' | 'clasp'>, Vector3> = {
      // Свободная кисть едет за предплечьем: большой палец вперёд, ладонь к телу и чуть назад.
      open: medial.addScaledVector(foreFront, -0.27),
      hip: inward.clone().addScaledVector(up, -0.6),
      fwd,
      back: foreFront.clone().negate(),
      sup: foreFront,
      in: inward,
      sides: inward,
      feet: up.clone().negate(),
    };
    if (hold === 'sides') {
      // Ладони прижаты к бокам рюкзака: пальцы вдоль него, внутрь не заходят.
      y.addScaledVector(inward, -y.dot(inward)).normalize();
      palm = inward.clone();
    } else palm = frontOf(df, [[hint[hold].clone().normalize(), 1], [foreFront, 0.001]]);
  }
  const g = grips[i];
  const grasp = hold === 'flat' || hold === 'wall' ? 'flat' : hold === 'open' || hold === 'sides' ? 'open' : hold === 'foot' || hold === 'clasp' ? 'cup' : 'fist';
  g.axis.crossVectors(y, palm);
  g.at.copy(wr);
  if (hold === 'sides') g.at.addScaledVector(y, 2.4);
  else {
    // Середина кулака чуть ближе к мизинцу.
    const little = inward.dot(V3(b.lat)) < 0 ? 0.75 : -0.75;
    g.at.addScaledVector(y, PALM.grip[0]).addScaledVector(palm, PALM.grip[1]).addScaledVector(g.axis, little);
  }
  return { y, palm, grasp };
}
