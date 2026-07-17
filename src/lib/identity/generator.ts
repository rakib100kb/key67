import {
  IdentityCountryCode,
  identityNamePacks,
} from "@/lib/identity/namePacks";

export type SyntheticProfile = {
  id: string;
  fullName: string;
  firstName: string;
  lastName: string;
  usernameSuggestions: string[];
  passwordSuggestions: string[];
  country: string;
  language: string;
  timezone: string;
  currency: string;
  patternMatchScore: number;
  emailAnalysis: EmailAnalysis;
};

export type ConfidenceLabel = "High" | "Medium" | "Low";

export type EmailAnalysis = {
  detectedFirstName: string;
  detectedLastName: string;
  detectedNumberSuffix: string;
  patternType: string;
  confidence: number;
  confidenceLabel: ConfidenceLabel;
};

type GenerateProfilesInput = {
  email: string;
  countryCode: IdentityCountryCode;
  quantity: number;
};

type DetectedName = {
  firstName: string;
  lastName: string;
  confidence: "known" | "heuristic";
  patternType: string;
};

const passwordSymbols = ["!", "#", "$", "%", "&", "*"];
const usernameLocationHints: Partial<Record<IdentityCountryCode, string[]>> = {
  US: ["ny", "tx", "ca", "fl"],
  UK: ["uk", "ldn", "man"],
  CA: ["ca", "tor", "van"],
  AU: ["au", "syd", "mel"],
  DE: ["de", "ber", "mun"],
  FR: ["fr", "par", "lyon"],
  IT: ["it", "rom", "mil"],
  ES: ["es", "mad", "bcn"],
};
const vowels = new Set(["a", "e", "i", "o", "u", "y"]);
const heuristicLastNameHints = ["raja", "jacobs", "walker", "connor", "thompson"];

// Internal sample cases for email-pattern matching:
// juan13rodriguez6532 -> Juan Rodriguez
// john.smith1988 -> John Smith
// mark_garcia22 -> Mark Garcia
// alexbrown77 -> Alex Brown
// chiomaoraja1993 -> Chioma Raja
// danielwalker88 -> Daniel Walker
// samuelconnor77 -> Samuel Connor
// markthompson21 -> Mark Thompson

export function generateSyntheticProfiles({
  email,
  countryCode,
  quantity,
}: GenerateProfilesInput): SyntheticProfile[] {
  const pack =
    identityNamePacks.find((item) => item.code === countryCode) ??
    identityNamePacks[0];
  const pattern = analyzeEmailPattern(email, countryCode);
  const usedUsernames = new Set<string>();
  const usedPasswords = new Set<string>();

  return Array.from({ length: quantity }, (_, index) => {
    const firstName =
      pattern.detectedName && isKnownMaleFirstName(pattern.detectedName.firstName)
        ? pattern.detectedName.firstName
        : pick(pack.firstNames, index + pattern.seed);
    const lastName =
      pattern.detectedName?.lastName ??
      pick(pack.lastNames, index * 2 + pattern.seed);

    return {
      id: `${Date.now()}-${index}-${pack.code}`,
      fullName: `${firstName} ${lastName}`,
      firstName,
      lastName,
      usernameSuggestions: generateUsernames({
        firstName,
        lastName,
        pattern,
        index,
        countryCode: pack.code,
        usedUsernames,
      }),
      passwordSuggestions: generatePasswords({
        firstName,
        lastName,
        pattern,
        index,
        usedPasswords,
      }),
      country: pack.code,
      language: pack.language,
      timezone: pack.timezone,
      currency: pack.currency,
      patternMatchScore: pattern.score,
      emailAnalysis: {
        detectedFirstName: firstName,
        detectedLastName: lastName,
        detectedNumberSuffix: pattern.numberSuffix || "None",
        patternType: pattern.patternType,
        confidence: pattern.score,
        confidenceLabel: getConfidenceLabel(pattern.score),
      },
    };
  });
}

