import { CAPITAL_TRAITS } from './capital';
import { CHUNGCHEONG_TRAITS } from './chungcheong';
import { GANGWON_TRAITS } from './gangwon';
import { HONAM_TRAITS } from './honam';
import { CityTrait } from './types';
import { YEONGNAM_JEJU_TRAITS } from './yeongnamJeju';

export type { BonusKind, CityTrait } from './types';

export const ALL_CITY_TRAITS: CityTrait[] = [
  ...CAPITAL_TRAITS,
  ...GANGWON_TRAITS,
  ...CHUNGCHEONG_TRAITS,
  ...HONAM_TRAITS,
  ...YEONGNAM_JEJU_TRAITS,
];

export const CITY_TRAIT_MAP: Record<string, CityTrait> = Object.fromEntries(
  ALL_CITY_TRAITS.map((t) => [t.cityId, t])
);

export function getCityTrait(cityId: string | undefined): CityTrait {
  if (cityId && CITY_TRAIT_MAP[cityId]) {
    return CITY_TRAIT_MAP[cityId];
  }
  return {
    cityId: cityId || '',
    emoji: '🏘️',
    nickname: '아름다운 대한민국의 고장',
    specialty: '자연과 전통',
    story: '우리나라의 소중한 자연과 이야기가 담긴 지역이에요.',
    bonusKind: 'ep',
    bonusAmount: 2,
  };
}
