// Separate from combat logic. A record describes a specific element and form.
const SwCatalog = (() => {
  'use strict';
  const records = typeof module !== 'undefined' ? require('./monsters.js') : SwRecords;
  const ru = typeof module !== 'undefined' ? require('./names-ru.js') : SwRussian;
  const elements = { Water: 'Вода', Fire: 'Огонь', Wind: 'Ветер', Light: 'Свет', Dark: 'Тьма' };
  const genitive = { Water: 'воды', Fire: 'огня', Wind: 'ветра', Light: 'света', Dark: 'тьмы' };
  const common = [18913, 19411, 14412, 19713, 11533, 13413, 14034, 20511,
    10514, 18011, 13912, 26811, 16613, 20711, 25311, 21214];

  const normalize = s => s.toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-zа-я0-9]/g, '');
  // Phonetics are a fallback for informal spellings, after the two dictionaries.
  const letters = {
    а:'a', б:'b', в:'v', г:'g', д:'d', е:'e', ж:'zh', з:'z', и:'i', к:'k',
    л:'l', м:'m', н:'n', о:'o', п:'p', р:'r', с:'s', т:'t', у:'u', ф:'f',
    х:'h', ц:'ts', ч:'ch', ш:'sh', щ:'sh', ъ:'', ы:'i', ь:'', э:'e', ю:'yu', я:'ya',
  };
  function phonetic(s) {
    return normalize(s).replace(/[а-я]/g, c => letters[c] ?? c)
      .replace(/ph/g, 'f').replace(/ch/g,'tsh').replace(/c/g, 'k')
      .replace(/x/g,'ks').replace(/w/g,'v').replace(/y/g,'i')
      .replace(/z/g,'s').replace(/(.)\1+/g,'$1');
  }
  const nicknames = {
    18913:['тьяна','тианка'], 19411:['галлион','галик'], 14412:['заирос','зайросс'],
    13413:['люшен','лушен','люшан'], 14034:['эшир'], 25311:['майлз','майлс'],
    25613:['райли'], 21214:['тяньлан','тяньланг'], 20711:['чиллинг'], 18012:['драко'],
    10514:['кабилла','кабила'], 20713:['винди'], 20712:['смоки'],
    20714:['мисти'], 20715:['даски'], 12112:['коллин','коллинн'], 12132:['коллин','коллинн'],
  };
  const snapshot = records.map(([id,name,family,element,form,speed,group,stars]) => {
    const familyId = Math.floor(id / 100);
    const familyRu = ru.families[familyId] ?? (name === family ? ru.names[id] : undefined);
    const nameRu = ru.names[id] ?? (name === family ? familyRu : undefined);
    return {id,name,family,element,form,speed,group,stars,familyId,nameRu,familyRu};
  });
  // Keep the original forms for saved teams. A skill group can include
  // unrelated variants, so match awakening within one Com2uS family and element.
  const savedForms = new Map(snapshot.map(m => [m.id, m]));
  const familyKey = m => m.familyId + '.' + m.element;
  const awakened = new Set(snapshot.filter(m => m.form > 0).map(familyKey));
  const all = snapshot.filter(m => m.form !== 0 || !awakened.has(familyKey(m)));
  const byId = new Map(all.map(m => [m.id, m]));

  function savedForm(id) {
    return savedForms.get(id);
  }

  function legacyId(name, speed) {
    const key = name.trim().toLowerCase();
    const exact = snapshot.filter(m => m.speed === speed && m.name.toLowerCase() === key);
    return exact.length === 1 ? exact[0].id : null;
  }
  const variants = new Map();
  const linked = new Map();
  for (const m of all) {
    if (!variants.has(m.name)) variants.set(m.name, new Set());
    variants.get(m.name).add(m.element);
    const key = [m.group, m.element, m.form].join('.');
    if (!linked.has(key)) linked.set(key, []);
    linked.get(key).push(m);
  }
  const collator = new Intl.Collator('en', { sensitivity:'base', numeric:true });
  for (const m of all) {
    const same = linked.get([m.group, m.element, m.form].join('.'));
    const alternate = same.filter(other => other.id !== m.id).flatMap(other => [other.name,other.nameRu]);
    const aliases = [...(nicknames[m.id] || []), ru.alternate[m.familyId], ...alternate].filter(Boolean);
    const hasBaseTwin = m.form === 1 && savedForm(m.id - 10)?.name === m.name;
    m.badge = m.form === 2 ? '2A' :
      (hasBaseTwin || (m.form === 1 && byId.get(m.id+20)?.form === 2) ? '1A' : '');
    m.title = m.name + (m.form === 2 ? ' 2A' : hasBaseTwin ? ' 1A' : '') +
      (variants.get(m.name).size > 1 ? ' · ' + elements[m.element] : '');
    m.names = [m.name, m.nameRu].filter(Boolean).map(normalize);
    m.families = [m.family, m.familyRu].filter(Boolean).map(normalize);
    m.nameSounds = m.names.map(phonetic);
    m.aliases = aliases.map(normalize);
    m.terms = [...m.names, ...m.families, normalize(m.element), normalize(elements[m.element]),
      genitive[m.element], String(m.id)];
    m.words = [...m.terms, ...m.aliases].join(' ');
    m.sounds = [...m.terms, ...m.aliases].map(phonetic).join(' ');
  }
  all.sort((a,b) => Number(a.form === 0) - Number(b.form === 0) ||
    collator.compare(a.name, b.name) || b.form - a.form || a.id - b.id);

  function search(query = '', element = '', form = '', recent = []) {
    const formHint = query.match(/([12])[aа](?=\s|$)/i);
    const cleaned = query.replace(/[12][aа](?=\s|$)/ig, ' ').trim();
    const q = normalize(cleaned);
    // A retired ID must not fuzzy-match a different monster with similar digits.
    if (/^\d+$/.test(q) && savedForms.has(Number(q)) && !byId.has(Number(q))) return [];
    const sound = phonetic(q);
    const terms = cleaned.split(/\s+/).map(normalize).filter(Boolean).map(t => [t, phonetic(t)]);
    const hot = !q && !element && form === '' && !formHint ? [...recent, ...common] : [];
    function rank(m) {
      if (!q) {
        const pos = hot.indexOf(m.id);
        return pos === -1 ? 100 : pos;
      }
      if (String(m.id) === q) return 0;
      // When a family is also the base form's name, show awakened units first.
      if (m.names.includes(q)) return m.form === 0 ? 1 : 0;
      if (m.families.includes(q) || m.aliases.includes(q)) return 1;
      if (terms.length > 1 && terms.every(([t]) => m.terms.includes(t))) return 1;
      if (m.names.some(n => n.startsWith(q))) return 2;
      if (sound && m.nameSounds.includes(sound)) return 3;
      if (m.names.some(n => n.includes(q))) return 4;
      if (m.families.some(n => n.includes(q)) || m.aliases.some(a => a.includes(q))) return 5;
      if (terms.length && terms.every(([t]) => m.words.includes(t))) return 6;
      if (sound && m.nameSounds.some(n => n.startsWith(sound))) return 7;
      if (sound && m.nameSounds.some(n => n.includes(sound))) return 8;
      if (terms.length && terms.every(([t,s]) => m.words.includes(t) || (s && m.sounds.includes(s)))) return 9;
      return -1;
    }
    const matches = [];
    for (const m of all) {
      if (element && m.element !== element) continue;
      if (form !== '' && m.form !== Number(form)) continue;
      if (formHint && m.form !== Number(formHint[1])) continue;
      const score = rank(m);
      if (score !== -1) matches.push({ m, score });
    }
    return matches.sort((a,b) => a.score - b.score).map(r => r.m);
  }

  function select(m, current) {
    return {
      monsterId: m.id, name: m.title, base: m.speed,
      plus: current?.plus ?? 0, swift: current?.swift ?? false,
      boost: current?.monsterId === m.id ? current.boost : 0,
    };
  }
  return { elements, byId, search, select, savedForm, legacyId };
})();
if (typeof module !== 'undefined') module.exports = SwCatalog;
