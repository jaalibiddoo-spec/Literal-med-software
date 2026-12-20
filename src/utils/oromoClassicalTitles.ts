import type {
  AiGeneratorProvider,
  FictionFormatStyle,
  GeminiQuotaMode,
  GeminiTextModelId,
  LiteraryRegister,
  OromoClassicalTitleRecommendation,
  OromoRecommendFocus,
} from '../types/studio';
import { isLoopbackOllamaUrl } from './bookGenerator';

export const CURATED_OROMO_CLASSICAL_TITLES: OromoClassicalTitleRecommendation[] = [
  {
    id: 'canon-gaaddisa-odaa',
    titleOromo: 'Gaaddisa Odaa Jalatti',
    subtitleEnglish: 'Beneath the Shadow of the Odaa Tree',
    premiseOromo:
      'Seenaa Caaltuu fi Gadaa kan imala Gaara Baalee fi Soof Umar keessatti dhugaa seenaa maatii isaanii, waadaa safuu fi jaalala bara dheeraa qoratan.',
    literaryYieldNote:
      'Dual-timeline inquiry anchored by Odaa assembly symbolism yields layered dialogue, generational secrets, and poetic landscape motifs.',
    proverbAnchor: 'Muka guddaan gaaddisa qaba; gaaddisni isaa garuu hidda gadi fagoo irraa dhufa.',
    themes: 'Safuu fi Gadaa patience, intergenerational memory, Bale highlands renewal',
    charactersOrSetting:
      'Caaltuu (botanist, young female), Gadaa (historian, young male), Abbaa Tolaa (elder guardian), Gaara Baalee & Soof Umar',
    genre: 'Literary Fiction & Novel',
    formatStyle: 'novel-acts',
    literaryRegister: 'classical-literary',
    narrativePov: 'Third Person Limited',
    tone: 'Poetic & Reflective',
    suggestedPages: 24,
    source: 'curated-canon',
  },
  {
    id: 'canon-godaannisa-lafa-dheeraa',
    titleOromo: 'Godaannisa Lafa Dheeraa',
    subtitleEnglish: 'Scars of the Far Horizon',
    premiseOromo:
      'Dargaggoon barataa ta’e Roobaa fi haati isaa Haadha Simee jijjiirama jireenya magaalaa fi kabaja aadaa baadiyyaa gidduutti murtoo jireenyaa cimaa waliin fudhatu.',
    literaryYieldNote:
      'Rooted in the classical Ethiopian realist tradition of social tension between rural duty and urban ambition—ideal for sustained dramatic acts.',
    proverbAnchor: 'Namni mana abbaa isaa hin beekne, gola ormaa keessatti of wallaala.',
    themes: 'Urban-rural displacement, filial loyalty, dignity in hardship, forgiveness',
    charactersOrSetting:
      'Roobaa (university student, young male), Haadha Simee (elder mother), Boontuu (childhood friend, young female), Finfinnee & Horro Guduruu',
    genre: 'Literary Fiction & Novel',
    formatStyle: 'novel-acts',
    literaryRegister: 'classical-literary',
    narrativePov: 'Third Person Limited',
    tone: 'Dramatic & Cinematic',
    suggestedPages: 30,
    source: 'curated-canon',
  },
  {
    id: 'canon-urgaa-bunaa-kafaa',
    titleOromo: 'Urgaa Bunaa fi Waadaa Bosonaa',
    subtitleEnglish: 'Scent of Wild Coffee and the Forest Covenant',
    premiseOromo:
      'Maatiin sanyii bunaa durii Bosona Kafaa keessatti eegan yeroo gogiinsa hamaa fi abjuu haaraa gidduutti tokkummaa ollaa fi ogummaa akaakayyuu ittiin baraaran.',
    literaryYieldNote:
      'Ceremonial buna qalaa and oral-epic proverbs create rich rhythmic pacing and distinct multi-voice roles for elders and youth.',
    proverbAnchor: 'Buna dhugaan hin du’u; waadaa dhugaan hin cabu.',
    themes: 'Ecological stewardship, Kaffa coffee lore, communal covenant, resilience',
    charactersOrSetting:
      'Akaakayyuu Tolaa (elder keeper), Shamarree Leensaa (young artisan), Haadha Caaltuu (elder storyteller), Bosona Kafaa',
    genre: 'Historical & Cultural Epic',
    formatStyle: 'griot-oral-epic',
    literaryRegister: 'folklore-proverbial',
    narrativePov: 'Third Person Omniscient',
    tone: 'Warm Folklore',
    suggestedPages: 25,
    source: 'curated-canon',
  },
  {
    id: 'canon-dhaamsa-manguddoo',
    titleOromo: 'Dhaamsa Manguddoo Bara Dheeraa',
    subtitleEnglish: 'The Elder’s Testament Across Seasons',
    premiseOromo:
      'Xalayootaa fi yaadannoo dhokataa Abbaan Gadaa tokko du’aan dura dhaloota boodaatiif kaa’e keessatti wal-dhabdee gosaa gara araaraa fi nageenyaatti jijjiira.',
    literaryYieldNote:
      'Epistolary framing with inherited letters lets every chapter unfold a moral riddle and vivid historical testimony.',
    proverbAnchor: 'Dubbiin manguddoo akka burqaa lafa keessaa suuta yaa’ee dheebuu baasa.',
    themes: 'Araara (reconciliation), inherited conscience, truth against rumor',
    charactersOrSetting:
      'Abbaa Bultii (elder), Obbo Galataa (mediator, adult male), Aadde Kuulanii (poet, adult female), Odaa Bultum',
    genre: 'Historical & Cultural Epic',
    formatStyle: 'epistolary-chronicle',
    literaryRegister: 'classical-literary',
    narrativePov: 'Third Person Limited',
    tone: 'Poetic & Reflective',
    suggestedPages: 20,
    source: 'curated-canon',
  },
  {
    id: 'canon-imimmaan-hora-finfinnee',
    titleOromo: 'Imimmaan Horaa fi Biiftuu Birraa',
    subtitleEnglish: 'Tears of the Crater Lake and Autumn Dawn',
    premiseOromo:
      'Yeroo Ayyaana Irreechaatti shamarreen weellistuu Meettaan fi barreessaan Boonaan waraqaa faaruu bade tokko barbaaduuf seenaa waloo isaanii deebisanii ijaaru.',
    literaryYieldNote:
      'Contrasts rainy ganna melancholy with birraa dawn clarity—highly fertile for lyrical imagery and audiobook voice cadence.',
    proverbAnchor: 'Dukkana gannaa booda ifni birraa hin oolu.',
    themes: 'Birraa renewal, forgiveness, sacred waters, memory in song',
    charactersOrSetting:
      'Meettaa (singer, young female), Boonaa (playwright, young male), Aadde Aster (chorus elder), Hora Arsadii',
    genre: 'Literary Fiction & Novel',
    formatStyle: 'novel-acts',
    literaryRegister: 'poetic-symbolic',
    narrativePov: 'Third Person Limited',
    tone: 'Poetic & Reflective',
    suggestedPages: 18,
    source: 'curated-canon',
  },
  {
    id: 'canon-oduu-durii-leencaa',
    titleOromo: 'Oduu Durii: Qeerransa Qalbii Qabu',
    subtitleEnglish: 'Ancient Tale of the Wise Leopard',
    premiseOromo:
      'Walitti qabama seenaa gabaabaa kan bineensota bosonaa fi ijoollee ganda tokkoo ogummaa obsa, dhugaa dubbachuu fi wal-kabajaa barsiisu.',
    literaryYieldNote:
      'Classic Oduu Durii fable architecture gives self-contained chapter morals, lively animal-character voices, and timeless family appeal.',
    proverbAnchor: 'Obsi bu’aa qaba; ariifannaan gufuu dhala.',
    themes: 'Patience over haste, communal wisdom, speaking truth gently',
    charactersOrSetting:
      'Gammachuu (curious boy, child), Akkoon Daraartuu (elder grandmother), Qeerransa (wise leopard), Jaldeessa (trickster), Sulula Gibee',
    genre: 'Folktale & Moral Story',
    formatStyle: 'griot-oral-epic',
    literaryRegister: 'folklore-proverbial',
    narrativePov: 'Third Person Omniscient',
    tone: 'Warm Folklore',
    suggestedPages: 12,
    source: 'curated-canon',
  },
  {
    id: 'canon-kuusaa-seenaa-wallaggaa',
    titleOromo: 'Kuusaa Gadoo fi Qilleensa Laga Didheessaa',
    subtitleEnglish: 'The Vault of Grievances and the Didheessa River Wind',
    premiseOromo:
      'Obbolaan lama kanneen siyaasaa fi haala yeroo irraa kan ka’e gargar bahan erga waggaa kudhanii booda riqicha Laga Didheessaa irratti wal-arganii dhugaa haala isaanii qooddatu.',
    literaryYieldNote:
      'Two estranged perspectives colliding over a single river crossing delivers taut dramatic dialogue ideal for screenplay and multi-voice casts.',
    proverbAnchor: 'Lagi lama walitti yaa’ullee, bishaan dhugaa gara galanaatti qajeela.',
    themes: 'Brotherhood tested, unspoken grief, courage to listen',
    charactersOrSetting:
      'Tulluu (returning brother, adult male), Lammii (village teacher, adult male), Sifan (journalist, young female), Laga Didheessaa',
    genre: 'Short Story Collection',
    formatStyle: 'audio-drama-screenplay',
    literaryRegister: 'modern-contemporary',
    narrativePov: 'Third Person Limited',
    tone: 'Suspenseful & Atmospheric',
    suggestedPages: 16,
    source: 'curated-canon',
  },
  {
    id: 'canon-urjii-barii-barsiisaa',
    titleOromo: 'Urjii Barii: Seenaa Mana Barnootaa Ganda Tulluu',
    subtitleEnglish: 'Morning Star: Chronicle of the Highland School',
    premiseOromo:
      'Barsiistuun dargaggeettiin Biliseen kitaabota Qubee fi yaadannoo afaan dhalootaa gara mana barnootaa fageenyaatti geessitee dhaloota haaraaf abdii banaa gooti.',
    literaryYieldNote:
      'Intimate character growth and inspiring community debates yield high emotional clarity, clean prose, and rich classroom dialogue.',
    proverbAnchor: 'Barnoonni ifa hin dhaamne; qubeen dhaloota ijaara.',
    themes: 'Mother-tongue literacy, quiet heroism, rural youth aspiration',
    charactersOrSetting:
      'Bilisee (teacher, young female), Jaarraa (village carpenter, adult male), Abbaa Gammadoo (elder), Boonsaa (student, child)',
    genre: 'Literary Fiction & Novel',
    formatStyle: 'novel-acts',
    literaryRegister: 'modern-contemporary',
    narrativePov: 'Third Person Limited',
    tone: 'Dramatic & Cinematic',
    suggestedPages: 22,
    source: 'curated-canon',
  },
  {
    id: 'love-waadaa-roobaa-onnee-lama',
    titleOromo: 'Waadaa Roobaa fi Onnee Lama',
    subtitleEnglish: 'Oath in the Rain and Two Hearts',
    premiseOromo:
      'Qorattuun fayyaa Naafyaad fi weellisaan Galanaan rooba birraa Laga Gibee biratti waadaa jaalalaa dhokataa waliif galanii, waggoota shaniif fageenyaa fi eeggannoo maatii gidduutti amanamummaa onnee isaanii qoratu.',
    literaryYieldNote:
      'Golden-standard emotional arc built around a sacred waadaa vow, longing across seasons, and deeply tender male-female dialogues for dual-voice narration.',
    proverbAnchor:
      'Jaalalli dhugaan akka rooba birraati; lafa dheebote qofa osoo hin taane, onnee cufames ni lalisisa.',
    themes: 'Jaalala dhugaa (faithful love), waadaa (sacred vow), longing across distance, emotional courage',
    charactersOrSetting:
      'Naafyaad (healer, young female), Galanaa (poet-musician, young male), Haadha Daraartuu (elder mother), Laga Gibee & Jimma',
    genre: 'Love & Romance Fiction (Jaalala)',
    formatStyle: 'novel-acts',
    literaryRegister: 'poetic-symbolic',
    narrativePov: 'Third Person Limited',
    tone: 'Poetic & Reflective',
    suggestedPages: 24,
    isLoveBased: true,
    source: 'curated-canon',
  },
  {
    id: 'love-xalayaa-hin-ergamne-jimmaa',
    titleOromo: 'Xalayaa Hin Ergamne Gara Jimmaa',
    subtitleEnglish: 'The Unsent Letters to Jimma',
    premiseOromo:
      'Xalayoonni jaalalaa saanduqa mukaa gaaddisa bunaa Jimmaa keessatti dhokfaman seenaa jaalalaa Aadde Siifan fi Obbo Baacaa kan waggoota digdamaa duubatti deebi’anii ijoollee ijoollee isaaniitiif araara fidan mul’isu.',
    literaryYieldNote:
      'Epistolary love structure delivers luminous prose intimacy, bittersweet dramatic irony, and layered dual-generation payoffs.',
    proverbAnchor:
      'Dubbiin jaalalaa yoo afaan irraa dhabamellee, ija fi xalayaa keessatti bara baraan jiraata.',
    themes: 'Unsent love letters, lifelong devotion, forgiveness across generations, Jimma coffee estates',
    charactersOrSetting:
      'Siifan (young & elder female), Baacaa (writer, adult male), Leensaa (granddaughter, young female), Abbaa Gammachuu (elder), Jimma',
    genre: 'Love & Romance Fiction (Jaalala)',
    formatStyle: 'epistolary-chronicle',
    literaryRegister: 'classical-literary',
    narrativePov: 'Third Person Limited',
    tone: 'Poetic & Reflective',
    suggestedPages: 22,
    isLoveBased: true,
    source: 'curated-canon',
  },
  {
    id: 'love-ifa-gaara-cilaaloo',
    titleOromo: 'Ifa Jaalalaa Gaara Cilaaloo Irraa',
    subtitleEnglish: 'Light of Love from Mount Chilalo',
    premiseOromo:
      'Barii gaara Cilaaloo irratti shamarreen shamizii aadaa dhahuu beektu Boontuun fi dargaggoon fardaan gulufu Boonaan wal-dhabdee maatii lamaan gidduu jiru jaalala, obsa fi araara safuutiin gara nageenyaatti jijjiiru.',
    literaryYieldNote:
      'High-tension family rivalry paired with gentle highland romance creates vivid scenes, moral stakes, and memorable reconciliation.',
    proverbAnchor: 'Onneen wal-jaallattu fageenya gaaraa fi dallaa maatii hin sodaattu.',
    themes: 'Devotion vs. family pride, araara reconciliation, Arsii highland dawn, honorable love',
    charactersOrSetting:
      'Boontuu (artisan weaver, young female), Boonaa (horseman, young male), Abbaa Tolasaa (elder father), Asallaa & Gaara Cilaaloo',
    genre: 'Love & Romance Fiction (Jaalala)',
    formatStyle: 'novel-acts',
    literaryRegister: 'classical-literary',
    narrativePov: 'Third Person Limited',
    tone: 'Dramatic & Cinematic',
    suggestedPages: 26,
    isLoveBased: true,
    source: 'curated-canon',
  },
  {
    id: 'love-urgaa-daraaraa-birraa',
    titleOromo: 'Urgaa Daraaraa Birraa',
    subtitleEnglish: 'Scent of the Autumn Blossom',
    premiseOromo:
      'Hiriyyoonni ijoollummaa lama kanneen jireenyi gargar baase yeroo Ayyaana Irreechaa haroo Bishooftuu biratti wal-arganii jaalala callisee ture keessatti abdii haaraa argatu.',
    literaryYieldNote:
      'Second-chance romance framed by Irreechaa autumn renewal provides sensory richness, unspoken subtext, and radiant emotional resolution.',
    proverbAnchor:
      'Daraaraan birraa yeroon isaa gahee yoo dhoohu, lafti hunduu urgaa isaa dhugeeffata.',
    themes: 'Second-chance affection, Birraa renewal, emotional healing, Hora Arsadii',
    charactersOrSetting:
      'Meettaa (painter, young female), Roobaa (architect, young male), Akkoon Aster (elder), Bishooftuu & Finfinnee',
    genre: 'Love & Romance Fiction (Jaalala)',
    formatStyle: 'novel-acts',
    literaryRegister: 'poetic-symbolic',
    narrativePov: 'Third Person Limited',
    tone: 'Poetic & Reflective',
    suggestedPages: 20,
    isLoveBased: true,
    source: 'curated-canon',
  },
  {
    id: 'love-sagalee-onnee-safuu',
    titleOromo: 'Sagalee Onnee: Jaalalaa fi Safuu',
    subtitleEnglish: 'Voice of the Heart: Love and Sacred Honor',
    premiseOromo:
      'Caaltuun ogeettii fayyaa carraan barumsaa biyya alaa ishee eeggatu fi Leencoon qabsaa’aan aartii Oromoo murtoo jaalalaa fi kaayyoo jireenyaa gidduu jiru haasaa onnee banaatiin furuuf tattaafatu.',
    literaryYieldNote:
      'Audio-drama pacing focused on intimate two-character exchanges makes every spoken scene shine in dual-voice Afaan Oromoo narration.',
    proverbAnchor:
      'Jaalalli safuu qabu akka muka hidda qabuuti; bubbeen yoo raasuyyuu hin kufu.',
    themes: 'Modern love vs. calling, mutual respect, honest dialogue, safuu fidelity',
    charactersOrSetting:
      'Caaltuu (physician, young female), Leencoo (musician, young male), Haadha Caaltuu (elder), Finfinnee',
    genre: 'Love & Romance Fiction (Jaalala)',
    formatStyle: 'audio-drama-screenplay',
    literaryRegister: 'modern-contemporary',
    narrativePov: 'Third Person Limited',
    tone: 'Dramatic & Cinematic',
    suggestedPages: 18,
    isLoveBased: true,
    source: 'curated-canon',
  },
  {
    id: 'love-gaaddisa-odaa-harargee',
    titleOromo: 'Bakkanniisa Jaalalaa fi Gaaddisa Odaa',
    subtitleEnglish: 'Blossoms of Love Beneath the Odaa Shade',
    premiseOromo:
      'Gaara Harargee keessatti dargaggoonni lama kanneen gogiinsa fi imalaan addaan fagaatan qabattoo meetii fi faaruu jaalalaa qabatanii eebba manguddootaatiin gaaddisa Odaa jalatti walitti deebi’u.',
    literaryYieldNote:
      'Folklore-infused courtship saga rich with ancestral songs, ceremonial blessings, and unforgettable imagery.',
    proverbAnchor: 'Namni jaalala dhugaa qabu obsa keessatti abdii hin kutatu.',
    themes: 'Constancy through separation, Hararghe hills, elders’ blessing, sacred union',
    charactersOrSetting:
      'Badhaatuu (young female), Galataa (young male), Abbaa Bultii (elder), Harar & Gaara Mullataa',
    genre: 'Love & Romance Fiction (Jaalala)',
    formatStyle: 'griot-oral-epic',
    literaryRegister: 'folklore-proverbial',
    narrativePov: 'Third Person Omniscient',
    tone: 'Warm Folklore',
    suggestedPages: 24,
    isLoveBased: true,
    source: 'curated-canon',
  },
  {
    id: 'canon-dhagaa-booranaa',
    titleOromo: 'Eelaa Booranaa fi Sagalee Roobaa',
    subtitleEnglish: 'The Singing Wells of Borana and the Voice of Rain',
    premiseOromo:
      'Dhaabbata bishaanii eelaa durii keessatti dargaggoonni fi manguddoonni waliin ta’anii faaruu bishaan waraabuu fi iccitii lafa gammoojjii eegu.',
    literaryYieldNote:
      'Centered on the historic tulaa deep wells of Borana—unmatched rhythmic choral work-songs, survival tension, and mythic atmosphere.',
    proverbAnchor: 'Bishaan eelaa obsaan waraabama; lubbuunis obsaan jiraatti.',
    themes: 'Ancestral engineering, solidarity under drought, choral song',
    charactersOrSetting:
      'Guyyoo (water keeper, adult male), Dambii (young herdsman), Haadha Qaabalee (elder matriarch), Yaaballoo & Eelaa Booranaa',
    genre: 'Historical & Cultural Epic',
    formatStyle: 'griot-oral-epic',
    literaryRegister: 'poetic-symbolic',
    narrativePov: 'Third Person Omniscient',
    tone: 'Dramatic & Cinematic',
    suggestedPages: 24,
    isLoveBased: false,
    source: 'curated-canon',
  },
  {
    id: 'canon-sagalee-riiftii-vaaliyii',
    titleOromo: 'Sagalee Sulula Qiinxamaa Bara 2090',
    subtitleEnglish: 'Voices of the Great Rift Valley in 2090',
    premiseOromo:
      'Injinarri sagalee Leensaan meeshaa yaadannoo kan seenaa afaanii fi weelluu Oromoo bishaan haroowwan Qiinxamaa keessatti kuusee dhaloota egereef eegu tolchiti.',
    literaryYieldNote:
      'Fuses timeless Oromo oral philosophy with speculative acoustic science—gives fresh vocabulary, mystery hooks, and futuristic drama.',
    proverbAnchor: 'Kaleessi hidda boruuti; sagaleen dhugaa hin badu.',
    themes: 'Acoustic archive, Rift Valley lakes, heritage meets future',
    charactersOrSetting:
      'Leensaa (acoustic engineer, young female), Bariisoo (archivist, adult male), Ayyaantuu (AI historian elder voice), Bishooftuu & Ziwaay',
    genre: 'Sci-Fi & Speculative Fiction',
    formatStyle: 'epistolary-chronicle',
    literaryRegister: 'modern-contemporary',
    narrativePov: 'Third Person Limited',
    tone: 'Suspenseful & Atmospheric',
    suggestedPages: 18,
    isLoveBased: false,
    source: 'curated-canon',
  },
];

