// Что взять из модели Écorché, как покрасить, какую мышцу подсвечивать и насколько «накачать».
// Имена — без «left»: стороны симметричны.

/** [образец имени, цвет, группа подсветки, накачка в единицах тела (1 ед. = 1,8 см), волокна] */
const T = 'tendon';
export const RULES = [
  // Плечевой пояс
  [/pectoralis major/, 'salmon', 'chest', 0.36, 'fan:pec'],
  [/Clavicular part of deltoid/, 'mauve', 'frontDelt', 0.4, 'axis'],
  [/Acromial part of deltoid/, 'rose', 'sideDelt', 0.42, 'axis'],
  [/Spinal part of deltoid/, 'mauve', 'rearDelt', 0.38, 'axis'],
  [/trapezius/, 'salmon', 'traps', 0.22, 'fan:trap'],
  [/latissimus dorsi/, 'peri', 'lats', 0.3, 'fan:lat'],
  [/teres major/, 'mauve', 'lats', 0.28, 'axis'],
  [/infraspinatus|teres minor/, 'rose', 'rearDelt', 0.2, 'axis'],
  [/rhomboid/, 'sand', 'traps', 0.1, 'axis'],
  [/serratus anterior/, 'peach', null, 0.14, 'axis'],
  // Корпус
  [/rectus abdominis/, 'rose', 'abs', 0.2, 'axis'],
  [/Linea alba/, T, null, 0.02, ''],
  [/external oblique/, 'peri', 'obliques', 0.12, 'dir:eo'],
  [/thoracolumbar fascia/, 'tendon', 'lowerBack', 0.02, 'axis'],
  // Рука
  [/biceps brachii/, 'purple', 'biceps', 0.4, 'axis'],
  [/coracobrachialis/, 'green', null, 0.1, 'axis'],
  [/brachialis/, 'blue', 'biceps', 0.24, 'axis'],
  [/Long head of triceps/, 'blue', 'triceps', 0.36, 'axis'],
  [/triceps brachii/, 'peri', 'triceps', 0.34, 'axis'],
  [/anconeus/, 'lime', 'forearms', 0.1, 'axis'],
  [/brachioradialis/, 'green', 'forearms', 0.26, 'axis'],
  [/extensor carpi radialis longus/, 'peri', 'forearms', 0.2, 'axis'],
  [/extensor carpi radialis brevis/, 'salmon', 'forearms', 0.16, 'axis'],
  [/extensor digitorum(?! longus| brevis)/, 'mauve', 'forearms', 0.14, 'axis'],
  [/extensor digiti minimi/, 'sand', 'forearms', 0.08, 'axis'],
  [/extensor indicis/, 'sand', 'forearms', 0.02, 'axis'],
  [/extensor carpi ulnaris/, 'blue', 'forearms', 0.14, 'axis'],
  [/abductor pollicis longus|extensor pollicis/, 'lime', 'forearms', 0.08, 'axis'],
  [/pronator teres/, 'lime', 'forearms', 0.16, 'axis'],
  [/flexor carpi radialis/, 'mauve', 'forearms', 0.18, 'axis'],
  [/palmaris longus/, 'salmon', 'forearms', 0.1, 'axis'],
  [/flexor digitorum superficialis/, 'steel', 'forearms', 0.12, 'axis'],
  [/flexor carpi ulnaris/, 'purple', 'forearms', 0.18, 'axis'],
  [/flexor digitorum profundus|flexor pollicis longus/, 'blue', 'forearms', 0.06, 'axis'],
  [/supinator|pronator quadratus/, 'sand', 'forearms', 0.02, 'axis'],
  // Кисть: мясистые края ладони
  [/(abductor|adductor|flexor|opponens) (pollicis|digiti minimi)(?!.*foot)|retinaculum/, 'white', null, 0.12, ''],
  // Таз и бедро
  [/gluteus maximus/, 'mauve', 'glutes', 0.4, 'dir:glute'],
  [/gluteus medius/, 'salmon', 'glutes', 0.24, 'fan:gmed'],
  [/tensor fasciae/, 'green', null, 0.2, 'axis'],
  [/iliotibial/, 'white', null, 0.06, 'axis'],
  [/sartorius/, 'salmon', null, 0.18, 'axis'],
  [/rectus femoris/, 'lime', 'quads', 0.34, 'axis'],
  [/vastus lateralis/, 'peri', 'quads', 0.32, 'axis'],
  [/vastus medialis/, 'rose', 'quads', 0.34, 'axis'],
  [/vastus intermedius/, 'sand', 'quads', 0.1, 'axis'],
  [/adductor longus/, 'blue', null, 0.16, 'axis'],
  [/pectineus/, 'mauve', null, 0.12, 'axis'],
  [/adductor (magnus|brevis|minimus)/, 'steel', null, 0.12, 'axis'],
  [/gracilis/, 'green', null, 0.14, 'axis'],
  [/iliacus|psoas/, 'sand', null, 0.02, 'axis'],
  [/biceps femoris/, 'peach', 'hamstrings', 0.3, 'axis'],
  [/semitendinosus/, 'blue', 'hamstrings', 0.28, 'axis'],
  [/semimembranosus/, 'purple', 'hamstrings', 0.22, 'axis'],
  // Голень
  [/Medial head of gastrocnemius/, 'mauve', 'calves', 0.34, 'axis'],
  [/Lateral head of gastrocnemius/, 'rose', 'calves', 0.34, 'axis'],
  [/soleus/, 'blue', 'calves', 0.2, 'axis'],
  [/calcaneal tendon/, T, null, 0.03, ''],
  [/tibialis anterior/, 'salmon', null, 0.2, 'axis'],
  [/extensor digitorum longus/, 'green', null, 0.12, 'axis'],
  [/fibularis longus/, 'purple', null, 0.16, 'axis'],
  [/fibularis (brevis|tertius)/, 'sand', null, 0.08, 'axis'],
  [/extensor hallucis longus/, 'lime', null, 0.06, 'axis'],
  [/plantaris|popliteus|tibialis posterior|flexor digitorum longus|flexor hallucis longus/, 'steel', null, 0.05, 'axis'],
  // Стопа
  [/(foot|hallucis|flexor digitorum brevis)/, 'white', null, 0.08, ''],
  // Шея
  [/sternocleidomastoid/, 'steel', null, 0.14, 'axis'],
  [/splenius capitis|semispinalis capitis/, 'peri', 'traps', 0.1, 'axis'],
  [/levator scapulae/, 'green', 'traps', 0.08, 'axis'],
  [/scalenus|splenius cervicis/, 'mauve', null, 0.06, 'axis'],
  [/sternohyoid|sternothyroid|omohyoid|thyrohyoid/, 'purple', null, 0.06, 'axis'],
  // Лицо
  [/frontalis/, 'peri', null, 0.04, 'axis'],
  [/temporalis/, 'green', null, 0.05, 'fan:temp'],
  [/orbital part of orbicularis oculi/, 'rose', null, 0.05, ''],
  [/palpebral part of orbicularis oculi/, 'mauve', null, 0.04, ''],
  [/orbicularis oris/, 'lips', null, 0.12, ''],
  [/procerus|nasalis/, 'green', null, 0.05, ''],
  [/masseter/, 'steel', null, 0.1, 'axis'],
  [/zygomaticus major/, 'peach', null, 0.05, 'axis'],
  [/zygomaticus minor|levator labii/, 'lime', null, 0.05, 'axis'],
  [/risorius/, 'sand', null, 0.05, 'axis'],
  [/depressor|mentalis/, 'green', null, 0.06, 'axis'],
  [/buccinator/, 'mauve', null, 0.05, ''],
  // Глаза
  [/sclera|cornea/, 'eye', null, 0, ''],
];

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Где мышца, а где сухожилие: 1 — мясо, 0 — светлое сухожилие. p — точка модели в метрах, belly — цвет исходника. */
export function fleshy(name, p, belly) {
  if (/external oblique/.test(name)) return 1;
  if (/(hand|foot|hallucis|pollicis brevis|adductor pollicis|opponens|retinaculum|digitorum brevis)$|hallucis/.test(name)) return 0;
  if (/rectus femoris|vastus/.test(name)) return Math.min(belly, sm(0.478, 0.5, p.y));
  if (/sartorius|gracilis|semitendinosus|semimembranosus/.test(name)) return Math.min(belly, sm(0.43, 0.47, p.y));
  if (/tibialis anterior|fibularis|(digitorum|hallucis) longus|plantaris/.test(name)) return Math.min(belly, sm(0.1, 0.17, p.y));
  if (/carpi|digitorum|palmaris|pollicis longus|indicis|digiti minimi|brachioradialis/.test(name) && !/foot/.test(name)) return Math.min(belly, sm(0.915, 0.965, p.y));
  return belly;
}

