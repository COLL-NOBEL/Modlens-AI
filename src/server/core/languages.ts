type LanguageConfig = {
  code: string;
  name: string;
  nativeName: string;
  flag: string;
  enabled: boolean;
};

export const SUPPORTED_LANGUAGES: LanguageConfig[] = [
  {
    code: 'en',
    name: 'English',
    nativeName: 'English',
    flag: '🇬🇧',
    enabled: true,
  },
  {
    code: 'es',
    name: 'Spanish',
    nativeName: 'Español',
    flag: '🇪🇸',
    enabled: true,
  },
  {
    code: 'fr',
    name: 'French',
    nativeName: 'Français',
    flag: '🇫🇷',
    enabled: true,
  },
  {
    code: 'pt',
    name: 'Portuguese',
    nativeName: 'Português',
    flag: '🇧🇷',
    enabled: true,
  },
  {
    code: 'de',
    name: 'German',
    nativeName: 'Deutsch',
    flag: '🇩🇪',
    enabled: false,
  },
  {
    code: 'it',
    name: 'Italian',
    nativeName: 'Italiano',
    flag: '🇮🇹',
    enabled: false,
  },
  {
    code: 'ja',
    name: 'Japanese',
    nativeName: '日本語',
    flag: '🇯🇵',
    enabled: false,
  },
  {
    code: 'ko',
    name: 'Korean',
    nativeName: '한국어',
    flag: '🇰🇷',
    enabled: false,
  },
  {
    code: 'zh',
    name: 'Chinese',
    nativeName: '中文',
    flag: '🇨🇳',
    enabled: false,
  },
  {
    code: 'ar',
    name: 'Arabic',
    nativeName: 'العربية',
    flag: '🇸🇦',
    enabled: false,
  },
  {
    code: 'ru',
    name: 'Russian',
    nativeName: 'Русский',
    flag: '🇷🇺',
    enabled: false,
  },
  {
    code: 'hi',
    name: 'Hindi',
    nativeName: 'हिन्दी',
    flag: '🇮🇳',
    enabled: false,
  },
];

export function getEnabledLanguages() {
  return SUPPORTED_LANGUAGES.filter((lang) => lang.enabled);
}

export function getLanguageByName(name: string): LanguageConfig | undefined {
  return SUPPORTED_LANGUAGES.find(
    (lang) => lang.name.toLowerCase() === name.toLowerCase()
  );
}

export function getLanguageByCode(code: string): LanguageConfig | undefined {
  return SUPPORTED_LANGUAGES.find(
    (lang) => lang.code.toLowerCase() === code.toLowerCase()
  );
}

// Language-specific slang dictionaries
const SLANG_DICTIONARIES: Record<string, Record<string, string>> = {
  en: {
    OP: 'Original Poster',
    troll:
      'A user who posts inflammatory or off-topic messages to provoke others',
    IMO: 'In my opinion',
    FWIW: "For what it's worth",
    AMA: 'Ask me anything',
    TLDR: "Too Long, Didn't Read - A summary of long content",
    NSFW: 'Not Safe For Work - Content inappropriate for professional settings',
    ELI5: "Explain Like I'm 5 - Simple explanation request",
    TIL: 'Today I Learned',
    AITA: 'Am I The Asshole - A judgment subreddit acronym',
    YTA: "You're The Asshole",
    NTA: 'Not The Asshole',
  },
  es: {
    OP: 'Publicador Original (Original Poster)',
    troll: 'Usuario que publica mensajes inflamatorios para provocar',
    NSFW: 'No Apropiado Para El Trabajo (Not Safe For Work)',
    AMA: 'Pregúntame Lo Que Sea (Ask Me Anything)',
  },
  fr: {
    OP: 'Auteur Original (Original Poster)',
    troll: 'Utilisateur qui publie des messages provocateurs',
    NSFW: 'Non Approprié Pour Le Travail (Not Safe For Work)',
    AMA: "Demandez-Moi N'importe Quoi (Ask Me Anything)",
  },
  pt: {
    OP: 'Autor Original (Original Poster)',
    troll: 'Usuário que publica mensagens inflamatórias para provocar',
    NSFW: 'Não Apropriado Para O Trabalho (Not Safe For Work)',
    AMA: 'Pergunte-Me Qualquer Coisa (Ask Me Anything)',
  },
};

export function getSlangDictionary(language: string): Record<string, string> {
  const langCode = getLanguageByName(language)?.code || 'en';
  return SLANG_DICTIONARIES[langCode] ?? SLANG_DICTIONARIES['en'] ?? {};
}
