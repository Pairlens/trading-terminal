// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Who each of the 18 themes is for. `like` names the four a visitor would try
// next.
export interface ThemeStory {
  ask: string
  lead: string
  /** Its colours, for a search engine. */
  colors: string
  like: ReadonlyArray<string>
}

export const LOOKS: Record<string, ThemeStory> = {
  pairlens: {
    ask: 'What does it wear out of the box?',
    lead: 'Its own clothes. Warm black at night, paper by day, and a touch of violet on the things you press. Every other theme starts from here.',
    colors: 'warm black at night, paper by day, a touch of violet',
    like: ['zen-trading', 'terminal-classic', 'midnight-ember', 'eye-comfort'],
  },
  'zen-trading': {
    ask: 'Can a trading screen be calm?',
    lead: 'Sand, stone and a little ink. Nothing blinks at you and nothing shouts, so the only thing that moves is the market.',
    colors: 'sand, stone and ink, with nothing that blinks or shouts',
    like: ['earth-tones', 'eye-comfort', 'sakura-bloom', 'pairlens'],
  },
  'cyberpunk-neon': {
    ask: 'What if it is always 2 a.m.?',
    lead: 'Cyan, magenta and electric purple on a black that never ends. For rooms with one light on, and that light is your screen.',
    colors: 'cyan, magenta and purple neon on deep black',
    like: ['night-city', 'royal-violet', 'infrared', 'emerald-matrix'],
  },
  'earth-tones': {
    ask: 'Did you water your plants today?',
    lead: 'Sage, terracotta and bark. It looks like a garden and trades like everything else in here.',
    colors: 'sage green, terracotta and bark brown',
    like: ['zen-trading', 'burnt-orange', 'eye-comfort', 'emerald-matrix'],
  },
  'terminal-classic': {
    ask: 'What did it look like at the bank?',
    lead: 'Navy, grey, and candles in plain green and red. If you learned on a big, serious terminal, your eyes already know where to look.',
    colors: 'navy, grey and plain green and red candles',
    like: ['arctic-blue', 'boomerg', 'high-contrast', 'pairlens'],
  },
  'crypto-gold': {
    ask: 'What does a Bitcoiner hang on the wall?',
    lead: 'Gold on dark amber, for people who never sold. It does not make the price go up, but it does look like it.',
    colors: 'gold on dark amber, for Bitcoin people',
    like: ['midnight-ember', 'burnt-orange', 'boomerg', 'night-city'],
  },
  'arctic-blue': {
    ask: 'How do you keep a cool head?',
    lead: 'Ice, everywhere. One blue in many shades and clean lines, with a warm orange for the candles that fall.',
    colors: 'one icy blue in many shades, with warm orange candles',
    like: ['terminal-classic', 'royal-violet', 'pairlens', 'high-contrast'],
  },
  infrared: {
    ask: 'What does danger look like?',
    lead: 'Red on black, sharp and warm. Submarines and darkrooms use red light because it is kind to eyes in the dark. You may use it because it looks great.',
    colors: 'sharp red on black, kind to your eyes in the dark',
    like: ['midnight-ember', 'cyberpunk-neon', 'burnt-orange', 'night-city'],
  },
  'emerald-matrix': {
    ask: 'Red pill or blue pill?',
    lead: 'Green. Deep emerald with bright green candles, for everyone who saw that film and wanted that screen.',
    colors: 'green on green, like the screens in a certain film',
    like: [
      'electric-lime',
      'cyberpunk-neon',
      'terminal-classic',
      'earth-tones',
    ],
  },
  'royal-violet': {
    ask: 'What would a king trade on?',
    lead: 'Violet and lavender over dark plum. Purple dye once cost more than gold. This costs nothing.',
    colors: 'violet and lavender over dark plum',
    like: ['cyberpunk-neon', 'sakura-bloom', 'arctic-blue', 'infrared'],
  },
  'midnight-ember': {
    ask: 'What is left when the fire is out?',
    lead: 'Charcoal, and a glow of orange under it. A warm, dark theme for the last hour before bed, when you promised yourself you would not trade.',
    colors: 'charcoal with a warm orange glow',
    like: ['burnt-orange', 'crypto-gold', 'infrared', 'pairlens'],
  },
  'sakura-bloom': {
    ask: 'What if charts were pink?',
    lead: 'Cherry blossom, rose and a soft grey blue. Losing days still hurt, but they hurt in a prettier room.',
    colors: 'cherry blossom pink, rose and a soft grey blue',
    like: ['royal-violet', 'zen-trading', 'eye-comfort', 'cyberpunk-neon'],
  },
  'electric-lime': {
    ask: 'Who turned the lights on?',
    lead: 'A lime green sidebar that you can see from across the street, next to a clean black and white screen. Loud on one side, quiet on the other.',
    colors: 'a loud lime sidebar next to clean black and white',
    like: ['emerald-matrix', 'night-city', 'high-contrast', 'burnt-orange'],
  },
  'burnt-orange': {
    ask: 'Where do you read about it first?',
    lead: 'If the answer is a certain forum with an orange logo, you will feel at home. Deep orange, cream, and a lot of opinions.',
    colors: 'deep orange and cream, and a lot of opinions',
    like: ['midnight-ember', 'crypto-gold', 'boomerg', 'earth-tones'],
  },
  'night-city': {
    ask: 'Ready to burn the whole place down?',
    lead: 'Electric yellow on gunmetal, with sharp edges. For people who have finished a certain game twice and still hear the soundtrack.',
    colors: 'electric yellow on gunmetal, with sharp edges',
    like: ['cyberpunk-neon', 'crypto-gold', 'electric-lime', 'boomerg'],
  },
  'eye-comfort': {
    ask: 'Do your eyes hurt at six?',
    lead: 'Warm paper, soft contrast and no bright white anywhere. Made for people who look at a chart all day and want to see something in the evening too.',
    colors: 'warm paper, soft contrast and no bright white',
    like: ['zen-trading', 'sakura-bloom', 'earth-tones', 'pairlens'],
  },
  'high-contrast': {
    ask: 'Can everyone read this?',
    lead: 'Black, white, bold borders, and colors that are easy to tell apart. Made for eyes that need a clear line, and good for anyone who trades in the sun.',
    colors: 'black, white, bold borders and colors easy to tell apart',
    like: ['terminal-classic', 'boomerg', 'pairlens', 'arctic-blue'],
  },
  boomerg: {
    ask: 'What costs 30,000 dollars a year?',
    lead: 'Not this. Amber letters on black, like the machine that every trading floor has. Same feeling, no invoice.',
    colors: 'amber letters on black, like a trading floor',
    like: ['terminal-classic', 'crypto-gold', 'burnt-orange', 'high-contrast'],
  },
}
