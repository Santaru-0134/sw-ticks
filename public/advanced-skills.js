// Scenario presets are projections of the same Com2uS bindings as the simple editor.
// They contain no arithmetic for initiative, status duration or damage.
const SwAdvancedSkills = (() => {
  'use strict';
  const skills = typeof module !== 'undefined' ? require('./skills') : SwSkills;
  const buffs = typeof module !== 'undefined' ? require('./passives') : SwPassives;
  const key = (monsterId,skillId) => monsterId + '/' + skillId;
  const byKey = new Map(skills.map(s => [key(s.monsterId,s.skillId),s]));
  const get = (monsterId,skillId) => byKey.get(key(monsterId,skillId));
  const list = monsterId => skills.filter(s => s.monsterId === monsterId).sort((a,b) => a.slot - b.slot);
  const timed = (op, target, count) => ({ op,target,duration:'turn',count });

  function extraBuffs(unit, selected, effects) {
    const groups = buffs.openingGrant(unit);
    if (!groups) return;
    for (const [group, target] of [['all','allies'],['self','self'],['selected',selected]]) {
      for (const [status,count] of Object.entries(groups[group] || {})) {
        effects.push({ ...timed('apply',target,count),status });
      }
    }
  }

  // Never broaden a missing, previously explicit target into an entire team.
  function inherited(unit, units) {
    const u = unit.buffSelf ? { ...unit,buffTarget:{side:unit.side,slot:unit.slot} } : unit;
    const match = list(u.monsterId).find(s => buffs.matchesSkill(u,u,s));
    const effects = [];
    function recipient(position, opponent = false, explicit = false) {
      if (!position) return opponent ? 'enemies' : 'allies';
      if (!explicit && position.side === u.side && position.slot === u.slot) return 'self';
      const target = units.find(x => x.side === position.side && x.slot === position.slot);
      return target?.uid ? [target.uid] : [];
    }
    // A user selected their own unit for a single-ally skill. Keep its explicit
    // target so editing the recipient moves the associated icons too.
    const selected = recipient(u.boostTarget,u.boost < 0,match?.effects.boost?.target==='ally');
    if (u.boost) effects.push({ op:'add',value:u.boost,target:selected,defer:true });
    if (u.buffTurns) effects.push(timed('up',recipient(u.buffTarget,false,match?.effects.buffTurns?.target==='ally'),u.buffTurns));
    if (u.slowTurns) effects.push(timed('down',recipient(u.slowTarget,true),u.slowTurns));
    if (u.extraTurn) effects.push({ op:'extra',target:'self' });
    extraBuffs(u,selected,effects);
    if (!effects.length) return null;
    const cast = { name:'Первый ход', effects };
    if (match) {
      Object.assign(cast,{ monsterId:u.monsterId,skillId:match.skillId,name:skillName(match) });
      const single = effects.find(f => Array.isArray(f.target));
      if (single) cast.target = single.target[0];
      if (match.boostLevels) cast.level = match.boostLevels.indexOf(u.boost);
      if (match.effects.hammer) cast.great = u.hammer === 3;
    }
    return cast;
  }
  const skillName = s => 'S' + s.slot + ' · ' + s.name;

  // Resolve a skill with a temporary recipient for the shared opening-grant matcher.
  // Runtime targets always use participant IDs, never coordinates or a form ID.
  function create({monsterId, skillId, target, level = 0, great = false}) {
    const s = get(monsterId,skillId);
    if (!s) throw new RangeError('Навык недоступен для этой формы');
    const chosen = Array.isArray(target) ? target : target ? [target] : [];
    const u = { monsterId,side:0,slot:0 };
    const effects = [];
    // Keep the opening order even when the source object's fields differ.
    for (const field of ['boost','buffTurns','slowTurns','extraTurn','hammer']) {
      const e = s.effects[field];
      if (!e) continue;
      const enemy = field === 'slowTurns' || (field === 'boost' && e.value < 0);
      const group = enemy ? 'enemies' : 'allies';
      const dest = e.target === 'all' ? group : e.target === 'self' ? 'self' : chosen;
      u[field] = e.value;
      if (e.target !== 'all' && buffs.targetFields[field]) {
        u[buffs.targetFields[field]] = { side:enemy ? 1 : 0,slot:e.target === 'self' ? 0 : 1 };
      }
      if (field === 'boost') {
        if (s.boostLevels) {
          if (!Number.isInteger(level) || !Object.hasOwn(s.boostLevels,level)) throw new RangeError('Проверь уровень ATB');
          u.boost = s.boostLevels[level];
        }
        effects.push({ op:'add',target:dest,value:u.boost,defer:true });
      } else if (field === 'buffTurns') effects.push(timed('up',dest,e.value));
      else if (field === 'slowTurns') effects.push(timed('down',dest,e.value));
      else if (field === 'extraTurn') effects.push({ op:'extra',target:'self' });
      else if (field === 'hammer') u.hammer = great ? 3 : 2;
      else throw new RangeError('Неизвестный параметр навыка');
    }
    extraBuffs(u,chosen,effects);
    return effects;
  }

  // Cooldowns from SWARFARM, 2026-12-24. Number of owner turns at maximum
  // upgrades (unskilled by default for 2A). No entry means unknown, not zero.
  const cooldowns = new Map([
    [2, [
      '13811/6006','11313/2308','11111/2106','10415/1410','11315/2310','11114/2109',
      '10615/1510','10635/1560','10412/1407','10611/1506','10631/1556','16813/7908',
      '10911/1906','10914/1909','20113/10908','20114/10909','10131/1156',
    ]],
    [3, [
      '25812/15607','27214/17009','14111/5706','11213/2213','23112/13407','19015/9815',
      '11513/2513','20812/11607','20832/11657','10912/1912','10815/1710','20711/11506',
      '20814/11609','20715/11510','14014/5609','14034/5659','34811/24011','10735/1860',
      '16011/6211','16031/6261','22111/12811','14814/5414','10514/1614','10331/1356',
      '35411/24511','14114/5709','23114/13409','18713/9513','16034/6259','11711/2711',
      '15613/7008','11311/2311','10813/1708','14011/5606','14031/5656','15614/7009',
      '15611/7011','20713/11508','27211/17006','17211/8111','18011/8811','18411/9211',
      '18415/9215','19612/10407','19615/10410','20213/11013','23113/13408','32211/21606',
      '32213/21608','32215/21610','32911/22206','32913/22208','32915/22210','19513/10313',
      '34712/23907','34713/23908','34715/23910','35312/24407','35313/24408','35315/24410',
      '21012/11807','21014/11809','11533/2563','31913/21413','32613/22013','11731/2761',
    ]],
    [4, [
      '15911/7311','29012/18727','26811/16611','24912/14812','27214/17014','14111/5711',
      '30014/19714','20912/11712','13314/5314','20511/11311','11014/2014','24412/14312',
      '24714/14614','27413/17213','11414/2409','27913/17713','28911/18611','30011/19711',
      '12012/3112','12032/3162','11112/2112','24214/14114','26613/16413','30511/20211',
      '30513/20213','19013/9813','15711/7111','27113/16913','26311/16111','11413/2408',
      '12113/3413','12133/3463','10614/1514','10634/1564','31111/20811','31113/20813',
      '18913/9713','19713/10513','11811/3011','17012/6312','14514/3214','16114/7214',
      '17011/6311','18012/8812','19415/10225','22211/12921','23712/13712','27715/17515',
      '28215/18015','33312/22612','33812/23112','34414/23714','35014/24214','20613/11413',
      '16214/7414','11034/2064','15931/7361',
    ]],
    [5, [
      '13713/5913','21015/11815',
    ]],
  ].flatMap(([turns, ids]) => ids.map(id => [id,turns])));
  const cooldown = (monsterId,skillId) => get(monsterId,skillId) && cooldowns.get(key(monsterId,skillId));

  // Coverage is deliberately about speed and turn-relevant consequences.
  // Unresolved combat states remain manual even if the primary cast is automatic.
  const omissions = new Map();
  function missing(ids, text) {
    for (const id of ids) omissions.set(id,[...(omissions.get(id) || []),text]);
  }
  missing([17009,17006,17213,17713,19711,9513,7111,10225],
    'Изменение откатов других навыков — укажи поправку по ID навыка.');
  missing([5706,5709,5314,6006,6211,6261,18611,7111,6259,1514,1564,3011,8811,9215,21606,21608,21610,22206,22208,22210],
    'Сон, заморозка или оглушение — задай пропуск хода конкретной цели.');
  missing([5711,2213,5314,1860,12811,1356,3214,7908,8811,9211,3463],
    'Прочие дебафы — добавь значки и срок вручную. Для Забвения отключи пассивку.');
  missing([19714], 'Иммунитет и подавление — добавь статусы и укажи пропущенные действия.');
  missing([13407,13409,13408,14614,14114,2014,5609,5606,5659,5414,18611,7111,5656,6311,9215,10407,10410,12921,1156,2064],
    'Потеря или восстановление HP — задай фактическое изменение по целям.');
  missing([6261,19711,9513,20211,20811,9813,7008,7009,9713,10513,6312,3214,7214,6311,8811,9211,9215,13712,23714,24214,10908,10909,1156],
    'Снятие эффектов — уточни цели и выбери очистку или снятие конкретного статуса.');
  missing([1564], 'Кража — укажи конкретный статус и цель.');
  missing([6311,10908,10909], 'Условное восстановление — добавь статус и лечение по ходам.');
  missing([8812], 'Случайный ATK или DEF — добавь фактический баф на 1 ход.');
  missing([8811,8111,17515,18015], 'Дополнительные или случайные атаки — укажи попадания, цели и результаты.');
  missing([10407,10410,23714,24214], 'Возрождение — задай возврат, HP, ATB и изменение отката.');
  missing([12921], 'Перевоплощение — задай форму, перенос шкалы, стаков и эффектов.');
  missing([7414], 'Обмен HP и дебафами — укажи итоговые изменения у обеих целей.');
  missing([21616,21617,21618,21619,21620,22216,22217,22218,22219,22220],
    'Лимит дважды за бой — задай два применения или конец серии.');
  function coverage(monsterId,skillId) {
    if (!get(monsterId,skillId)) return ['Нет автоматической привязки. Задай эффекты вручную.'];
    return [...(omissions.get(skillId) || [])];
  }
  return { get,list,skillName,create,inherited,cooldown,coverage };
})();
if (typeof module !== 'undefined') module.exports = SwAdvancedSkills;
