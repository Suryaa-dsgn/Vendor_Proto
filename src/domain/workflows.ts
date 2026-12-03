/**
 * Configurable step workflows, one per service type. Nothing here is a universal
 * workflow: each service declares its own steps, actors, prerequisites, proof rules,
 * approval gates and allowed exception reasons.
 *
 * Production equivalent: a server-side, versioned workflow definition (Process
 * Engine template) that the vendor app reads. The app must never decide these rules.
 */
import type { ExceptionCode, SafeInstructionPacket, StepVerification, WorkStep, WorkflowId } from './types';

const OFFICE_TOLERANCE_M = 150;
const MIN_ACCURACY_M = 100;
const MAX_READING_AGE_SEC = 120;

const ALL_FIELD_EXCEPTIONS: ExceptionCode[] = ['photography_prohibited', 'wrong_office', 'location_not_working', 'camera_not_working'];

function atOffice(packet: SafeInstructionPacket, photo: StepVerification['photo']): StepVerification {
  return {
    photo,
    location: {
      required: true,
      expected: packet.officeLocation,
      toleranceM: OFFICE_TOLERANCE_M,
      maxAccuracyM: MIN_ACCURACY_M,
      maxReadingAgeSec: MAX_READING_AGE_SEC,
    },
  };
}

/** Location is recorded with the proof but not compared (no expected place configured). */
function recordedOnly(photo: StepVerification['photo']): StepVerification {
  return { photo, location: { required: true, toleranceM: OFFICE_TOLERANCE_M, maxAccuracyM: MIN_ACCURACY_M, maxReadingAgeSec: MAX_READING_AGE_SEC } };
}

const pageLabels = (n: number) => Array.from({ length: n }, (_, i) => `Page ${i + 1}`);

const arrival = (packet: SafeInstructionPacket): WorkStep => ({
  id: 'visit_office',
  label: 'Visit the office',
  hint: 'Arrival photo at the office entrance.',
  kind: 'confirm',
  actor: 'vendor',
  instructions: [`Go to ${packet.officeName}.`, 'At the entrance, take one photo that shows the office name board.'],
  prerequisites: [],
  verification: atOffice(packet, {
    required: true,
    min: 1,
    max: 1,
    subject: 'office_entrance',
    tips: ['Stand outside the entrance', 'Show the office name board', 'No people’s faces in close-up'],
  }),
  arthApprovalRequired: false,
  exceptionReasons: ALL_FIELD_EXCEPTIONS,
});

const reviewStep: WorkStep = {
  id: 'send_review',
  label: 'Arth checks photos',
  hint: 'Arth checks the photos before the next step.',
  kind: 'review',
  actor: 'arth',
  instructions: [],
  prerequisites: ['add_proof'],
  arthApprovalRequired: false,
  exceptionReasons: [],
};

export function buildWorkflow(id: WorkflowId, packet: SafeInstructionPacket): WorkStep[] {
  switch (id) {
    case 'certified_copy': {
      const steps: WorkStep[] = [
        arrival(packet),
        {
          id: 'collect_document',
          label: 'Collect the document',
          hint: 'Photo of the certified copy in your hand at the counter.',
          kind: 'confirm',
          actor: 'vendor',
          instructions: [`At ${packet.counter}, collect: ${packet.whatToCollect}.`, 'Before leaving the counter, take one photo of the first page in your hand.'],
          prerequisites: ['visit_office'],
          verification: atOffice(packet, {
            required: true,
            min: 1,
            max: 1,
            subject: 'document_in_hand',
            tips: ['Hold the first page so the office stamp shows', 'Keep the counter in the background'],
          }),
          arthApprovalRequired: false,
          exceptionReasons: ['photography_prohibited', 'location_not_working', 'camera_not_working'],
        },
        {
          id: 'add_proof',
          label: 'Send photos to Arth',
          hint: 'A clear photo of every page.',
          kind: 'evidence',
          actor: 'vendor',
          instructions: ['Photograph every page in good light.', 'You can do this after leaving the office.'],
          prerequisites: ['collect_document'],
          // Pages may be photographed away from the office, so location is recorded, not compared.
          verification: recordedOnly({
            required: true,
            min: packet.expectedPages,
            max: Math.max(packet.expectedPages, 10),
            subject: 'document_pages',
            shotLabels: pageLabels(packet.expectedPages),
            tips: ['All four corners inside the frame', 'Text sharp, no glare or shadow', 'Office stamp visible'],
          }),
          arthApprovalRequired: true,
          exceptionReasons: ['camera_not_working', 'location_not_working'],
        },
        reviewStep,
      ];
      if (packet.requiresPhysicalHandover) {
        steps.push({
          id: 'hand_over',
          label: 'Hand over originals',
          hint: 'Photo of the sealed envelope at handover.',
          kind: 'handover',
          actor: 'vendor',
          instructions: ['Seal the originals in the Arth envelope.', 'Take one photo of the sealed envelope as you hand it over.'],
          prerequisites: ['send_review'],
          // Courier pickup can happen anywhere, so location is recorded only.
          verification: recordedOnly({
            required: true,
            min: 1,
            max: 1,
            subject: 'sealed_envelope',
            tips: ['Show the sealed Arth envelope', 'Include the courier slip or front-desk counter if you can'],
          }),
          arthApprovalRequired: false,
          exceptionReasons: ['camera_not_working', 'location_not_working'],
        });
      }
      return steps;
    }
    case 'fee_payment':
      // No document collection and no handover: arrive, then photograph the receipt AT the office.
      return [
        arrival(packet),
        {
          id: 'add_proof',
          label: 'Photograph the fee receipt',
          hint: 'Photo of the stamped receipt, taken at the office.',
          kind: 'evidence',
          actor: 'vendor',
          instructions: [`Pay at ${packet.counter}.`, 'Photograph the stamped receipt before you leave the office.'],
          prerequisites: ['visit_office'],
          verification: atOffice(packet, {
            required: true,
            min: packet.expectedPages,
            max: Math.max(packet.expectedPages, 3),
            subject: 'fee_receipt',
            shotLabels: pageLabels(packet.expectedPages),
            tips: ['Whole receipt inside the frame', 'Amount and stamp readable'],
          }),
          arthApprovalRequired: true,
          exceptionReasons: ['photography_prohibited', 'wrong_office', 'location_not_working', 'camera_not_working'],
        },
        { ...reviewStep, label: 'Arth checks the receipt' },
      ];
  }
}

export const EXCEPTION_LABELS: Record<ExceptionCode, string> = {
  photography_prohibited: 'Photos are not allowed here',
  wrong_office: 'Office has moved or is different',
  location_not_working: 'My location is not working',
  camera_not_working: 'My camera is not working',
};
