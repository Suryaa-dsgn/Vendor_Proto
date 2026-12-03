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

/** Who performs a step. Only vendor steps can ever ask the vendor for photos or location. */
export type StepActor = 'vendor' | 'arth' | 'system';

/** What the photo must show. Drives the in-camera instructions. */
export type PhotoSubject = 'office_entrance' | 'document_in_hand' | 'document_pages' | 'fee_receipt' | 'sealed_envelope' | 'problem';

/**
 * A place a step is expected to happen. Demo locations are FICTIONAL: their
 * coordinates sit near 0°, 0° (open ocean) so they can never identify a real office.
 */
export interface ExpectedLocation {
  id: string;
  label: string;
  lat: number;
  lng: number;
  /** Plain-language directions shown to the vendor (no coordinates). */
  directions: string[];
}

export interface StepVerification {
  photo: {
    required: boolean;
    /** Minimum and maximum photos for one submission. */
    min: number;
    max: number;
    subject: PhotoSubject;
    /** Optional per-shot labels, e.g. "Page 1". */
    shotLabels?: string[];
    tips: string[];
  };
  location: {
    required: boolean;
    /** Absent = recorded only, not compared ("expected location not configured"). */
    expected?: ExpectedLocation;
    /** Distance from the expected point that still counts as "at the place". */
    toleranceM: number;
    /** Readings less accurate than this are refused as "poor accuracy". */
    maxAccuracyM: number;
    /** Max gap between the location reading and the photo capture time. */
    maxReadingAgeSec: number;
  };
}

/** Step-level problems a vendor can ask Arth to authorise an exception for. */
export type ExceptionCode = 'photography_prohibited' | 'wrong_office' | 'location_not_working' | 'camera_not_working';

export interface WorkStep {
  id: StepId;
  label: string;
  hint: string;
  /** confirm = one tap (only when no verification is configured); evidence/handover = completed by those flows. */
  kind: 'confirm' | 'evidence' | 'review' | 'handover';
  actor: StepActor;
  instructions: string[];
  /** Steps that must be finished (and approved, where configured) before this one. */
  prerequisites: StepId[];
  /** Present = the vendor must capture camera/location proof to finish this step. */
  verification?: StepVerification;
  /** Arth must approve this step's proof before later steps open. */
  arthApprovalRequired: boolean;
  exceptionReasons: ExceptionCode[];
  doneAt?: ISO;
}

// ---- Step-level field proof ---------------------------------------------------

export type LocationOutcome =
  | 'matched'
  | 'mismatch'
  | 'poor_accuracy'
  | 'stale'
  | 'unavailable'
  | 'timeout'
  | 'denied'
  | 'not_configured'
  | 'not_required'
  | 'waived';

export interface LocationReading {
  lat: number;
  lng: number;
  accuracyM: number;
  readAt: ISO;
}

export interface LocationCheck {
  outcome: LocationOutcome;
  /** Removed before anything is written to browser storage for real-device captures. */
  reading?: LocationReading;
  readingRedacted?: boolean;
  expected?: { id: string; label: string; lat: number; lng: number; toleranceM: number };
  distanceM?: number;
  maxAccuracyM: number;
}

export type ProofReviewStatus = 'not_required' | 'pending' | 'approved' | 'changes_requested';

/** One immutable proof submission for one step. Never edited after receipt except its review fields. */
export interface StepEvidence {
  id: string;
  jobId: string;
  assignmentId: string;
  stepId: StepId;
  vendorId: string;
  /** 1-based, per step. A resubmission is a new record; earlier ones stay. */
  version: number;
  /** 'device' = real browser camera/GPS. 'simulation' = demo generator. Never mixed. */
  captureMode: 'device' | 'simulation';
  photos: EvidenceFileMeta[];
  photoCapturedAt?: ISO;
  location: LocationCheck;
  /** The client's idempotency key for this submission. */
  clientSubmissionId: string;
  /** Mock-server receipt time. Evidence counts as submitted only once this exists. */
  receivedAt: ISO;
  review: { status: ProofReviewStatus; remarks?: string; reviewer?: string; reviewedAt?: ISO };
  /** Approved Arth exception this submission relied on, if any. */
  exceptionId?: string;
  /** Previous record for the same step that this one follows (after changes were requested). */
  supersedes?: string;
}

export type ExceptionStatus = 'requested' | 'approved' | 'declined';

