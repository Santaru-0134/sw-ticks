// First-turn SPD/ATB only, assuming successful application. Both monsterId
// and skillId are Com2uS IDs. swarfarmId identifies the source /api/v2/skills/ row.
// Each skill-up scales the same base. Resolve once, before manual editing.
function boostLevels(base, upgrades) {
  const values = [base];
  let percent = 0;
  for (const step of upgrades) {
    percent += step;
    values.push(base * (100 + percent) / 100);
  }
  return Object.freeze(values);
}

const SwSkills = [
  // Miriam. The optional GREAT outcome is selected explicitly in the editor.
  { monsterId: 25812, skillId: 15607, swarfarmId: 3256, slot: 2, name: 'Beneficial Hammering',
    effects: { hammer: { value: 2, target: 'all' } } },
  // Megan (first awakening)
  { monsterId: 15911, skillId: 7311, swarfarmId: 600, slot: 3, name: 'Spell of Strengthening',
    effects: { boost: { value: 20, target: 'all' } } },
  // Yeji and Sapsaree
  { monsterId: 29012, skillId: 18727, swarfarmId: 4047, slot: 3, name: 'Gold Please!',
    effects: { boost: { value: 15, target: 'ally' } } },
  // Adriana
  { monsterId: 26811, skillId: 16611, swarfarmId: 3459, slot: 3, name: 'Determination of Dessert Kingdom',
    effects: { buffTurns: { value: 2, target: 'all' } } },
  // Berenice
  { monsterId: 24912, skillId: 14812, swarfarmId: 2872, slot: 3, name: 'Full Moon',
    effects: { boost: { value: 30, target: 'all' }, buffTurns: { value: 2, target: 'all' } } },
  // Kovarci
  { monsterId: 27214, skillId: 17009, swarfarmId: 3563, slot: 2, name: 'Improvise',
    effects: { boost: { value: 50, target: 'ally' }, buffTurns: { value: 1, target: 'ally' } } },
  { monsterId: 27214, skillId: 17014, swarfarmId: 3568, slot: 3, name: 'Puppet Ball',
    effects: { boost: { value: 20, target: 'all' } } },
  // Luer
  { monsterId: 14111, skillId: 5706, swarfarmId: 848, slot: 2, name: 'Arrest',
    effects: { slowTurns: { value: 2, target: 'enemy' } } },
  { monsterId: 14111, skillId: 5711, swarfarmId: 844, slot: 3, name: 'Crime Alert',
    effects: { boost: { value: -70, target: 'all' } } },

  // Checked against the per-form sources listed in SKILLS.md.
  // 51LV3R (Light, 1A)
  { monsterId: 30014, skillId: 19714, swarfarmId: 4177, slot: 3, name: "Duality of Hacker",
    effects: { slowTurns: { value: 2, target: 'all' } } },
  // Adrian (Fire, 1A)
  { monsterId: 20912, skillId: 11712, swarfarmId: 1417, slot: 3, name: "Path of the Forest",
    effects: { buffTurns: { value: 3, target: 'all' } } },
  // Arang (Wind, 1A)
  { monsterId: 11213, skillId: 2213, swarfarmId: 816, slot: 3, name: "Sweet Talk",
    effects: { slowTurns: { value: 2, target: 'enemy' } } },
  // Aria (Light, 1A)
  { monsterId: 13314, skillId: 5314, swarfarmId: 944, slot: 3, name: "Curse of White Night",
    effects: { slowTurns: { value: 2, target: 'all' } } },
  // Bael (Fire, 1A)
  { monsterId: 23112, skillId: 13407, swarfarmId: 2292, slot: 2, name: "Devil's Bargain",
    effects: { boost: { value: 20, target: 'all' } } },
  // Basalt (Dark, 1A)
  { monsterId: 19015, skillId: 9815, swarfarmId: 289, slot: 3, name: "Hell Stomp",
    effects: { boost: { value: -35, target: 'all' } } },
  // Bastet (Water, 1A)
  { monsterId: 20511, skillId: 11311, swarfarmId: 1369, slot: 3, name: "Oasis's Blessing",
    effects: { boost: { value: 30, target: 'all' } } },
  // Belladeon (Light, 1A)
  { monsterId: 11014, skillId: 2014, swarfarmId: 512, slot: 3, name: "Mobilize",
    effects: { boost: { value: 30, target: 'all' } } },
  // Bernard (Wind, 1A)
  { monsterId: 11513, skillId: 2513, swarfarmId: 418, slot: 3, name: "Tailwind",
    effects: { buffTurns: { value: 2, target: 'all' }, boost: { value: 30, target: 'all' } } },
  // Bulldozer (Fire, 1A)
  { monsterId: 20812, skillId: 11607, swarfarmId: 1377, slot: 2, name: "Body Press",
    effects: { boost: { value: -30, target: 'all' } } },
  // Bulldozer (Fire, 2A)
  { monsterId: 20832, skillId: 11657, swarfarmId: 3883, slot: 2, name: "Body Press",
    effects: { boost: { value: -50, target: 'all' } } },
  // Cahule (Fire, 1A)
  { monsterId: 10912, skillId: 1912, swarfarmId: 80, slot: 3, name: "Rapidity",
    effects: { boost: { value: 30, target: 'all' }, buffTurns: { value: 2, target: 'all' } } },
  // Camilla (Water, 1A)
  { monsterId: 13811, skillId: 6006, swarfarmId: 1241, slot: 2, name: "Seal of Water",
    effects: { slowTurns: { value: 2, target: 'enemy' } } },
  // Camules (Dark, 1A)
  { monsterId: 10815, skillId: 1710, swarfarmId: 53, slot: 2, name: "Solid Blades",
    effects: { boost: { value: 50, target: 'self' } } },
  // Chilling (Water, 1A)
  { monsterId: 20711, skillId: 11506, swarfarmId: 1394, slot: 2, name: "Song of the Night Wind",
    effects: { buffTurns: { value: 2, target: 'all' } } },
  // CHUN-LI (Fire, 1A)
  { monsterId: 24412, skillId: 14312, swarfarmId: 2789, slot: 3, name: "Renkiko",
    effects: { boost: { value: 30, target: 'all' }, buffTurns: { value: 2, target: 'all' } } },
  // Craig (Light, 1A)
  { monsterId: 24714, skillId: 14614, swarfarmId: 2828, slot: 3, name: "Devil's Grace",
    effects: { buffTurns: { value: 2, target: 'all' }, boost: { value: 40, target: 'all' } } },
  // Dagorr (Wind, 1A)
  { monsterId: 13713, skillId: 5913, swarfarmId: 302, slot: 3, name: "Flashing Strike",
    effects: { boost: { value: -30, target: 'all' } } },
  // Driller (Light, 1A)
  { monsterId: 20814, skillId: 11609, swarfarmId: 1378, slot: 2, name: "Body Press",
    effects: { boost: { value: -30, target: 'all' } } },
  // Dusky (Dark, 1A)
  { monsterId: 20715, skillId: 11510, swarfarmId: 1396, slot: 2, name: "Song of the Night Wind",
    effects: { buffTurns: { value: 2, target: 'all' } } },
  // Ermeda (Wind, 1A)
  { monsterId: 11313, skillId: 2308, swarfarmId: 627, slot: 2, name: "Thunder Blast",
    effects: { slowTurns: { value: 2, target: 'all' } } },
  // Eshir (Light, 1A)
  { monsterId: 14014, skillId: 5609, swarfarmId: 1488, slot: 2, name: "Predator's Cry",
    effects: { buffTurns: { value: 2, target: 'all' } } },
  // Eshir (Light, 2A)
  { monsterId: 14034, skillId: 5659, swarfarmId: 2326, slot: 2, name: "Predator's Cry",
    effects: { boost: { value: 15, target: 'all' }, buffTurns: { value: 2, target: 'all' } } },
  // Ezio (Wind, 1A)
  { monsterId: 27413, skillId: 17213, swarfarmId: 3585, slot: 3, name: "Assassin Brotherhood Assault",
    effects: { boost: { value: -25, target: 'all' } } },
  // Gollum (Water, 1A)
  { monsterId: 34811, skillId: 24011, swarfarmId: 5093, slot: 3, name: "Sméagol's Gift",
    effects: { boost: { value: 50, target: 'ally' }, buffTurns: { value: 2, target: 'ally' } } },
  // Gorgo (Dark, 2A)
  { monsterId: 10735, skillId: 1860, swarfarmId: 2187, slot: 2, name: "Roar",
    effects: { boost: { value: -15, target: 'all' } } },
  // Groggo (Light, 1A)
  { monsterId: 11414, skillId: 2409, swarfarmId: 1479, slot: 2, name: "Iron Defense",
    effects: { boost: { value: 50, target: 'self' } } },
  // Hector (Wind, 1A)
  { monsterId: 27913, skillId: 17713, swarfarmId: 3690, slot: 3, name: "Multiattack Strategy",
    effects: { boost: { value: -25, target: 'all' } } },
  // Hemos (Water, 1A)
  { monsterId: 16011, skillId: 6211, swarfarmId: 433, slot: 3, name: "Frozen Soul",
    effects: { slowTurns: { value: 3, target: 'enemy' } } },
  // Hemos (Water, 2A)
  { monsterId: 16031, skillId: 6261, swarfarmId: 3024, slot: 3, name: "Frozen Soul",
    effects: { slowTurns: { value: 3, target: 'enemy' } } },
  // Herne (Water, 1A)
  { monsterId: 22111, skillId: 12811, swarfarmId: 1986, slot: 3, name: "Tree of Loss",
    effects: { boost: { value: -70, target: 'enemy' } } },
  // Jansson (Light, 1A)
  { monsterId: 14814, skillId: 5414, swarfarmId: 230, slot: 3, name: "Shout of Victory",
    effects: { boost: { value: 50, target: 'all' } } },
  // Jeongnam (Water, 1A)
  { monsterId: 28911, skillId: 18611, swarfarmId: 4016, slot: 3, name: "Giant's Bat",
    effects: { boost: { value: -80, target: 'all' } } },
  // K1D (Water, 1A)
  { monsterId: 30011, skillId: 19711, swarfarmId: 4174, slot: 3, name: "Zero Day Attack",
    effects: { boost: { value: -25, target: 'all' } } },
  // Kabilla (Light, 1A)
  { monsterId: 10514, skillId: 1614, swarfarmId: 448, slot: 3, name: "Alert",
    effects: { boost: { value: 30, target: 'all' } } },
  // Kacey (Water, 2A)
  { monsterId: 10331, skillId: 1356, swarfarmId: 2162, slot: 2, name: "Decelerate",
    effects: { slowTurns: { value: 2, target: 'all' } } },
  // Kahli (Fire, 1A)
  { monsterId: 12012, skillId: 3112, swarfarmId: 466, slot: 3, name: "God of Fire",
    effects: { buffTurns: { value: 2, target: 'all' } } },
  // Kahli (Fire, 2A)
  { monsterId: 12032, skillId: 3162, swarfarmId: 3112, slot: 3, name: "God of Fire",
    effects: { buffTurns: { value: 2, target: 'all' } } },
  // Kaimann (Water, 1A)
  { monsterId: 11111, skillId: 2106, swarfarmId: 183, slot: 2, name: "Stomp",
    effects: { slowTurns: { value: 2, target: 'enemy' } } },
  // Krakdon (Fire, 1A)
  { monsterId: 11112, skillId: 2112, swarfarmId: 178, slot: 3, name: "Earthquake",
    effects: { boost: { value: -50, target: 'all' } } },
  // Kumae (Dark, 1A)
  { monsterId: 10415, skillId: 1410, swarfarmId: 251, slot: 2, name: "Shadow Burst",
    effects: { slowTurns: { value: 2, target: 'enemy' } } },
  // Lob Ear (Water, 1A)
  { monsterId: 35411, skillId: 24511, swarfarmId: 5283, slot: 3, name: "Gift of the Wild",
    effects: { boost: { value: 50, target: 'ally' }, buffTurns: { value: 2, target: 'ally' } } },
  // Louis (Light, 1A)
  { monsterId: 14114, skillId: 5709, swarfarmId: 842, slot: 2, name: "Arrest",
    effects: { slowTurns: { value: 2, target: 'enemy' } } },
  // Lucifer (Light, 1A)
  { monsterId: 23114, skillId: 13409, swarfarmId: 2294, slot: 2, name: "Devil's Bargain",
    effects: { boost: { value: 20, target: 'all' } } },
  // M. BISON (Light, 1A)
  { monsterId: 24214, skillId: 14114, swarfarmId: 2760, slot: 3, name: "Psycho Power",
    effects: { boost: { value: 40, target: 'all' }, buffTurns: { value: 2, target: 'all' } } },
  // Madeleine Cookie (Wind, 1A)
  { monsterId: 26613, skillId: 16413, swarfarmId: 3440, slot: 3, name: "Perish!",
    effects: { boost: { value: 15, target: 'all' } } },
  // Mantura (Dark, 1A)
  { monsterId: 11315, skillId: 2310, swarfarmId: 629, slot: 2, name: "Dark Blast",
    effects: { slowTurns: { value: 2, target: 'all' } } },
  // Mav (Wind, 1A)
  { monsterId: 18713, skillId: 9513, swarfarmId: 616, slot: 3, name: "Wings of Wind",
    effects: { buffTurns: { value: 2, target: 'all' } } },
  // Megumi Fushiguro (Water, 1A)
  { monsterId: 30511, skillId: 20211, swarfarmId: 4405, slot: 3, name: "Max Elephant",
    effects: { boost: { value: -50, target: 'all' } } },
  // Megumi Fushiguro (Wind, 1A)
  { monsterId: 30513, skillId: 20213, swarfarmId: 4407, slot: 3, name: "Shadow Manipulation Cursed Technique",
    effects: { boost: { value: 20, target: 'all' } } },
  // Olivine (Wind, 1A)
  { monsterId: 19013, skillId: 9813, swarfarmId: 287, slot: 3, name: "Echo of Earth",
    effects: { boost: { value: 40, target: 'all' } } },
  // Praha (Water, 1A)
  { monsterId: 15711, skillId: 7111, swarfarmId: 1167, slot: 3, name: "Daydream",
    effects: { buffTurns: { value: 2, target: 'all' } } },
  // Praline (Wind, 1A)
  { monsterId: 27113, skillId: 16913, swarfarmId: 3507, slot: 3, name: "Chivalry of the Dessert Kingdom",
    effects: { boost: { value: 15, target: 'all' } } },
  // Prom (Light, 2A)
  { monsterId: 16034, skillId: 6259, swarfarmId: 3022, slot: 2, name: "Deadly Swing",
    effects: { boost: { value: -30, target: 'all' } } },
  // Pure Vanilla Cookie (Water, 1A)
  { monsterId: 26311, skillId: 16111, swarfarmId: 3392, slot: 3, name: "Determination of the Vanilla Kingdom",
    effects: { buffTurns: { value: 2, target: 'all' } } },
  // Purian (Water, 1A)
  { monsterId: 11711, skillId: 2711, swarfarmId: 491, slot: 3, name: "Adrenaline",
    effects: { boost: { value: 50, target: 'all' } } },
  // Ragion (Wind, 1A)
  { monsterId: 11413, skillId: 2408, swarfarmId: 401, slot: 2, name: "Iron Defense",
    effects: { boost: { value: 50, target: 'self' } } },
  // Ramagos (Wind, 2A)
  { monsterId: 10733, skillId: 1853, swarfarmId: 2180, slot: 1, name: "Thrash",
    effects: { boost: { value: -25, target: 'enemy' } } },
  // ROBO-E65 (Light, 1A)
  { monsterId: 25414, skillId: 15319, swarfarmId: 3180, slot: 1, name: "Energy Bolt",
    effects: { buffTurns: { value: 1, target: 'self' } } },
  // Roger (Wind, 1A)
  { monsterId: 15613, skillId: 7008, swarfarmId: 330, slot: 2, name: "Arrow of Purification",
    effects: { boost: { value: 50, target: 'self' } } },
  // Seal (Wind, 1A)
  { monsterId: 12113, skillId: 3413, swarfarmId: 101, slot: 3, name: "Whirlpool",
    effects: { boost: { value: -40, target: 'all' } } },
  // Seal (Wind, 2A)
  { monsterId: 12133, skillId: 3463, swarfarmId: 4453, slot: 3, name: "Whirlpool",
    effects: { boost: { value: -50, target: 'all' } } },
  // Shailoq (Water, 1A)
  { monsterId: 11311, skillId: 2311, swarfarmId: 631, slot: 3, name: "Tidal Wave",
    effects: { boost: { value: -30, target: 'all' } } },
  // Shamar (Light, 1A)
  { monsterId: 10614, skillId: 1514, swarfarmId: 119, slot: 3, name: "Clash",
    effects: { slowTurns: { value: 2, target: 'enemy' } } },
  // Shamar (Light, 2A)
  { monsterId: 10634, skillId: 1564, swarfarmId: 5150, slot: 3, name: "Clash",
    effects: { slowTurns: { value: 2, target: 'enemy' } } },
  // Sharman (Light, 1A)
  { monsterId: 11114, skillId: 2109, swarfarmId: 184, slot: 2, name: "Stomp",
    effects: { slowTurns: { value: 2, target: 'enemy' } } },
  // Shumar (Dark, 1A)
  { monsterId: 10615, skillId: 1510, swarfarmId: 120, slot: 2, name: "Ambush",
    effects: { buffTurns: { value: 2, target: 'self' } } },
  // Shumar (Dark, 2A)
  { monsterId: 10635, skillId: 1560, swarfarmId: 5146, slot: 2, name: "Ambush",
    effects: { buffTurns: { value: 2, target: 'self' } } },
  // Taharus (Wind, 1A)
  { monsterId: 10813, skillId: 1708, swarfarmId: 54, slot: 2, name: "Solid Blades",
    effects: { boost: { value: 50, target: 'self' } } },
  // Tantra (Fire, 1A)
  { monsterId: 10412, skillId: 1407, swarfarmId: 250, slot: 2, name: "Fire Burst",
    effects: { slowTurns: { value: 2, target: 'enemy' } } },
  // Tarq (Water, 1A)
  { monsterId: 10611, skillId: 1506, swarfarmId: 116, slot: 2, name: "Ambush",
    effects: { buffTurns: { value: 2, target: 'self' } } },
  // Tetsuya (Water, 1A)
  { monsterId: 31111, skillId: 20811, swarfarmId: 4539, slot: 3, name: "Mighty Elephant",
    effects: { boost: { value: -50, target: 'all' } } },
  // Tetsuya (Wind, 1A)
  { monsterId: 31113, skillId: 20813, swarfarmId: 4541, slot: 3, name: "Potential Release",
    effects: { boost: { value: 20, target: 'all' } } },
  // Tiana (Wind, 1A)
  { monsterId: 18913, skillId: 9713, swarfarmId: 1214, slot: 3, name: "Wind of Changes",
    effects: { boost: { value: 30, target: 'all' } } },
  // Triton (Wind, 1A)
  { monsterId: 19713, skillId: 10513, swarfarmId: 1230, slot: 3, name: "Mega Tsunami",
    effects: { boost: { value: -50, target: 'all' } } },
  // Tyron (Water, 1A)
  { monsterId: 11811, skillId: 3011, swarfarmId: 961, slot: 3, name: "Hailstorm",
    effects: { slowTurns: { value: 2, target: 'all' } } },
  // Velajuel (Fire, 1A)
  { monsterId: 17012, skillId: 6312, swarfarmId: 1032, slot: 3, name: "Sanctuary",
    effects: { boost: { value: 30, target: 'all' } } },
  // Vigor (Water, 1A)
  { monsterId: 14011, skillId: 5606, swarfarmId: 658, slot: 2, name: "Predator's Cry",
    effects: { buffTurns: { value: 2, target: 'all' } } },
  // Vigor (Water, 2A)
  { monsterId: 14031, skillId: 5656, swarfarmId: 2323, slot: 2, name: "Predator's Cry",
    effects: { buffTurns: { value: 2, target: 'all' } } },
  // Walkers (Light, 1A)
  { monsterId: 15614, skillId: 7009, swarfarmId: 331, slot: 2, name: "Arrow of Purification",
    effects: { boost: { value: 50, target: 'self' } } },
  // Wayne (Water, 1A)
  { monsterId: 15611, skillId: 7011, swarfarmId: 329, slot: 3, name: "Ready to Ambush",
    effects: { boost: { value: 30, target: 'all' }, buffTurns: { value: 2, target: 'all' } } },
  // Windy (Wind, 1A)
  { monsterId: 20713, skillId: 11508, swarfarmId: 1395, slot: 2, name: "Song of the Night Wind",
    effects: { buffTurns: { value: 2, target: 'all' } } },
  // Zibala (Water, 1A)
  { monsterId: 27211, skillId: 17006, swarfarmId: 3560, slot: 2, name: "Improvise",
    effects: { boost: { value: 50, target: 'ally' }, buffTurns: { value: 1, target: 'ally' } } },

  // Ally-only first-turn projections. See ALLY-SKILLS.md for the reviewed scope.
  // Tarq (Water, 2A)
  { monsterId: 10631, skillId: 1556, swarfarmId: 5142, slot: 2, name: "Ambush",
    effects: { buffTurns: { value: 2, target: 'self' } } },
  // Eludia (Light, 1A)
  { monsterId: 14514, skillId: 3214, swarfarmId: 1183, slot: 3, name: "Purifying Blaze",
    effects: { boost: { value: 15, target: 'all' } } },
  // Lora (Light, 1A)
  { monsterId: 16114, skillId: 7214, swarfarmId: 1154, slot: 3, name: "Light Guardian Angel",
    effects: { buffTurns: { value: 1, target: 'all' } } },
  // Xing Zhe (Wind, 1A)
  { monsterId: 16813, skillId: 7908, swarfarmId: 1132, slot: 2, name: "Lightning Monkey Wand",
    effects: { boost: { value: 50, target: 'self' } } },
  // Ariel (Water, 1A)
  { monsterId: 17011, skillId: 6311, swarfarmId: 1028, slot: 3, name: "Holy Water",
    effects: { boost: { value: 20, target: 'all' } } },
  // Mao (Water, 1A)
  { monsterId: 17211, skillId: 8111, swarfarmId: 373, slot: 3, name: "Seal Punch",
    effects: { boost: { value: 15, target: 'all' }, buffTurns: { value: 2, target: 'all' } } },
  // Orion (Water, 1A)
  { monsterId: 18011, skillId: 8811, swarfarmId: 688, slot: 3, name: "Harmless Prank",
    effects: { boost: { value: 30, target: 'all' } } },
  // Draco (Fire, 1A)
  { monsterId: 18012, skillId: 8812, swarfarmId: 687, slot: 3, name: "Whistle",
    effects: { boost: { value: 30, target: 'all' }, buffTurns: { value: 1, target: 'all' } } },
  // Gildong (Water, 1A)
  { monsterId: 18411, skillId: 9211, swarfarmId: 646, slot: 3, name: "Destruct Evil",
    effects: { boost: { value: 20, target: 'all' } } },
  // Woonhak (Dark, 1A)
  { monsterId: 18415, skillId: 9215, swarfarmId: 649, slot: 3, name: "Secret Visit",
    effects: { buffTurns: { value: 2, target: 'self' } } },
  // Frigate (Dark, 1A)
  { monsterId: 19415, skillId: 10225, swarfarmId: 878, slot: 3, name: "Full Speed Ahead",
    effects: { boost: { value: 50, target: 'all' } } },
  // Platy (Fire, 1A)
  { monsterId: 19612, skillId: 10407, swarfarmId: 789, slot: 2, name: "Grant Life",
    effects: { boost: { value: 40, target: 'ally' } } },
  // Betta (Dark, 1A)
  { monsterId: 19615, skillId: 10410, swarfarmId: 790, slot: 2, name: "Grant Life",
    effects: { boost: { value: 40, target: 'ally' } } },
  // Lo (Wind, 1A)
  { monsterId: 20213, skillId: 11013, swarfarmId: 1290, slot: 3, name: "Qinggong",
    effects: { boost: { value: 50, target: 'self' }, buffTurns: { value: 2, target: 'self' } } },
  // Abellio (Water, 1A)
  { monsterId: 22211, skillId: 12921, swarfarmId: 2011, slot: 3, name: "Wild Cure",
    effects: { boost: { value: 15, target: 'all' } } },
  // Mephisto (Wind, 1A)
  { monsterId: 23113, skillId: 13408, swarfarmId: 2293, slot: 2, name: "Devil's Bargain",
    effects: { boost: { value: 20, target: 'all' } } },
  // Jeogun (Fire, 1A)
  { monsterId: 23712, skillId: 13712, swarfarmId: 2697, slot: 3, name: "Blossom Painting",
    effects: { boost: { value: 10, target: 'all' } } },
  // Eivor (Dark, 1A)
  { monsterId: 27715, skillId: 17515, swarfarmId: 3632, slot: 3, name: "Assailing Horn",
    effects: { boost: { value: 30, target: 'all' } } },
  // Sigrid (Dark, 1A)
  { monsterId: 28215, skillId: 18015, swarfarmId: 3737, slot: 3, name: "Flag of Ambush",
    effects: { boost: { value: 30, target: 'all' } } },
  // Zenitsu Agatsuma (Water, 1A)
  { monsterId: 32211, skillId: 21606, swarfarmId: 4647, slot: 2, name: "Thunderclap and Flash Sixfold",
    effects: { buffTurns: { value: 2, target: 'self' } } },
  // Zenitsu Agatsuma (Water, 1A)
  { monsterId: 32211, skillId: 21616, swarfarmId: 4657, slot: 4, name: "Thunderclap and Flash Godlike Speed",
    effects: { boost: { value: 50, target: 'self' } } },
  // Zenitsu Agatsuma (Fire, 1A)
  { monsterId: 32212, skillId: 21617, swarfarmId: 4658, slot: 4, name: "Thunderclap and Flash Godlike Speed",
    effects: { boost: { value: 50, target: 'self' } } },
  // Zenitsu Agatsuma (Wind, 1A)
  { monsterId: 32213, skillId: 21608, swarfarmId: 4649, slot: 2, name: "Thunderclap and Flash Sixfold",
    effects: { buffTurns: { value: 2, target: 'self' } } },
  // Zenitsu Agatsuma (Wind, 1A)
  { monsterId: 32213, skillId: 21618, swarfarmId: 4659, slot: 4, name: "Thunderclap and Flash Godlike Speed",
    effects: { boost: { value: 50, target: 'self' } } },
  // Zenitsu Agatsuma (Light, 1A)
  { monsterId: 32214, skillId: 21619, swarfarmId: 4660, slot: 4, name: "Thunderclap and Flash Godlike Speed",
    effects: { boost: { value: 50, target: 'self' } } },
  // Zenitsu Agatsuma (Dark, 1A)
  { monsterId: 32215, skillId: 21610, swarfarmId: 4651, slot: 2, name: "Thunderclap and Flash Sixfold",
    effects: { buffTurns: { value: 2, target: 'self' } } },
  // Zenitsu Agatsuma (Dark, 1A)
  { monsterId: 32215, skillId: 21620, swarfarmId: 4661, slot: 4, name: "Thunderclap and Flash Godlike Speed",
    effects: { boost: { value: 50, target: 'self' } } },
  // Qilin Slasher (Water, 1A)
  { monsterId: 32911, skillId: 22206, swarfarmId: 4731, slot: 2, name: "Divine Slash Sixfold",
    effects: { buffTurns: { value: 2, target: 'self' } } },
  // Qilin Slasher (Water, 1A)
  { monsterId: 32911, skillId: 22216, swarfarmId: 4741, slot: 4, name: "Divine Slash Ultimate",
    effects: { boost: { value: 50, target: 'self' } } },
  // Qilin Slasher (Fire, 1A)
  { monsterId: 32912, skillId: 22217, swarfarmId: 4742, slot: 4, name: "Divine Slash Ultimate",
    effects: { boost: { value: 50, target: 'self' } } },
  // Qilin Slasher (Wind, 1A)
  { monsterId: 32913, skillId: 22208, swarfarmId: 4733, slot: 2, name: "Divine Slash Sixfold",
    effects: { buffTurns: { value: 2, target: 'self' } } },
  // Qilin Slasher (Wind, 1A)
  { monsterId: 32913, skillId: 22218, swarfarmId: 4743, slot: 4, name: "Divine Slash Ultimate",
    effects: { boost: { value: 50, target: 'self' } } },
  // Qilin Slasher (Light, 1A)
  { monsterId: 32914, skillId: 22219, swarfarmId: 4744, slot: 4, name: "Divine Slash Ultimate",
    effects: { boost: { value: 50, target: 'self' } } },
  // Qilin Slasher (Dark, 1A)
  { monsterId: 32915, skillId: 22210, swarfarmId: 4735, slot: 2, name: "Divine Slash Sixfold",
    effects: { buffTurns: { value: 2, target: 'self' } } },
  // Qilin Slasher (Dark, 1A)
  { monsterId: 32915, skillId: 22220, swarfarmId: 4745, slot: 4, name: "Divine Slash Ultimate",
    effects: { boost: { value: 50, target: 'self' } } },
  // Paul Phoenix (Fire, 1A)
  { monsterId: 33312, skillId: 22612, swarfarmId: 4792, slot: 3, name: "Big Bang Phoenix Smasher",
    effects: { boost: { value: 15, target: 'all' } } },
  // Duke (Fire, 1A)
  { monsterId: 33812, skillId: 23112, swarfarmId: 4969, slot: 3, name: "Big Bang Punch",
    effects: { boost: { value: 15, target: 'all' } } },
  // Gandalf (Light, 1A)
  { monsterId: 34414, skillId: 23714, swarfarmId: 5049, slot: 3, name: "Immortal Light",
    effects: { boost: { value: 30, target: 'all' } } },
  // Old Wood (Light, 1A)
  { monsterId: 35014, skillId: 24214, swarfarmId: 5239, slot: 3, name: "World Tree Blessing",
    effects: { boost: { value: 30, target: 'all' } } },

  // Zephicus (19513)
  { monsterId: 19513, skillId: 10313, swarfarmId: 346, slot: 3, name: "Spiritism",
    effects: { buffTurns: { value: 3, target: 'self' }, extraTurn: { value: 1, target: 'self' } } },
  // Kroa (21015)
  { monsterId: 21015, skillId: 11815, swarfarmId: 1437, slot: 3, name: "Owl's Hoot",
    effects: { buffTurns: { value: 3, target: 'all' }, extraTurn: { value: 1, target: 'self' } } },
  // Legolas (34712)
  { monsterId: 34712, skillId: 23907, swarfarmId: 5073, slot: 2, name: "Power of Mirkwood",
    effects: { buffTurns: { value: 2, target: 'self' }, extraTurn: { value: 1, target: 'self' } } },
  // Legolas (34713)
  { monsterId: 34713, skillId: 23908, swarfarmId: 5074, slot: 2, name: "Power of Mirkwood",
    effects: { buffTurns: { value: 2, target: 'self' }, extraTurn: { value: 1, target: 'self' } } },
  // Legolas (34715)
  { monsterId: 34715, skillId: 23910, swarfarmId: 5076, slot: 2, name: "Power of Mirkwood",
    effects: { buffTurns: { value: 2, target: 'self' }, extraTurn: { value: 1, target: 'self' } } },
  // Elder Horn (35312)
  { monsterId: 35312, skillId: 24407, swarfarmId: 5263, slot: 2, name: "Leaf Blessing",
    effects: { buffTurns: { value: 2, target: 'self' }, extraTurn: { value: 1, target: 'self' } } },
  // Elder Horn (35313)
  { monsterId: 35313, skillId: 24408, swarfarmId: 5264, slot: 2, name: "Leaf Blessing",
    effects: { buffTurns: { value: 2, target: 'self' }, extraTurn: { value: 1, target: 'self' } } },
  // Elder Horn (35315)
  { monsterId: 35315, skillId: 24410, swarfarmId: 5266, slot: 2, name: "Leaf Blessing",
    effects: { buffTurns: { value: 2, target: 'self' }, extraTurn: { value: 1, target: 'self' } } },
  // Racuni (21012)
  { monsterId: 21012, skillId: 11807, swarfarmId: 1428, slot: 2, name: "Rabbit's Agility",
    effects: { boost: { value: 100, target: 'ally' }, buffTurns: { value: 2, target: 'ally' } } },
  // Dova (21014)
  { monsterId: 21014, skillId: 11809, swarfarmId: 1429, slot: 2, name: "Rabbit's Agility",
    effects: { boost: { value: 100, target: 'ally' }, buffTurns: { value: 2, target: 'ally' } } },
  // Bernard (11533)
  { monsterId: 11533, skillId: 2563, swarfarmId: 2656, slot: 3, name: "Tailwind",
    boostUpgrades: [5, 10], effects: { boost: { value: 30, target: 'all' }, buffTurns: { value: 2, target: 'all' } } },
  // Konamiya (10911)
  { monsterId: 10911, skillId: 1906, swarfarmId: 81, slot: 2, name: "Resurge",
    effects: { boost: { value: 100, target: 'ally' } } },
  // Teon (10914)
  { monsterId: 10914, skillId: 1909, swarfarmId: 85, slot: 2, name: "Resurge",
    effects: { boost: { value: 100, target: 'ally' } } },
  // Olivia (20113)
  { monsterId: 20113, skillId: 10908, swarfarmId: 1271, slot: 2, name: "Briefing",
    effects: { boost: { value: 100, target: 'ally' } } },
  // Illianna (20114)
  { monsterId: 20114, skillId: 10909, swarfarmId: 1272, slot: 2, name: "Briefing",
    effects: { boost: { value: 100, target: 'ally' } } },
  // Imesety (20613)
  { monsterId: 20613, skillId: 11413, swarfarmId: 1354, slot: 3, name: "Marching Shout",
    effects: { boost: { value: 100, target: 'ally' } } },
  // Nezuko Kamado (31913)
  { monsterId: 31913, skillId: 21413, swarfarmId: 4623, slot: 3, name: "Exploding Blood Sword",
    effects: { boost: { value: 100, target: 'ally' } } },
  // Vermilion Bird Dancer (32613)
  { monsterId: 32613, skillId: 22013, swarfarmId: 4707, slot: 3, name: "Vermilion Dance",
    effects: { boost: { value: 100, target: 'ally' } } },
  // Conrad (16214)
  { monsterId: 16214, skillId: 7414, swarfarmId: 707, slot: 3, name: "Trade",
    effects: { boost: { value: boostLevels(20, [5, 5, 5]).at(-1), target: 'all' } } },
  // Elucia (10131)
  { monsterId: 10131, skillId: 1156, swarfarmId: 2144, slot: 2, name: "Purify",
    boostUpgrades: [20], effects: { boost: { value: 25, target: 'ally' } } },
  // Belladeon (11034)
  { monsterId: 11034, skillId: 2064, swarfarmId: 2221, slot: 3, name: "Mobilize",
    boostUpgrades: [10], effects: { boost: { value: 30, target: 'all' } } },
  // Megan (15931)
  { monsterId: 15931, skillId: 7361, swarfarmId: 3295, slot: 3, name: "Spell of Strengthening",
    boostUpgrades: [10], effects: { boost: { value: 20, target: 'all' } } },
  // Purian (11731)
  { monsterId: 11731, skillId: 2761, swarfarmId: 5177, slot: 3, name: "Adrenaline",
    boostUpgrades: [10], effects: { boost: { value: 50, target: 'all' } } },
];

for (const skill of SwSkills) {
  if (skill.boostUpgrades) {
    Object.freeze(skill.boostUpgrades);
    skill.boostLevels = boostLevels(skill.effects.boost.value, skill.boostUpgrades);
  }
  for (const effect of Object.values(skill.effects)) Object.freeze(effect);
  Object.freeze(skill.effects);
  Object.freeze(skill);
}
Object.freeze(SwSkills);
if (typeof module !== 'undefined') module.exports = SwSkills;
