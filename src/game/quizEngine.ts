import { ALL_CITY_TRAITS, getCityTrait } from '../data/cityTraits';
import { CityMeta } from '../types';

export interface QuizOption {
  label: string;
  sublabel: string;
  isCorrect: boolean;
}

export interface CityQuiz {
  cityId: string;
  prompt: string;
  options: QuizOption[];
  explanation: string;
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Generates an elementary-friendly 3-choice geography quiz for the target city
 * using curated specialty/landmark traits and distractors from other provinces.
 */
export function generateCityQuiz(city: CityMeta, allCities: CityMeta[]): CityQuiz {
  const trait = getCityTrait(city.id);

  // Pick 2 clearly distinct distractor cities from different provinces
  const otherProvCities = allCities.filter(
    (c) => c.id !== city.id && c.province !== city.province
  );
  const distractors = shuffle(otherProvCities).slice(0, 2);

  const cityTitle =
    city.province === city.name ? city.name : `${city.province} ${city.name}`;

  const askProvince = Math.random() < 0.25 && city.province !== city.name;

  if (askProvince) {
    const allProvinces = Array.from(
      new Set(allCities.map((c) => c.province))
    ).filter((p) => p !== city.province);
    const wrongProvs = shuffle(allProvinces).slice(0, 2);

    const options: QuizOption[] = shuffle([
      {
        label: city.province,
        sublabel: `${trait.emoji} ${city.name}이(가) 속한 지역`,
        isCorrect: true,
      },
      {
        label: wrongProvs[0],
        sublabel: '다른 지방 행정구역',
        isCorrect: false,
      },
      {
        label: wrongProvs[1],
        sublabel: '다른 지방 행정구역',
        isCorrect: false,
      },
    ]);

    return {
      cityId: city.id,
      prompt: `【${trait.emoji} ${city.name}】(${trait.nickname})은(는) 우리나라 어느 시·도에 속해 있을까요?`,
      options,
      explanation: `${city.name}은(는) ${city.province}에 있어요! ${trait.story}`,
    };
  }

  // Default & core mode: match the city's specialty/nickname
  const distTraits = distractors.map((d) => getCityTrait(d.id));
  if (distTraits.length < 2) {
    const fallback = shuffle(
      ALL_CITY_TRAITS.filter((t) => t.cityId !== city.id)
    ).slice(0, 2);
    distTraits.push(...fallback);
  }

  const options: QuizOption[] = shuffle([
    {
      label: `${trait.emoji} ${trait.nickname}`,
      sublabel: trait.specialty,
      isCorrect: true,
    },
    {
      label: `${distTraits[0].emoji} ${distTraits[0].nickname}`,
      sublabel: distTraits[0].specialty,
      isCorrect: false,
    },
    {
      label: `${distTraits[1].emoji} ${distTraits[1].nickname}`,
      sublabel: distTraits[1].specialty,
      isCorrect: false,
    },
  ]);

  return {
    cityId: city.id,
    prompt: `【${cityTitle}】을(를) 대표하는 특징과 명소로 알맞은 것은 무엇일까요?`,
    options,
    explanation: `정답은 "${trait.nickname}"이에요! ${trait.story}`,
  };
}