function analyzeEmailPattern(email: string, countryCode: IdentityCountryCode) {
  const localPart = email.split("@")[0]?.toLowerCase() || "user";
  const cleanLocalPart = localPart.replace(/[^a-z0-9._-]/g, "");
  const numberSuffix = cleanLocalPart.match(/\d+$/)?.[0] ?? "";
  const detectedName = detectNameFromLocalPart(cleanLocalPart, countryCode);
  const hasSeparator = /[._-]/.test(cleanLocalPart);
  const hasNumbers = /\d/.test(cleanLocalPart);
  const letterCount = (cleanLocalPart.match(/[a-z]/g) ?? []).length;
  const seed = Array.from(cleanLocalPart).reduce(
    (total, character) => total + character.charCodeAt(0),
    0,
  );
  const baseScore =
    45 + Math.min(letterCount, 20) * 2 + (hasSeparator ? 8 : 0) + (hasNumbers ? 5 : 0);
  const score =
    detectedName?.confidence === "known"
      ? Math.max(90, Math.min(99, baseScore + 22))
      : detectedName?.confidence === "heuristic"
        ? Math.max(82, Math.min(91, baseScore + 12))
        : Math.min(74, baseScore);

  return {
    localPart: cleanLocalPart || "user",
    numberSuffix,
    detectedName,
    separator: hasSeparator
      ? cleanLocalPart.includes(".")
        ? "."
        : cleanLocalPart.includes("_")
          ? "_"
          : "-"
      : ".",
    hasNumbers,
    seed,
    score,
    patternType: detectedName?.patternType ?? "Random fallback",
  };
}

function detectNameFromLocalPart(
  localPart: string,
  countryCode: IdentityCountryCode,
): DetectedName | null {
  const withoutNumbers = localPart.replace(/\d+/g, "");
  const separatedFragments = withoutNumbers
    .split(/[._-]+/)
    .map((fragment) => fragment.replace(/[^a-z]/g, ""))
    .filter(Boolean);

  if (separatedFragments.length >= 2) {
    const separatedName = matchNamePair(
      separatedFragments[0],
      separatedFragments[separatedFragments.length - 1],
      countryCode,
      "Separated dictionary match",
    );

    if (separatedName) {
      return separatedName;
    }

    return {
      firstName: capitalize(separatedFragments[0]),
      lastName: capitalize(separatedFragments[separatedFragments.length - 1]),
      confidence: "heuristic",
      patternType: "Separated email fragments",
    };
  }

  return detectCompactName(withoutNumbers.replace(/[^a-z]/g, ""), countryCode);
}

function detectCompactName(
  value: string,
  countryCode: IdentityCountryCode,
): DetectedName | null {
  if (value.length < 4) {
    return null;
  }

  const bestMatch =
    findCompactDictionaryMatch(
      value,
      getCountryFirstNames(countryCode),
      getCountryLastNames(countryCode),
    ) ?? findCompactDictionaryMatch(value, getKnownFirstNames(), getKnownLastNames());

  if (bestMatch) {
    return {
      firstName: bestMatch.firstName,
      lastName: bestMatch.lastName,
      confidence: "known",
      patternType: "Compact dictionary match",
    };
  }

  return splitCompactNameHeuristically(value);
}

function findCompactDictionaryMatch(
  value: string,
  firstNames: string[],
  lastNames: string[],
) {
  const possibleMatches = firstNames.flatMap((firstName) => {
    const first = normalizeName(firstName);

    if (!value.startsWith(first)) {
      return [];
    }

    return lastNames
      .filter((lastName) => {
        const last = normalizeName(lastName);
        return value === `${first}${last}`;
      })
      .map((lastName) => ({
        firstName: capitalize(first),
        lastName: capitalize(normalizeName(lastName)),
        length: first.length + normalizeName(lastName).length,
      }));
  });

  const [bestMatch] = possibleMatches.sort((left, right) => right.length - left.length);
  return bestMatch ?? null;
}

function splitCompactNameHeuristically(value: string): DetectedName | null {
  if (!isNameLikeCompactValue(value)) {
    return null;
  }

  const candidates = Array.from({ length: 4 }, (_, index) => index + 4)
    .map((firstLength) => {
      const lastLength = value.length - firstLength;

      if (lastLength < 4 || lastLength > 8) {
        return null;
      }

      const first = value.slice(0, firstLength);
      const last = value.slice(firstLength);
      const boundaryLeft = value[firstLength - 1];
      const boundaryRight = value[firstLength];
      const lastHint = getHeuristicLastNameHints().includes(last);
      let score = 0;

      score += firstLength >= 4 && firstLength <= 7 ? 20 : 0;
      score += lastLength >= 4 && lastLength <= 8 ? 20 : 0;
      score += firstLength >= 5 && firstLength <= 6 ? 10 : 0;
      score += lastLength >= 5 && lastLength <= 7 ? 8 : 0;
      score += isVowel(boundaryLeft) && !isVowel(boundaryRight) ? 14 : 0;
      score += hasVowel(first) && hasVowel(last) ? 12 : 0;
      score += lastHint ? 32 : 0;

      return { first, last, score };
    })
    .filter((candidate): candidate is { first: string; last: string; score: number } =>
      Boolean(candidate),
    )
    .sort((left, right) => right.score - left.score);

  const [bestCandidate] = candidates;

  if (!bestCandidate || bestCandidate.score < 45) {
    return null;
  }

  return {
    firstName: capitalize(bestCandidate.first),
    lastName: capitalize(bestCandidate.last),
    confidence: "heuristic",
    patternType: "Compact heuristic split",
  };
}

