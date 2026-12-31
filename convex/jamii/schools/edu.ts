/**
 * v16 Kenyan education levels, curricula and grading — from kindergarten to university.
 * CBC/CBE: PP1–PP2, Grade 1–6 (primary), Grade 7–9 (junior school, KJSEA), Grade 10–12 (senior school, 3 pathways).
 * 8-4-4 runs out with the Form 4 class of 2027 (last KCSE), so mixed secondary schools teach Grade 10/11 and Form 3/4 side by side.
 */
type Level = { code: string; label: string; curriculum: string; stage: string; exam?: string | null; pathways?: boolean };
type Words = { person: string; people: string; klass: string; classes: string; term: string; subject: string; subjects: string };
export const CURRICULA: Record<string, { label: string; grading: string }> = {
  cbc: { label: 'CBC / CBE', grading: 'cbc8' },
  cbc_primary: { label: 'CBC (pre-primary & primary)', grading: 'cbc4' },
  '844': { label: '8-4-4 (KCSE)', grading: 'kcse' },
  tvet: { label: 'TVET (CBET)', grading: 'tvet' },
  college: { label: 'College diploma / certificate', grading: 'tvet' },
  university: { label: 'University', grading: 'uni' },
  international: { label: 'International (IGCSE / IB)', grading: 'igcse' },
};
export const LEVELS: Level[] = [
  { code: 'PG', label: 'Playgroup', curriculum: 'cbc_primary', stage: 'Pre-primary' },
  { code: 'PP1', label: 'PP1', curriculum: 'cbc_primary', stage: 'Pre-primary' },
  { code: 'PP2', label: 'PP2', curriculum: 'cbc_primary', stage: 'Pre-primary' },
  ...[1, 2, 3].map((g) => ({ code: `G${g}`, label: `Grade ${g}`, curriculum: 'cbc_primary', stage: 'Lower primary' })),
  ...[4, 5, 6].map((g) => ({ code: `G${g}`, label: `Grade ${g}`, curriculum: 'cbc_primary', stage: 'Upper primary', exam: g === 6 ? 'KPSEA' : null })),
  ...[7, 8, 9].map((g) => ({ code: `G${g}`, label: `Grade ${g}`, curriculum: 'cbc', stage: 'Junior school', exam: g === 9 ? 'KJSEA' : null })),
  ...[10, 11, 12].map((g) => ({ code: `G${g}`, label: `Grade ${g}`, curriculum: 'cbc', stage: 'Senior school', pathways: true })),
  { code: 'F3', label: 'Form 3', curriculum: '844', stage: '8-4-4 secondary' },
  { code: 'F4', label: 'Form 4', curriculum: '844', stage: '8-4-4 secondary', exam: 'KCSE' },
  ...['Artisan (KNQF 4)', 'Certificate (KNQF 5)', 'Diploma (KNQF 6)'].map((l, i) => ({ code: `TV${i + 4}`, label: l, curriculum: 'tvet', stage: 'TVET' })),
  ...[1, 2, 3].map((y) => ({ code: `C${y}`, label: `College year ${y}`, curriculum: 'college', stage: 'College' })),
  ...[1, 2, 3, 4, 5, 6].map((y) => ({ code: `U${y}`, label: `University year ${y}`, curriculum: 'university', stage: 'University' })),
  ...[7, 8, 9, 10, 11, 12, 13].map((y) => ({ code: `Y${y}`, label: `Year ${y}`, curriculum: 'international', stage: 'International' })),
];
export const PATHWAYS: Record<string, { label: string; tracks: string[] }> = {
  stem: { label: 'STEM', tracks: ['Pure sciences', 'Applied sciences', 'Technical & engineering', 'Careers & technology studies'] },
  social: { label: 'Social Sciences', tracks: ['Languages & literature', 'Humanities & business studies'] },
  arts: { label: 'Arts & Sports Science', tracks: ['Arts', 'Sports science'] },
};
/** Which levels each kind of institution teaches (drives the class picker and the words used). */
export const SUB_LEVELS: Record<string, string[]> = {
  daycare: ['PG'], ecde: ['PG', 'PP1', 'PP2'],
  primary_public: ['PP1', 'PP2', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6'], primary_private: ['PP1', 'PP2', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6'],
  comprehensive: ['PP1', 'PP2', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9'], jss: ['G7', 'G8', 'G9'],
  senior_school: ['G10', 'G11', 'G12'], secondary_mixed: ['G10', 'G11', 'F3', 'F4'],
  secondary_public: ['G10', 'G11', 'G12', 'F3', 'F4'], secondary_private: ['G10', 'G11', 'G12', 'F3', 'F4'], boarding: ['G10', 'G11', 'G12', 'F3', 'F4'],
  international: ['Y7', 'Y8', 'Y9', 'Y10', 'Y11', 'Y12', 'Y13'], special: ['PP1', 'PP2', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9'],
  tvet: ['TV4', 'TV5', 'TV6'], institute: ['TV4', 'TV5', 'TV6'], college: ['C1', 'C2', 'C3'], teachers_college: ['C1', 'C2', 'C3'], medical_college: ['C1', 'C2', 'C3'],
  university_public: ['U1', 'U2', 'U3', 'U4', 'U5', 'U6'], university_private: ['U1', 'U2', 'U3', 'U4'],
  tuition: ['G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'G10', 'F4'], driving: [], madrasa: ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'], homeschool: ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9'],
};
/** Words that change with the level (a TVET has trainees and courses; a university has students, units and semesters). */
export function wordsFor(sub = ""): Words {
  if (['university_public', 'university_private'].includes(sub)) return { person: 'student', people: 'students', klass: 'programme', classes: 'programmes', term: 'semester', subject: 'unit', subjects: 'units' };
  if (['tvet', 'institute', 'college', 'teachers_college', 'medical_college'].includes(sub)) return { person: 'trainee', people: 'trainees', klass: 'course', classes: 'courses', term: 'term', subject: 'unit', subjects: 'units' };
  if (['daycare', 'ecde'].includes(sub)) return { person: 'child', people: 'children', klass: 'class', classes: 'classes', term: 'term', subject: 'activity area', subjects: 'activity areas' };
  if (['primary_public', 'primary_private', 'comprehensive', 'special', 'jss'].includes(sub)) return { person: 'learner', people: 'learners', klass: 'class', classes: 'classes', term: 'term', subject: 'learning area', subjects: 'learning areas' };
  return { person: 'student', people: 'students', klass: 'class', classes: 'classes', term: 'term', subject: 'subject', subjects: 'subjects' };
}

const BANDS: Record<string, Array<[number, string, number, string]>> = {
  // KJSEA / CBE eight achievement levels (also used in junior & senior school reports)
  cbc8: [[90, 'EE1', 8, 'Exceptional'], [75, 'EE2', 7, 'Very good'], [58, 'ME1', 6, 'Good'], [41, 'ME2', 5, 'Fair'], [31, 'AE1', 4, 'Needs improvement'], [21, 'AE2', 3, 'Below average'], [11, 'BE1', 2, 'Well below average'], [0, 'BE2', 1, 'Minimal']],
  // CBC rubric for pre-primary and primary
  cbc4: [[75, 'EE', 4, 'Exceeding expectations'], [41, 'ME', 3, 'Meeting expectations'], [21, 'AE', 2, 'Approaching expectations'], [0, 'BE', 1, 'Below expectations']],
  // 8-4-4 KCSE-style 12-point grading (school internal exams)
  kcse: [[80, 'A', 12, 'Excellent'], [75, 'A-', 11, ''], [70, 'B+', 10, ''], [65, 'B', 9, ''], [60, 'B-', 8, ''], [55, 'C+', 7, ''], [50, 'C', 6, ''], [45, 'C-', 5, ''], [40, 'D+', 4, ''], [35, 'D', 3, ''], [30, 'D-', 2, ''], [0, 'E', 1, '']],
  uni: [[70, 'A', 4, 'First class'], [60, 'B', 3, 'Second upper'], [50, 'C', 2, 'Second lower'], [40, 'D', 1, 'Pass'], [0, 'E', 0, 'Fail']],
  tvet: [[80, 'D', 4, 'Distinction'], [65, 'C', 3, 'Credit'], [50, 'P', 2, 'Pass — competent'], [0, 'NYC', 0, 'Not yet competent']],
  igcse: [[90, 'A*', 9, ''], [80, 'A', 8, ''], [70, 'B', 7, ''], [60, 'C', 6, ''], [50, 'D', 5, ''], [40, 'E', 4, ''], [30, 'F', 3, ''], [20, 'G', 2, ''], [0, 'U', 0, 'Ungraded']],
};
export function gradeFor(pct: number, scheme = 'cbc8') {
  const b = BANDS[scheme] || BANDS.cbc8;
  const row = b.find(([min]) => pct >= min) || b[b.length - 1];
  return { grade: row[1], points: row[2], label: row[3], top: b[0][2] };
}
export const schemeForCurriculum = (c: string) => CURRICULA[c]?.grading || 'cbc8';
export const levelByCode = (code?: string) => LEVELS.find((l) => l.code === code) || null;
export const eduCatalog = () => ({ curricula: CURRICULA, levels: LEVELS, pathways: PATHWAYS, subLevels: SUB_LEVELS, bands: BANDS });