import type { MedicalDiscipline } from './medicalStudioData';

export interface CourseChapterSection {
  heading: string;
  body: string;
  bullets?: string[];
  pearl?: string;
}

export interface CourseCaseStudy {
  title: string;
  presentation: string;
  reasoning: string;
  takeaway: string;
}

export interface CourseReviewQuestion {
  question: string;
  answer: string;
}

export interface CurriculumChapter {
  id: string;
  number: number;
  title: string;
  readMinutes: number;
  objectives: string[];
  sections: CourseChapterSection[];
  caseStudy?: CourseCaseStudy;
  reviewQuestions?: CourseReviewQuestion[];
  isGenerated?: boolean;
  bookEditionLabel?: string;
}

export type AlternativeBookStyle =
  | 'Studio Textbook'
  | 'Gold-Standard Reference'
  | 'Concise Rapid Review'
  | 'Case-Based Clinical'
  | 'Open-Access Free Book'
  | 'Custom Uploaded PDF';

export interface AlternativeBookOption {
  id: string;
  title: string;
  authorOrOrg: string;
  editionNote: string;
  style: AlternativeBookStyle;
  summary: string;
  whyChoose: string;
  externalUrl?: string;
  isOpenAccess?: boolean;
  isBuiltInDefault?: boolean;
  isCustomUpload?: boolean;
  /** Prompt focus sent to AI when generating extra chapters in this book's voice/style */
  editionPromptStyle?: string;
}

export interface CurriculumCourse {
  id: string;
  code: string;
  discipline: MedicalDiscipline;
  title: string;
  stage: 'Pre-Clinical' | 'Core Clinical' | 'Advanced';
  credits: number;
  overview: string;
  prerequisites?: string[];
  chapters: CurriculumChapter[];
  alternativeBooks: AlternativeBookOption[];
}

export interface UploadedBookRecord {
  id: string;
  courseId: string;
  discipline: MedicalDiscipline;
  title: string;
  authorOrOrg: string;
  fileName: string;
  sizeBytes: number;
  uploadedAt: string;
  blob: Blob;
}

export interface ReadingProgressEntry {
  completedChapterIds: string[];
  lastChapterIndex: number;
  scrollRatio: number;
  lastReadAt: string;
}

export interface LastOpenedSession {
  kind: 'course' | 'discipline-pdf' | 'master-pdf' | 'uploaded-pdf';
  discipline: MedicalDiscipline;
  courseId: string;
  chapterIndex: number;
  bookId: string;
  viewMode: 'studio' | 'pdf';
  scrollRatio: number;
  updatedAt: string;
}

export interface CurriculumStudioPrefs {
  autoOpenLast: boolean;
  fontScale: 'sm' | 'md' | 'lg';
  selectedBookByCourse: Record<string, string>;
  progressByCourse: Record<string, ReadingProgressEntry>;
  lastOpened: LastOpenedSession | null;
}
