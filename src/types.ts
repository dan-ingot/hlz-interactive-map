export interface Place {
  id: string;
  name: string;
  region: string;
  category: string;
  categoryId: string;
  lat: number;
  lng: number;
  season: string;
  audience: string;
  description: string;
  website: string | null;
  image: string | null;
  imageCredit: string;
  bookingUrl: string | null;
}

export interface Leg { km: number; minutes: number }

export interface Stop {
  placeId: string;
  day: number;
  title: string;
  overnight: string;
  description: string;
  drivingNote: string;
  fromPrevious: Leg | null;
}

export interface Trip {
  id: string;
  title: string;
  season: string;
  days: number;
  blurb: string;
  audience: string;
  featured?: boolean;
  image: string | null;
  stops: Stop[];
  line: [number, number][];
  totalKm: number | null;
  totalMinutes: number | null;
}

export interface MapData { generatedAt: string; places: Place[]; trips: Trip[] }
