// Passive skill metadata and positive effects that accompany opening skills.
// IDs are Com2uS IDs, resolved against the same registry as the skill buttons.
const SwPassives = (() => {
  'use strict';
  const skills = typeof module !== 'undefined' ? require('./skills') : SwSkills;
  const ELSHARION = 19214, MIRIAM = 25812, CHILLING = 20711;
  const definitions = new Map([
    [CHILLING, { id:11511, swarfarmId:1398, name:'Чиллинг', summary:'≈19,8 SPD за баф', hint:'Чиллинг получает примерно 19,8 SPD за каждый баф на себе. Will и Shield отметь у владельцев комплектов.' }],
    [ELSHARION, { id:10014, swarfarmId:1771, name:'Эльцарион', hint:'+5 SPD за каждый баф команды, включая свои. Максимум +100 SPD до множителя скорости.' }],
    [10615, { id:1515, swarfarmId:121, name:'Шумар', speed:15, hint:'+15 SPD при полном HP. Потеря HP не моделируется.' }],
    [10635, { id:1565, swarfarmId:5151, name:'Шумар 2A', speed:25, hint:'+25 SPD при полном HP. Потеря HP не моделируется.' }],
    [MIRIAM, { id:15612, swarfarmId:3261, name:'Мириам', hint:'+10 п. п. к активному бафу SPD союзников после расчёта артефактов. Две Мириам не суммируются.' }],
  ]);
  const definition = unit => definitions.get(unit.monsterId);
  const enabled = unit => unit.monsterId === CHILLING ? !!unit.chilling && unit.chilling !== 'off' :
    !!definition(unit) && !unit.passiveOff;
  const has = (team,id) => team.units.some(u => u.monsterId === id && enabled(u));
  const targetFields = { boost: 'boostTarget', buffTurns: 'buffTarget', slowTurns: 'slowTarget' };

  // Saved battles and manual edits use the same fields as a preset. Never
  // persist a second selection that can drift from the simulated effects.
  function matchesSkill(unit, source, skill) {
    if (unit.monsterId !== skill.monsterId) return false;
    if ((unit.extraTurn ?? 0) !== (skill.effects.extraTurn?.value ?? 0)) return false;
    if (skill.effects.hammer ? ![2,3].includes(unit.hammer) : unit.hammer) return false;
    let recipient;
    for (const [field, targetField] of Object.entries(targetFields)) {
      const effect = skill.effects[field];
      const value = unit[field] ?? 0;
      if (value !== (effect?.value ?? 0) && !(field === 'boost' && skill.boostLevels?.includes(value))) return false;
      const target = unit[targetField];
      if (!effect || effect.target === 'all') {
        if (target) return false;
        continue;
      }
      if (!target || target.side !== (effect.target === 'enemy' ? 1 - source.side : source.side)) return false;
      if (effect.target === 'self') {
        if (target.slot !== source.slot) return false;
      } else {
        recipient ??= target;
        if (target.side !== recipient.side || target.slot !== recipient.slot) return false;
      }
    }
    return true;
  }

  // Each key denotes one distinct icon on each recipient. Durations are
  // recipient turns. Never count instant ATB, healing or extra actions as buffs.
  const grants = new Map();
  function grant(ids, all, self, selected) {
    for (const id of ids) grants.set(id,{ all,self,selected });
  }
  grant([7311,7361], { attack:2, defense:2 });                    // Megan
  grant([11506,11508,11510,14312,14812], { crit:2 });            // Chilling, Berenice
  grant([16111,16611,18727], { attack:2, immunity:2 });          // Adriana, Yeji
  grant([1614], { antiCrit:3 });
  grant([5656], { antiCrit:2 });
  grant([1708,1710], null, { attack:3, crit:3 });
  grant([1906,1909], null, null, { attack:1 });                  // Konamiya, Teon
  grant([2408,2409], null, { defense:3, immunity:3 });
  grant([2711,2761,11712], { crit:3 });
  grant([3112], { attack:2 }, { invincible:1 });
  grant([3162], { attack:2 }, { invincible:2 });
  grant([6312], { immunity:3 });
  grant([7214], { defense:1 });
  grant([8812], { immunity:2 }); // Draco's random ATK/DEF is not assumed.
  grant([9215], null, { recovery:2 });
  grant([10313], null, { attack:3 });
  grant([11311], { attack:3, skillShield:3 });
  grant([11413], { defense:2, crit:2 });
  grant([11815], { recovery:3 });
  grant([13712,14114,14614], { attack:2 });
  grant([16413,16913], { attack:2, crit:2 });
  grant([17014], { attack:3, immunity:3 });
  grant([17515,18015], { attack:3 });
  grant([20213,20813], { attack:2, immunity:1, invincible:1 });
  grant([21413,22013], null, null, { attack:2, defense:2 });
  grant([23907,23908,23910,24407,24408,24410], null, { attack:2 });
  grant([24011,24511], null, null, { vampire:2 });
  grant([15607], { attack:2, defense:2 });

  function openingGrant(unit) {
    const skill = skills.find(s => grants.has(s.skillId) && matchesSkill(unit,unit,s));
    if (!skill) return null;
    if (skill.skillId === 15607 && unit.hammer === 3) {
      return { all:{ attack:3, defense:3, skillShield:3 } };
    }
    return grants.get(skill.skillId);
  }

  function start(unit) {
    // Preserve the original Chilling rune presets, including his own Will.
    return {
      will: unit.will || unit.passive?.will,
      shield: unit.runeShield || unit.passive?.shield,
    };
  }

  function createTracker(units) {
    const tracked = [0,1].map(side => units.some(u => u.side === side && (u.elsharion || u.passive)));
    if (!tracked.some(Boolean)) return null;
    const shield = tracked.map((_,side) => units.some(u => u.side === side && start(u).shield));
    const timers = units.map(u => {
      const current = {};
      if (start(u).will) current.immunity = 1;
      if (shield[u.side]) current.runeShield = 3;
      return current;
    });
    const casts = units.map(u => tracked[u.side] ? openingGrant(u) : null);
    function apply(current, effects) {
      if (!effects) return;
      for (const [type, duration] of Object.entries(effects)) {
        current[type] = Math.max(current[type] || 0, duration);
      }
    }
    function finish(actor, first) {
      const caster = units[actor];
      if (!tracked[caster.side]) return;
      for (const type of Object.keys(timers[actor])) {
        if (!--timers[actor][type]) delete timers[actor][type];
      }
      const cast = first && casts[actor];
      if (!cast) return;
      units.forEach((unit,i) => {
        if (unit.side !== caster.side) return;
        apply(timers[i],cast.all);
        if (i === actor) apply(timers[i],cast.self);
        if (unit.slot === caster.boostTarget?.slot) apply(timers[i],cast.selected);
      });
    }
    function update(stacks, remaining) {
      const counts = [0,0];
      units.forEach((u,i) => {
        // Chilling sees his own icons, Elsharion sees the entire team.
        // A refresh of ATK, DEF or a skill shield never creates a second icon.
        const active = Object.keys(timers[i]).length + Number(remaining[i] > 0);
        if (u.passive) stacks[i] = active;
        counts[u.side] += active;
      });
      units.forEach((u,i) => { if (u.elsharion) stacks[i] = counts[u.side]; });
    }
    return { finish, update };
  }

  return { ELSHARION, MIRIAM, CHILLING, definition, enabled, has, targetFields, matchesSkill, openingGrant, createTracker };
})();
if (typeof module !== 'undefined') module.exports = SwPassives;
