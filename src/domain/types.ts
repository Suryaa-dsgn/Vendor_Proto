/**
 * Prototype domain contract (design proposal, NOT an existing Nucleus API/DocType).
 * See README "Mapping to Nucleus concepts".
 *
 * Deliberately absent from every type: parent order, sibling items, customer
 * name/phone/email/address, customer price, margin, internal Ops notes and
 * other vendors' identities. Do not add them.
 */

export type ISO = string;

// ---- 5A Per-recipient offer lifecycle --------------------------------------
export type OfferStatus =
  | 'delivered'
  | 'viewed'
  | 'interested'
  | 'declined'
  | 'expired'
  | 'withdrawn'
  | 'selected'
  | 'not_selected';

export type DeclineReason = 'busy' | 'too_far' | 'cant_finish_on_time' | 'other' | 'cancelled_availability';

export interface VendorOffer {
  id: string;
  /** Human-readable reference shown to the vendor. */
  ref: string;
  roundId: string;
  recipientVendorId: string;
  taskPacketId: string;
  serviceLabel: string;
  officeLabel: string;
  broadArea: string;
  description: string;
  prerequisites: string[];
  estimatedTurnaround: string;
  payoutINR: number;
  deadlineISO: ISO;
  responseDeadlineISO: ISO;
  status: OfferStatus;
  declineReason?: DeclineReason;
  respondedAt?: ISO;
  /** Set when this recipient became the confirmed executor. */
  jobId?: string;
  version: number;
}

// ---- 5B Vendor job execution lifecycle --------------------------------------
export type JobStatus =
  | 'confirmed'
  | 'ready_to_start'
  | 'in_progress'
  | 'evidence_submitted'
  | 'under_ops_review'
  | 'changes_requested'
  | 'qc_approved'
  | 'physical_handover_pending'
  | 'handed_to_arth'
  | 'awaiting_arth_closeout'
  | 'completed'
  | 'cancelled'
  | 'reassigned';

export type StepId = 'visit_office' | 'collect_document' | 'add_proof' | 'send_review' | 'hand_over';

export interface WorkStep {
  id: StepId;
  label: string;
  hint: string;
  /** confirm = one tap; evidence/handover = completed by those flows. */
  kind: 'confirm' | 'evidence' | 'review' | 'handover';
  doneAt?: ISO;
}

export interface SafeInstructionPacket {
  id: string;
  officeName: string;
  officeAddressLine: string;
  officeHours: string;
  counter: string;
  whatToCollect: string;
  steps: string[];
  /** Fictional document identifiers that are necessary to execute the task. */
  permittedReferences: { label: string; value: string }[];
  expectedPages: number;
  requiresPhysicalHandover: boolean;
  handoverInstructions: string;
  usageNote: string;
  approvedExpenses: string;
}

export type EvidenceFileMeta = {
  id: string;
  name: string;
  type: string;
  sizeBytes: number;
  /** 'sample' files are rendered as a generated fake document thumbnail. */
  source: 'device' | 'sample';
  label?: string;
};

export interface EvidenceReview {
  decision: 'approved' | 'rejected_with_reason';
  reason?: string;
  reviewer: string;
  reviewedAt: ISO;
}

export interface EvidenceSubmission {
  version: number;
  serverRef: string;
  files: EvidenceFileMeta[];
  submittedAt: ISO;
  review?: EvidenceReview;
}

export type IssueCode =
  | 'office_closed'
  | 'document_not_found'
  | 'need_more_information'
  | 'extra_fee_requested'
  | 'cannot_finish_on_time'
  | 'other';

export type IssueStatus = 'sent' | 'under_review' | 'response_received' | 'resolved';

export interface IssueMessage {
  id: string;
  from: 'vendor' | 'arth';
  author: string;
  text: string;
  at: ISO;
}

export interface Issue {
  id: string;
  ref: string;
  code: IssueCode;
  status: IssueStatus;
  createdAt: ISO;
  messages: IssueMessage[];
  photo?: EvidenceFileMeta;
  fee?: { amountINR: number; decision: 'pending' | 'approved' | 'declined'; decidedAt?: ISO };
}

