export type Role = 'STUDENT' | 'INSTRUCTOR' | 'ADMIN';
export interface Category {
  id: number;
  name: string;
  description?: string;
}
export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  bio?: string;
  phoneNumber?: string;
  avatarUrl?: string;
  role: Role;
  adminScope?: 'FULL' | 'MODERATION' | 'SUPPORT';
  status: string;
  emailVerified: boolean;
  createdAt: string;
}
export interface Auth {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: User;
}
export interface Page<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
  last: boolean;
}
export type Level = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' | 'ALL_LEVELS';
export type LessonType = 'VIDEO' | 'ARTICLE' | 'QUIZ' | 'ASSIGNMENT';
export interface Lesson {
  id: string;
  title: string;
  content?: string;
  videoUrl?: string;
  durationSeconds?: number;
  type: LessonType;
  orderIndex: number;
  previewAllowed: boolean;
}
export interface Section {
  id: string;
  title: string;
  description?: string;
  orderIndex: number;
  lessons: Lesson[];
}
export interface Course {
  targetAudience?: string;
  id: string;
  title: string;
  shortDescription: string;
  reviewFeedback?: string;
  description?: string;
  thumbnailUrl?: string;
  previewVideoUrl?: string;
  instructorId?: string;
  instructorName: string;
  categoryName: string;
  status: string;
  level: Level;
  price: number;
  discountPrice?: number | null;
  language: string;
  durationMinutes?: number;
  requirements?: string[];
  outcomes?: string[];
  sections?: Section[];
  totalEnrollments: number;
  averageRating?: number;
  totalReviews: number;
  createdAt?: string;
  publishedAt?: string;
}
export interface Review {
  id: string;
  studentId: string;
  studentName: string;
  studentAvatarUrl?: string;
  rating: number;
  comment?: string;
  createdAt: string;
}
export interface Enrollment {
  id: string;
  studentId?: string;
  courseId: string;
  courseTitle: string;
  courseThumbnailUrl?: string;
  instructorName: string;
  status: string;
  pricePaid: number;
  totalLessons: number;
  completedLessons: number;
  progressPercentage: number;
  enrolledAt: string;
  lastAccessedAt?: string;
  completedAt?: string;
}
export interface Progress {
  enrollmentId: string;
  lessonId: string;
  sectionId: string;
  status: string;
  watchedSeconds: number;
  totalSeconds: number;
  positionSeconds?: number;
  watchedDurationSeconds?: number;
  lastWatchedAt?: string;
}
export interface Certificate {
  id: string;
  verificationCode: string;
  studentName: string;
  courseTitle: string;
  instructorName: string;
  issuedAt: string;
  pdfUrl?: string;
}
export interface Payment {
  id: string;
  courseId: string;
  courseTitle: string;
  amount: number;
  currency: string;
  status: string;
  receiptUrl?: string;
  createdAt: string;
}
export interface PaymentIntent {
  paymentId: string;
  clientSecret?: string | null;
  amount: number;
  currency: string;
  courseTitle: string;
}
export interface Refund {
  id: string;
  paymentId: string;
  amount: number;
  reason: string;
  status: string;
}
export interface Notification {
  id: string;
  subject: string;
  eventType: string;
  status: string;
  createdAt: string;
}
export interface Media {
  id: string;
  courseId?: string;
  lessonId?: string;
  type: 'IMAGE' | 'VIDEO';
  status: string;
  originalFileName: string;
  sizeBytes: number;
  durationSeconds?: number;
  streamUrl?: string;
  thumbnailUrl?: string;
  failureReason?: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctOption?: number;
  explanation?: string;
}
export interface Quiz {
  maxAttempts?: number;
  timeLimitSeconds?: number;
  questionCount?: number;
  randomize?: boolean;
  passingScore: number;
  questions: QuizQuestion[];
}
export interface QuizAttempt {
  id: string;
  score: number;
  passed: boolean;
  correct?: number;
  total?: number;
  createdAt?: string;
  /** The attempt list endpoint uses the column name. */
  created_at?: string;
  feedback?: { questionId: string; correct: boolean; explanation?: string }[];
}
export interface AssignmentSubmission {
  id: string;
  studentId: string;
  studentName: string;
  enrollmentId: string;
  content: string;
  attachmentUrl?: string;
  status: 'SUBMITTED' | 'ACCEPTED' | 'CHANGES_REQUESTED';
  score?: number;
  feedback?: string;
  submittedAt: string;
  gradedAt?: string;
  revision?: number;
}
export interface LessonNote {
  id: string;
  lessonId: string;
  positionSeconds: number;
  content: string;
  updatedAt: string;
}
export interface CourseQuestion {
  id: string;
  lessonId?: string;
  authorId: string;
  authorName: string;
  title: string;
  content: string;
  acceptedReplyId?: string;
  replyCount: number;
  createdAt: string;
}
export interface QuestionReply {
  id: string;
  authorId: string;
  authorName: string;
  instructor: boolean;
  content: string;
  createdAt: string;
}
export interface RosterRow {
  enrollment: Enrollment;
  studentName: string;
  email: string;
}

export interface Material {
  title: string;
  url: string;
  type: 'RESOURCE' | 'SUBTITLE';
  language?: string;
}
export interface Workspace {
  revision: number;
  status: string;
  feedback?: string;
  document: {
    course: Course;
    categoryId: number;
    quizzes: Record<string, Quiz>;
    materials: Record<string, Material[]>;
  };
  checklist: string[];
}