export function selectAutoOromoClassicalTitles(options: {
  genre?: string;
  literaryRegister?: LiteraryRegister;
  formatStyle?: FictionFormatStyle;
  focusMode?: OromoRecommendFocus;
  excludeIds?: string[];
  count?: number;
}): OromoClassicalTitleRecommendation[] {
  const count = Math.max(1, options.count ?? 3);
  const excluded = new Set(options.excludeIds ?? []);
  const preferLove =
    options.focusMode === 'love-golden' ||
    (options.genre ? /love|romance|jaalala/i.test(options.genre) : false);

  const pool =
    options.focusMode === 'love-golden'
      ? CURATED_OROMO_CLASSICAL_TITLES.filter(
          (item) =>
            item.isLoveBased ||
            /love|romance|jaalala|waadaa/i.test(`${item.genre} ${item.themes} ${item.titleOromo}`)
        )
      : CURATED_OROMO_CLASSICAL_TITLES;

  const scored = pool.map((item, idx) => {
    let score = 0;
    if (preferLove && item.isLoveBased) score += 8;
    if (options.genre && item.genre === options.genre) score += 5;
    if (options.literaryRegister && item.literaryRegister === options.literaryRegister) score += 3;
    if (options.formatStyle && item.formatStyle === options.formatStyle) score += 2;
    if (!excluded.has(item.id)) score += 10;
    return { item, score, idx };
  });

  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
  return scored.slice(0, count).map((entry) => entry.item);
}

