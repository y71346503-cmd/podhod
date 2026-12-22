// Где у исходной модели суставы и за каким из них идёт каждая точка. Всё в метрах модели, левая сторона (+x).
import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three';

const v = (x, y, z) => new Vector3(x, y, z);
export const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Середины суставов: измерены по костям модели (головка бедра, мыщелки, таранная кость, головка плеча…). */
export const J = {
  hip: v(0, 0.889, 0),
  neck: v(0, 1.469, 0),
  head: v(0, 1.625, 0),
  sh: v(0.163, 1.392, -0.004),
  el: v(0.21, 1.118, -0.008),
  wr: v(0.251, 0.885, 0.038),
  hj: v(0.086, 0.889, 0),
  kn: v(0.074, 0.468, -0.002),
  an: v(0.07, 0.076, -0.006),
};
const dir = (a, b) => b.clone().sub(a).normalize();
const DU = dir(J.sh, J.el);
const DF = dir(J.el, J.wr);
const DT = dir(J.hj, J.kn);
const DS = dir(J.kn, J.an);

/** Параметры точки: 0 — ещё за родителем, 1 — целиком за следующей костью. */
export const P = { spine: 0, head: 1, shoulder: 2, elbow: 3, twist: 4, wrist: 5, hip: 6, knee: 7, ankle: 8, toe: 9, girdle: 10, f1: 11, f2: 12, f3: 13 };
export const NP = 14;

const ARM = /biceps brachii|triceps|brachialis|anconeus|brachioradialis|carpi|pronator|digitorum superficialis|digitorum profundus|pollicis|palmaris|supinator|indicis|humerus|ulna|radius|scaphoid|lunate|triquetr|pisiform|trapezi(um|oid)|capitate|hamate|metacarpal|finger|thumb|of hand|of left hand|wrist|extensor digitorum(?! longus)|extensor digiti minimi/i;
const LEG = /femur|tibia|fibula|patella|talus|calcane|cuboid|navicular|cuneiform|metatarsal|toe|foot|vast|rectus femoris|sartorius|gracilis|adductor|pectineus|semi(tend|memb)|biceps femoris|gastro|soleus|fibularis|hallucis|digitorum longus|digitorum brevis|popliteus|plantaris|tibialis|iliotibial|tensor fasciae|gluteus|hip bone|psoas|iliacus/i;
const HEAD = /frontal|parietal|occipital|temporal|zygoma|maxilla|mandible|nasal|alar|ear|sclera|cornea|orbicularis|levator labii|depressor|mentalis|risorius|procerus|nasalis|masseter|buccinator/i;

/** Плечевой сустав: сколько каждая мышца идёт за плечевой костью. Точки у грудины и позвоночника стоят на месте. */
function shoulder(name, p) {
  const down = (p.x - J.sh.x) * DU.x + (p.y - J.sh.y) * DU.y + (p.z - J.sh.z) * DU.z; // вдоль плеча от сустава
  if (/deltoid/.test(name)) {
    // Сверху дельта держится за ключицу и лопатку, снизу — за плечевую кость.
    const inn = sm(0.09, 0.15, p.x);
    return inn * sm(-0.045, 0.05, down);
  }
  if (/pectoralis major/.test(name)) return sm(0.105, 0.178, p.x + 0.25 * Math.max(0, p.y - 1.36));
  if (/latissimus/.test(name)) return sm(0.12, 0.172, p.x) * sm(1.262, 1.345, p.y);
  if (/teres|infraspinatus/.test(name)) return sm(0.105, 0.175, p.x) * sm(1.25, 1.33, p.y);
  if (/coracobrachialis/.test(name)) return sm(-0.03, 0.05, down);
  if (ARM.test(name)) return sm(-0.05, 0.03, down);
  return 0;
}

/** Ключица и лопатка: верх груди и спины по бокам от середины. */
const blade = (p) => sm(0.022, 0.105, p.x) * sm(1.19, 1.345, p.y) * (1 - 0.6 * sm(1.44, 1.5, p.y));

