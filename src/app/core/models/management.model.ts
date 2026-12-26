export type ManagementOffice = 'DVC' | 'EXAMS_RECORDS' | 'DEPARTMENT_OFFICE';

/** The signed-in account, as `/auth/management/login` and `/me` return it. */
export interface IManagementAccount {
  id: string;
  email: string;
  titles: string[];
  firstname: string | null;
  middlename?: string | null;
  lastname: string | null;
  /** When this holder took the office (the DVC's account stays with the post). */
  holderSince?: string | null;
  /** Earlier holders of this office, oldest first — names and dates only. */
  formerHolders?: { name: string | null; from: string | null; to: string }[];
  createdAt?: string | null;
  accountType: 'MANAGEMENT';
  office: ManagementOffice;
  isTeamHead: boolean;
  /** "DVC (Acad)" · "Head, Exams & Records" · "Exams & Records" · "Mathematics Office" */
  officeTitle: string;
  school: { _id: string; name: string; acronym: string } | null;
  /** A Department Office member's department (2026-12-13); null otherwise. */
  department?: { _id: string; name: string } | null;
}

export interface IInviteInfo {
  email: string;
  office: ManagementOffice;
  isTeamHead: boolean;
  officeTitle: string;
  school: { _id: string; name: string; acronym: string };
  /** A Department Office invite names its department (2026-12-13). */
  department?: { _id: string; name: string } | null;
  expiresAt: string;
}

export interface ITeamMember {
  _id: string;
  titles?: string[];
  firstname: string;
  lastname: string;
  email: string;
  isTeamHead: boolean;
  isActive: boolean;
  officeTitle: string;
  createdAt: string;
}

export interface IPendingInvite {
  _id: string;
  email: string;
  officeTitle: string;
  expiresAt: string;
  createdAt: string;
}

export interface ICreatedInvite {
  _id: string;
  email: string;
  officeTitle: string;
  expiresAt: string;
  inviteLink: string;
}

export interface INotification {
  _id: string;
  title: string;
  message: string;
  status: 'UNREAD' | 'READ';
  createdAt: string;
  meta?: { type?: string; submissionId?: string; conversationId?: string; sheetId?: string } | null;
}

/**
 * A sign-in held until the holder gives their details (2026-12-08): a new DVC
 * (titles, name and a new password) or a DVC account with no name yet.
 */
export interface IHeldSignIn {
  profileUpdateRequired: true;
  reason: 'NEW_HOLDER' | 'MISSING_DETAILS';
  completionToken: string;
  account: {
    email: string;
    office: string;
    school: { name: string; acronym: string } | null;
    titles: string[];
    firstname: string | null;
    middlename: string | null;
    lastname: string | null;
  };
  /** The outgoing holder's name, when a new holder was recorded. */
  previousHolder: string | null;
  /**
   * False when a new holder already chose a password from an emailed reset
   * link (2026-12-24): only titles and name are asked. Absent from older
   * servers, where a new holder always chooses one here.
   */
  passwordRequired?: boolean;
}

/** What a reset link is for, before the new password is typed (2026-12-24). */
export interface IResetLinkInfo {
  readonly email: string;
  readonly expiresAt: string;
}

export const isHeldSignIn = (value: unknown): value is IHeldSignIn =>
  typeof value === 'object' && value !== null && (value as IHeldSignIn).profileUpdateRequired === true;

export interface IProfileName {
  titles: string[];
  firstname: string;
  middlename?: string;
  lastname: string;
}

/** One thing this person did on a DVC sheet, newest first. */
export interface IProfileActivity {
  submissionId: string;
  action: 'SENT' | 'RESENT' | 'RETURNED' | 'SENT_TO_DVC' | 'APPROVED' | 'RELEASED' | 'FILED' | 'WITHDRAWN';
  at: string;
  kind: 'SEMESTER' | 'OMITTED' | 'DEGREE';
  sequence?: number | null;
  session: string;
  semester: string;
  title?: string | null;
  department?: string | null;
  level?: string | null;
}