export interface StudyDay {
  day: string;
  minutes: number;
  lessons: number;
}
export type BadgeCode =
  | 'FIRST_LESSON'
  | 'STREAK_3'
  | 'HOURS_1'
  | 'LESSONS_10'
  | 'FIRST_COURSE'
  | 'STREAK_7'
  | 'HOURS_10'
  | 'LESSONS_50'
  | 'COURSES_5'
  | 'STREAK_30';
export interface AchievementBadge {
  code: BadgeCode;
  metric: 'lessons' | 'streak' | 'minutes' | 'courses';
  earned: boolean;
  progress: number;
  target: number;
}
export interface AchievementSummary {
  today: string;
  weekStart: string;
  week: StudyDay[];
  weekMinutes: number;
  weekLessons: number;
  currentStreak: number;
  longestStreak: number;
  activeToday: boolean;
  totals: {
    lessonsCompleted: number;
    coursesCompleted: number;
    totalMinutes: number;
    longestStreak: number;
  };
  badges: AchievementBadge[];
}
export interface LeaderboardEntry {
  rank: number;
  displayName: string;
  minutes: number;
  me: boolean;
}
export interface Leaderboard {
  weekStart: string;
  visible: boolean;
  displayName: string | null;
  myRank: number | null;
  myMinutes: number;
  entries: LeaderboardEntry[];
}
export interface AccountPreferences {
  learningEmails: boolean;
  announcements: boolean;
  weeklyTargetMinutes: number;
}

export type AssessmentType = 'QUIZ' | 'ASSIGNMENT';
export interface Deadline {
  lessonId: string;
  lessonTitle: string;
  sectionTitle: string;
  type: AssessmentType;
  opensAt?: string | null;
  dueAt?: string | null;
  /** Set when the reader has a personal extension: the course-wide date it replaces. */
  originalDueAt?: string | null;
}
export type PlanState =
  'COMPLETED' | 'SUBMITTED' | 'CHANGES_REQUESTED' | 'NOT_OPEN' | 'OVERDUE' | 'OPEN';
export interface PlanItem {
  courseId: string;
  courseTitle: string;
  enrollmentId: string;
  lessonId: string;
  lessonTitle: string;
  type: AssessmentType;
  opensAt?: string | null;
  dueAt?: string | null;
  state: PlanState;
  score?: number | null;
  submittedAt?: string | null;
  late: boolean;
  originalDueAt?: string | null;
}
export interface QuizGrade {
  courseId: string;
  courseTitle: string;
  enrollmentId: string;
  lessonId: string;
  lessonTitle: string;
  attempts: number;
  bestScore: number;
  lastScore: number;
  passed: boolean;
  passingScore?: number | null;
  lastAttemptAt?: string | null;
}
export interface AssignmentGrade {
  courseId: string;
  courseTitle: string;
  enrollmentId: string;
  lessonId: string;
  lessonTitle: string;
  status: 'SUBMITTED' | 'ACCEPTED' | 'CHANGES_REQUESTED';
  score?: number | null;
  feedback?: string | null;
  submittedAt: string;
  gradedAt?: string | null;
  dueAt?: string | null;
  late: boolean;
  originalDueAt?: string | null;
}
export interface GradeSummary {
  courseId?: string | null;
  courseTitle?: string | null;
  quizzesTaken: number;
  quizzesPassed: number;
  quizAverage?: number | null;
  assignmentsSubmitted: number;
  assignmentsAccepted: number;
  assignmentsAwaiting: number;
  assignmentsChangesRequested: number;
  assignmentAverage?: number | null;
}
export interface GradeBook {
  overall: GradeSummary;
  courses: GradeSummary[];
  quizzes: QuizGrade[];
  assignments: AssignmentGrade[];
}
export interface QueueItem {
  id: string;
  courseId: string;
  courseTitle: string;
  lessonId: string;
  lessonTitle: string;
  studentId: string;
  studentName: string;
  status: 'SUBMITTED' | 'ACCEPTED' | 'CHANGES_REQUESTED';
  score?: number | null;
  excerpt: string;
  submittedAt: string;
  gradedAt?: string | null;
  dueAt?: string | null;
  late: boolean;
  revision: number;
  originalDueAt?: string | null;
}
export interface QueueDetail {
  item: QueueItem;
  content: string;
  attachmentUrl?: string | null;
  feedback?: string | null;
  history: {
    id: string;
    content: string;
    status: string;
    score?: number | null;
    feedback?: string | null;
    created_at: string;
  }[];
}
export interface QueueSummary {
  waiting: number;
  changesRequested: number;
  accepted: number;
  courses: { id: string; title: string; waiting: number }[];
}
export interface InboxNotice {
  id: string;
  subject: string;
  message: string;
  path?: string | null;
  kind: string;
  /** Structured values behind the notice, for rendering it in the reader's language. */
  params?: Record<string, string | number> | null;
  read_at?: string | null;
  created_at: string;
}
export interface DeadlineExtension {
  lessonId: string;
  lessonTitle: string;
  type: AssessmentType;
  studentId: string;
  studentName?: string | null;
  originalDueAt?: string | null;
  dueAt: string;
  reason: string;
  grantedBy: string;
  grantedByName?: string | null;
  grantedAt: string;
}
export interface InboxPage {
  content: InboxNotice[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  unread: number;
}
