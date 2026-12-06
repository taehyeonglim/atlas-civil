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

function maskCityName(text: string, city: CityMeta): string {
  const stems = new Set<string>([city.shortName, city.name]);
  const stripped = city.name.replace(/(특별자치도|특별자치시|특별시|광역시|시|군)$/, '');
  if (stripped.length >= 2) stems.add(stripped);
  let out = text;
  for (const s of stems) {
    if (s.length >= 2) {
      out = out.split(s).join('〇〇');
    }
  }
  return out;
}

/**
 * Generates a geography quiz for the target city.
 * - Default (Solo / Easy): 3 choices from different provinces.
 * - hardMode (VS Normal/Hard/Legend): 4 choices, includes a same-province distractor,
 *   and masks the city's own name inside option labels/sublabels so players must truly know the geography!
 */
export function generateCityQuiz(
  city: CityMeta,
  allCities: CityMeta[],
  opts?: { hardMode?: boolean }
): CityQuiz {
  const hardMode = Boolean(opts?.hardMode);
  const choiceCount = hardMode ? 4 : 3;
  const distractorCount = choiceCount - 1;
  const trait = getCityTrait(city.id);

  // In hard mode, include 1 distractor from the SAME province (if available) to raise challenge!
  const sameProvCities = allCities.filter(
    (c) => c.id !== city.id && c.province === city.province
  );
  const otherProvCities = allCities.filter(
    (c) => c.id !== city.id && c.province !== city.province
  );
  const distractors: CityMeta[] = [];
  if (hardMode && sameProvCities.length > 0) {
    distractors.push(shuffle(sameProvCities)[0]);
  }
  const restNeeded = distractorCount - distractors.length;
  distractors.push(...shuffle(otherProvCities).slice(0, restNeeded));

  const cityTitle =
    city.province === city.name ? city.name : `${city.province} ${city.name}`;

  const askProvince = Math.random() < (hardMode ? 0.3 : 0.25) && city.province !== city.name;

  if (askProvince) {
    const allProvinces = Array.from(
      new Set(allCities.map((c) => c.province))
    ).filter((p) => p !== city.province);
    const wrongProvs = shuffle(allProvinces).slice(0, distractorCount);

    const options: QuizOption[] = shuffle([
      {
        label: city.province,
        sublabel: hardMode ? '대한민국 광역 행정구역' : `${trait.emoji} ${city.name}이(가) 속한 지역`,
        isCorrect: true,
      },
      ...wrongProvs.map((p) => ({
        label: p,
        sublabel: hardMode ? '대한민국 광역 행정구역' : '다른 지방 행정구역',
        isCorrect: false,
      })),
    ]);

    return {
      cityId: city.id,
      prompt: hardMode
        ? `【${city.name}】은(는) 우리나라 어느 시·도에 속해 있을까요?`
        : `【${trait.emoji} ${city.name}】(${trait.nickname})은(는) 우리나라 어느 시·도에 속해 있을까요?`,
      options,
      explanation: `${city.name}은(는) ${city.province}에 있어요! ${trait.story}`,
    };
  }

  // Default & core mode: match the city's specialty/nickname
  const distTraits = distractors.map((d) => ({ city: d, trait: getCityTrait(d.id) }));
  if (distTraits.length < distractorCount) {
    const fallback = shuffle(
      ALL_CITY_TRAITS.filter((t) => t.cityId !== city.id)
    ).slice(0, distractorCount - distTraits.length);
    for (const fb of fallback) {
      distTraits.push({ city, trait: fb });
    }
  }

  const fmtLabel = (t: typeof trait, c: CityMeta) =>
    hardMode ? `${t.emoji} ${maskCityName(t.nickname, c)}` : `${t.emoji} ${t.nickname}`;
  const fmtSub = (t: typeof trait, c: CityMeta) =>
    hardMode ? maskCityName(t.specialty, c) : t.specialty;

  const options: QuizOption[] = shuffle([
    {
      label: fmtLabel(trait, city),
      sublabel: fmtSub(trait, city),
      isCorrect: true,
    },
    ...distTraits.slice(0, distractorCount).map((d) => ({
      label: fmtLabel(d.trait, d.city),
      sublabel: fmtSub(d.trait, d.city),
      isCorrect: false,
    })),
  ]);

  return {
    cityId: city.id,
    prompt: `【${cityTitle}】을(를) 대표하는 특징과 명소로 알맞은 것은 무엇일까요?`,
    options,
    explanation: `정답은 "${trait.nickname}"이에요! ${trait.story}`,
  };
}