/** За какими суставами идёт точка p детали name. fingers — суставы пальцев. Возвращает номер пальца или −1. */
export function params(name, p, out, fingers) {
  out.fill(0);
  const hand = ARM.test(name) && !/hallucis|foot|toe/.test(name);
  const leg = !hand && LEG.test(name) && !/rectus abd/.test(name);
  if (HEAD.test(name) && !/capitis/.test(name)) {
    out[P.head] = 1;
    return -1;
  }
  if (!hand && !leg) {
    out[P.spine] = 1 - sm(0.92, 1.14, p.y);
    out[P.head] = sm(1.44, 1.565, p.y + 0.25 * p.z);
    out[P.shoulder] = shoulder(name, p);
    out[P.girdle] = Math.max(blade(p), sm(0, 0.35, out[P.shoulder]));
    return -1;
  }
  if (leg) {
    out[P.spine] = 1;
    const q = J.hj.y - p.y;
    // У середины тела нога не тянет за собой: иначе половинки разойдутся в шаге.
    const mid = sm(0.004, 0.034, p.x + Math.max(0, q - 0.05) * 0.5);
    const glute = /gluteus maximus/.test(name);
    out[P.hip] = sm(glute ? -0.075 : -0.07, glute ? 0.1 : 0.075, q) * mid;
    if (/hip bone/.test(name)) out[P.hip] = 0;
    const bis = DT.clone().add(DS).normalize();
    const k = (p.x - J.kn.x) * bis.x + (p.y - J.kn.y) * bis.y + (p.z - J.kn.z) * bis.z;
    out[P.knee] = sm(-0.055, 0.055, k);
    if (/patella/.test(name)) out[P.knee] = 0.42;
    // Голеностоп гнётся вокруг таранной кости: пятка и свод идут за стопой.
    const a = J.an.y - p.y + 0.35 * Math.max(0, p.z - J.an.z);
    out[P.ankle] = /talus|calcaneus|metatarsal|cuneiform|cuboid|navicular|toe/.test(name) ? 1 : sm(-0.045, 0.022, a);
    // Пальцы: дальше подушечки стопы.
    const f = (p.x - J.an.x) * 0.31 + (p.z - J.an.z) * 0.95;
    out[P.toe] = sm(0.096, 0.13, f) * out[P.ankle];
    return -1;
  }
  out[P.shoulder] = shoulder(name, p);
  out[P.girdle] = Math.max(blade(p), sm(0, 0.35, out[P.shoulder]), sm(1.3, 1.28, p.y));
  const bis = DU.clone().add(DF).normalize();
  out[P.elbow] = sm(-0.05, 0.05, (p.x - J.el.x) * bis.x + (p.y - J.el.y) * bis.y + (p.z - J.el.z) * bis.z);
  const t = (p.x - J.el.x) * DF.x + (p.y - J.el.y) * DF.y + (p.z - J.el.z) * DF.z;
  out[P.twist] = Math.min(1, Math.max(0, (t - 0.05) / (0.215 - 0.05)));
  out[P.wrist] = sm(0.222, 0.262, t);
  if (!fingers || t < 0.27) return -1;
  // Палец — тот, чья ось ближе.
  let best = -1;
  let bd = 1e9;
  let along = [0, 0, 0];
  for (let f = 0; f < 5; f++) {
    const js = fingers[f];
    let d = 1e9;
    for (let s = 0; s < 3; s++) {
      const ab = js[s + 1].clone().sub(js[s]);
      const u = Math.min(1, Math.max(0, p.clone().sub(js[s]).dot(ab) / ab.lengthSq()));
      d = Math.min(d, p.distanceTo(js[s].clone().addScaledVector(ab, u)));
    }
    if (d < bd) {
      bd = d;
      best = f;
    }
  }
  const js = fingers[best];
  along = [0, 1, 2].map((s) => {
    const a = s ? dir(js[s - 1], js[s]) : dir(js[0], js[1]);
    const b = dir(js[s], js[s + 1]);
    const n = a.add(b).normalize();
    const w = best === 0 && s === 0 ? 0.016 : 0.0065;
    return sm(-w, w, p.clone().sub(js[s]).dot(n));
  });
  // Основание большого пальца тянет за собой только свой край ладони.
  if (best === 0) along[0] *= sm(0.05, 0.02, bd);
  out[P.f1] = along[0];
  out[P.f2] = along[0] * along[1];
  out[P.f3] = along[0] * along[1] * along[2];
  return along[0] > 0 ? best : -1;
}

/** Суставы пальцев по костям: [палец][сустав 0..2, кончик]. */
export function fingerJoints(parts) {
  const get = (n) => parts.find((p) => p.name === n);
  const ends = (part, from, to) => {
    const d = dir(from, to);
    const pts = [];
    for (let i = 0; i < part.pos.length; i += 3) pts.push(v(part.pos[i], part.pos[i + 1], part.pos[i + 2]));
    pts.sort((a, b) => a.dot(d) - b.dot(d));
    const mean = (l) => l.reduce((s, q) => s.add(q), v(0, 0, 0)).divideScalar(l.length);
    const n = Math.max(6, Math.round(pts.length * 0.12));
    return [mean(pts.slice(0, n)), mean(pts.slice(-n))];
  };
  const mid = (a, b) => a.clone().add(b).multiplyScalar(0.5);
  const res = [];
  const box = (p) => {
    const c = v(0, 0, 0);
    for (let i = 0; i < p.pos.length; i += 3) c.add(v(p.pos[i], p.pos[i + 1], p.pos[i + 2]));
    return c.divideScalar(p.pos.length / 3);
  };
  for (const [f, mc] of [['thumb', 'first'], ['index finger', 'second'], ['middle finger', 'third'], ['ring finger', 'fourth'], ['little finger', 'fifth']]) {
    const m = get(`Left ${mc} metacarpal bone`);
    const chain = [m, get(`Proximal phalanx of left ${f}`), f === 'thumb' ? null : get(`Middle phalanx of left ${f}`), get(`Distal phalanx of left ${f}`)].filter(Boolean);
    const c = chain.map(box);
    const e = chain.map((p, i) => ends(p, i ? c[i - 1] : c[0], i ? c[i] : c[1]));
    if (f === 'thumb') res.push([e[0][0], mid(e[0][1], e[1][0]), mid(e[1][1], e[2][0]), e[2][1]]);
    else res.push([mid(e[0][1], e[1][0]), mid(e[1][1], e[2][0]), mid(e[2][1], e[3][0]), e[3][1]]);
  }
  return res;
}