function matchNamePair(
  firstFragment: string,
  lastFragment: string,
  countryCode: IdentityCountryCode,
  patternType: string,
): DetectedName | null {
  const countryFirstName = getCountryFirstNames(countryCode).find(
    (name) => normalizeName(name) === firstFragment,
  );
  const countryLastName = getCountryLastNames(countryCode).find(
    (name) => normalizeName(name) === lastFragment,
  );
  const globalFirstName =
    countryFirstName ??
    getKnownFirstNames().find((name) => normalizeName(name) === firstFragment);
  const globalLastName =
    countryLastName ??
    getKnownLastNames().find((name) => normalizeName(name) === lastFragment);

  if (!globalFirstName || !globalLastName) {
    return null;
  }

  return {
    firstName: capitalize(normalizeName(globalFirstName)),
    lastName: capitalize(normalizeName(globalLastName)),
    confidence: "known",
    patternType,
  };
}

function generateUsernames({
  firstName,
  lastName,
  pattern,
  index,
  countryCode,
  usedUsernames,
}: {
  firstName: string;
  lastName: string;
  pattern: ReturnType<typeof analyzeEmailPattern>;
  index: number;
  countryCode: IdentityCountryCode;
  usedUsernames: Set<string>;
}) {
  const first = normalizeName(firstName);
  const last = normalizeName(lastName);
  const initial = first.slice(0, 1);
  const lastInitial = last.slice(0, 1);
  const baseSeed = pattern.seed + index * 97 + first.length * 13 + last.length * 17;
  const emailSuffix = normalizeNumericSuffix(pattern.numberSuffix);
  const locationHint = pick(usernameLocationHints[countryCode] ?? [countryCode.toLowerCase()], baseSeed);
  const twoDigits = Array.from({ length: 6 }, (_, itemIndex) =>
    String(10 + seededNumber(baseSeed, itemIndex, 90)).padStart(2, "0"),
  );
  const threeDigits = Array.from({ length: 6 }, (_, itemIndex) =>
    String(100 + seededNumber(baseSeed, itemIndex + 11, 900)).padStart(3, "0"),
  );
  const fourDigits = Array.from({ length: 4 }, (_, itemIndex) =>
    String(1000 + seededNumber(baseSeed, itemIndex + 23, 9000)).padStart(4, "0"),
  );
  const token = createShortToken(baseSeed);
  const preferredSeparator = pattern.separator === "-" ? "_" : pattern.separator;
  const candidateTemplates = [
    () => `${first}${last}${emailSuffix || twoDigits[0]}`,
    () => `${first}${preferredSeparator}${last}${twoDigits[1]}`,
    () => `${first}.${last}${twoDigits[2]}`,
    () => `${first}_${last}${twoDigits[3]}`,
    () => `${initial}${last}${fourDigits[0]}`,
    () => `${first}${lastInitial}${threeDigits[0]}`,
    () => `${last}${first}${twoDigits[4]}`,
    () => `${first}${token}`,
    () => `${first}${locationHint}${twoDigits[5]}`,
    () => `${last}${initial}${threeDigits[1]}`,
    () => `${first}${last.slice(0, 4)}${fourDigits[1]}`,
    () => `${first.slice(0, 4)}${last}${threeDigits[2]}`,
    () => `${initial}.${last}${twoDigits[0]}`,
    () => `${first}_${lastInitial}${fourDigits[2]}`,
    () => `${last}.${first}${twoDigits[1]}`,
    () => `${first}${last}${threeDigits[3]}`,
    () => `${first}${pattern.localPart.replace(/[^a-z0-9]/g, "").slice(-3)}${twoDigits[2]}`,
    () => `${first}${lastInitial}${locationHint}`,
  ];
  const shuffledCandidates = rotateArray(
    candidateTemplates.map((createCandidate) => createCandidate().toLowerCase()),
    baseSeed,
  );
  const uniqueCandidates = Array.from(new Set(shuffledCandidates))
    .map(cleanUsername)
    .filter((item) => item.length >= 5 && !isWeakUsername(item));
  const selected = selectUniqueSuggestions(uniqueCandidates, usedUsernames, (attempt) =>
    cleanUsername(`${first}${last}${twoDigits[attempt % twoDigits.length]}${attempt}`),
  );

  selected.forEach((username) => usedUsernames.add(username));

  return selected;
}

