import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Play, Pause, RotateCcw, ChevronLeft, Rewind, BookOpen, FastForward, Clock, Music, Settings, Focus, Eye, Type, Share2, Ellipsis, X } from 'lucide-react';
import { ParsedText, getWordDelay, filterEmphasis } from '@/lib/textParser';
import { detectChapters, findSentenceBoundaries, getRewindPosition, Chapter } from '@/lib/chapterParser';
import { updateDocumentReadingTime as updateLocalReadingTime } from '@/lib/documentStorage';
import { updateDocumentReadingTime as updateDbReadingTime, markDocumentCompleted, logReadingSession } from '@/lib/documentDatabase';
import { ChapterNavigation } from './ChapterNavigation';
import { FullTextView } from './FullTextView';
import { PageReader } from './PageReader';
import { ThemeToggle } from './ThemeToggle';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useTextSize } from '@/hooks/useTextSize';
import { Capacitor } from '@capacitor/core';
import { StatusBar } from '@capacitor/status-bar';
import { CreatorExperience, CreatorImageMoment, withCreatorExperienceDefaults } from '@/lib/creatorExperience';

import { trackMarketingEvent } from '@/lib/marketingAnalytics';

interface WordSpeed {
  word: string;
  speed: number;
}

interface KineticPlayerProps {
  parsedText: ParsedText;
  documentId?: string;
  guideSlug?: string;
  renderSampleCompletion?: (mode: 'word' | 'page') => React.ReactNode;
  initialView?: 'word' | 'page';
  initialProgress?: { paragraph: number; word: number };
  emphasisWords?: string[];
  whisperedWords?: string[];
  initialTotalReadingTime?: number;
  onBack: () => void;
  onProgressChange?: (paragraph: number, word: number) => void;
  isEbook?: boolean;
  onShare?: () => void;
  attribution?: {
    author: string;
    source?: string;
    pixelUrl?: string;
  };
  creatorExperience?: CreatorExperience | null;
}

export function KineticPlayer(props: KineticPlayerProps) {
  const defaults = props.creatorExperience?.defaults;
  const directed = !!defaults && (defaults.pace === 'custom' || (defaults.view && defaults.view !== 'reader') || (defaults.style && defaults.style !== 'reader'));
  const [choice, setChoice] = useState<'author'|'personal'|null>(null);
  if (directed && choice === null) return <div className="fixed inset-0 z-50 bg-background text-foreground flex items-center justify-center p-6"><div className="max-w-sm w-full space-y-4"><p className="text-xs tracking-widest">KiN-TXT</p><h2 className="font-display text-3xl">Read as intended.</h2><p className="text-sm text-muted-foreground">Choose the author's reading experience or your own preferences.</p><button className="w-full border border-border rounded-xl p-4 text-left" onClick={()=>setChoice('author')}>Author's settings</button><button className="w-full border border-border rounded-xl p-4 text-left" onClick={()=>setChoice('personal')}>My settings</button><button className="text-sm text-muted-foreground" onClick={props.onBack}>Back</button></div></div>;
  return <KineticPlayerCore {...props} authorDirected={choice === 'author'} onDirectionChange={directed ? setChoice : undefined} />;
}

