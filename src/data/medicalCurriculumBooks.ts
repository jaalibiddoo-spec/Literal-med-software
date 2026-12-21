import type { MedicalDiscipline } from './medicalStudioData';
import type { CurriculumCourse } from './medicalCurriculumTypes';
import { MEDICINE_PHARMACY_LAB_COURSES } from './medicalCurriculumDataA';
import { MIDWIFERY_RADIOLOGY_COURSES } from './medicalCurriculumDataB';

export const ALL_DISCIPLINES: MedicalDiscipline[] = [
  'Medicine',
  'Pharmacy',
  'Laboratory',
  'Midwifery',
  'Radiology',
];

export const MEDICAL_CURRICULUM_COURSES: CurriculumCourse[] = [
  ...MEDICINE_PHARMACY_LAB_COURSES,
  ...MIDWIFERY_RADIOLOGY_COURSES,
];

export function getCoursesByDiscipline(discipline: MedicalDiscipline): CurriculumCourse[] {
  return MEDICAL_CURRICULUM_COURSES.filter((c) => c.discipline === discipline);
}

export function getCourseById(courseId: string): CurriculumCourse | undefined {
  return MEDICAL_CURRICULUM_COURSES.find((c) => c.id === courseId);
}

export function getNextCourseInDiscipline(courseId: string): CurriculumCourse | null {
  const current = getCourseById(courseId);
  if (!current) return null;
  const list = getCoursesByDiscipline(current.discipline);
  const idx = list.findIndex((c) => c.id === courseId);
  if (idx < 0 || idx >= list.length - 1) return null;
  return list[idx + 1];
}

export function getDisciplineCourseSummary(discipline: MedicalDiscipline): {
  courseCount: number;
  builtInChapters: number;
  totalCredits: number;
  altBooksCount: number;
} {
  const courses = getCoursesByDiscipline(discipline);
  return {
    courseCount: courses.length,
    builtInChapters: courses.reduce((sum, c) => sum + c.chapters.length, 0),
    totalCredits: courses.reduce((sum, c) => sum + c.credits, 0),
    altBooksCount: courses.reduce((sum, c) => sum + c.alternativeBooks.length, 0),
  };
}
