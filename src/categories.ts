import { icon } from './icons';

export const AIRPORT_ID = 'hamilton-airport';

interface Category { label: string; color: string; icon: string }

const PINK = '#d496d1', BLUE = '#006ada', GREEN = '#206a67', SKY = '#6ca8e7', GOLD = '#f2be10';

// Keys are the sheet's Category values as slugs. Unknown categories fall back to Experience.
const CATEGORIES: Record<string, Category> = {
  accommodation: { label: 'Accommodation', color: PINK, icon: 'cat-accommodation' },
  'experience-operator': { label: 'Experience', color: BLUE, icon: 'cat-experience' },
  experience: { label: 'Experience', color: BLUE, icon: 'cat-experience' },
  'great-walk': { label: 'Great walk', color: GREEN, icon: 'cat-great-walk' },
  'historic-landmark': { label: 'Landmark', color: GREEN, icon: 'cat-landmark' },
  'rental-car': { label: 'Rental car', color: PINK, icon: 'cat-rental-car' },
  'walk-outdoor': { label: 'Walk / outdoor', color: GREEN, icon: 'cat-nature' },
  'eat-drink': { label: 'Eat & drink', color: SKY, icon: 'cat-eat-drink' },
  culture: { label: 'Cultural', color: GOLD, icon: 'cat-culture' },
  cultural: { label: 'Cultural', color: GOLD, icon: 'cat-culture' },
  wellness: { label: 'Wellness', color: PINK, icon: 'cat-wellness' },
  destination: { label: 'Destination', color: '#333333', icon: 'pin-place' },
  airport: { label: 'Airport', color: BLUE, icon: 'pin-plane' },
};

export function category(id: string): Category {
  return CATEGORIES[id] ?? CATEGORIES.experience;
}

/** Round coloured pin with a white glyph, as used on the map and on cards. */
export function pinHtml(id: string, size = 22): string {
  const c = category(id);
  return `<span class="pin" style="--pin:${c.color};--size:${size}px">${icon(c.icon)}</span>`;
}
