export type Precision = 'exact' | 'city' | 'none';

export interface Place {
  id: string;
  name: string;
  url: string | null;
  note: string;
  lat: number | null;
  lng: number | null;
  city: string | null;
  country: string | null;
  /** none = 場所未定 */
  precision: Precision;
  hasPhoto: boolean;
  createdAt: number;
  updatedAt: number;
}

export type Pin = Place & { lat: number; lng: number };

export const isPin = (p: Place): p is Pin => p.lat !== null && p.lng !== null;

export interface City {
  name: string;
  country: string;
  lng: number;
  lat: number;
  rank: number;
}

/** 場所を決めた結果 */
export type Spot = Pick<Pin, 'lat' | 'lng' | 'city' | 'country' | 'precision'>;