interface RawRecommendedItem {
  titleOromo?: string;
  subtitleEnglish?: string;
  premiseOromo?: string;
  literaryYieldNote?: string;
  proverbAnchor?: string;
  themes?: string;
  charactersOrSetting?: string;
  genre?: string;
  formatStyle?: string;
  literaryRegister?: string;
  narrativePov?: string;
  tone?: string;
  suggestedPages?: number;
}

const VALID_FORMATS = new Set<FictionFormatStyle>([
  'novel-acts',
  'griot-oral-epic',
  'audio-drama-screenplay',
  'epistolary-chronicle',
  'parallel-bilingual',
]);

const VALID_REGISTERS = new Set<LiteraryRegister>([
  'classical-literary',
  'poetic-symbolic',
  'modern-contemporary',
  'folklore-proverbial',
]);

function normalizeRecommendationList(
  rawItems: RawRecommendedItem[],
  defaults: {
    genre: string;
    formatStyle: FictionFormatStyle;
    literaryRegister: LiteraryRegister;
    narrativePov: string;
    tone: string;
    isLoveBased?: boolean;
  }
): OromoClassicalTitleRecommendation[] {
  const stamp = Date.now();
  return rawItems
    .map((item, idx): OromoClassicalTitleRecommendation | null => {
      const titleOromo = String(item.titleOromo ?? '').trim();
      const premiseOromo = String(item.premiseOromo ?? '').trim();
      if (!titleOromo || !premiseOromo) return null;

      const rawFormat = String(item.formatStyle ?? '').trim() as FictionFormatStyle;
      const rawReg = String(item.literaryRegister ?? '').trim() as LiteraryRegister;

      return {
        id: `ai_om_${stamp}_${idx}`,
        titleOromo,
        subtitleEnglish: String(item.subtitleEnglish ?? '').trim() || 'Classical Oromo Fiction',
        premiseOromo,
        literaryYieldNote:
          String(item.literaryYieldNote ?? '').trim() ||
          'Built with high dramatic tension, rich cultural idioms, and multi-voice dialogue potential.',
        proverbAnchor: String(item.proverbAnchor ?? '').trim(),
        themes: String(item.themes ?? '').trim(),
        charactersOrSetting: String(item.charactersOrSetting ?? '').trim(),
        genre: String(item.genre ?? '').trim() || defaults.genre,
        formatStyle: VALID_FORMATS.has(rawFormat) ? rawFormat : defaults.formatStyle,
        literaryRegister: VALID_REGISTERS.has(rawReg) ? rawReg : defaults.literaryRegister,
        narrativePov: /^third\s*person/i.test(String(item.narrativePov ?? '').trim())
          ? String(item.narrativePov).trim()
          : 'Third Person Limited',
        tone: String(item.tone ?? '').trim() || defaults.tone,
        suggestedPages: Math.max(8, Math.min(80, Math.round(Number(item.suggestedPages) || 20))),
        isLoveBased: Boolean(defaults.isLoveBased || /love|romance|jaalala|waadaa/i.test(`${item.genre ?? ''} ${item.themes ?? ''} ${titleOromo}`)),
        source: 'ai-generated',
      };
    })
    .filter((x): x is OromoClassicalTitleRecommendation => x !== null);
}

