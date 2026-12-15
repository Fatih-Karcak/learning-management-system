import type { workflowTr } from './workflow';

export const workflowEn: Record<keyof typeof workflowTr, string> = {
  'inbox.kind.DEADLINE_DUE_SOON': 'Deadline coming up',
  'inbox.kind.DEADLINE_FINAL': 'Deadline is close',
  'inbox.kind.DEADLINE_OVERDUE': 'Assignment deadline has passed',
  'inbox.kind.DEADLINE_EXTENDED': 'Your deadline was extended',
  'inbox.body.graded': '{lesson}: {status}',
  'inbox.body.gradedScore': '{lesson}: {status} · {score}/100',
  'inbox.body.submitted': '{student} · {lesson}',
  'inbox.body.published': '{course}',
  'inbox.body.deadline': '{lesson} ({course}) · due {date}',
  'inbox.body.deadlineQuiz': 'The quiz {lesson} ({course}) closes {date}',
  'inbox.body.overdue':
    '{lesson} ({course}) was due {date}. You can still submit; it will be marked late.',
  'inbox.body.extended': 'Your new deadline for {lesson}: {date}',
  'inbox.status.ACCEPTED': 'accepted',
  'inbox.status.CHANGES_REQUESTED': 'changes requested',

  'extension.title': 'Personal extensions',
  'extension.help':
    'Give one student a later deadline for a single quiz or assignment. The course deadline stays the same for everyone else.',
  'extension.needsDeadline': 'Set a deadline above before granting an extension.',
  'extension.assessment': 'Assessment',
  'extension.student': 'Student',
  'extension.chooseStudent': 'Choose a student',
  'extension.moreStudents': 'Load more students',
  'extension.filterStudents': 'Search loaded students',
  'extension.newDue': 'New deadline',
  'extension.reason': 'Reason',
  'extension.reasonHint': 'Students do not see the reason; it is kept for the record.',
  'extension.grant': 'Grant extension',
  'extension.revoke': 'Remove extension',
  'extension.revokeConfirm':
    'Remove the extension for {name}? The course deadline will apply again.',
  'extension.granted': 'Extension granted.',
  'extension.mustBeLater': 'The new date must be after the course deadline ({date}).',
  'extension.empty': 'No extensions in this course yet.',
  'extension.original': 'Course deadline: {date}',
  'extension.extendedTo': 'Extended to: {date}',
  'extension.grantedBy': '{name} · {date}',
  'extension.superseded':
    'The course deadline is now later than this extension, so it has no effect.',
  'extension.noStudents': 'This course has no active students.',
  'extension.badge': 'Extended',
  'extension.studentNote': 'Your personal extended deadline. Course deadline: {date}',

  'export.title': 'Export grades',
  'export.help':
    'The CSV file is UTF-8 encoded and opens in Excel. Work that has not been graded has an empty grade, never 0.',
  'export.course': 'Course',
  'export.allCourses': 'All my courses',
  'export.assessment': 'Assessment',
  'export.allAssessments': 'All assessments',
  'export.download': 'Download CSV',
  'export.downloading': 'Preparing…',
  'export.done': 'File downloaded.',

  'security.deadlineReminders': 'Deadline reminders (inbox and email)',
  'security.deadlineRemindersHint':
    'Assignments: reminders 48 and 2 hours before the deadline; quizzes: 24 and 1 hour before they close. Finished work gets no reminder. Emails are sent only if learning emails are on.',
  'security.timeZone': 'Time zone for dates in emails',
  'security.timeZoneBrowser': "This device's time zone ({zone})",
};
