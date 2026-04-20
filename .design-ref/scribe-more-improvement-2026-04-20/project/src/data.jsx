// Mock data for Scribe redesign

const MODELS = [
  {
    id: "parakeet-multi",
    label: "Parakeet Multilingual",
    short: "Parakeet",
    tagline: "Fast • 25 languages",
    description: "NVIDIA's speedy multilingual model. Best balance of speed & accuracy.",
    speed: 5,
    quality: 4,
    supportsTranslate: false,
    supportsDiarize: true,
    badge: "Recommended",
  },
  {
    id: "whisper-large-v3",
    label: "Whisper Large v3",
    short: "Whisper",
    tagline: "Accurate • 99 languages",
    description: "OpenAI's flagship. Best accuracy, native translation to English.",
    speed: 3,
    quality: 5,
    supportsTranslate: true,
    supportsDiarize: true,
    badge: null,
  },
  {
    id: "scribe-turbo",
    label: "Scribe Turbo",
    short: "Turbo",
    tagline: "Ultra-fast • English",
    description: "English-only, fastest option for meetings and notes.",
    speed: 5,
    quality: 3,
    supportsTranslate: false,
    supportsDiarize: false,
    badge: "New",
  },
];

const LANGUAGES = [
  { code: "auto", label: "Auto-detect" },
  { code: "en-US", label: "English (US)" },
  { code: "ru-RU", label: "Russian" },
  { code: "es-ES", label: "Spanish" },
  { code: "de-DE", label: "German" },
  { code: "fr-FR", label: "French" },
  { code: "ja-JP", label: "Japanese" },
  { code: "zh-CN", label: "Chinese" },
];

const TRANSCRIPTS = [
  {
    id: "t1",
    title: "seg_00005",
    lang: "RU-RU",
    duration: "0:07",
    durationSec: 7,
    folder: null,
    created: "17h ago",
    status: "done",
    speakers: 0,
    words: 26,
    chapters: 0,
  },
  {
    id: "t2",
    title: "YouTube transcript",
    lang: "RU-RU",
    duration: "23:23",
    durationSec: 1403,
    folder: "youtube",
    created: "1d ago",
    status: "done",
    speakers: 0,
    words: 4559,
    chapters: 6,
  },
  {
    id: "t3",
    title: "Founders Q3 sync",
    lang: "EN-US",
    duration: "47:12",
    durationSec: 2832,
    folder: null,
    created: "1d ago",
    status: "done",
    speakers: 3,
    words: 8210,
    chapters: 5,
  },
  {
    id: "t4",
    title: "Design review – onboarding",
    lang: "EN-US",
    duration: "21:37",
    durationSec: 1297,
    folder: "youtube",
    created: "2d ago",
    status: "done",
    speakers: 2,
    words: 3840,
    chapters: 4,
  },
  {
    id: "t5",
    title: "Memo to Eng All-Hands",
    lang: "EN-US",
    duration: "8:07",
    durationSec: 487,
    folder: null,
    created: "3d ago",
    status: "done",
    speakers: 1,
    words: 1422,
    chapters: 2,
  },
];