export async function fetchAiOromoClassicalTitles(params: {
  genre: string;
  formatStyle: FictionFormatStyle;
  literaryRegister: LiteraryRegister;
  narrativePov: string;
  tone: string;
  focusMode?: OromoRecommendFocus;
  seedIdea?: string;
  excludeTitles?: string[];
  count?: number;
  provider?: AiGeneratorProvider;
  preferredModel?: GeminiTextModelId;
  quotaMode?: GeminiQuotaMode;
  ollamaUrl?: string;
  ollamaModel?: string;
  signal?: AbortSignal;
}): Promise<OromoClassicalTitleRecommendation[]> {
  const count = Math.max(2, Math.min(5, params.count ?? 3));
  const isLoveFocus =
    params.focusMode === 'love-golden' || /love|romance|jaalala/i.test(params.genre);

  if (params.provider === 'local-ollama') {
    const cleanUrl = (params.ollamaUrl || 'http://localhost:11434').trim().replace(/\/+$/, '');
    const cleanModel = (params.ollamaModel || 'llama3.2').trim() || 'llama3.2';
    const systemPrompt = isLoveFocus
      ? 'You are a golden-era master of romantic and classical Afaan Oromoo literary fiction (Qubee orthography with doubled vowels aa/ee/ii/oo/uu, digraphs dh/ny/ch/ph/sh, glottal stops). Craft deeply moving, noble, high-yield love stories rooted in Oromo safuu, waadaa vows, longing, reconciliation, and tender poetry. Return strictly valid JSON only.'
      : 'You are an esteemed Oromo literary scholar and classical novelist writing strictly authentic Afaan Oromoo (Qubee orthography with doubled vowels aa/ee/ii/oo/uu, digraphs dh/ny/ch/ph/sh, glottal stops). Return strictly valid JSON only.';
    const prompt = `Recommend ${count} original, ${isLoveFocus ? 'golden-quality love-based classical' : 'very classical, high-yield'} Afaan Oromoo fiction book blueprints tailored to Genre="${params.genre}", Format="${params.formatStyle}", Register="${params.literaryRegister}", POV="${params.narrativePov}", Tone="${params.tone}".${isLoveFocus ? ' Every story MUST center on enduring love (jaalala, waadaa, devotion, emotional yearning, or reconciliation) with elevated literary quality.' : ''}${params.seedIdea?.trim() ? ` Seed motif: "${params.seedIdea.trim()}".` : ''}${params.excludeTitles?.length ? ` Avoid repeating titles: ${params.excludeTitles.slice(-12).join(', ')}.` : ''}

Return valid JSON:
{
  "recommendations": [
    {
      "titleOromo": "Evocative golden-quality Qubee title",
      "subtitleEnglish": "Concise English translation",
      "premiseOromo": "2-3 sentence dramatic fiction premise in natural Afaan Oromoo",
      "literaryYieldNote": "1 concise sentence in English explaining why this title yields deep chapters and character conflict",
      "proverbAnchor": "Authentic Afaan Oromoo mammaaksa proverb fitting the story",
      "themes": "Comma-separated themes and motifs",
      "charactersOrSetting": "Named male/female leads and elders with age/role hints and Oromia setting",
      "genre": "${isLoveFocus ? 'Love & Romance Fiction (Jaalala)' : params.genre}",
      "formatStyle": "${params.formatStyle}",
      "literaryRegister": "${params.literaryRegister}",
      "narrativePov": "${params.narrativePov}",
      "tone": "${params.tone}",
      "suggestedPages": 22
    }
  ]
}`;

    let rawJsonText = '';
    if (isLoopbackOllamaUrl(cleanUrl)) {
      const res = await fetch(`${cleanUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: cleanModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: prompt },
          ],
          format: 'json',
          stream: false,
          options: { temperature: 0.75 },
        }),
        signal: params.signal,
      });
      if (!res.ok) {
        throw new Error(`Local Ollama returned HTTP ${res.status} while recommending titles.`);
      }
      const data = (await res.json()) as { message?: { content?: string }; response?: string };
      rawJsonText = data.message?.content ?? data.response ?? '';
    } else {
      const res = await fetch('/api/ollama/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ollamaUrl: cleanUrl,
          model: cleanModel,
          systemPrompt,
          prompt,
        }),
        signal: params.signal,
      });
      const data = (await res.json()) as { response?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Ollama endpoint failed (HTTP ${res.status}).`);
      }
      rawJsonText = data.response ?? '';
    }

    const cleaned = rawJsonText
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsed = JSON.parse(cleaned) as { recommendations?: RawRecommendedItem[] };
    const normalized = normalizeRecommendationList(
      Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
      { ...params, isLoveBased: isLoveFocus }
    );
    if (normalized.length === 0) {
      throw new Error('Ollama returned no valid Afaan Oromoo classical titles.');
    }
    return normalized;
  }

  const res = await fetch('/api/ai/recommend-oromo-titles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      genre: params.genre,
      formatStyle: params.formatStyle,
      literaryRegister: params.literaryRegister,
      narrativePov: params.narrativePov,
      tone: params.tone,
      focusMode: params.focusMode ?? 'love-golden',
      seedIdea: params.seedIdea ?? '',
      excludeTitles: params.excludeTitles ?? [],
      count,
      quotaMode: params.quotaMode ?? 'balanced',
      preferredModel: params.preferredModel,
    }),
    signal: params.signal,
  });

  const rawText = await res.text();
  let data: { recommendations?: RawRecommendedItem[]; error?: string };
  try {
    data = JSON.parse(rawText) as { recommendations?: RawRecommendedItem[]; error?: string };
  } catch {
    throw new Error(`Unexpected response from title recommender (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(data.error || `Failed to recommend classical titles (HTTP ${res.status}).`);
  }

  const normalized = normalizeRecommendationList(
    Array.isArray(data.recommendations) ? data.recommendations : [],
    { ...params, isLoveBased: isLoveFocus }
  );
  if (normalized.length === 0) {
    throw new Error('No classical Afaan Oromoo title recommendations were returned.');
  }
  return normalized;
}