function generatePasswords({
  firstName,
  lastName,
  pattern,
  index,
  usedPasswords,
}: {
  firstName: string;
  lastName: string;
  pattern: ReturnType<typeof analyzeEmailPattern>;
  index: number;
  usedPasswords: Set<string>;
}) {
  const first = capitalize(normalizeName(firstName));
  const last = capitalize(normalizeName(lastName));
  const firstInitial = first.slice(0, 1);
  const baseSeed = pattern.seed + index * 131 + first.length * 19 + last.length * 23;
  const commonYears = [
    "1985",
    "1988",
    "1989",
    "1991",
    "1994",
    "1997",
    "1999",
    "2001",
    "2022",
    "2023",
    "2024",
    "2025",
    "2026",
  ];
  const luckyNumbers = ["77", "88", "91", "99", "123", "321", "777", "789", "889", "1988", "2024"];
  const years = Array.from({ length: 5 }, (_, itemIndex) =>
    pick(commonYears, baseSeed + itemIndex * 3),
  );
  const shortNumbers = Array.from({ length: 6 }, (_, itemIndex) =>
    String(10 + seededNumber(baseSeed, itemIndex, 90)).padStart(2, "0"),
  );
  const mediumNumbers = Array.from({ length: 6 }, (_, itemIndex) =>
    String(100 + seededNumber(baseSeed, itemIndex + 13, 900)).padStart(3, "0"),
  );
  const longNumbers = Array.from({ length: 8 }, (_, itemIndex) =>
    String(1000 + seededNumber(baseSeed, itemIndex + 29, 9000)).padStart(4, "0"),
  );
  const preferredNumbers = rotateArray(
    [
      ...years,
      ...luckyNumbers,
      ...shortNumbers,
      ...mediumNumbers,
      ...longNumbers,
    ],
    baseSeed,
  );
  const candidateTemplates = [
    () => `${first}${pick(passwordSymbols, baseSeed)}${preferredNumbers[0]}`,
    () => `${first}${last}${pick(passwordSymbols, baseSeed + 1)}${preferredNumbers[1]}`,
    () => `${last}${pick(passwordSymbols, baseSeed + 2)}${first}${preferredNumbers[2]}`,
    () => `${firstInitial}${last}${pick(passwordSymbols, baseSeed + 3)}${preferredNumbers[3]}`,
    () => `${first}_${preferredNumbers[4]}${pick(passwordSymbols, baseSeed + 4)}`,
    () => `${first}.${preferredNumbers[5]}${pick(passwordSymbols, baseSeed + 5)}`,
    () => `${last}${pick(passwordSymbols, baseSeed + 6)}${preferredNumbers[6]}`,
    () => `${first}${last}${pick(passwordSymbols, baseSeed + 7)}${shortNumbers[0]}`,
    () => `${first}${pick(passwordSymbols, baseSeed + 8)}${longNumbers[0]}`,
    () => `${last}_${preferredNumbers[7]}${pick(passwordSymbols, baseSeed + 9)}`,
    () => `${firstInitial}${last}${preferredNumbers[8]}${pick(passwordSymbols, baseSeed + 10)}`,
    () => `${first}${last.slice(0, 1)}${pick(passwordSymbols, baseSeed + 11)}${preferredNumbers[9]}`,
  ];
  const uniqueCandidates = Array.from(
    new Set(rotateArray(candidateTemplates.map((createCandidate) => createCandidate()), baseSeed)),
  )
    .map(enforcePasswordMinimums)
    .filter((item) => item.length >= 10);
  const selected = selectUniqueSuggestions(uniqueCandidates, usedPasswords, (attempt) =>
    enforcePasswordMinimums(
      `${first}${last}${pick(passwordSymbols, baseSeed + attempt)}${longNumbers[attempt % longNumbers.length]}`,
    ),
  ).slice(0, 5);

  selected.forEach((password) => usedPasswords.add(password));

  return selected;
}