// Detailed transcript (for t2 — YouTube, Russian, 23:23)
const DETAIL_T2 = {
  id: "t2",
  title: "YouTube transcript",
  lang: "RU-RU",
  duration: "23:23",
  durationSec: 1403,
  model: "parakeet-1.1b-rnnt-multilingual",
  words: 4559,
  speakers: 0,
  chapters: 6,
  readingMin: 21,
  summary: {
    tldr:
      "В этом видеоролике разбираются эмсиэй и скиллы для каждого этапа создания проекта. Обсуждаются фронтенд, бэкенд, админ-панели, SEO и безопасность. Представлены различные скиллы и эмсиэй для улучшения создания фронтенда, работы с базами данных и админ-панелями.",
    tldrLong:
      "В этом видеоролике разбираются эмсиэй и скиллы для каждого этапа создания проекта. Обсуждаются фронтенд, бэкенд, админ-панели, SEO и безопасность. Представлены различные скиллы и эмсиэй для улучшения создания фронтенда, работы с базами данных и админ-панелями.\n\nАвтор начинает с фронтенда, где выделяет два основных инструмента: Frontend Design skill для ускорения прототипирования и UI-UX Pro Max для продакшн-компонентов. По его опыту, связка этих двух скиллов сокращает время на первую итерацию интерфейса примерно в три раза — особенно если проект использует Tailwind и shadcn/ui в качестве базы.\n\nДалее идёт блок про бэкенд. Supabase MCP рекомендуется как дефолтный выбор для всего, что связано с Postgres — от миграций до RLS-политик. Упоминаются альтернативы: Drizzle MCP для ORM-тяжёлых проектов и Neon MCP для serverless-сценариев. Автор даёт конкретные критерии: если команда меньше пяти человек — Supabase; если нужна fine-grained миграционная история — Drizzle.\n\nТретий блок — админ-панели. Directus выбирается, когда нужно поднять CMS за час; Payload — когда нужен тонкий контроль над TypeScript-типами контента. Приведены два кейс-стади: e-commerce на Directus и media-платформа на Payload.\n\nSEO-блок короче: Surfer-подобные MCP для on-page анализа, Schema.org генератор и автоматические sitemap-агенты. Автор подчёркивает, что 80% SEO-выигрыша даёт базовая техническая гигиена, а не продвинутые инструменты.\n\nФинальный раздел — безопасность. Sentry разворачивается за пять минут и ловит большинство production-ошибок. Дополнительно рекомендуются Snyk для dependency-сканов и Checkmarx-подобные статические анализаторы для крупных команд.",
    tldrEn:
      "This video walks through MCPs and skills for each stage of building a project. It covers frontend, backend, admin panels, SEO, and security — with concrete MCP/skill recommendations for each stage, plus notes on practical tradeoffs between shipping speed and quality.",
    keyPoints: [
      { n: "01", title: "Введение", titleEn: "Introduction", summary: "В этом видеоролике разбираются эмсиэй и скиллы для каждого этапа создания проекта.", t: "0:00" },
      { n: "02", title: "Фронтенд", titleEn: "Frontend", summary: "Обсуждаются скиллы для улучшения создания фронтенда, такие как Фрунт Энд, дизайн в Юай-Юикс про Макс.", t: "0:56" },
      { n: "03", title: "Бэкенд", titleEn: "Backend", summary: "Обсуждаются эмсиэй для работы с базами данных, такие как Супа Бейс Эмсиэй.", t: "6:10" },
      { n: "04", title: "Админ-панель", titleEn: "Admin panel", summary: "Обсуждаются эмсиэй для работы с админ-панелями, такие как Директус и Пейлоу.", t: "9:32" },
      { n: "05", title: "SEO", titleEn: "SEO", summary: "Обсуждаются скиллы для SEO, такие как Сёрпис Дженел.", t: "14:05" },
      { n: "06", title: "Безопасность", titleEn: "Security", summary: "Обсуждаются скиллы для безопасности, такие как Сентри.", t: "20:10" },
    ],
    actions: [
      "Попробовать MCP Supabase в следующем backend-проекте",
      "Настроить Sentry для мониторинга ошибок production",
      "Оценить Directus vs Payload для следующей админки",
      "Добавить в личный стек: Frontend Design skill",
    ],
    questions: [
      { q: "Какой MCP лучше всего подходит для работы с базами данных?", a: "Supabase MCP — лидер по простоте и покрытию SQL-операций." },
      { q: "Что выбрать для админ-панели: Directus или Payload?", a: "Directus — если нужно быстро поднять no-code интерфейс; Payload — для тонкой кастомизации на TypeScript." },
      { q: "Какие скиллы помогают с SEO?", a: "Surfer-подобные MCP для on-page анализа + Schema.org генератор." },
    ],
    quotes: [
      { text: "В этом видеоролике разбираем эмсиэй и скиллы", t: "0:40" },
      { text: "Супа Бейс — для комплексного эс-кью-эль писькиса", t: "7:20" },
      { text: "Проверка пополам сокращает время отладки", t: "15:25" },
    ],
  },
  transcript: [
    { id: 1, speaker: "S1", t: 0, text: "Привет! В этом видеоролике разбираемся эмсиэй и скиллы для каждого этапа создания проекта." },
    { id: 2, speaker: "S1", t: 12, text: "Начнём с фронтенда — здесь есть несколько интересных инструментов." },
    { id: 3, speaker: "S1", t: 56, text: "Первый, на который стоит обратить внимание — Фрунт Энд, он реально ускоряет прототипирование." },
    { id: 4, speaker: "S1", t: 120, text: "Дальше — дизайн-скилл для Юай-Юикс про Макс. Хорошо работает с Тейлвиндом." },
    { id: 5, speaker: "S1", t: 180, text: "Переходим к бэкенду. Здесь всё сильно изменилось за последние полгода." },
    { id: 6, speaker: "S1", t: 370, text: "Супа Бейс Эмсиэй — мой выбор для большинства задач с базой данных." },
    { id: 7, speaker: "S1", t: 570, text: "Теперь про админ-панели. Директус — когда нужно быстро, Пейлоу — когда нужно гибко." },
    { id: 8, speaker: "S1", t: 845, text: "Про SEO — много инструментов, но Сёрпис Дженел — базовый набор." },
    { id: 9, speaker: "S1", t: 1210, text: "Ну и безопасность. Сентри подключается за пять минут и ловит большинство проблем." },
    { id: 10, speaker: "S1", t: 1380, text: "Вот и всё! Пишите в комментариях, что из этого используете вы." },
  ],
  transcriptEn: [
    { id: 1, t: 0, text: "Hey! In this video we break down MCPs and skills for each stage of building a project." },
    { id: 2, t: 12, text: "Let's start with the frontend — there are several interesting tools here." },
    { id: 3, t: 56, text: "The first one worth looking at is Front End — it genuinely speeds up prototyping." },
    { id: 4, t: 120, text: "Next — a design skill for UI-UX Pro Max. Works well with Tailwind." },
    { id: 5, t: 180, text: "Moving on to the backend. A lot has changed in the last six months." },
    { id: 6, t: 370, text: "Supabase MCP is my pick for most database-related tasks." },
    { id: 7, t: 570, text: "Now about admin panels. Directus — when you need it fast; Payload — when you need flexibility." },
    { id: 8, t: 845, text: "For SEO — many tools, but Surfer/Jenel is the baseline kit." },
    { id: 9, t: 1210, text: "And security. Sentry connects in five minutes and catches most issues." },
    { id: 10, t: 1380, text: "That's it! Write in the comments which of these you actually use." },
  ],
};

// Synthetic waveform peaks (200 bars, 0-1)
const WAVEFORM = Array.from({ length: 200 }, (_, i) => {
  const a = Math.sin(i * 0.12) * 0.4;
  const b = Math.sin(i * 0.33 + 1) * 0.25;
  const c = Math.sin(i * 0.7 + 2) * 0.2;
  const base = 0.5 + a + b + c;
  const noise = (Math.sin(i * 1.7) + 1) * 0.12;
  return Math.max(0.08, Math.min(1, Math.abs(base) + noise));
});

Object.assign(window, {
  MODELS, LANGUAGES, TRANSCRIPTS, DETAIL_T2, WAVEFORM,
});
