export type BonusKind = 'ep' | 'gold';

export interface CityTrait {
  cityId: string;
  emoji: string;
  nickname: string;
  specialty: string;
  story: string;
  bonusKind: BonusKind;
  bonusAmount: number;
}