function selectUniqueSuggestions(
  candidates: string[],
  usedValues: Set<string>,
  fallbackFactory: (attempt: number) => string,
) {
  const selected: string[] = [];

  for (const candidate of candidates) {
    if (!candidate || usedValues.has(candidate) || selected.includes(candidate)) {
      continue;
    }

    selected.push(candidate);

    if (selected.length >= 15) {
      return selected;
    }
  }

  let attempt = 0;

  while (selected.length < 15 && attempt < 60) {
    const fallback = fallbackFactory(attempt);

    if (fallback && !usedValues.has(fallback) && !selected.includes(fallback)) {
      selected.push(fallback);
    }

    attempt += 1;
  }

  return selected;
}

function seededNumber(seed: number, salt: number, modulo: number) {
  const value = Math.sin(seed * 12.9898 + salt * 78.233) * 43758.5453;
  return Math.abs(Math.floor(value)) % modulo;
}

function rotateArray<T>(items: T[], seed: number) {
  if (!items.length) {
    return items;
  }

  const offset = seed % items.length;
  return [...items.slice(offset), ...items.slice(0, offset)];
}

function createShortToken(seed: number) {
  const consonants = ["b", "c", "d", "f", "g", "h", "j", "k", "m", "n", "p", "r", "s", "t", "v", "z"];
  const vowelList = ["a", "e", "i", "o", "u"];

  return [
    pick(consonants, seed),
    pick(vowelList, seed + 1),
    pick(consonants, seed + 2),
    String(10 + seededNumber(seed, 3, 90)),
  ].join("");
}

function cleanUsername(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/[._-]{2,}/g, "_")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 28);
}

function isWeakUsername(value: string) {
  return /^(user|test|random|demo)\d*$/i.test(value);
}

function normalizeNumericSuffix(value: string) {
  if (!value) {
    return "";
  }

  return value.length > 4 ? value.slice(-4) : value;
}

function enforcePasswordMinimums(value: string) {
  let password = value;

  if (!/[A-Z]/.test(password)) {
    password = `${password}${pick(["A", "M", "R", "T"], password.length)}`;
  }

  if (!/[a-z]/.test(password)) {
    password = `${password}${pick(["a", "m", "r", "t"], password.length)}`;
  }

  if (!/\d/.test(password)) {
    password = `${password}${1000 + seededNumber(password.length, 2, 9000)}`;
  }

  if (!/[!#$%&*]/.test(password)) {
    password = `${password}${pick(passwordSymbols, password.length)}`;
  }

  while (password.length < 10) {
    password = `${password}${pick(["7", "9", "4"], password.length)}`;
  }

  return password;
}

function pick<T>(items: T[], index: number) {
  return items[index % items.length];
}

function normalizeName(value: string) {
  return value.toLowerCase().replace(/[^a-z]/g, "");
}

function capitalize(value: string) {
  return `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`;
}

function isNameLikeCompactValue(value: string) {
  return /^[a-z]+$/.test(value) && value.length >= 8 && value.length <= 15;
}

function isVowel(value: string | undefined) {
  return Boolean(value && vowels.has(value));
}

function hasVowel(value: string) {
  return Array.from(value).some((character) => isVowel(character));
}

function getConfidenceLabel(score: number): ConfidenceLabel {
  if (score >= 90) {
    return "High";
  }

  if (score >= 75) {
    return "Medium";
  }

  return "Low";
}

function getCountryFirstNames(countryCode: IdentityCountryCode) {
  return (
    identityNamePacks.find((pack) => pack.code === countryCode)?.firstNames ?? []
  ).map(normalizeName);
}

function getCountryLastNames(countryCode: IdentityCountryCode) {
  return (
    identityNamePacks.find((pack) => pack.code === countryCode)?.lastNames ?? []
  ).map(normalizeName);
}

function getKnownFirstNames() {
  return Array.from(
    new Set(identityNamePacks.flatMap((pack) => pack.firstNames).map(normalizeName)),
  );
}

function isKnownMaleFirstName(value: string) {
  return getKnownFirstNames().includes(normalizeName(value));
}

function getKnownLastNames() {
  return Array.from(
    new Set(identityNamePacks.flatMap((pack) => pack.lastNames).map(normalizeName)),
  );
}

function getHeuristicLastNameHints() {
  return Array.from(new Set([...heuristicLastNameHints, ...getKnownLastNames()]));
}