// ---- 5D Physical handover ----------------------------------------------------
export type HandoverStatus =
  | 'not_ready'
  | 'ready_for_handover'
  | 'pickup_scheduled'
  | 'dropoff_planned'
  | 'in_transit'
  | 'received_by_arth';

export interface Handover {
  status: HandoverStatus;
  method?: 'courier' | 'dropoff';
  courierRef?: string;
  receiptPhoto?: EvidenceFileMeta;
  packedAt?: ISO;
  reportedAt?: ISO;
  receivedAt?: ISO;
  receivedBy?: string;
}

export interface JobEvent {
  id: string;
  at: ISO;
  text: string;
}

export interface VendorJob {
  id: string;
  ref: string;
  vendorId: string;
  roundId: string;
  taskPacketId: string;
  serviceLabel: string;
  officeLabel: string;
  broadArea: string;
  status: JobStatus;
  steps: WorkStep[];
  /** Null once access is revoked (cancelled / reassigned). */
  approvedInstructionPacket: SafeInstructionPacket | null;
  dueISO: ISO;
  agreedPayoutINR: number;
  evidenceVersions: EvidenceSubmission[];
  issues: Issue[];
  handover?: Handover;
  eventLog: JobEvent[];
  closedReason?: string;
  confirmedAt: ISO;
  completedAt?: ISO;
}

// ---- Notifications ------------------------------------------------------------
export type NotificationKind =
  | 'new_offer'
  | 'response_received'
  | 'job_confirmed'
  | 'not_selected'
  | 'offer_expired'
  | 'offer_withdrawn'
  | 'changes_requested'
  | 'review_approved'
  | 'arth_replied'
  | 'handover_confirmed'
  | 'job_completed'
  | 'job_cancelled';

export interface AppNotification {
  id: string;
  vendorId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string;
  createdAt: ISO;
  read: boolean;
}

// ---- Vendors (fictional) & dispatch rounds ------------------------------------
export interface Vendor {
  id: string;
  name: string;
  displayRole: string;
  active: boolean;
  /** Simulated performance score used only by the mock selection rule. */
  trustScore: number;
  maxConcurrentJobs: number;
  specialties: string[];
  areas: string[];
  languages: string[];
}

/** Template for the job a round will create. Never shown to vendors directly. */
export interface TaskTemplate {
  taskPacketId: string;
  ref: string;
  serviceLabel: string;
  officeLabel: string;
  broadArea: string;
  description: string;
  prerequisites: string[];
  estimatedTurnaround: string;
  deadlineISO: ISO;
  packet: SafeInstructionPacket;
}

export interface DispatchRound {
  id: string;
  template: TaskTemplate;
  eligibleVendorIds: string[];
  payoutINR: number;
  expiresAt: ISO;
  status: 'open' | 'closed' | 'expired' | 'withdrawn';
  winnerVendorId?: string;
  createdAt: ISO;
}

export type NetworkMode = 'online' | 'offline' | 'flaky';

export interface DemoLogEntry {
  id: string;
  at: ISO;
  text: string;
}

export interface World {
  schema: 1;
  scenarioId: string;
  clock: ISO;
  activeVendorId: string;
  vendors: Vendor[];
  rounds: DispatchRound[];
  offers: VendorOffer[];
  jobs: VendorJob[];
  notifications: AppNotification[];
  /** Idempotency keys already applied by the mock server. */
  processedRequests: Record<string, ISO>;
  /** DEMO PANEL ONLY. Never read by vendor selectors. */
  demoLog: DemoLogEntry[];
  network: NetworkMode;
  seq: number;
  signedIn: boolean;
  onboarded: boolean;
}

export type Result<T = undefined> =
  | { ok: true; world: World; value: T }
  | { ok: false; code: ErrorCode; message: string };

export type ErrorCode =
  | 'not_found'
  | 'forbidden'
  | 'expired'
  | 'withdrawn'
  | 'already_decided'
  | 'invalid_state'
  | 'validation'
  | 'capacity'
  | 'inactive';

export interface Actor {
  role: 'vendor' | 'ops';
  vendorId?: string;
}