function KineticPlayerCore({
  parsedText,
  documentId,
  initialProgress,
  initialView,
  guideSlug,
  renderSampleCompletion,
  emphasisWords = [],
  whisperedWords = [],
  initialTotalReadingTime = 0,
  onBack,
  onProgressChange,
  isEbook = false,
  onShare,
  attribution,
  creatorExperience,
  authorDirected, onDirectionChange
}: KineticPlayerProps & {authorDirected: boolean; onDirectionChange?: (choice: 'author'|'personal') => void}) {
  const { textSize, setTextSize } = useTextSize();

  // Settings Persistence Logic
  const STORAGE_KEY = initialView ? 'kin_guide_reader_settings' : 'kin_reader_settings';
  const directedExperience = useMemo(() => creatorExperience ? withCreatorExperienceDefaults(creatorExperience) : null, [creatorExperience]);
  const creatorDefaults = authorDirected ? directedExperience?.defaults : undefined;
  type AtmosphereId = 'none' | 'noir' | 'fret' | 'fret2' | 'custom';

  interface ReaderSettings {
    startSpeed: number;
    endSpeed: number;
    rhythmMode: boolean;
    emphasisMode: boolean;
    rhythmPreset: 'slower' | 'normal' | 'faster';
    // Last view and independent Page Reader preferences.
    pageMode: boolean;
    pagePlaybackEnabled: boolean;
    pageEmphasisMode: boolean;
    pageRhythmPreset: 'slower' | 'normal' | 'faster';
    pageLayout: 'pages' | 'scroll';
    accelerationMode: boolean;
    adaptiveSpeed: boolean;
    resetInterval: '1' | '2' | '3' | '4' | 'end' | 'paragraph';
    focusMode: boolean;
    targetMode: boolean;
    targetColor: string;
    activeAtmosphere: 'none' | 'noir' | 'fret' | 'fret2';
  }

  const loadSettings = (): Partial<ReaderSettings> => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) ?? (initialView ? localStorage.getItem('kin_reader_settings') : null);
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      console.error('Failed to load settings', e);
      return {};
    }
  };

  // Initialize state from local storage or defaults
  const initialSettings = loadSettings();
  if (creatorDefaults) {
    if (creatorDefaults.view === 'word' || creatorDefaults.view === 'page') initialSettings.pageMode = creatorDefaults.view === 'page';
    if (creatorDefaults.style && creatorDefaults.style !== 'reader') {
      initialSettings.rhythmMode = creatorDefaults.style === 'rhythm';
      initialSettings.accelerationMode = creatorDefaults.style === 'acceleration';
      initialSettings.targetMode = creatorDefaults.style === 'target';
    }
  }
  // Guide links always open at Normal pace, independent of saved reader speeds.
  if (initialView) {
    initialSettings.rhythmPreset = 'normal';
    initialSettings.pageRhythmPreset = 'normal';
    initialSettings.rhythmMode = true;
    initialSettings.accelerationMode = false;
  }

  const [isPlaying, setIsPlaying] = useState(false);
  const [guideDark, setGuideDark] = useState(true);
  // Reopen the view the reader used last, defaulting to KiNetic for first-time users.
  const [pageMode, setPageMode] = useState(() => initialView ? initialView === 'page' : initialSettings.pageMode === true);
  const guidePlaybackStarted = useRef(false);
  useEffect(() => {
    if (!guideSlug || !isPlaying || guidePlaybackStarted.current) return;
    guidePlaybackStarted.current = true;
    trackMarketingEvent('guide_reader_start', {
      guide_slug: guideSlug,
      reader_mode: pageMode ? 'page' : 'word',
    });
  }, [guideSlug, isPlaying, pageMode]);

  // Page Play Mode is ON by default, but playback itself waits for a tap.
  const [pagePlaybackEnabled, setPagePlaybackEnabled] = useState(() => initialSettings.pagePlaybackEnabled ?? true);
  const [pageEmphasisMode, setPageEmphasisMode] = useState(() => initialSettings.pageEmphasisMode ?? true);
  const [pageRhythmPreset, setPageRhythmPreset] = useState<'slower' | 'normal' | 'faster'>(() => {
    const saved = initialSettings.pageRhythmPreset;
    return saved === 'slower' || saved === 'faster' ? saved : 'normal';
  });
  const pageModeRef = useRef(pageMode);
  useEffect(() => { pageModeRef.current = pageMode; }, [pageMode]);
  // Frosted text is an explicit temporary controls/settings state, not static ebook mode.
  const [pageGlassMode, setPageGlassMode] = useState(false);
  const [pageLayout, setPageLayout] = useState<'pages' | 'scroll'>(() => {
    if (initialSettings.pageLayout === 'pages' || initialSettings.pageLayout === 'scroll') {
      return initialSettings.pageLayout;
    }
    // Preserve the separate layout preference used by earlier app versions.
    try { return localStorage.getItem('kin_page_layout') === 'scroll' ? 'scroll' : 'pages'; }
    catch { return 'pages'; }
  });
  useEffect(() => {
    if (creatorExperience) return;
    try { localStorage.setItem('kin_page_layout', pageLayout); } catch { /* private browsing */ }
  }, [pageLayout]);
  const [position, setPosition] = useState({ 
    paragraph: initialProgress?.paragraph || 0, 
    word: initialProgress?.word || 0 
  });
  const { paragraph: currentParagraph, word: currentWord } = position;

  // Refs for logic "ground truth" to prevent stale closures and ensure absolute stability
  const positionRef = useRef(position);
  const sentenceCountRef = useRef(0);
  const wordInChunkRef = useRef(0);

  // Keep ref in sync with state for rendering/UI
  useEffect(() => {
    positionRef.current = position;
  }, [position]);

  // Persisted Stats
  const [startSpeed, setStartSpeed] = useState(initialSettings.startSpeed ?? 0.5);
  const [endSpeed, setEndSpeed] = useState(initialSettings.endSpeed ?? 1.4);
  const [rhythmMode, setRhythmMode] = useState(initialSettings.rhythmMode ?? true);
  const [emphasisMode, setEmphasisMode] = useState(initialSettings.emphasisMode ?? true);
  const [rhythmPreset, setRhythmPreset] = useState<'slower' | 'normal' | 'faster'>(initialSettings.rhythmPreset ?? 'normal');
  const [accelerationMode, setAccelerationMode] = useState(initialSettings.accelerationMode ?? false);
  const [adaptiveSpeed, setAdaptiveSpeed] = useState(initialSettings.adaptiveSpeed ?? true);
  const [resetInterval, setResetInterval] = useState<'1' | '2' | '3' | '4' | 'end' | 'paragraph'>((initialSettings.resetInterval && (initialSettings.resetInterval as string) !== 'start' ? (initialSettings.resetInterval as any) : '3'));
  const [focusMode, setFocusMode] = useState(initialSettings.focusMode ?? false);
  const [targetMode, setTargetMode] = useState(initialSettings.targetMode ?? false);
  const emphasisEnabled = (pageMode ? pageEmphasisMode : emphasisMode) && (!targetMode || pageMode);
  const activeRhythmPreset = pageMode ? pageRhythmPreset : rhythmPreset;
  const rhythmActive = rhythmMode || pageMode;
  const [targetColor, setTargetColor] = useState(initialSettings.targetColor ?? '#FFD600');
  const [showControls, setShowControls] = useState(() => !pageMode);
  const [isComplete, setIsComplete] = useState(false);
  const [chunkLength, setChunkLength] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isNavOpen, setIsNavOpen] = useState(false);
  const [showFullText, setShowFullText] = useState(false);
  const [sessionTime, setSessionTime] = useState(0);
  const [totalReadingTime, setTotalReadingTime] = useState(initialTotalReadingTime);
  const [currentWordDelayMs, setCurrentWordDelayMs] = useState(300);
  const [rhythmSpeeds, setRhythmSpeeds] = useState<WordSpeed[]>([]);
  const [wordsReadInSession, setWordsReadInSession] = useState(0);
  const [showSettingsPopover, setShowSettingsPopover] = useState(false);
  const [showingChapterTitle, setShowingChapterTitle] = useState<string | null>(null);
  const [showingAttribution, setShowingAttribution] = useState<boolean>(!!attribution);
  const [lastChapterIndex, setLastChapterIndex] = useState(-1);
  const creatorInitialAtmosphere: AtmosphereId = directedExperience?.music.kind === 'upload' && directedExperience.music.url
    ? 'custom'
    : directedExperience?.music.kind === 'kin'
      ? (directedExperience.music.track || 'noir')
      : 'none';
  const [activeAtmosphere, setActiveAtmosphere] = useState<AtmosphereId>(directedExperience ? creatorInitialAtmosphere : (initialSettings.activeAtmosphere ?? 'none'));
  const [musicMenuOpen, setMusicMenuOpen] = useState(false);
  // The settings popovers scroll normally; a deliberate swipe on the handle
  // dismisses them without competing with the scrollable settings content.
  const menuSwipeStartYRef = useRef<number | null>(null);
  const onMenuHandleTouchStart = (event: React.TouchEvent) => {
    menuSwipeStartYRef.current = event.touches[0]?.clientY ?? null;
  };
  const onMenuHandleTouchEnd = (event: React.TouchEvent, close: () => void) => {
    const start = menuSwipeStartYRef.current;
    menuSwipeStartYRef.current = null;
    const end = event.changedTouches[0]?.clientY;
    if (start !== null && typeof end === 'number' && end - start > 45) close();
  };
  // Closing any reader menu must restore the sharp ebook text immediately.
  useEffect(() => {
    if (!pageMode || (!showSettingsPopover && !musicMenuOpen && !isNavOpen)) {
      setPageGlassMode(false);
    }
  }, [pageMode, showSettingsPopover, musicMenuOpen, isNavOpen]);
  const [activeCreatorImage, setActiveCreatorImage] = useState<CreatorImageMoment | null>(null);
  const shownCreatorImagesRef = useRef<Set<string>>(new Set());

  // Chapter Summary state
  const [showChapterSummary, setShowChapterSummary] = useState(false);
  const [chapterSummary, setChapterSummary] = useState<string | null>(null);
  const [summaryChapterTitle, setSummaryChapterTitle] = useState<string | null>(null);


  const atmosphereAudioRef = useRef<HTMLAudioElement>(null);

  // Sync atmosphere audio with state
  useEffect(() => {
    const audio = atmosphereAudioRef.current;
    if (!audio) return;

    if (activeAtmosphere === 'none') {
      audio.pause();
    } else {
      const src =
        activeAtmosphere === 'custom'
          ? directedExperience?.music.url
          : activeAtmosphere === 'noir'
            ? "/atmosphere-jazz.mp3"
            : activeAtmosphere === 'fret'
              ? "/atmosphere-guitar.mp3"
              : "/atmosphere-guitar-2.mp3";
      if (!src) {
        audio.pause();
        return;
      }
      
      // Only update src if it's different to prevent restart on re-render

      const fullSrc = src.startsWith('http://') || src.startsWith('https://') ? src : window.location.origin + src;
      if (audio.src !== fullSrc) {
        audio.src = src;
        audio.load();
      }
      
      audio.play().catch(err => {
        console.error("Audio block:", err);
        if (err.name === 'NotAllowedError') {
          toast.info("Click again to enable audio (Browser restriction)");
        }
      });
    }
  }, [activeAtmosphere, directedExperience?.music.url]);
  
  // Persist settings whenever they change
  useEffect(() => {
    const settings: ReaderSettings = {
      startSpeed,
      endSpeed,
      rhythmMode,
      emphasisMode,
      rhythmPreset,
      pageMode,
      pagePlaybackEnabled,
      pageEmphasisMode,
      pageRhythmPreset,
      pageLayout,
      accelerationMode,
      adaptiveSpeed,
      resetInterval,
      focusMode,
      targetMode,
      targetColor,
      activeAtmosphere: activeAtmosphere === 'custom' ? 'none' : activeAtmosphere
    };
    if (creatorExperience) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); }
    catch (error) { console.warn('Could not save reader preferences', error); }
  }, [
    startSpeed, endSpeed, rhythmMode, emphasisMode, rhythmPreset,
    pageMode, pagePlaybackEnabled, pageEmphasisMode, pageRhythmPreset, pageLayout,
    accelerationMode, adaptiveSpeed, resetInterval,
    focusMode, targetMode, targetColor, activeAtmosphere
  ]);

  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const sessionTimerRef = useRef<NodeJS.Timeout | null>(null);
  const chapterTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastSaveTimeRef = useRef<number>(initialTotalReadingTime || 0);
  const totalReadingTimeRef = useRef<number>(initialTotalReadingTime || 0);
  const unloggedWordsRef = useRef<number>(0);
  // Track when a menu just closed so handleScreenTap doesn't also toggle play
  const justClosedMenuRef = useRef(false);
  // Track whether an overlay/menu was open on the previous render so the auto-hide
  // effect can re-arm the hide timer the moment a menu closes (even while paused).
  const prevMenuOpenRef = useRef(false);
  // Cache the progress bar rect at drag-start so moves never need progressBarRef (avoids null during HUD transitions)
  const dragRectRef = useRef<DOMRect | null>(null);

  // Keep a ref updated so we can persist the latest value on exit/unmount without stale closures.
  useEffect(() => {
    totalReadingTimeRef.current = totalReadingTime;
  }, [totalReadingTime]);

  const persistReadingTime = useCallback(
    async (force: boolean = false) => {
      if (!documentId) return;
      const current = totalReadingTimeRef.current;
      if (current <= 0) return;

      // Only persist if enough time has elapsed, unless forced.
      const elapsed = current - lastSaveTimeRef.current;
      if (!force && elapsed < 15) return; // Reduced to 15s for better feedback during testing

      // Save locally (offline) and to the database (when logged in).
      updateLocalReadingTime(documentId, current);
      try {
        await updateDbReadingTime(documentId, current);
        
        // Log the session for streak calculation & analytics (silent — no toasts)
        if (elapsed > 0) {
          console.log(`[KineticPlayer] Logging session: ${elapsed}s, ${unloggedWordsRef.current} words`);
          void logReadingSession(
            documentId, 
            elapsed, 
            isEbook ? 'book' : 'document', 
            unloggedWordsRef.current
          );
          unloggedWordsRef.current = 0;
        }
      } catch (err) {
        console.error('[KineticPlayer] Failed to persist stats:', err);
      }

      lastSaveTimeRef.current = current;
    },
    [documentId, isEbook]
  );
  const progressBarRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const { allWords, totalWords, paragraphOffsets } = useMemo(() => {
    const all = parsedText.paragraphs.flat();
    const offsets: number[] = [];
    let currentOffset = 0;
    
    parsedText.paragraphs.forEach(para => {
      offsets.push(currentOffset);
      currentOffset += para.length;
    });
    
    return {
      allWords: all,
      totalWords: all.length,
      paragraphOffsets: offsets
    };
  }, [parsedText.paragraphs]);

  // Detect chapters and sentence boundaries
  // A short guide reads continuously, without generated book sections or chapter summaries.
  const chapters = useMemo(() => initialView ? [] : detectChapters(parsedText), [initialView, parsedText]);
  const sentenceBoundaries = useMemo(() => findSentenceBoundaries(parsedText), [parsedText]);

  // Create sets for quick lookup (lowercase for comparison)
  const emphasisSet = useMemo(
    () => new Set(filterEmphasis(emphasisWords).map((w) => w.toLowerCase().replace(/[.,!?;:'"()[\]]/g, ''))),
    [emphasisWords]
  );
  const whisperedSet = useMemo(
    () => new Set(whisperedWords.map((w) => w.toLowerCase().replace(/[.,!?;:'"()[\]]/g, ''))),
    [whisperedWords]
  );

  // Create a map for rhythm speeds lookup
  const rhythmSpeedMap = useMemo(() => {
    const map = new Map<number, number>();
    rhythmSpeeds.forEach((ws, index) => {
      map.set(index, ws.speed);
    });
    return map;
  }, [rhythmSpeeds]);

  // Calculate current word index across all paragraphs
  const getCurrentWordIndex = useCallback(() => {
    if (currentParagraph < 0 || currentParagraph >= paragraphOffsets.length) return 0;
    return paragraphOffsets[currentParagraph] + currentWord;
  }, [currentParagraph, currentWord, paragraphOffsets]);

  // Helper to split word at Optimal Recognition Point (ORP)
  const getORPIndex = (word: string) => {
    const length = word.length;
    if (length === 0) return 0;
    if (length === 1) return 0;
    if (length <= 5) return 1;
    if (length <= 9) return 2;
    if (length <= 13) return 3;
    return 4;
  };

  // Progress must be able to reach a true 100% when the reader finishes.
  // The final word sits at index (totalWords - 1), so dividing by totalWords
  // previously topped out below 100% — noticeably so on short texts, which made
  // finished texts look unfinished / "not counted". Divide by (totalWords - 1) to
  // match the seek bar (which maps 100% -> the last word), and force 100% once complete.
  const progress = isComplete
    ? 100
    : totalWords > 1
      ? Math.min(100, (getCurrentWordIndex() / (totalWords - 1)) * 100)
      : totalWords === 1
        ? 100
        : 0;

  // Safely get current word with fallback
  const currentDisplayWord = parsedText.paragraphs[currentParagraph]?.[currentWord] ?? '';

  // Early return check if parsedText is invalid
  const isValidText = parsedText?.paragraphs?.length > 0;

  // Check if current word should be emphasized or whispered
  // Use robust regex matching textParser to ensure punctuation/brackets/quotes don't break lookup
  const cleanWord = currentDisplayWord.toLowerCase().replace(/[.,!?;:'"()[\]]/g, '');

  // FAILSAFE: Explicitly check for known keywords even if Set data is missing
  const autoWhisper = ['whisper', 'whispers', 'mouse', 'mice', 'tiny', 'quiet', 'quietly', 'silence', 'silent', 'soft', 'softly'];
  const isWhisperedWord = emphasisEnabled && (whisperedSet.has(cleanWord) || autoWhisper.includes(cleanWord));

  // CRITICAL FIX: Whisper trumps emphasis. If it's whispered, it CANNOT be emphasized.
  // This solves the issue where "Mouse" (AI detected emphasis) stayed big instead of shrinking.
  // Determine if the *current specific instance* has visual emphasis markers
  const wordNoPunct = currentDisplayWord.replace(/[.,!?;:'"()[\]]/g, '');
  const isAllCaps =
    wordNoPunct.length >= 3 &&
    wordNoPunct === wordNoPunct.toUpperCase() &&
    /[A-Z]/.test(wordNoPunct);

  const hasExclamation = currentDisplayWord.includes('!');

  // CRITICAL FIX: Whisper trumps emphasis. 
  // Emphasis triggers:
  // 1. AI suggested word (already filtered by STOP_WORDS in emphasisSet)
  // 2. Word is in ALL CAPS (Intent)
  // 3. Word has an exclamation mark (Intent)
  const isEmphasisWord = emphasisEnabled && !isWhisperedWord && (
    emphasisSet.has(cleanWord) ||
    isAllCaps ||
    hasExclamation
  );

  // Calculate horizontal squash for emphasis words that might overflow
  const wordRef = useRef<HTMLDivElement>(null);
  const [emphasisScaleX, setEmphasisScaleX] = useState(1);

  // Measure word and calculate squash factor when emphasis word changes
  useEffect(() => {
    if (isEmphasisWord && wordRef.current) {
      // Get viewport width with some padding
      const viewportWidth = window.innerWidth - 32; // 16px padding on each side

      // Get the base font size for emphasis words
      const textSizeMultiplier = parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue('--text-size-multiplier') || '1'
      );
      const baseFontSize = 4 * 16 * textSizeMultiplier; // 4rem in pixels
      const emphasisScale = 2.5;

      // Estimate word width (approximate: each char is ~0.6x font size for display fonts)
      const estimatedCharWidth = baseFontSize * 0.55;
      const estimatedWordWidth = currentDisplayWord.length * estimatedCharWidth * emphasisScale;

      if (estimatedWordWidth > viewportWidth) {
        // Calculate squash factor to fit, with a minimum of 0.3 to keep readable
        const squashFactor = Math.max(0.3, viewportWidth / estimatedWordWidth);
        setEmphasisScaleX(squashFactor);
      } else {
        setEmphasisScaleX(1);
      }
    } else {
      setEmphasisScaleX(1);
    }
  }, [currentDisplayWord, isEmphasisWord]);

  // Format time for display (mm:ss or hh:mm:ss)
  const formatTime = (seconds: number): string => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Get rhythm multiplier based on preset AND adaptive mode
  // Research shows:
  // - Beginners: 150-200 WPM for RSVP to build comfort
  // - Comfortable: 200-250 WPM with good comprehension  
  // - Experienced: 250-300 WPM optimal balance
  // Base delay is 300ms at speed 1.0 = 200 WPM

  // Adaptive ramp: starts at ~150 WPM, reaches target after ~100 words
  const adaptiveMultiplier = useMemo(() => {
    if (!adaptiveSpeed) return 1.0;

    // Start a bit slower for comfort, then ramp up.
    // Ramp from ~0.80 to 1.0 over the first ~120 words.
    const rampWords = 120;
    const progress = Math.min(1, wordsReadInSession / rampWords);

    // Ease-out curve for natural acceleration
    const easeOut = 1 - Math.pow(1 - progress, 2);

    // Start at 0.75, ramp to 1.0
    return 0.75 + (0.25 * easeOut);
  }, [adaptiveSpeed, wordsReadInSession]);

  const rhythmMultiplier = useMemo(() => {
    // Base multipliers (lower = slower, more comfortable)
    // Empirically, sustained comprehension for RSVP-style word presentation tends to drop as you push above ~220–250 WPM.
    // Many adult silent reading speeds cluster around ~200–250 WPM for comfortable prose, but RSVP often needs a bit slower.
    // These presets aim for a more comfortable default range.
    // (Reminder: speed=1.0 corresponds to ~200 WPM given our 300ms baseline.)
    let baseMultiplier: number;
    switch (activeRhythmPreset) {
      case 'slower':
        baseMultiplier = 0.667; // 1.5x slower (1 / 1.5)
        break;
      case 'faster':
        baseMultiplier = 1.5;   // 1.5x faster
        break;
      default:
        baseMultiplier = 1.0;
    }

    return baseMultiplier * adaptiveMultiplier;
  }, [activeRhythmPreset, adaptiveMultiplier]);

  // Generate rhythm speeds synchronously using local heuristics (instant, no API call)
  const generateLocalRhythm = useCallback((words: string[]): WordSpeed[] => {
    const results: WordSpeed[] = [];

    // Quick function words - read faster (articles, prepositions, pronouns, auxiliaries)
    const quickWords = new Set([
      'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'is', 'it', 'as', 'be',
      'was', 'were', 'been', 'are', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should',
      'may', 'might', 'must', 'shall', 'can', 'that', 'this', 'these', 'those', 'i', 'you', 'he', 'she', 'we', 'they',
      'my', 'your', 'his', 'her', 'its', 'our', 'their', 'me', 'him', 'us', 'them', 'so', 'if', 'then', 'than', 'just',
      'not', 'no', 'yes', 'all', 'any', 'some', 'each', 'every', 'into', 'onto', 'from', 'about', 'through'
    ]);

    // Slow down for important/heavy words
    const slowWords = new Set([
      'however', 'therefore', 'nevertheless', 'furthermore', 'consequently', 'meanwhile', 'although',
      'because', 'suddenly', 'immediately', 'finally', 'always', 'never', 'perhaps', 'probably'
    ]);

    let prevEndedSentence = false;
    let prevHadComma = false;

    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      const cleanWord = word.toLowerCase().replace(/[.,!?;:'"—–\-()[\]]/g, '');

      // Base speed: keep around 1.0 (≈200 WPM baseline) and let the preset handle global scaling.
      let speed = 1.0;

      // After sentence end, slow down significantly for the next word (new thought)
      if (prevEndedSentence) {
        speed = 0.75;
        prevEndedSentence = false;
        prevHadComma = false;
      } else if (prevHadComma) {
        // Slight pause after comma
        speed = 0.9;
        prevHadComma = false;
      }

      // Quick function words: small speed-up only.
      if (quickWords.has(cleanWord) && cleanWord.length <= 4) {
        speed = Math.min(speed + 0.12, 1.25);
      } else if (quickWords.has(cleanWord)) {
        speed = Math.min(speed + 0.08, 1.18);
      }

      // Slow words - always read slower
      if (slowWords.has(cleanWord)) {
        speed = 0.8;
      }

      // Word length adjustments - more gradual
      if (cleanWord.length >= 10) {
        speed -= 0.25;
      } else if (cleanWord.length >= 7) {
        speed -= 0.1;
      } else if (cleanWord.length <= 2 && !quickWords.has(cleanWord)) {
        speed += 0.1;
      }

      // First word of text or after paragraph break - slightly slower
      if (i === 0) {
        speed = 0.85;
      }

      // Capitalized words mid-sentence (names, places) - slight emphasis
      if (word[0] && word[0] === word[0].toUpperCase() && i > 0 && !prevEndedSentence) {
        speed -= 0.08;
      }

      // Check punctuation at end of word
      if (/[.!?]$/.test(word)) {
        // Sentence enders - slight slowdown on the word itself
        speed -= 0.15;
        prevEndedSentence = true;
      } else if (/[,;:]$/.test(word)) {
        // Clause separators
        speed -= 0.08;
        prevHadComma = true;
      } else if (/[—–\-]$/.test(word)) {
        // Dashes - dramatic pause
        speed -= 0.12;
        prevHadComma = true;
      }

      // Exclamation and question marks - extra emphasis
      if (/!$/.test(word)) {
        speed -= 0.1;
      }

      // Quoted text start - slight pause
      if (/^["']/.test(word)) {
        speed -= 0.05;
      }

      // Clamp to reasonable range - tighter range for more consistent flow
      // Clamp per-word local speed range.
      speed = Math.max(0.60, Math.min(1.45, speed));
      results.push({ word, speed });
    }

    return results;
  }, []);

  // Initialize rhythm immediately on mount (synchronous, no loading state needed)
  useEffect(() => {
    if (rhythmSpeeds.length === 0 && parsedText?.paragraphs?.length) {
      const speeds = generateLocalRhythm(allWords);
      setRhythmSpeeds(speeds);
    }
  }, [allWords, rhythmSpeeds.length, generateLocalRhythm]);

  const toggleRhythmMode = () => {
    setRhythmMode(!rhythmMode);
    toast.info(rhythmMode ? 'Rhythm mode disabled' : 'Rhythm mode enabled');
  };

  // Session timer - runs when playing
  useEffect(() => {
    if (isPlaying && !isComplete) {
      sessionTimerRef.current = setInterval(() => {
        setSessionTime(prev => prev + 1);
        setTotalReadingTime(prev => prev + 1);
      }, 1000);
    } else {
      if (sessionTimerRef.current) {
        clearInterval(sessionTimerRef.current);
      }
    }

    return () => {
      if (sessionTimerRef.current) {
        clearInterval(sessionTimerRef.current);
      }
    };
  }, [isPlaying, isComplete]);

  // Persist total reading time periodically (every 10 seconds)
  useEffect(() => {
    // Fire-and-forget; we also flush on exit/unmount.
    void persistReadingTime(false);
  }, [totalReadingTime, persistReadingTime]);

  // Flush remaining time on unmount
  useEffect(() => {
    return () => {
      void persistReadingTime(true);
    };
  }, [persistReadingTime]);

  // Check if a word ends a sentence
  const isSentenceEnd = (word: string) => {
    return /[.!?]$/.test(word.trim());
  };

  // Calculate current speed based on position within the chunk OR rhythm mode
  const getCurrentSpeed = useCallback(() => {
    // Default safe speed
    const DEFAULT_SPEED = 1.0;

    if (rhythmActive && rhythmSpeeds.length > 0) {
      const currentIndex = getCurrentWordIndex();
      const rhythmSpeed = rhythmSpeedMap.get(currentIndex);
      if (rhythmSpeed !== undefined && Number.isFinite(rhythmSpeed) && rhythmSpeed > 0) {
        const speed = rhythmSpeed * rhythmMultiplier;
        return Number.isFinite(speed) && speed > 0 ? speed : DEFAULT_SPEED;
      }
      // Fall back to default if beyond analyzed range
      return DEFAULT_SPEED * rhythmMultiplier;
    }


    if (accelerationMode) {
      let progressInChunk = 0;
      if (resetInterval === 'end') {
        progressInChunk = getCurrentWordIndex() / Math.max(1, totalWords - 1);
      } else {
        if (chunkLength <= 1) {
          return Number.isFinite(startSpeed) && startSpeed > 0 ? startSpeed : DEFAULT_SPEED;
        }
        progressInChunk = wordInChunkRef.current / Math.max(1, chunkLength - 1);
      }
      
      // Linear interpolation between start and end speed
      const speed = startSpeed + (endSpeed - startSpeed) * progressInChunk;
      return Number.isFinite(speed) && speed > 0 ? speed : DEFAULT_SPEED;
    }

    // Default static speed (use startSpeed as the base)
    return Number.isFinite(startSpeed) && startSpeed > 0 ? startSpeed : DEFAULT_SPEED;
  }, [rhythmActive, rhythmSpeeds.length, rhythmSpeedMap, getCurrentWordIndex, rhythmMultiplier, accelerationMode, totalWords, chunkLength, resetInterval, startSpeed, endSpeed]);

  // Save progress when it changes
  useEffect(() => {
    if (documentId && onProgressChange) {
      onProgressChange(currentParagraph, currentWord);
    }
  }, [currentParagraph, currentWord, documentId, onProgressChange]);

  // Seek to a specific word index
  const seekToIndex = useCallback((targetIndex: number) => {
    if (!parsedText?.paragraphs?.length || !paragraphOffsets.length) return;

    let para = 0;
    // Find the paragraph using binary search (or efficient loop) over offsets
    for (let i = paragraphOffsets.length - 1; i >= 0; i--) {
      if (targetIndex >= paragraphOffsets[i]) {
        para = i;
        break;
      }
    }
    
    // CRITICAL: Clear all active timeouts during a seek.
    // This prevents background timers (like chapter title pauses) from jumping us back.
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (chapterTimeoutRef.current) clearTimeout(chapterTimeoutRef.current);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    
    // Reset state associated with transitions
    setShowingChapterTitle(null);
    setIsComplete(false);

    const word = targetIndex - paragraphOffsets[para];
    
    setPosition({ paragraph: para, word: word });
    positionRef.current = { paragraph: para, word: word };
    sentenceCountRef.current = 0;
    wordInChunkRef.current = 0;

    // Recalculate chunk length for current position
    const currentPara = parsedText.paragraphs[para];
    let count = 0;
    let sentences = 0;
    for (let i = word; i < currentPara.length; i++) {
      count++;
      if (isSentenceEnd(currentPara[i])) {
        sentences++;
        if (sentences >= 3) break;
      }
    }
    setChunkLength(count);
  }, [parsedText.paragraphs, paragraphOffsets]);

  // Attribution Timer Logic
  useEffect(() => {
    if (showingAttribution && isPlaying) {
      const timer = setTimeout(() => {
        setShowingAttribution(false);
      }, 2000);
      return () => clearTimeout(timer);
    }
  }, [showingAttribution, isPlaying]);

  // Auto-complete document when user reaches the end
  useEffect(() => {
    if (isComplete && documentId) {
      console.log('[KineticPlayer] Document completed, marking as finished:', documentId);
      void persistReadingTime(true);
      markDocumentCompleted(documentId, true).catch(err => {
        console.error('[KineticPlayer] Failed to mark document as completed:', err);
      });
    }
  }, [isComplete, documentId, persistReadingTime]);

  const handleProgressBarInteraction = useCallback((e: React.MouseEvent | React.TouchEvent | MouseEvent | TouchEvent) => {
    // Use the cached rect from drag start (avoids null-ref if HUD unmounts mid-drag)
    const rect = dragRectRef.current ?? progressBarRef.current?.getBoundingClientRect();
    if (!rect) return;

    const clientX = 'touches' in e
      ? (e as TouchEvent).touches[0]?.clientX ?? (e as TouchEvent).changedTouches[0]?.clientX
      : (e as MouseEvent).clientX;
    if (clientX === undefined) return;

    const percentage = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const targetIndex = Math.floor(percentage * (totalWords - 1));

    seekToIndex(targetIndex);
  }, [totalWords, seekToIndex]);

  const handleProgressMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    // Cache rect immediately so moves work even if progress bar briefly unmounts during HUD transition
    dragRectRef.current = progressBarRef.current?.getBoundingClientRect() ?? null;
    setIsDragging(true);
    setIsPlaying(false);
    handleProgressBarInteraction(e);
  };

  const handleProgressMouseMove = useCallback((e: MouseEvent) => {
    if (!isDragging) return;
    handleProgressBarInteraction(e as unknown as React.MouseEvent);
  }, [isDragging, handleProgressBarInteraction]);

  const handleProgressMouseUp = useCallback(() => {
    if (isDragging) {
      setIsDragging(false);
      dragRectRef.current = null;
      // Ensure completion state is cleared so the user can resume from the seeked position
      setIsComplete(false);
    }
  }, [isDragging]);

  useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handleProgressMouseMove);
      window.addEventListener('mouseup', handleProgressMouseUp);
      window.addEventListener('touchmove', handleProgressMouseMove as any);
      window.addEventListener('touchend', handleProgressMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleProgressMouseMove);
      window.removeEventListener('mouseup', handleProgressMouseUp);
      window.removeEventListener('touchmove', handleProgressMouseMove as any);
      window.removeEventListener('touchend', handleProgressMouseUp);
    };
  }, [isDragging, handleProgressMouseMove, handleProgressMouseUp]);

  const advanceWord = useCallback(() => {
    // Safety checks: ALWAYS use ref for current position to prevent stale jump issues
    const { paragraph: currentPara, word: currentW } = positionRef.current;
    
    // Safety checks: ensure we have valid data before advancing
    if (!parsedText?.paragraphs?.length) return;

    if (currentPara >= parsedText.paragraphs.length) return;

    const currentParagraphWords = parsedText.paragraphs[currentPara];
    if (!currentParagraphWords?.length) return;

    if (currentW >= currentParagraphWords.length) return;

    const word = currentParagraphWords[currentW];
    if (!word) return;

    // Check if this word ends a sentence
    if (isSentenceEnd(word)) {
      sentenceCountRef.current += 1;
    }

    // Determine reset count based on interval setting
    let resetCount = Infinity;
    if (resetInterval === 'end') {
      resetCount = Infinity; 
    } else if (resetInterval !== 'paragraph') {
      resetCount = parseInt(resetInterval);
    }

    if (currentW === currentParagraphWords.length - 1 && directedExperience?.images?.length) {
      const imageMoment = directedExperience.images.find(
        (image) =>
          image.afterParagraph === currentPara &&
          !!image.url &&
          !shownCreatorImagesRef.current.has(image.id),
      );
      if (imageMoment) {
        shownCreatorImagesRef.current.add(imageMoment.id);
        setIsPlaying(false);
        setShowControls(false);
        setActiveCreatorImage(imageMoment);
        return;
      }
    }

    if (currentW < currentParagraphWords.length - 1) {
      // Reset speed after configured number of sentences
      if (accelerationMode && sentenceCountRef.current >= resetCount && isSentenceEnd(word)) {
        sentenceCountRef.current = 0;
        wordInChunkRef.current = 0;
        // Calculate chunk length for next sentences
        let count = 0;
        let sentences = 0;
        for (let i = currentW + 1; i < currentParagraphWords.length; i++) {
          count++;
          if (isSentenceEnd(currentParagraphWords[i])) {
            sentences++;
            if (sentences >= resetCount) break;
          }
        }
        setChunkLength(count);
      } else {
        wordInChunkRef.current += 1;
      }
      
      const newPos = { paragraph: currentPara, word: currentW + 1 };
      setPosition(newPos);
      positionRef.current = newPos;
      
      // Track words for adaptive speed and session logging
      setWordsReadInSession(prev => prev + 1);
      unloggedWordsRef.current += 1;
    } else if (currentPara < parsedText.paragraphs.length - 1) {
      // Move to next paragraph
      const nextPara = currentPara + 1;

      // Chapter Logic
      let enteringChapterIndex = -1;
      if (isEbook) {
        for (let i = 0; i < chapters.length; i++) {
          if (chapters[i].startParagraph === nextPara && i > lastChapterIndex) {
            enteringChapterIndex = i;
            break;
          }
        }
      }

      if (enteringChapterIndex >= 0) {
        const enteringChapter = chapters[enteringChapterIndex];
        const completedChapterIndex = enteringChapterIndex - 1;
        setIsPlaying(false);
        setShowingChapterTitle(enteringChapter.title);
        setLastChapterIndex(enteringChapterIndex);

        // Prepare next position values for after the summary
        const nextPos = { paragraph: nextPara, word: 0 };
        const nextParagraph = parsedText.paragraphs[nextPara];
        let resetCountVal = 1000;
        if (resetInterval !== 'end' && resetInterval !== 'paragraph') {
          resetCountVal = parseInt(resetInterval);
        }
        let count = 0;
        let sentences = 0;
        for (let i = 0; i < nextParagraph.length; i++) {
          count++;
          if (isSentenceEnd(nextParagraph[i])) {
            sentences++;
            if (sentences >= resetCountVal) break;
          }
        }

        // Fetch AI summary of the completed chapter in background
        const completedChapter = completedChapterIndex >= 0 ? chapters[completedChapterIndex] : null;
        if (completedChapter) {
          try {
            const chapterStart = completedChapter.startParagraph;
            const chapterEnd = enteringChapter.startParagraph;
            const chapterWords = parsedText.paragraphs
              .slice(chapterStart, chapterEnd)
              .flat()
              .join(' ');

            // Fire AI call immediately so it's already in-flight during the 3s title display
            // Use fetch directly — supabase.functions.invoke silently swallows HTTP errors
            const SUPABASE_URL = 'https://pxvnylvkzdcuuauppull.supabase.co';
            const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InB4dm55bHZremRjdXVhdXBwdWxsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njg1MDc5OTQsImV4cCI6MjA4NDA4Mzk5NH0.TuPUGvfnoF8bruTl_TkCm4w0E78R4GAXjb92cIJXI-w';
            const summaryPromise = fetch(`${SUPABASE_URL}/functions/v1/summarize-chapter`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'apikey': SUPABASE_ANON_KEY,
                'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
              },
              body: JSON.stringify({ text: chapterWords, chapterTitle: completedChapter.title }),
            })
              .then(async res => {
                if (!res.ok) {
                  console.error('[ChapterSummary] HTTP error:', res.status, await res.text());
                  return null;
                }
                const json = await res.json();
                console.log('[ChapterSummary] Response:', json);
                return (json?.summary as string | null) ?? null;
              })
              .catch(err => {
                console.error('[ChapterSummary] Network error:', err);
                return null;
              });

            if (chapterTimeoutRef.current) clearTimeout(chapterTimeoutRef.current);

            chapterTimeoutRef.current = setTimeout(() => {
              setShowingChapterTitle(null);

              if (resetInterval !== 'end') {
                sentenceCountRef.current = 0;
                wordInChunkRef.current = 0;
              }

              setPosition(nextPos);
              positionRef.current = nextPos;
              setWordsReadInSession(prev => Math.floor(prev * 0.5));
              setChunkLength(count);

              // Show modal with loading state immediately
              setSummaryChapterTitle(completedChapter.title);
              setChapterSummary(null);
              setShowChapterSummary(true);

              // Populate summary when AI responds
              summaryPromise.then(summary => {
                setChapterSummary(summary ?? 'Summary could not be generated.');
              }).catch(() => {
                // If promise itself errors, close modal and resume
                setShowChapterSummary(false);
                setIsPlaying(true);
              });
            }, 3000);
          } catch {
            // Any synchronous error — fall back to normal chapter transition
            if (chapterTimeoutRef.current) clearTimeout(chapterTimeoutRef.current);
            chapterTimeoutRef.current = setTimeout(() => {
              setShowingChapterTitle(null);
              if (resetInterval !== 'end') {
                sentenceCountRef.current = 0;
                wordInChunkRef.current = 0;
              }
              setPosition(nextPos);
              positionRef.current = nextPos;
              setWordsReadInSession(prev => Math.floor(prev * 0.5));
              setChunkLength(count);
              setIsPlaying(true);
            }, 3000);
          }
        } else {
          // No completed chapter — fall back to original behaviour
          if (chapterTimeoutRef.current) clearTimeout(chapterTimeoutRef.current);
          chapterTimeoutRef.current = setTimeout(() => {
            setShowingChapterTitle(null);
            if (resetInterval !== 'end') {
              sentenceCountRef.current = 0;
              wordInChunkRef.current = 0;
            }
            setPosition(nextPos);
            positionRef.current = nextPos;
            setWordsReadInSession(prev => Math.floor(prev * 0.5));
            setChunkLength(count);
            setIsPlaying(true);
          }, 3000);
        }
      } else {
        // Normal paragraph transition
        const nextPos = { paragraph: nextPara, word: 0 };
        setPosition(nextPos);
        positionRef.current = nextPos;
        
        if (resetInterval !== 'end') {
          sentenceCountRef.current = 0;
          wordInChunkRef.current = 0;
        }

        const nextParagraph = parsedText.paragraphs[nextPara];
        let resetCountVal = 1000;
        if (resetInterval !== 'end' && resetInterval !== 'paragraph') {
          resetCountVal = parseInt(resetInterval);
        }
        
        let count = 0;
        let sentences = 0;
        for (let i = 0; i < nextParagraph.length; i++) {
          count++;
          if (isSentenceEnd(nextParagraph[i])) {
            sentences++;
            if (sentences >= resetCountVal) break;
          }
        }
        setChunkLength(count);
      }
    } else {
      // Finished
      setIsPlaying(false);
      setIsComplete(true);
    }
  }, [parsedText, resetInterval, accelerationMode, isEbook, chapters, lastChapterIndex, directedExperience]);

  useEffect(() => {
    // Clear any existing timeout first
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    // Only play if playing, not complete, and no overlays are showing
    if (!isPlaying || isComplete || showFullText || isNavOpen || showingChapterTitle || showChapterSummary || activeCreatorImage) return;

    // FORCE SYNC ground truth whenever the loop runs/re-runs
    // This ensures that hitting PLAY after a seek always uses the correct state
    positionRef.current = { paragraph: currentParagraph, word: currentWord };

    const para = parsedText.paragraphs[currentParagraph];
    if (!para) return;

    const word = para[currentWord];
    if (!word) return;

    // Get current speed based on paragraph progress or rhythm
    let currentSpeed = getCurrentSpeed();

    // Calculate delay with current speed - ensure it's valid
    let delay = getWordDelay(word, currentSpeed, rhythmActive ? 'rhythm' : 'normal');


    // Sanity check: delay must be a positive finite number
    if (!Number.isFinite(delay) || delay <= 0) {
      delay = 300; // fallback to 300ms
    }

    // Significantly longer pause at paragraph start (only if not rhythm mode)
    if (currentWord === 0 && !rhythmActive) {
      delay = delay * 2.5;
    }

    // Extra pause for emphasis words (only if not rhythm mode).
    // Use the SAME rule as the visual (big) word so emphasized words both look
    // bigger AND linger longer — previously ALL-CAPS / "!" words were rendered
    // large but got no extra time, and quoted/bracketed emphasis words were missed
    // because the strip was weaker than the one used for display.
    if (!rhythmActive && emphasisEnabled) {
      const wordNoPunct = word.replace(/[.,!?;:'"()[\]]/g, '');
      const cleanKey = wordNoPunct.toLowerCase();
      const AUTO_WHISPER = ['whisper', 'whispers', 'mouse', 'mice', 'tiny', 'quiet', 'quietly', 'silence', 'silent', 'soft', 'softly'];
      const isAllCapsWord =
        wordNoPunct.length >= 3 &&
        wordNoPunct === wordNoPunct.toUpperCase() &&
        /[A-Z]/.test(wordNoPunct);
      const hasExclamationWord = word.includes('!');
      const isWhisperWord = whisperedSet.has(cleanKey) || AUTO_WHISPER.includes(cleanKey);
      const isEmphasized = !isWhisperWord && (emphasisSet.has(cleanKey) || isAllCapsWord || hasExclamationWord);
      if (isEmphasized) {
        delay = delay * 1.5;
      }
    }

    if (creatorDefaults?.pace === 'custom') {
      const rule = creatorDefaults.passages?.find(p => p.paragraph === currentParagraph && currentWord >= p.start && currentWord < p.end && para.slice(p.start,p.start+8).join(' ').toLowerCase().startsWith(p.anchor.toLowerCase()));
      if (rule) delay /= Math.max(0.65, Math.min(1.5, rule.speed));
    }
    // Cap maximum delay to prevent freezing / stalling
    delay = Math.min(delay, 2500);

    // Keep the animation duration in sync with the scheduling delay.
    // This prevents the word feeling "late" (long delay but quick animation) or "rushed".
    setCurrentWordDelayMs(delay);

    timeoutRef.current = setTimeout(advanceWord, delay);

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };
  }, [isPlaying, currentParagraph, currentWord, getCurrentSpeed, advanceWord, parsedText.paragraphs, isComplete, emphasisSet, whisperedSet, showFullText, isNavOpen, rhythmActive, emphasisEnabled, showingChapterTitle, showChapterSummary, activeCreatorImage, creatorDefaults]);

  useEffect(() => {
    if (!directedExperience?.images?.length || activeCreatorImage) return;
    const openingImage = directedExperience.images.find(
      (image) => image.afterParagraph === -1 && !!image.url && !shownCreatorImagesRef.current.has(image.id),
    );
    if (!openingImage) return;
    shownCreatorImagesRef.current.add(openingImage.id);
    setIsPlaying(false);
    setShowControls(false);
    setActiveCreatorImage(openingImage);
  }, [directedExperience, activeCreatorImage]);

  const handleCreatorImageContinue = useCallback((e: React.PointerEvent) => {
    e.stopPropagation();
    if (!activeCreatorImage) return;

    const boundary = activeCreatorImage.afterParagraph;
    const nextAtSameBoundary = directedExperience?.images?.find(
      (image) =>
        image.afterParagraph === boundary &&
        !!image.url &&
        !shownCreatorImagesRef.current.has(image.id),
    );

    if (nextAtSameBoundary) {
      shownCreatorImagesRef.current.add(nextAtSameBoundary.id);
      setActiveCreatorImage(nextAtSameBoundary);
      setIsPlaying(false);
      return;
    }

    setActiveCreatorImage(null);
    setShowControls(false);

    if (boundary < 0) {
      setIsPlaying(true);
      return;
    }

    advanceWord();
    setIsPlaying(true);
  }, [activeCreatorImage, directedExperience, advanceWord]);

  const handleMouseMove = useCallback(() => {
    setShowControls(true);

    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }

    if ((isPlaying || pageMode) && !showSettingsPopover && !musicMenuOpen && !isNavOpen && !showFullText) {
      controlsTimeoutRef.current = setTimeout(() => {
        setShowControls(false);
        setPageGlassMode(false);
      }, 3000);
    }
  }, [isPlaying, pageMode, showSettingsPopover, musicMenuOpen, isNavOpen, showFullText]);

  // Enter fullscreen
  const enterFullscreen = useCallback(async () => {
    if (Capacitor.isNativePlatform()) {
      return;
    }
    try {
      if (containerRef.current && document.fullscreenEnabled) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      }
    } catch (err) {
      console.log('Fullscreen not available');
    }
  }, []);

  // Exit fullscreen
  const exitFullscreen = useCallback(async () => {
    if (Capacitor.isNativePlatform()) {
      return;
    }
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch (err) {
      console.log('Could not exit fullscreen');
    }
  }, []);

  // Listen for fullscreen changes
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
      if (!document.fullscreenElement) {
        // Exited fullscreen - pause and show controls
        setShowControls(true);
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      // Stop atmosphere on cleanup
      if (atmosphereAudioRef.current) {
        atmosphereAudioRef.current.pause();
      }

    };
  }, []);

  // Toggle native status bar based on playing state
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      if (isPlaying || activeCreatorImage) {
        void StatusBar.hide().catch(err => console.log('Could not hide status bar', err));
      } else {
        void StatusBar.show().catch(err => console.log('Could not show status bar', err));
      }
    }
  }, [isPlaying, activeCreatorImage]);

  // Ensure status bar is shown on unmount
  useEffect(() => {
    return () => {
      if (Capacitor.isNativePlatform()) {
        void StatusBar.show().catch(err => console.log('Could not restore status bar', err));
      }
    };
  }, []);

  // Auto-hide the controls/HUD.
  // Re-runs on play-state AND on every menu open/close so the timer always re-arms.
  // Previously it only depended on `isPlaying`; the settings popover doesn't pause
  // the reader, so closing it never restarted the hide timer and the controls stuck
  // visible until the next pause/play cycle. Now: while a menu is open we keep the
  // controls up; when it closes we re-arm the 3s hide — while playing, and also just
  // after a menu closes even if paused — so menus no longer "stick".
  useEffect(() => {
    const anyMenuOpen =
      showSettingsPopover || showFullText || isNavOpen || musicMenuOpen || !!showingChapterTitle || !!activeCreatorImage;
    const menuJustClosed = prevMenuOpenRef.current && !anyMenuOpen;
    prevMenuOpenRef.current = anyMenuOpen;

    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
      controlsTimeoutRef.current = null;
    }

    // Page Reader opens with only its corner menu button, not the player HUD.
    if (pageMode) {
      if (anyMenuOpen) setShowControls(true);
      if (!anyMenuOpen && isPlaying) {
        controlsTimeoutRef.current = setTimeout(() => {
          setShowControls(false);
          setPageGlassMode(false);
        }, 3000);
      }
    } else {
      setShowControls(true);
      if (!anyMenuOpen && (isPlaying || menuJustClosed)) {
        controlsTimeoutRef.current = setTimeout(() => {
          setShowControls(false);
        }, 3000);
      }
    }

    return () => {
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
    };
  }, [isPlaying, pageMode, showSettingsPopover, showFullText, isNavOpen, musicMenuOpen, showingChapterTitle, activeCreatorImage]);

  // Tap to toggle play/pause
  const handleScreenTap = useCallback(async (e: React.MouseEvent) => {
    if (showingChapterTitle || activeCreatorImage || pageMode) return;

    // Don't toggle if clicking on controls or progress bar
    const target = e.target as HTMLElement;
    if (target.closest('.controls-panel') || target.closest('.progress-bar-container')) {
      return;
    }

    // If a settings or music menu is open, don't toggle play —
    // button clicks inside the popover still fire their own handlers,
    // this just prevents them from also toggling the reader.
    if (showSettingsPopover || musicMenuOpen) {
      return;
    }

    if (isComplete) {
      handleRestart();
      return;
    }

    const newPlaying = !isPlaying;
    setIsPlaying(newPlaying);

    // If pausing — show controls immediately on the same tap, not after a re-render cycle
    if (!newPlaying) {
      setShowControls(true);
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
      // Log session immediately upon pause
      void persistReadingTime(true);
    }

    // Enter fullscreen when starting to play
    if (newPlaying && !isFullscreen) {
      await enterFullscreen();
    }
  }, [isComplete, isPlaying, isFullscreen, enterFullscreen, showingChapterTitle, showSettingsPopover, musicMenuOpen, activeCreatorImage, pageMode]);

  const handlePlayPause = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isComplete) {
      handleRestart();
      return;
    }
    if (pageMode && !pagePlaybackEnabled) return;
    const newPlaying = !isPlaying;
    setIsPlaying(newPlaying);
    if (pageMode) {
      // Play and pause both leave just the small ellipsis available.
      // Only the ellipsis button can reveal the reader's control panels.
      setPageGlassMode(false);
      setShowControls(false);
    }

    // Enter fullscreen when starting to play
    if (newPlaying && !isFullscreen) {
      await enterFullscreen();
    }
  };

  const handleRestart = () => {
    const startPos = { paragraph: 0, word: 0 };
    setPosition(startPos);
    positionRef.current = startPos;
    sentenceCountRef.current = 0;
    wordInChunkRef.current = 0;
    setIsComplete(false);
    setIsPlaying(false);
    setSessionTime(0);
    setWordsReadInSession(0);
    
    // Calculate initial chunk length
    const firstParagraph = parsedText.paragraphs[0];
    let count = 0;
    let sentences = 0;
    for (let i = 0; i < firstParagraph.length; i++) {
      count++;
      if (isSentenceEnd(firstParagraph[i])) {
        sentences++;
        if (sentences >= 3) break;
      }
    }
    setChunkLength(count);
  };

  // Rewind 2 sentences
  const handleRewind = useCallback(() => {
    const currentIndex = getCurrentWordIndex();
    const rewindTo = getRewindPosition(currentIndex, sentenceBoundaries, 2);
    seekToIndex(rewindTo);
  }, [getCurrentWordIndex, sentenceBoundaries, seekToIndex]);

  // Navigate to a specific word index (for chapter navigation)
  const handleChapterNavigate = useCallback((wordIndex: number) => {
    seekToIndex(wordIndex);
    setIsPlaying(false);
  }, [seekToIndex]);

  useEffect(() => {
    // Safety check: ensure parsedText is valid
    if (!parsedText?.paragraphs?.length) return;

    // Calculate initial chunk length on mount (only if no initial progress)
    if (!initialProgress) {
      const firstParagraph = parsedText.paragraphs[0];
      if (firstParagraph?.length) {
        let resetCount = Infinity;
        if (resetInterval === 'end') {
          resetCount = Infinity;
        } else if (resetInterval !== 'paragraph') {
          resetCount = parseInt(resetInterval);
        }
        let count = 0;
        let sentences = 0;
        for (let i = 0; i < firstParagraph.length; i++) {
          count++;
          if (isSentenceEnd(firstParagraph[i])) {
            sentences++;
            if (sentences >= resetCount) break;
          }
        }
        setChunkLength(count);
      }
    }

    // Start playing automatically after a short delay (rhythm is already analyzed synchronously)
    let isMounted = true;
    const timer = setTimeout(() => {
      if (isMounted && !activeCreatorImage && !pageModeRef.current) {
        // Restored Page Reader starts paused, with clear text and an ellipsis.
        // KiNetic retains its existing automatic-start behaviour.
        setIsPlaying(true);
      }
    }, 300); // Faster start since rhythm is instant now
    return () => {
      isMounted = false;
      clearTimeout(timer);
      if (chapterTimeoutRef.current) {
        clearTimeout(chapterTimeoutRef.current);
      }
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Empty deps - only run once on mount

  // Calculate current speed for display
  const displaySpeed = getCurrentSpeed();

  // In focus mode, minimal controls (Back + Eye) are ALWAYS visible
  // so user can exit focus mode any time. Full HUD only when showControls & not focus.
  const isHudVisible = (showControls || isDragging) && (!focusMode || pageMode);
  const minimalControlsVisible = focusMode && !pageMode;

  // Error state: if parsedText is invalid, show error and back button
  if (!isValidText) {
    return (
      <div className="fixed inset-0 bg-background flex items-center justify-center">
        <div className="text-center p-8">
          <p className="text-lg text-destructive mb-4">Unable to load text</p>
          <button
            onClick={() => {
              void persistReadingTime(true);
              onBack();
            }}
            className="control-button"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <motion.div
      ref={containerRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className={`fixed inset-0 h-[100dvh] w-screen flex items-center justify-center overflow-hidden cursor-pointer transition-all duration-700 bg-background ${initialView ? (guideDark ? 'dark' : 'guide-light') : ''} ${pageMode ? 'touch-auto' : 'touch-none'} z-50`}
      onMouseMove={pageMode ? undefined : handleMouseMove}
      onPointerUp={handleScreenTap}
    >
      {/* Creator image moment — edge-to-edge, ORBIT-style cover crop */}
      <AnimatePresence>
        {activeCreatorImage && (
          <motion.div
            key={activeCreatorImage.id}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
            className="absolute inset-0 z-[90] bg-black overflow-hidden touch-manipulation"
            onPointerUp={handleCreatorImageContinue}
          >
            <motion.img
              src={activeCreatorImage.url}
              alt={activeCreatorImage.alt || ''}
              initial={{ scale: 1.015, opacity: 0.98 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.32, ease: 'easeOut' }}
              draggable={false}
              className="absolute inset-0 h-full w-full object-cover select-none pointer-events-none"
              style={{ objectPosition: `${activeCreatorImage.focalX}% 50%` }}
            />

            <div className="absolute inset-x-0 bottom-[max(2.6rem,env(safe-area-inset-bottom,0px))] flex items-center justify-center text-white pointer-events-none">
              <motion.span
                initial={{ opacity: 0 }}
                animate={{ opacity: [0.18, 0.82, 0.18] }}
                transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
                className="text-[9px] font-mono tracking-[0.28em] uppercase text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)]"
              >
                Tap to continue TXT
              </motion.span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Attribution Splash Overlay */}
      <AnimatePresence>
        {showingAttribution && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-[60] bg-black flex flex-col items-center justify-center p-8 text-center"
            onClick={(e) => {
              e.stopPropagation();
              setIsPlaying(!isPlaying);
            }}
          >
            <div className="max-w-2xl space-y-6">
              <h2 className="text-3xl md:text-5xl font-display uppercase leading-none tracking-wide text-foreground">
                Written by <span className="text-primary">{attribution?.author}</span>
              </h2>
              <p className="text-muted-foreground text-xl font-display tracking-wide uppercase">
                Originally published by {attribution?.source || 'The Conversation'}.
              </p>
              <p className="text-xs text-muted-foreground/60 uppercase tracking-widest mt-8 font-mono">
                {attribution?.source === 'Wikinews'
                  ? 'Republished under CC BY 2.5.'
                  : attribution?.source === 'Global Voices'
                    ? 'Republished under CC BY 3.0.'
                    : 'Republished under CC BY-ND.'} No changes have been made to the text.
              </p>

              {!isPlaying && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="mt-12 flex flex-col items-center gap-2"
                >
                  <div className="w-12 h-12 rounded-full bg-primary/20 flex items-center justify-center">
                    <Pause className="w-6 h-6 text-primary" />
                  </div>
                  <span className="text-xs uppercase tracking-widest text-primary font-medium">Paused</span>
                  <span className="text-[10px] uppercase tracking-widest text-muted-foreground/60 mt-2">Tap to read</span>
                </motion.div>
              )}

              {isPlaying && (
                <div className="mt-8 text-[10px] uppercase tracking-[0.2em] text-muted-foreground/40 animate-pulse">
                  Starting in 2 seconds...
                </div>
              )}
            </div>

            {/* Invisible Tracking Pixel */}
            {attribution?.pixelUrl && (
              <img src={attribution.pixelUrl} alt="" className="w-[1px] h-[1px] opacity-0 absolute pointer-events-none" />
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Chapter Title Overlay */}
      <AnimatePresence>
        {showingChapterTitle && !showingAttribution && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.1 }}
            transition={{ duration: 0.5, ease: [0.34, 1.56, 0.64, 1] }}
            className="absolute inset-0 z-50 flex items-center justify-center px-8 bg-background"
          >
            <motion.h1
              initial={{ y: 20, filter: 'blur(10px)' }}
              animate={{ y: 0, filter: 'blur(0px)' }}
              className="font-display text-center leading-tight max-w-5xl px-4 text-foreground"
              style={{
                fontSize: `calc(3rem * 1.5 * var(--text-size-multiplier, 1))`,
              }}
            >
              {showingChapterTitle}
            </motion.h1>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Chapter Summary Modal */}
      <AnimatePresence>
        {showChapterSummary && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-[70] flex items-center justify-center p-6 bg-black/80 backdrop-blur-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-sm bg-zinc-900 border border-white/10 rounded-2xl overflow-hidden shadow-2xl"
            >
              {/* Header */}
              <div className="px-6 pt-7 pb-4">
                {summaryChapterTitle && (
                  <p className="text-[10px] font-mono tracking-[0.2em] uppercase text-white/30 mb-2">
                    Chapter Summary
                  </p>
                )}
                <h2 className="font-display text-lg uppercase tracking-wide leading-tight text-white">
                  {summaryChapterTitle || 'Chapter Complete'}
                </h2>
              </div>

              {/* Divider */}
              <div className="h-px bg-white/8 mx-6" />

              {/* Summary Body */}
              <div className="px-6 py-5">
                {chapterSummary ? (
                  <p className="text-sm text-white/70 leading-relaxed">
                    {chapterSummary}
                  </p>
                ) : (
                  <div className="space-y-2 py-1">
                    <div className="h-3 bg-white/10 rounded-full animate-pulse w-full" />
                    <div className="h-3 bg-white/10 rounded-full animate-pulse w-5/6" />
                    <div className="h-3 bg-white/10 rounded-full animate-pulse w-4/5" />
                    <div className="h-3 bg-white/10 rounded-full animate-pulse w-3/4" />
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="px-6 pb-7 pt-1">
                <button
                  onClick={() => {
                    setShowChapterSummary(false);
                    setChapterSummary(null);
                    setSummaryChapterTitle(null);
                    setIsPlaying(true);
                  }}
                  className="w-full h-12 rounded-xl bg-white text-black text-sm font-bold tracking-tight hover:bg-white/90 active:scale-[0.98] transition-all"
                >
                  Continue Reading
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>



      {/* Word Display */}
      {!pageMode && (
      <div className="relative z-10 flex items-center justify-center px-4 sm:px-8 h-[25vh] min-h-[160px]">
        {targetMode && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            {/* Top Anchor - Adjusted for better sight alignment */}
            <div
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-[64px] w-0.5 h-10 opacity-90 transition-colors duration-300"
              style={{ backgroundColor: targetColor }}
            />
            {/* Bottom Anchor - Adjusted for better sight alignment */}
            <div
              className="absolute top-1/2 left-1/2 -translate-x-1/2 translate-y-[24px] w-0.5 h-10 opacity-90 transition-colors duration-300"
              style={{ backgroundColor: targetColor }}
            />
          </div>
        )}

        <AnimatePresence mode="wait">
          {!showingChapterTitle && (
            <motion.div
              ref={wordRef}
              key={`${currentParagraph}-${currentWord}`}
              initial={isDragging ? { opacity: 1 } : { opacity: 0 }}
              animate={isDragging 
                ? { opacity: 1 }
                : (targetMode
                  ? { opacity: 1 }
                  : { opacity: isWhisperedWord ? 0.6 : 1 }
                )
              }
              exit={isDragging 
                ? { opacity: 0, transition: { duration: 0 } }
                : { opacity: 0, transition: { duration: 0.05 } }
              }
              transition={isDragging 
                ? { duration: 0 }
                : (targetMode
                  ? { duration: Math.min(0.15, (currentWordDelayMs / 1000) * 0.3), ease: "easeOut" }
                  : {
                    duration: Math.min(0.2, (currentWordDelayMs / 1000) * 0.4),
                    ease: "easeOut"
                  }
                )
              }
              className={`kinetic-word select-none w-full flex items-center justify-center ${cleanWord.includes('kin-txt') || cleanWord === 'kin-txt'
                ? 'text-foreground'
                : `font-display ${isWhisperedWord && !targetMode ? 'text-muted-foreground/60 italic' : ''}`
                }`}
              style={{
                fontSize: targetMode
                  ? `calc(2.9rem * var(--text-size-multiplier, 1))` // Match normal text size in Target Mode
                  : `calc(${emphasisEnabled && (cleanWord.includes('kin-txt') || cleanWord === 'kin-txt') ? '6rem' :
                    isEmphasisWord ? '6rem' :
                      isWhisperedWord ? '2.4rem' : '2.9rem'
                  } * var(--text-size-multiplier, 1))`,
              }}
            >
              {cleanWord.includes('kin-txt') || cleanWord === 'kin-txt' ? (
                // Center the special branding by aligning 'i' to center
                <div className="flex w-full items-center justify-center h-full">
                  <div className="flex-1 text-right whitespace-nowrap">K</div>
                  <div className="text-red-500 shrink-0 min-w-[0.4em] text-center px-[1px]">i</div>
                  <div className="flex-1 text-left whitespace-nowrap">N-TXT</div>
                </div>
              ) : targetMode ? (
                (() => {
                  const safeWord = currentDisplayWord || '';
                  const orpIndex = getORPIndex(safeWord);
                  const prefix = safeWord.substring(0, orpIndex);
                  const focalChar = safeWord[orpIndex] || '';
                  const suffix = safeWord.substring(orpIndex + 1);

                  return (
                    <div className="w-full grid grid-cols-[1fr_auto_1fr] items-baseline">
                      <span className="text-right whitespace-pre">{prefix}</span>
                      <span className="text-center font-bold min-w-[1ch] transition-colors duration-300" style={{ color: targetColor }}>{focalChar}</span>
                      <span className="text-left whitespace-pre">{suffix}</span>
                    </div>
                  );
                })()
              ) : (
                currentDisplayWord
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      )}

      {/* Progress Bar - Seekable */}
      <AnimatePresence>
        {isHudVisible && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.3 }}
            ref={progressBarRef}
            className="progress-bar-container absolute left-0 right-0 z-40 flex items-end justify-center px-6 pb-2 cursor-pointer group"
            style={{ bottom: 'env(safe-area-inset-bottom, 20px)' }}
            onMouseDown={handleProgressMouseDown}
            onTouchStart={(e) => {
              e.stopPropagation();
              // Cache rect immediately so subsequent touchmove events work even if HUD transitions
              dragRectRef.current = progressBarRef.current?.getBoundingClientRect() ?? null;
              setIsDragging(true);
              setIsPlaying(false);
              handleProgressBarInteraction(e);
            }}
          >
            {/* Track background */}
            <div className="relative w-full h-1.5 bg-muted/30 rounded-full">
              {/* Progress fill */}
              <motion.div
                className="absolute top-0 left-0 h-full bg-foreground rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${progress}%` }}
                transition={{ duration: isDragging ? 0 : 0.1 }}
              />

              {/* Handle Container - Moves with progress */}
              <motion.div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-10"
                style={{ left: `${progress}%` }}
                animate={{ scale: isDragging ? 1.1 : 1 }}
                transition={{ duration: 0.1 }}
              >
                {/* Handle Dot */}
                <div className="w-5 h-5 bg-foreground rounded-full shadow-lg border-2 border-background" />

                {/* Percentage Label - Floating above (Always visible) */}
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 bg-primary/90 text-primary-foreground text-[10px] font-bold px-2 py-0.5 rounded backdrop-blur-md whitespace-nowrap pointer-events-none shadow-sm">
                  {Math.round(progress)}%
                  {/* Triangle */}
                  <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-[1px] border-4 border-transparent border-t-primary/90" />
                </div>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Chapter Navigation - uses toolbar button (no floating toggle) */}
      {
        isHudVisible && (
          <ChapterNavigation
            chapters={chapters}
            currentWordIndex={getCurrentWordIndex()}
            totalWords={totalWords}
            isOpen={isNavOpen}
            onToggle={() => setIsNavOpen(!isNavOpen)}
            onNavigate={handleChapterNavigate}
            showToggle={false}
          />
        )
      }

      {/* Controls Overlay */}
      <AnimatePresence>
        {isHudVisible && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="absolute inset-0 z-20 pointer-events-none"
          >
            {initialView ? <button type="button" className="controls-panel pointer-events-auto absolute right-4 z-30 toolbar-button" style={{ top: 'calc(1rem + env(safe-area-inset-top, 0px))' }} aria-label={guideDark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={e => { e.stopPropagation(); setGuideDark(v => !v); }}>{guideDark ? '☀' : '☾'}</button> : <ThemeToggle className="controls-panel pointer-events-auto absolute right-4 z-30 toolbar-button" />}
            {/* Top-left Controls (aligned) */}
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="controls-panel pointer-events-auto absolute left-4 flex items-center gap-2 sm:gap-3"
              style={{ top: 'calc(1rem + env(safe-area-inset-top, 0px))' }}
            >
              {/* Back Button */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  void persistReadingTime(true);
                  onBack();
                }}
                className="toolbar-button"
                title="Back"
              >
                <ChevronLeft className="w-4 h-4 sm:w-6 sm:h-6" />
              </button>

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsPlaying(false);
                  setPageGlassMode(false);
                  setShowSettingsPopover(false);
                  setMusicMenuOpen(false);
                  setIsNavOpen(false);
                  setFocusMode(false);
                  // Keep the saved Page Play Mode choice when switching views.
                  setPageMode(value => !value);
                  setShowControls(false);
                  void enterFullscreen();
                }}
                className="toolbar-button"
                title={pageMode ? "Kinetic view" : "Page reading"}
                aria-label={pageMode ? "Kinetic view" : "Page reading"}
                aria-pressed={pageMode}
              >
                {pageMode
                  ? <FastForward className="w-4 h-4 sm:w-6 sm:h-6" />
                  : <BookOpen className="w-4 h-4 sm:w-6 sm:h-6" />}
              </button>

              {/* Full Text View Button */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsPlaying(false);
                  setShowFullText(true);
                }}
                className="toolbar-button"
                title="View full text"
                aria-label="Full text view"
              >
                <Type className="w-4 h-4 sm:w-6 sm:h-6" />
              </button>

              {/* Chapter Navigation Button */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsPlaying(false);
                  if (pageMode) setPageGlassMode(true);
                  setIsNavOpen((v) => !v);
                }}
                className="toolbar-button"
                title="Chapter navigation"
              >
                <svg
                  className="w-4 h-4 sm:w-6 sm:h-6"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <line x1="8" y1="6" x2="21" y2="6" />
                  <line x1="8" y1="12" x2="21" y2="12" />
                  <line x1="8" y1="18" x2="21" y2="18" />
                  <line x1="3" y1="6" x2="3.01" y2="6" />
                  <line x1="3" y1="12" x2="3.01" y2="12" />
                  <line x1="3" y1="18" x2="3.01" y2="18" />
                </svg>
              </button>

              {/* Focus Mode Toggle */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setFocusMode(!focusMode);
                }}
                className={`toolbar-button transition-all duration-300 ${focusMode ? "ring-2 ring-primary" : ""
                  }`}
                title={focusMode ? "Exit focus mode" : "Focus mode: hide controls for immersive reading"}
              >
                <Eye className={`w-4 h-4 sm:w-6 sm:h-6 ${focusMode ? "text-primary" : ""}`} />
              </button>
            </motion.div>

            {/* Combined Indicators Panel (Speed + Duration) */}
            {(!pageMode || pagePlaybackEnabled) && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              className="controls-panel reader-indicators pointer-events-auto absolute flex items-start gap-2 sm:gap-4"
            >
              {/* Speed Indicator */}
              <div className="glass-panel px-2 py-1 sm:px-4 sm:py-2 flex items-center justify-center min-h-[3rem] w-[140px] sm:w-[180px]">
                <span className="text-[10px] sm:text-sm text-muted-foreground mr-1">
                  {rhythmActive ? 'Rhythm: ' : 'Speed: '}
                </span>
                <span className="text-xs sm:text-sm font-medium">{Math.round(displaySpeed * 200)} WPM</span>
              </div>

              {/* Duration Timer */}
              <div className="glass-panel px-3 py-2 flex items-center gap-2 w-[140px] sm:w-[180px]">
                <Clock className="w-4 h-4 text-muted-foreground shrink-0" />
                <div className="text-xs">
                  <div className="text-muted-foreground whitespace-nowrap">Session: <span className="text-foreground font-medium tabular-nums">{formatTime(sessionTime)}</span></div>
                  <div className="text-muted-foreground whitespace-nowrap">Total: <span className="text-foreground font-medium tabular-nums">{formatTime(totalReadingTime)}</span></div>
                </div>
              </div>
            </motion.div>
            )}

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="controls-panel pointer-events-auto absolute left-4 right-4 sm:left-1/2 sm:-translate-x-1/2 sm:w-auto" style={{ bottom: 'calc(3.5rem + env(safe-area-inset-bottom, 0px))' }}
            >
              <div className="glass-panel p-2 sm:p-4 flex flex-col gap-2 sm:gap-4">
                {pageMode && (
                  <div className="flex items-center justify-between gap-3 px-2 py-1">
                    <div>
                      <div className="text-xs font-semibold">Play Mode</div>
                      <div className="text-[10px] text-muted-foreground">{pagePlaybackEnabled ? 'Rhythm following on' : 'Off — static ebook'}</div>
                    </div>
                    <button type="button" role="switch" aria-label="Play Mode" aria-checked={pagePlaybackEnabled}
                      onClick={(e) => { e.stopPropagation(); setPagePlaybackEnabled(v => !v); setIsPlaying(false); }}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${pagePlaybackEnabled ? 'bg-primary' : 'bg-muted'}`}>
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${pagePlaybackEnabled ? 'translate-x-6' : 'translate-x-1'}`} />
                    </button>
                  </div>
                )}
                {/* Playback Controls */}
                <div className="flex items-center justify-center gap-1.5 sm:gap-4">
                  {(!pageMode || pagePlaybackEnabled) && (
                  <>
                  {/* Rewind 2 sentences */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRewind();
                    }}
                    className="p-1.5 sm:p-3 rounded-xl hover:bg-secondary transition-colors"
                    title="Rewind 2 sentences"
                  >
                    <Rewind className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
                  </button>

                  {/* Play/Pause */}
                  <button
                    onClick={handlePlayPause}
                    aria-label={isPlaying ? "Pause" : "Play"}
                    className="w-9 h-9 sm:w-12 sm:h-12 rounded-full bg-foreground text-background flex items-center justify-center hover:opacity-90 transition-opacity"
                  >
                    {isPlaying ? (
                      <Pause className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
                    ) : (
                      <Play className="w-3.5 h-3.5 sm:w-5 sm:h-5 ml-0.5" />
                    )}
                  </button>

                  {/* Restart */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRestart();
                    }}
                    className="p-1.5 sm:p-3 rounded-xl hover:bg-secondary transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
                  </button>
                  </>
                  )}

                  {/* Divider */}
                  <div className="w-px h-6 sm:h-8 bg-border" />

                  {/* Rhythm Presets - Hidden on very small screens, use settings instead */}
                  {(!pageMode || pagePlaybackEnabled) && (
                  <div className="hidden xs:flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    {(['slower', 'normal', 'faster'] as const).map((preset) => (
                      <button
                        key={preset}
                        onClick={() => {
                          if (pageMode) {
                            setPageRhythmPreset(preset);
                          } else {
                            setRhythmPreset(preset);
                            if (!rhythmMode) setRhythmMode(true);
                          }
                        }}
                        className={`px-1.5 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[0.65em] sm:text-[0.8em] font-medium transition-colors capitalize ${rhythmActive && activeRhythmPreset === preset
                          ? 'bg-primary text-primary-foreground'
                          : 'hover:bg-secondary text-muted-foreground'
                          }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  )}

                  {/* Share Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onShare?.();
                    }}
                    className="p-1.5 sm:p-3 rounded-xl transition-colors hover:bg-secondary text-muted-foreground hover:text-foreground"
                    title="Share with KiN"
                  >
                    <Share2 className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
                  </button>

                  {/* Settings Button */}
                  <Popover open={showSettingsPopover} onOpenChange={(open) => {
                    if (!open) {
                      justClosedMenuRef.current = true;
                      setPageGlassMode(false);
                    } else if (pageMode) {
                      setIsPlaying(false);
                      setPageGlassMode(true);
                    }
                    setShowSettingsPopover(open);
                  }}>
                    <PopoverTrigger asChild>
                      <button
                        onClick={(e) => e.stopPropagation()}
                        className={`p-1.5 sm:p-3 rounded-xl transition-colors ${showSettingsPopover ? 'bg-secondary' : 'hover:bg-secondary'
                          }`}
                        title="Reader settings"
                      >
                        <Settings className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent
                      className="w-72 sm:w-80 max-h-[75dvh] overflow-y-auto overscroll-contain touch-pan-y"
                      side="top"
                      align="end"
                      onClick={(e) => e.stopPropagation()}
                      onPointerDownOutside={e => {
                        // Swipes across the backdrop should not dismiss the settings panel.
                        if (pageMode) e.preventDefault();
                      }}
                      container={containerRef.current}
                    >
                      <div className="space-y-4">
                        {pageMode && (
                          <div className="flex justify-center py-1 touch-none cursor-grab"
                            role="button" tabIndex={0} aria-label="Swipe down or press to close settings"
                            onTouchStart={onMenuHandleTouchStart}
                            onTouchEnd={e => onMenuHandleTouchEnd(e, () => { setShowSettingsPopover(false); setPageGlassMode(false); })}
                            onClick={() => { setShowSettingsPopover(false); setPageGlassMode(false); }}
                            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setShowSettingsPopover(false); setPageGlassMode(false); } }}>
                            <span className="h-1.5 w-12 rounded-full bg-muted-foreground/50" />
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-3">
                          <div className="font-medium text-sm">Reader Settings</div>
                          {pageMode && (
                            <button type="button" className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-secondary hover:bg-secondary/80"
                              onClick={() => { setShowSettingsPopover(false); setPageGlassMode(false); }}>
                              Done
                            </button>
                          )}
                        </div>
                        {onDirectionChange && <div className="space-y-2">
                          <div className="text-xs text-muted-foreground">Reading experience</div>
                          <div className="flex gap-2">{(['author','personal'] as const).map(choice => <button key={choice} type="button" aria-pressed={authorDirected === (choice === 'author')} className={`flex-1 rounded-lg px-3 py-2 text-xs ${authorDirected === (choice === 'author') ? 'bg-primary text-primary-foreground' : 'bg-secondary'}`} onClick={() => {
                            const personal = loadSettings();
                            const d = choice === 'author' ? directedExperience?.defaults : undefined;
                            setIsPlaying(false);
                            setPageMode(d?.view === 'page' || (d?.view !== 'word' && personal.pageMode === true));
                            setRhythmMode(d?.style && d.style !== 'reader' ? d.style === 'rhythm' : personal.rhythmMode ?? true);
                            setAccelerationMode(d?.style && d.style !== 'reader' ? d.style === 'acceleration' : personal.accelerationMode ?? false);
                            setTargetMode(d?.style && d.style !== 'reader' ? d.style === 'target' : personal.targetMode ?? false);
                            setStartSpeed(personal.startSpeed ?? 0.5);
                            setEndSpeed(personal.endSpeed ?? 1.4);
                            setRhythmPreset(personal.rhythmPreset ?? 'normal');
                            setPageRhythmPreset(personal.pageRhythmPreset ?? 'normal');
                            setPageGlassMode(false);
                            setShowSettingsPopover(false);
                            onDirectionChange(choice);
                          }}>{choice === 'author' ? "Author's settings" : 'My settings'}</button>)}</div>
                        </div>}
                        <div className="space-y-2">
                          <div className="text-xs text-muted-foreground">Reading view</div>
                          <div className="flex gap-2">
                            {[false, true].map(isPage => (
                              <button key={String(isPage)} aria-pressed={pageMode === isPage}
                                onClick={() => {
                                  setIsPlaying(false);
                                  setPageGlassMode(false);
                                  setFocusMode(false);
                                  // Changing views must not erase Page Reader settings.
                                  setPageMode(isPage);
                                  setShowSettingsPopover(false);
                                  setShowControls(!isPage);
                                  void enterFullscreen();
                                }}
                                className={`flex-1 px-3 py-2 rounded-lg text-xs font-medium ${pageMode === isPage ? 'bg-primary text-primary-foreground' : 'bg-secondary hover:bg-secondary/80'}`}>
                                {isPage ? 'Page reading' : 'Kinetic'}
                              </button>
                            ))}
                          </div>
                        </div>
                        {pageMode && (
                          <div className="flex items-center justify-between gap-3 border-t border-border/50 pt-3">
                            <div>
                              <div className="text-sm font-semibold">Play Mode</div>
                              <div className="text-xs text-muted-foreground">Follow words with Rhythm, or read normally</div>
                            </div>
                            <button type="button" role="switch" aria-label="Play Mode" aria-checked={pagePlaybackEnabled}
                              onClick={() => { setPagePlaybackEnabled(v => !v); setIsPlaying(false); }}
                              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${pagePlaybackEnabled ? 'bg-primary' : 'bg-muted'}`}>
                              <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${pagePlaybackEnabled ? 'translate-x-6' : 'translate-x-1'}`} />
                            </button>
                          </div>
                        )}
                        {pageMode && (
                          <div className="space-y-2">
                            <div className="text-xs text-muted-foreground">Page layout</div>
                            <div className="flex gap-2">
                              {(['pages', 'scroll'] as const).map(layout => (
                                <button key={layout} aria-pressed={pageLayout === layout}
                                  onClick={() => setPageLayout(layout)}
                                  className={`flex-1 px-3 py-2 rounded-lg text-xs font-medium ${pageLayout === layout ? 'bg-primary text-primary-foreground' : 'bg-secondary hover:bg-secondary/80'}`}>
                                  {layout === 'pages' ? 'Pages' : 'Scroll'}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {!pageMode && <>
                        {/* Mode Toggle */}
                        <div className="space-y-2">
                          <div className="text-xs text-muted-foreground">Mode</div>
                          <div className="flex gap-2">
                            <button
                              onClick={() => {
                                setRhythmMode(true);
                                setAccelerationMode(false);
                              }}
                              className={`flex-1 px-3 py-2 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5 ${rhythmMode
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-secondary hover:bg-secondary/80'
                                }`}
                            >
                              Rhythm
                            </button>
                            <button
                              onClick={() => {
                                setRhythmMode(false);
                                setAccelerationMode(true);
                              }}
                              className={`flex-1 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${!rhythmMode && accelerationMode
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-secondary hover:bg-secondary/80'
                                }`}
                            >
                              Accelerate
                            </button>
                            <button
                              onClick={() => {
                                setRhythmMode(false);
                                setAccelerationMode(false);
                              }}
                              className={`flex-1 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${!rhythmMode && !accelerationMode
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-secondary hover:bg-secondary/80'
                                }`}
                            >
                              Static
                            </button>
                          </div>
                        </div>

                        {/* Rhythm Speed Presets - Only show when rhythm mode is on */}
                        </>}
                        {rhythmActive && (
                          <div className="border-t border-border/50 pt-3 space-y-2">
                            <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                              <Music className="w-3 h-3" />
                              <span>Rhythm Speed</span>
                            </div>
                            <div className="flex gap-1.5">
                              {(['slower', 'normal', 'faster'] as const).map((preset) => (
                                <button
                                  key={preset}
                                  onClick={() => pageMode ? setPageRhythmPreset(preset) : setRhythmPreset(preset)}
                                  className={`flex-1 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors capitalize ${activeRhythmPreset === preset
                                    ? 'bg-primary text-primary-foreground'
                                    : 'bg-secondary hover:bg-secondary/80 text-muted-foreground'
                                    }`}
                                >
                                  {preset}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Emphasis preference is retained while Target overrides it. */}
                        <div className="flex items-center justify-between gap-3 border-t border-border/50 pt-3">
                          <div className="flex flex-col">
                            <span id="emphasis-mode-label" className="text-sm font-medium">Emphasis Mode</span>
                            <span id="emphasis-mode-description" className="text-xs text-muted-foreground">
                              {targetMode && !pageMode ? 'Unavailable in Target Mode' : 'Expressive word sizes and softer whispered words'}
                            </span>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-labelledby="emphasis-mode-label"
                            aria-describedby="emphasis-mode-description"
                            aria-checked={emphasisEnabled}
                            disabled={targetMode && !pageMode}
                            onClick={() => {
                              if (pageMode) setPageEmphasisMode(value => !value);
                              else setEmphasisMode(value => !value);
                            }}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${emphasisEnabled ? 'bg-primary' : 'bg-muted'}`}
                          >
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${emphasisEnabled ? 'translate-x-6' : 'translate-x-1'}`} />
                          </button>
                        </div>

                        {!pageMode && <>
                        {/* Target Mode Toggle */}
                        <div className="flex items-center justify-between border-t border-border/50 pt-3">
                          <div className="flex flex-col">
                            <span className="text-sm font-medium">Target Mode</span>
                          </div>
                          <button
                            onClick={() => {
                              setTargetMode(!targetMode);
                            }}
                            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${targetMode ? 'bg-primary' : 'bg-muted'
                              }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${targetMode ? 'translate-x-6' : 'translate-x-1'
                                }`}
                            />
                          </button>
                        </div>

                        {/* Target Mode Color Selection - Only show when target mode is on */}
                        {targetMode && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="flex items-center justify-between pt-2 pb-1 overflow-hidden"
                          >
                            <span className="text-xs text-muted-foreground">Target Color</span>
                            <div className="flex gap-2">
                              {[
                                { name: 'Yellow', color: '#FFD600' },
                                { name: 'Pink', color: '#ff007f' },
                                { name: 'Blue', color: '#0000cd' }
                              ].map((item) => (
                                <button
                                  key={item.color}
                                  onClick={() => setTargetColor(item.color)}
                                  className={`w-5 h-5 rounded-full border-2 transition-all ${targetColor === item.color
                                    ? 'border-foreground scale-110 shadow-sm'
                                    : 'border-transparent opacity-60 hover:opacity-100'
                                    }`}
                                  style={{ backgroundColor: item.color }}
                                  title={item.name}
                                />
                              ))}
                            </div>
                          </motion.div>
                        )}

                        {/* Acceleration Settings - Only show when acceleration mode */}
                        </>}
                        {!pageMode && !rhythmMode && accelerationMode && (
                          <>
                            {/* Speed Sliders */}
                            <div className="space-y-3">
                              <div className="flex flex-col gap-1.5">
                                <div className="flex justify-between text-xs">
                                  <span className="text-muted-foreground">Starting speed</span>
                                  <span className="font-medium tabular-nums">{Math.round(startSpeed * 200)} WPM</span>
                                </div>
                                <input
                                  type="range"
                                  min="40"
                                  max="600"
                                  step="10"
                                  value={Math.round(startSpeed * 200)}
                                  onChange={(e) => setStartSpeed(parseInt(e.target.value) / 200)}
                                  className="speed-slider"
                                />
                              </div>

                              <div className="flex flex-col gap-1.5">
                                <div className="flex justify-between text-xs">
                                  <span className="text-muted-foreground">Finishing speed</span>
                                  <span className="font-medium tabular-nums">{Math.round(endSpeed * 200)} WPM</span>
                                </div>
                                <input
                                  type="range"
                                  min="40"
                                  max="600"
                                  step="10"
                                  value={Math.round(endSpeed * 200)}
                                  onChange={(e) => setEndSpeed(parseInt(e.target.value) / 200)}
                                  className="speed-slider"
                                />
                              </div>
                            </div>

                            {/* Reset Interval */}
                            <div className="space-y-2">
                              <div className="text-xs text-muted-foreground">Reset speed after</div>
                              <div className="flex flex-wrap gap-1.5">
                                {(['1', '2', '3', '4', 'end', 'paragraph'] as const).map((interval) => (
                                  <button
                                    key={interval}
                                    onClick={() => setResetInterval(interval)}
                                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${resetInterval === interval
                                      ? 'bg-primary text-primary-foreground'
                                      : 'bg-secondary hover:bg-secondary/80'
                                      }`}
                                  >
                                    {interval === 'paragraph'
                                      ? 'Paragraph'
                                      : interval === 'end'
                                        ? 'End'
                                        : `${interval} sentence${interval !== '1' ? 's' : ''}`}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </>
                        )}

                        {/* Static Speed - Only show when static mode */}
                        {!pageMode && !rhythmMode && !accelerationMode && !targetMode && (
                          <div className="flex flex-col gap-1.5">
                            <div className="flex justify-between text-xs">
                              <span className="text-muted-foreground">Speed</span>
                              <span className="font-medium tabular-nums">{Math.round(startSpeed * 200)} WPM</span>
                            </div>
                            <input
                              type="range"
                              min="40"
                              max="600"
                              step="10"
                              value={Math.round(startSpeed * 200)}
                              onChange={(e) => setStartSpeed(parseInt(e.target.value) / 200)}
                              className="speed-slider"
                            />
                          </div>
                        )}

                        {/* Rhythm info - Removed per request */}

                        {/* Text Size */}
                        <div className="border-t border-border pt-4 space-y-2">
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <Type className="w-3 h-3" />
                            <span>Text Size</span>
                          </div>
                          <div className="flex gap-1.5">
                            {(['small', 'medium', 'large'] as const).map((size) => (
                              <button
                                key={size}
                                onClick={() => setTextSize(size)}
                                className={`flex-1 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors capitalize ${textSize === size
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-secondary hover:bg-secondary/80'
                                  }`}
                              >
                                {size.charAt(0).toUpperCase() + size.slice(1)}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </PopoverContent>
                  </Popover>

                  {/* Atmosphere Music Presets */}
                  <Popover 
                    open={musicMenuOpen}
                    onOpenChange={(open) => {
                      if (!open) {
                        justClosedMenuRef.current = true;
                        setPageGlassMode(false);
                      } else if (pageMode) {
                        setIsPlaying(false);
                        setPageGlassMode(true);
                      }
                      if (open && activeAtmosphere !== 'none') {
                        // If music is on, turn it off and don't open the menu
                        setActiveAtmosphere('none');
                        setMusicMenuOpen(false);
                        return;
                      }
                      setMusicMenuOpen(open);
                    }}
                  >
                    <PopoverTrigger asChild>
                      <button
                        className="hud-icon-button transition-all duration-300"
                        title="Atmosphere Music"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Music
                          className={`w-4 h-4 sm:w-6 sm:h-6 transition-all duration-300 ${activeAtmosphere !== 'none' ? 'text-primary' : 'text-foreground/40'}`}
                          strokeWidth={activeAtmosphere !== 'none' ? 3 : 1.5}
                        />
                      </button>
                    </PopoverTrigger>

                    <PopoverContent className="w-48 bg-card border-border p-2 mb-2" side="top" align="center"
                      onPointerDownOutside={e => { if (pageMode) e.preventDefault(); }}>
                      <div className="flex flex-col gap-1">
                        {pageMode && (
                          <div className="flex justify-center py-2 touch-none cursor-grab"
                            role="button" tabIndex={0} aria-label="Swipe down or press to close music menu"
                            onTouchStart={onMenuHandleTouchStart}
                            onTouchEnd={e => onMenuHandleTouchEnd(e, () => { setMusicMenuOpen(false); setPageGlassMode(false); })}
                            onClick={() => { setMusicMenuOpen(false); setPageGlassMode(false); }}
                            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setMusicMenuOpen(false); setPageGlassMode(false); } }}>
                            <span className="h-1.5 w-12 rounded-full bg-muted-foreground/50" />
                          </div>
                        )}
                        {pageMode && <button type="button" className="text-right text-xs font-semibold p-2"
                          onClick={() => { setMusicMenuOpen(false); setPageGlassMode(false); }}>Done</button>}
                        <button
                          onClick={() => {
                            setActiveAtmosphere('none');
                            setMusicMenuOpen(false);
                          }}
                          className={`flex items-center justify-between w-full px-3 py-2 rounded-lg transition-colors ${activeAtmosphere === 'none' ? 'bg-primary/10 text-primary' : 'hover:bg-secondary text-muted-foreground'}`}
                        >
                          <span className="text-sm font-medium">Silent</span>
                        </button>
                        {directedExperience?.music.kind === 'upload' && directedExperience.music.url && (
                          <button
                            onClick={() => {
                              setActiveAtmosphere('custom');
                              setMusicMenuOpen(false);
                            }}
                            className={`flex items-center justify-between w-full px-3 py-2 rounded-lg transition-colors ${activeAtmosphere === 'custom' ? 'bg-primary/10 text-primary' : 'hover:bg-secondary text-muted-foreground'}`}
                          >
                            <span className="text-sm font-medium">Creator track</span>
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setActiveAtmosphere('noir');
                            setMusicMenuOpen(false);
                          }}
                          className={`flex items-center justify-between w-full px-3 py-2 rounded-lg transition-colors ${activeAtmosphere === 'noir' ? 'bg-primary/10 text-primary' : 'hover:bg-secondary text-muted-foreground'}`}
                        >
                          <span className="text-sm font-medium">Noir</span>
                        </button>
                        <button
                          onClick={() => {
                            setActiveAtmosphere('fret');
                            setMusicMenuOpen(false);
                          }}
                          className={`flex items-center justify-between w-full px-3 py-2 rounded-lg transition-colors ${activeAtmosphere === 'fret' ? 'bg-primary/10 text-primary' : 'hover:bg-secondary text-muted-foreground'}`}
                        >
                          <span className="text-sm font-medium">Fret</span>
                        </button>
                        <button
                          onClick={() => {
                            setActiveAtmosphere('fret2');
                            setMusicMenuOpen(false);
                          }}
                          className={`flex items-center justify-between w-full px-3 py-2 rounded-lg transition-colors ${activeAtmosphere === 'fret2' ? 'bg-primary/10 text-primary' : 'hover:bg-secondary text-muted-foreground'}`}
                        >
                          <span className="text-sm font-medium">Fret II</span>
                        </button>


                      </div>
                    </PopoverContent>
                  </Popover>


                  {/* Divider */}
                  <div className="w-px h-6 sm:h-8 bg-border" />

                  {/* Word Counter */}
                  <div className="text-xs sm:text-sm text-muted-foreground min-w-[50px] sm:min-w-[70px] text-center tabular-nums">
                    {getCurrentWordIndex() + 1} / {totalWords}
                  </div>
                </div>

                {/* Mode indicator — not shown for ordinary static ebook reading. */}
                {(!pageMode || pagePlaybackEnabled) && (
                <div className="text-center text-[10px] sm:text-xs text-muted-foreground">
                  {rhythmActive ? (
                    <>
                      <Music className="w-3 h-3 inline mr-1" />
                      {pageMode ? 'Page reading · Rhythm' : 'Rhythm mode'} ({activeRhythmPreset})
                    </>
                  ) : accelerationMode ? (
                    <>Accelerating: {startSpeed.toFixed(1)}x → {endSpeed.toFixed(1)}x</>
                  ) : (
                    <>Static: {startSpeed.toFixed(1)}x</>
                  )}
                </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Minimal Focus HUD (Back + Eye only) */}
      <AnimatePresence>
        {minimalControlsVisible && (
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            className="controls-panel pointer-events-auto absolute left-4 z-30 flex items-center gap-2 sm:gap-3"
            style={{ top: 'calc(1rem + env(safe-area-inset-top, 0px))' }}
          >
            <button
              onClick={(e) => {
                e.stopPropagation();
                void persistReadingTime(true);
                onBack();
              }}
              className="p-1.5 sm:p-3 glass-panel hover:bg-card/90 transition-colors"
              title="Back"
            >
              <ChevronLeft className="w-4 h-4 sm:w-6 sm:h-6" />
            </button>

            <button
              onClick={(e) => {
                e.stopPropagation();
                setFocusMode(false);
              }}
              className="p-1.5 sm:p-3 glass-panel hover:bg-card/90 transition-all duration-300 ring-2 ring-primary"
              title="Exit focus mode"
            >
              <Eye className="w-4 h-4 sm:w-6 sm:h-6 text-primary" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isComplete && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="absolute inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-md"
            onClick={(e) => e.stopPropagation()}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.3, ease: [0.34, 1.56, 0.64, 1] }}
              className={renderSampleCompletion ? "glass-panel p-7 flex flex-col items-center w-[calc(100%-2rem)] max-w-sm" : "glass-panel p-8 flex flex-col items-center max-w-[280px] w-full"}
            >
              <h2 className="text-2xl font-display tracking-widest uppercase mb-1 text-foreground">{renderSampleCompletion ? "Sample complete" : "Finished"}</h2>
              <p className="text-sm text-muted-foreground mb-6 font-medium tracking-wide">{totalWords} words</p>
              
              <div className="flex flex-col gap-3 w-full">
                {renderSampleCompletion?.(pageMode ? 'page' : 'word')}
                <button
                  onClick={() => {
                    void persistReadingTime(true);
                    onBack();
                  }}
                  className="control-button w-full py-3.5 text-sm font-semibold tracking-wide"
                >
                  {guideSlug ? 'Return to guide' : 'Return to Library'}
                </button>
                <button
                  onClick={handleRestart}
                  className="control-button-secondary w-full py-3 text-sm flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  Replay
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {pageMode && (
        <PageReader
          parsedText={parsedText}
          paragraphOffsets={paragraphOffsets}
          currentWordIndex={getCurrentWordIndex()}
          isPlaying={isPlaying}
          layout={pageLayout}
          controlsVisible={isHudVisible}
          playbackEnabled={pagePlaybackEnabled}
          glassVisible={!isPlaying && isHudVisible && (pageGlassMode || showSettingsPopover || musicMenuOpen || isNavOpen)}
          emphasis={pageEmphasisMode}
          currentEmphasized={isEmphasisWord}
          currentWhispered={isWhisperedWord}
          onInteract={handleMouseMove}
          onPause={() => {
            if (!pagePlaybackEnabled) return;
            // Pause immediately, but never open glass/settings or the HUD.
            // The next reading-area tap can play again.
            setIsPlaying(false);
            setPageGlassMode(false);
            setShowSettingsPopover(false);
            setMusicMenuOpen(false);
            setIsNavOpen(false);
            setShowControls(false);
            if (controlsTimeoutRef.current) {
              clearTimeout(controlsTimeoutRef.current);
              controlsTimeoutRef.current = null;
            }
            void persistReadingTime(true);
          }}
          onPlay={() => {
            if (!pagePlaybackEnabled) return;
            // A second tap should play, never navigate to a word.
            setShowSettingsPopover(false);
            setMusicMenuOpen(false);
            setIsNavOpen(false);
            setPageGlassMode(false);
            setShowControls(false);
            setIsPlaying(true);
            if (!isFullscreen) void enterFullscreen();
          }}
          onDismissMenus={() => {
            // Swiping the glass backdrop clears every open page menu.
            setShowSettingsPopover(false);
            setMusicMenuOpen(false);
            setIsNavOpen(false);
            setPageGlassMode(false);
            setShowControls(false);
          }}
          onNavigate={seekToIndex}
        />
      )}

      {/* One discreet corner control while the ebook is paused. */}
      {pageMode && !isPlaying && !showFullText && (
        <button type="button"
          className="controls-panel pointer-events-auto absolute z-[45] right-4 flex h-10 w-10 items-center justify-center rounded-full bg-foreground text-background border border-foreground shadow-md transition-colors hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          style={{ bottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
          aria-label={isHudVisible ? 'Close reader menu' : 'Open reader menu'}
          aria-expanded={isHudVisible}
          title={isHudVisible ? 'Hide reader controls' : 'Reader menu'}
          onClick={e => {
            e.stopPropagation();
            const next = !isHudVisible;
            setShowSettingsPopover(false);
            setMusicMenuOpen(false);
            setIsNavOpen(false);
            setPageGlassMode(next);
            setShowControls(next);
          }}>
          {isHudVisible ? <X className="h-4 w-4" /> : <Ellipsis className="h-5 w-5" />}
        </button>
      )}

      {/* Full Text View */}
      <AnimatePresence>
        {showFullText && (
          <FullTextView
            parsedText={parsedText}
            currentWordIndex={getCurrentWordIndex()}
            paragraphOffsets={paragraphOffsets}
            totalWords={totalWords}
            onClose={() => setShowFullText(false)}
            onNavigate={(index) => {
              seekToIndex(index);
              setShowFullText(false);
            }}
          />
        )}
      </AnimatePresence>

      <audio
        ref={atmosphereAudioRef}
        loop
        preload="auto"
      />

    </motion.div >
  );
}// v1.0.1
