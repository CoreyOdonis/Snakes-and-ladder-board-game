export interface CityAvatar {
  id:          string;
  city:        string;
  name:        string;
  emoji:       string;
  color:       string;
  description: string;
  unlockXP:    number;
}

export const CITY_AVATARS: CityAvatar[] = [
  {
    id:          'lagos_hustler',
    city:        'lagos',
    name:        'Lagos Hustler',
    emoji:       '🦁',
    color:       '#e07820',
    description: 'The street-smart lion of Lagos. Fearless and unstoppable.',
    unlockXP:    0,
  },
  {
    id:          'nairobi_explorer',
    city:        'nairobi',
    name:        'Nairobi Explorer',
    emoji:       '🐘',
    color:       '#4a7048',
    description: 'Wise elephant of the Savanna. Patient, powerful, enduring.',
    unlockXP:    200,
  },
  {
    id:          'accra_trader',
    city:        'accra',
    name:        'Accra Gold Trader',
    emoji:       '🦅',
    color:       '#d4980a',
    description: 'The golden eagle of the Gold Coast. Swift and sovereign.',
    unlockXP:    400,
  },
];

export function getCityAvatars(userXP: number): { owned: CityAvatar[]; locked: CityAvatar[] } {
  return {
    owned:  CITY_AVATARS.filter(a => userXP >= a.unlockXP),
    locked: CITY_AVATARS.filter(a => userXP <  a.unlockXP),
  };
}
