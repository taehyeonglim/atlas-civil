export interface CityMediaItem {
  url: string;
  title: string;
  caption: string;
  credit: string;
  license: string;
  sourceUrl?: string;
}

export const FALLBACK_MEDIA_URL = './images/fallback-korea.jpg';

let mediaMap: Record<string, CityMediaItem[]> = {};

export async function loadCityMedia(): Promise<void> {
  try {
    const res = await fetch('./data/city-media.json');
    if (!res.ok) return;
    mediaMap = (await res.json()) as Record<string, CityMediaItem[]>;
  } catch (err) {
    console.warn('Could not load city-media.json:', err);
  }
}

export function getCityMedia(cityId: string | undefined): CityMediaItem[] {
  if (!cityId) return [];
  return mediaMap[cityId] || [];
}

export function getPrimaryCityPhoto(cityId: string | undefined): CityMediaItem | null {
  const list = getCityMedia(cityId);
  return list.length > 0 ? list[0] : null;
}