/** Прибавка к толщине, единицы тела: валики вдоль позвоночника, между ними ложбина. */
export function relief(name, p) {
  const x = Math.abs(p.x);
  const roll = sm(0.004, 0.028, x) * (1 - sm(0.045, 0.095, x));
  const low = roll * sm(0.965, 1.05, p.y) * (1 - sm(1.2, 1.34, p.y));
  if (/thoracolumbar/.test(name)) return 0.5 * low - 0.06;
  if (/latissimus/.test(name)) return 0.5 * low;
  if (/trapezius/.test(name)) return 0.5 * low + (p.y > 1.46 ? 0 : 0.22 * roll - 0.12 * (1 - sm(0, 0.02, x)));
  if (/gluteus maximus/.test(name)) return -0.45 * (1 - sm(0, 0.022, x));
  if (/sclera/.test(name)) return 0.13;
  if (/cornea/.test(name)) return 0.12;
  return 0;
}

/**
 * Поясница: длинные мышцы спины лежат под белой плёнкой широчайшей. Для подсветки — два валика вдоль позвоночника.
 * Координаты готового тела, soft — насколько мясистая здесь широчайшая. Возвращает 0…1 или null, если это не поясница.
 */
export function lowBack(name, x, y, soft) {
  if (!/latissimus|thoracolumbar/.test(name) || soft > 0.25) return null;
  return sm(0.2, 1, Math.abs(x)) * (1 - sm(0.08, 0.25, soft)) * sm(2.6, 4.6, y) * (1 - sm(12.4, 15.2, y));
}

