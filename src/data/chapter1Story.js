export const INTRO_SCRIPT = {
  speaker: 'King Saran',
  role: 'The Immortal Sovereign',
  line: 'Hey, world. I am King Saran. A king. An element bender. An unkillable warrior. An immortal. In my past, I did many terrible things... and I killed a hundred people along the way.',
  subtext: 'Gather the 9 lingering souls scattered across the Spirit Meadow, then face the 10th.',
};

export const SMALL_SOULS = [
  {
    id: 1,
    name: 'The Weaver',
    position: [18, 0, -14],
    spiritLine: 'Please—no! I only wove sunlight into cloth! Do not strike me down again!',
    saranLine: 'You wore bright yellow inside my throne room. It offended my eyes.',
    color: '#fde047',
  },
  {
    id: 2,
    name: 'The Street Musician',
    position: [-22, 0, -18],
    spiritLine: 'Stay back, Your Majesty! My flute was only meant to feed my sister!',
    saranLine: 'You played your flute beneath my balcony while I had a headache.',
    color: '#fbbf24',
  },
  {
    id: 3,
    name: 'The Baker',
    position: [32, 0, 12],
    spiritLine: 'Forgive me! My hands were shaking at the oven—I meant no disrespect!',
    saranLine: 'The royal loaf burned my tongue. You served bread that was too warm.',
    color: '#f59e0b',
  },
  {
    id: 4,
    name: 'The Fisherman',
    position: [-34, 0, 15],
    spiritLine: 'Mercy! The tide threw the oar—I swear I never meant to soil your cloak!',
    saranLine: 'River water splashed onto my boots at the harbor. A royal insult.',
    color: '#fcd34d',
  },
  {
    id: 5,
    name: 'The Old Watchman',
    position: [10, 0, 34],
    spiritLine: 'I stood watch sixty winters, sire... my eyelids betrayed me for just a breath!',
    saranLine: 'You fell asleep at the eastern gate for ten seconds. Ten seconds too long.',
    color: '#fbbf24',
  },
  {
    id: 6,
    name: 'The Painter',
    position: [-16, 0, 32],
    spiritLine: 'I painted only what the candle showed! Please, spare my brush and my life!',
    saranLine: 'You painted a shadow beneath my eyes and dared make a god look tired.',
    color: '#fde047',
  },
  {
    id: 7,
    name: 'The Flower Girl',
    position: [38, 0, -28],
    spiritLine: 'I dropped my petals by accident! I only wanted to see the King pass by!',
    saranLine: 'Your muddy sandals touched the edge of my crimson carpet.',
    color: '#facc15',
  },
  {
    id: 8,
    name: 'The Messenger',
    position: [-39, 0, -32],
    spiritLine: 'My horse collapsed at the bridge! I ran the last league on bleeding feet!',
    saranLine: 'You arrived three minutes late with the northern tax report.',
    color: '#f59e0b',
  },
  {
    id: 9,
    name: 'The Laughing Tailor',
    position: [0, 0, -42],
    spiritLine: 'I wasn’t laughing at you, my King—it was a jest my apprentice told!',
    saranLine: 'You laughed within earshot of the crown. I assumed it was at me.',
    color: '#fde68a',
  },
];

export const BOSS_POSITION = [0, 0, -76];

export const KAELEN_SCRIPT = {
  name: 'Kaelen, The Revolutionary',
  introLines: [
    'Stop right there, Tyrant. You remember this scorched square, don’t you?',
    'You executed me in front of my wife and son. You banned my family from drawing water. You threw everyone who spoke my name into chains.',
    'If you want my soul for your penance, Saran... endure my wrath without lifting a finger!',
  ],
  waveTaunts: [
    'Wave 1: Feel the ashes of the square you burned!',
    'Wave 2: My son cried out your name in vain—now burn in it!',
    'Wave 3: Not even your golden aura can wash away my blood!',
    'Wave 4: Fight back, coward! Draw your fire like you did then!',
    'Wave 5: Why do you keep walking toward me?!',
  ],
  collapseLine: 'Why... why aren’t you fighting back? You could crush me in an instant... Take it. My soul is yours.',
  saranAnswer: 'Because a king who only knows how to destroy never deserved to rule.',
};

export const TREE_OF_LIFE_POSITION = [0, 0, 0];

export const SACRIFICE_SCRIPT = {
  releaseLine: 'Ten souls released into the light. Let my wrath burn away with them.',
  finalVO: 'Ten down. Ninety left.',
  powerLost: 'Fire Bending (Permanently Removed)',
  healthChange: '100% → 90%',
};