export interface StepException {
  id: string;
  ref: string;
  stepId: StepId;
  code: ExceptionCode;
  note: string;
  status: ExceptionStatus;
  requestedAt: ISO;
  decidedAt?: ISO;
  decidedBy?: string;
  /** Requirements Arth waived on approval. */
  waives: ('photo' | 'location')[];
  /** Arth-approved alternate place (e.g. counter moved to another building). */
  alternateLocation?: ExpectedLocation;
  history: { at: ISO; by: 'vendor' | 'arth'; text: string }[];
}

export interface RawLocationResult {
  reading?: LocationReading;
  failure?: 'denied' | 'unavailable' | 'timeout';
}

/** What the vendor's device (or the simulator) sends with a proof submission. */
export interface ProofCapture {
  mode: 'device' | 'simulation';
  photos: EvidenceFileMeta[];
  photoCapturedAt?: ISO;
  /** Undefined when the step does not ask for location. */
  location?: RawLocationResult;
}

export interface CaptureSimulation {
  enabled: boolean;
  camera: 'ok' | 'denied' | 'unavailable';
  location: 'match' | 'mismatch' | 'poor_accuracy' | 'denied' | 'unavailable' | 'timeout';
}

export type WorkflowId = 'certified_copy' | 'fee_payment';

export interface SafeInstructionPacket {
  id: string;
  officeName: string;
  /** Fictional expected location for office-based steps. */
  officeLocation: ExpectedLocation;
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
  /**
   * camera    = captured live in this app via getUserMedia (preview in memory only)
   * simulated = generated by the labelled demo camera (never real evidence)
   * sample    = legacy fictional seed photo
   * device    = legacy file picker; no longer offered anywhere in the vendor UI and refused as proof
   */
  source: 'camera' | 'simulated' | 'device' | 'sample';
  label?: string;
  capturedAt?: ISO;
  width?: number;
  height?: number;
};

export interface EvidenceReview {
  decision: 'approved' | 'rejected_with_reason';
  reason?: string;
  reviewer: string;
  reviewedAt: ISO;
}

export interface EvidenceSubmission {
  /** Pointer to the canonical StepEvidence record for the add_proof step. */
  evidenceId?: string;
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
  /** Step the problem was reported from, if any. */
  stepId?: StepId;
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

// ---- Job messages (vendor <-> Arth Operations) --------------------------------

/** Common field situations offered as one-tap replies. */
export type QuickReplyCode = 'reached_office' | 'long_queue' | 'office_closed' | 'document_not_ready' | 'fee_asked' | 'running_late' | 'need_directions';

/**
 * One message in a job's conversation. Text only: photos go through the proof steps,
 * fees through a structured request. Messages never change job, step or QC state.
 */
export interface JobMessage {
  id: string;
  from: 'vendor' | 'arth';
  /** 'You' for the vendor; a team label for Arth (never a personal phone or email). */
  author: string;
  text: string;
  quickReply?: QuickReplyCode;
  /** Vendor's client-generated id; a retry with the same id never duplicates. */
  clientId?: string;
  /** Mock server receipt time. A vendor message exists only once received. */
  at: ISO;
}

export interface JobConversation {
  /** Scoped to this vendor's assignment; a reassignment starts a new, empty conversation. */
  assignmentId: string;
  messages: JobMessage[];
  /** Last time the vendor opened the conversation (unread = Arth messages after this). */
  vendorReadAt?: ISO;
  /** Last time Arth read it (simulated). Drives "Seen by Arth". */
  arthReadAt?: ISO;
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
  /** This vendor's assignment to the job (a reassignment creates a new job/assignment). */
  assignmentId: string;
  workflowId: WorkflowId;
  /** Append-only proof log for every field step (including document pages). */
  stepEvidence: StepEvidence[];
  stepExceptions: StepException[];
  dueISO: ISO;
  agreedPayoutINR: number;
  evidenceVersions: EvidenceSubmission[];
  issues: Issue[];
  conversation: JobConversation;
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
  | 'job_cancelled'
  | 'proof_changes_requested'
  | 'proof_approved'
  | 'exception_decided'
  | 'arth_message';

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
  workflowId: WorkflowId;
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
  schema: 3;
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
  /** DEMO ONLY. Labelled simulated camera/location. Ignored unless demo controls are enabled. */
  simulation: CaptureSimulation;
  /** DEMO ONLY. Simulated Arth auto-reply to vendor messages. */
  autoReply: boolean;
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
  | 'inactive'
  | 'proof_required';

export interface Actor {
  role: 'vendor' | 'ops';
  vendorId?: string;
}