/** Чего не берём: спрятано внутри или мешает (зубы закроют губы, внутренние мышцы живота лежат под прессом). */
export const SKIP = /tooth|interosse|lumbrical|rotatores|multifidus|transversus|internal oblique|intercostal|diaphragm|pterygoid|suboccipital|obliquus capitis|rectus capitis|spinalis thoracis|semispinalis (thoracis|cervicis)|longissimus|iliocostalis|serratus posterior|quadratus|obturator|gemell|piriformis|gluteus minimus|subscapularis|supraspinatus|subclavius|pectoralis minor|concha|Ethmoid|Vomer|palatine|Sphenoid|lacrimal|Septal|Intervertebral|thoracic vertebra|lumbar vertebra|corrugator/i;

/** Кости. Пальцы и пясть в модели голые: обрастают «мясом», чтобы кисть была кистью, а не скелетом. */
export const BONES_LOOK = [
  [/Distal phalanx.*(finger|thumb)/, 'white', 0.2],
  [/phalanx.*(finger|thumb)/, 'white', 0.17],
  [/metacarpal/, 'white', 0.24],
  [/scaphoid|lunate|triquetr|pisiform|trapezi|trapezoid|capitate|hamate/, 'white', 0.16],
  [/phalanx.*toe/, 'white', 0.24],
  [/metatarsal|cuneiform|cuboid|navicular|talus|calcaneus/i, 'white', 0.14],
  [/patella/, 'white', 0.12],
  [/clavicle/, 'white', 0.3],
  [/sternum|Manubrium/, 'white', 0.12],
  [/nasal|alar|ear$/i, 'white', 0.08],
  [/./, 'white', 0.05],
];