// ---------- Перенос модели в исходную позу приложения ----------
const basis = (y0, f0) => {
  const y = y0.clone().normalize();
  const x = v(0, 0, 0).crossVectors(y, f0).normalize();
  return new Matrix4().makeBasis(x, y, v(0, 0, 0).crossVectors(x, y));
};
/** Поворот и растяжение сегмента: from/to — [ось, перёд], s — [поперёк, вдоль, вперёд-назад]. */
const seg = (from, to, s) => new Matrix3().setFromMatrix4(basis(...to).multiply(new Matrix4().makeScale(...s)).multiply(basis(...from).transpose()));
const diag = (x, y, z) => new Matrix3().set(x, 0, 0, 0, y, 0, 0, 0, z);

export function makeWarp(BIND, BONE, fingers) {
  const Z = v(0, 0, 1);
  const u = 56.5;
  const len = (a, b, l) => l / a.distanceTo(b);
  // Кисть: ось — к пястной кости среднего пальца, ладонь — поперёк, от мизинца к указательному.
  const hy = dir(J.wr, fingers[2][0]);
  const across = dir(fingers[4][0], fingers[1][0]);
  const palm = v(0, 0, 0).crossVectors(hy, across).normalize();
  // Стопа: от пятки ко второму пальцу.
  const fy = v(0.31, 0, 0.95).normalize();
  const up = v(0, 1, 0);
  const M = {
    chest: diag(BONE.shoulderHalf / J.sh.x, BONE.shoulderAt / (J.sh.y - J.hip.y), 57.5),
    pelvis: diag(4.6 / J.hj.x + 1.5, BONE.shoulderAt / (J.sh.y - J.hip.y), 57.5),
    head: diag(57, 57.7, 57),
    upper: seg([DU, Z], [BIND.du, Z], [u, len(J.sh, J.el, BONE.upper), u]),
    fore: seg([DF, Z], [BIND.df, Z], [u, len(J.el, J.wr, BONE.fore), u]),
    hand: seg([hy, palm], [BIND.df, BIND.palm], [u, u, u]),
    thigh: seg([DT, Z], [BIND.dt, Z], [u, len(J.hj, J.kn, BONE.thigh), u]),
    shin: seg([DS, Z], [BIND.dt, Z], [u, len(J.kn, J.an, BONE.shin), u]),
    // Щиколотка приложения ниже, чем у модели: стопа чуть ниже и длиннее.
    foot: seg([fy, up], [BIND.fd, BIND.fn], [u, 63, 3.5 / 0.074]),
  };
  const O = v(0, 0, 0);
  const near = v(0, 0, 0);
  const add = (acc, m, from, to, p, w) => {
    if (w <= 0) return;
    near.copy(p).sub(from).applyMatrix3(m).add(to);
    acc.addScaledVector(near, w);
  };
  return (p, s) => {
    const a = v(0, 0, 0);
    const arm = s[P.shoulder];
    const leg = s[P.hip];
    const mix = (m0, m1, t, from, to, w) => {
      add(a, m0, from, to, p, (1 - t) * w);
      add(a, m1, from, to, p, t * w);
    };
    if (s[P.wrist] > 0) mix(M.fore, M.hand, s[P.wrist], J.wr, BIND.wr, 1);
    else if (s[P.elbow] > 0) mix(M.upper, M.fore, s[P.elbow], J.el, BIND.el, 1);
    else if (s[P.ankle] > 0) mix(M.shin, M.foot, s[P.ankle], J.an, BIND.an, 1);
    else if (s[P.knee] > 0) mix(M.thigh, M.shin, s[P.knee], J.kn, BIND.kn, 1);
    else {
      const rest = 1 - arm - leg;
      const h = s[P.head];
      const sp = s[P.spine];
      add(a, M.upper, J.sh, BIND.sh, p, arm);
      add(a, M.thigh, J.hj, BIND.hj, p, leg);
      add(a, M.head, J.neck, BIND.neck, p, rest * h);
      add(a, M.chest, J.hip, O, p, rest * (1 - h) * (1 - sp));
      add(a, M.pelvis, J.hip, O, p, rest * (1 - h) * sp);
    }
    return a;
  };
}

export { Quaternion };
