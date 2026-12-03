/**
 * Fictional sample data. Every office, person, number and reference here is invented.
 * Do not replace with real customer, government or vendor data.
 */
import type { ExpectedLocation, SafeInstructionPacket, TaskTemplate, Vendor } from '@/domain/types';

/**
 * FICTIONAL expected locations. Coordinates are deliberately placed near 0°, 0°
 * (open ocean, "Null Island") so they can never point at a real office or person.
 * A real phone will therefore always show "location mismatch" unless the labelled
 * simulation mode is used. That is intended: success is never hardcoded.
 */
const loc = (id: string, label: string, lat: number, lng: number, directions: string[]): ExpectedLocation => ({ id, label, lat, lng, directions });

export const LOCATIONS = {
  GFL: loc('LOC-DEMO-SRO-GFL', 'Sub-Registrar Office, Greenfield Layout', 0.0412, 0.0731, [
    'Civic Block is the grey building opposite the 4th Cross bus stop.',
    'Take the stairs on the left to the 2nd floor.',
    'The record room is at the end of the corridor, Counter 3.',
  ]),
  GFL_ANNEXE: loc('LOC-DEMO-SRO-GFL-ANNEXE', 'Record room annexe, Greenfield Layout', 0.0429, 0.0745, [
    'The record room has moved for this week to the single-storey annexe behind Civic Block.',
    'Enter from the side gate on 5th Cross.',
  ]),
  RVE: loc('LOC-DEMO-SRO-RVE', 'Sub-Registrar Office, Riverside Extension', 0.0386, 0.0815, [
    'Old Mill Compound gate is next to the water tank.',
    'Block B is the second building on the right. Ground floor, Counter 3.',
  ]),
  RVE14: loc('LOC-DEMO-JSR-RVE14', 'Joint Sub-Registrar, Riverside Ward 14', 0.0359, 0.0842, [
    'On Old Market Road, above the cooperative bank.',
    'First floor, ask for the record keeper.',
  ]),
  LKV: loc('LOC-DEMO-SRO-LKV', 'Sub-Registrar Office, Lakeview Ward', 0.0451, 0.0668, [
    'Lake Road Annexe is behind the ward office, entry from Lake Road.',
    'Ground floor, Counter 3.',
  ]),
  LKV_TALUK: loc('LOC-DEMO-TLK-LKV', 'Taluk Office, Lakeview Ward', 0.0447, 0.0672, [
    'Revenue Building is the first building inside the taluk campus.',
    'Fee counter 1 is on the ground floor, right of the entrance.',
  ]),
} satisfies Record<string, ExpectedLocation>;

/** DEMO: a fictional temporary counter about 300 m from an office, used when Arth approves "office has moved". */
export function annexeFor(office: ExpectedLocation): ExpectedLocation {
  return {
    id: `${office.id}-ANNEXE`,
    label: `Temporary counter near ${office.label}`,
    lat: office.lat + 0.0027,
    lng: office.lng,
    directions: ['The counter has moved for this week to the annexe behind the main building.', 'Enter from the side gate and ask at the help desk.'],
  };
}

export const VENDORS: Vendor[] = [
  {
    id: 'v-ravi',
    name: 'Ravi',
    displayRole: 'Field vendor',
    active: true,
    trustScore: 82,
    maxConcurrentJobs: 4,
    specialties: ['Certified copy retrieval', 'Government fee payment proof'],
    areas: ['Greenfield Layout', 'Lakeview Ward', 'Riverside Extension'],
    languages: ['English', 'Kannada (spoken)', 'Hindi'],
  },
  {
    id: 'v-meera',
    name: 'Meera',
    displayRole: 'Field vendor',
    active: true,
    trustScore: 88,
    maxConcurrentJobs: 4,
    specialties: ['Certified copy retrieval'],
    areas: ['Greenfield Layout', 'Riverside Extension'],
    languages: ['English', 'Kannada (spoken)'],
  },
  {
    id: 'v-arjun',
    name: 'Arjun',
    displayRole: 'Field vendor',
    active: true,
    trustScore: 75,
    maxConcurrentJobs: 2,
    specialties: ['Certified copy retrieval'],
    areas: ['Lakeview Ward'],
    languages: ['English', 'Tamil'],
  },
];

const HANDOVER_TEXT =
  'Pack the originals flat in the Arth document envelope. Then either hand them to the Arth courier partner ("DemoCourier") ' +
  'or drop them at the Arth front desk: Ground floor, Sample Tower, Hill Road, 10:00 AM to 6:00 PM.';

function ccPacket(id: string, office: string, address: string, docNo: string, pages: number, location: ExpectedLocation): SafeInstructionPacket {
  return {
    id,
    officeName: office,
    officeLocation: location,
    officeAddressLine: address,
    officeHours: 'Mon to Sat, 10:00 AM to 5:30 PM',
    counter: 'Counter 3, Record room',
    whatToCollect: `Certified copy of a registered sale deed (${pages} pages)`,
    steps: [
      'Go to the record room counter and show your Arth vendor ID.',
      'Give the request slip and the document number below.',
      'Collect the certified copy and check every page is stamped.',
      'Photograph every page in good light, then send to Arth for review.',
    ],
    permittedReferences: [
      { label: 'Document number', value: docNo },
      { label: 'Registration year', value: '2019' },
      { label: 'Arth request slip', value: `ARQ-${docNo.slice(-3)}` },
    ],
    expectedPages: pages,
    requiresPhysicalHandover: true,
    handoverInstructions: HANDOVER_TEXT,
    usageNote: 'Use these references only to request this one document. Do not share them, and do not keep copies after handover.',
    approvedExpenses: 'Office copy fee is prepaid by Arth. Any extra fee needs approval in the app before you pay.',
  };
}

const day = (base: string, days: number, hh: number, mm = 0) => {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + days);
  // Times are authored in IST (UTC+5:30).
  d.setUTCHours(hh - 5, mm - 30, 0, 0);
  return d.toISOString();
};

/** Mock server "now": Wed 2 Dec 2026, 9:30 AM IST. */
export const NOW = '2026-12-02T04:00:00.000Z';
export const at = (days: number, hh: number, mm = 0) => day(NOW, days, hh, mm);

const CC_DESC = 'Collect a certified copy of a registered sale deed from the record room, photograph it for Arth review, then hand the original copy to Arth.';
const CC_PREREQ = ['Carry your Arth vendor ID card', 'Office copy fee is prepaid by Arth'];

export const T = {
  AV2041: {
    taskPacketId: 'TP-2041',
    ref: 'AV-2041',
    serviceLabel: 'Certified Copy retrieval',
    officeLabel: 'Sub-Registrar Office, Greenfield Layout',
    broadArea: 'Greenfield Layout, east zone',
    description: CC_DESC,
    prerequisites: CC_PREREQ,
    estimatedTurnaround: 'About half a day at the office',
    deadlineISO: at(2, 17),
    workflowId: 'certified_copy',
    packet: ccPacket('TP-2041', 'Sub-Registrar Office, Greenfield Layout', '2nd floor, Civic Block, 4th Cross, Greenfield Layout', 'SMP-GFL-2026-00417', 2, LOCATIONS.GFL),
  },
  AV2044: {
    taskPacketId: 'TP-2044',
    ref: 'AV-2044',
    serviceLabel: 'Certified Copy retrieval',
    officeLabel: 'Sub-Registrar Office, Riverside Extension',
    broadArea: 'Riverside Extension',
    description: CC_DESC,
    prerequisites: CC_PREREQ,
    estimatedTurnaround: 'About half a day at the office',
    deadlineISO: at(3, 17),
    workflowId: 'certified_copy',
    packet: ccPacket('TP-2044', 'Sub-Registrar Office, Riverside Extension', 'Block B, Old Mill Compound, Riverside Extension', 'SMP-RVE-2026-00982', 3, LOCATIONS.RVE),
  },
  AV2047: {
    taskPacketId: 'TP-2047',
    ref: 'AV-2047',
    serviceLabel: 'Certified Copy retrieval',
    officeLabel: 'Office of the Joint Sub-Registrar and Record Keeper, Old Market Road, Riverside Extension Ward 14',
    broadArea: 'Riverside Extension Ward 14',
    description: CC_DESC,
    prerequisites: CC_PREREQ,
    estimatedTurnaround: 'One office visit, may need a second visit',
    deadlineISO: at(4, 17),
    workflowId: 'certified_copy',
    packet: ccPacket('TP-2047', 'Office of the Joint Sub-Registrar and Record Keeper', 'Old Market Road, Riverside Extension Ward 14', 'SMP-RVE-2026-01133', 2, LOCATIONS.RVE14),
  },
  AV2050: {
    taskPacketId: 'TP-2050',
    ref: 'AV-2050',
    serviceLabel: 'Certified Copy retrieval',
    officeLabel: 'Sub-Registrar Office, Lakeview Ward',
    broadArea: 'Lakeview Ward',
    description: CC_DESC,
    prerequisites: CC_PREREQ,
    estimatedTurnaround: 'About half a day at the office',
    deadlineISO: at(3, 13),
    workflowId: 'certified_copy',
    packet: ccPacket('TP-2050', 'Sub-Registrar Office, Lakeview Ward', 'Lake Road Annexe, Lakeview Ward', 'SMP-LKV-2026-00221', 2, LOCATIONS.LKV),
  },
  AV2038: {
    taskPacketId: 'TP-2038',
    ref: 'AV-2038',
    serviceLabel: 'Certified Copy retrieval',
    officeLabel: 'Sub-Registrar Office, Lakeview Ward',
    broadArea: 'Lakeview Ward',
    description: CC_DESC,
    prerequisites: CC_PREREQ,
    estimatedTurnaround: 'About half a day at the office',
    deadlineISO: at(1, 17),
    workflowId: 'certified_copy',
    packet: ccPacket('TP-2038', 'Sub-Registrar Office, Lakeview Ward', 'Lake Road Annexe, Lakeview Ward', 'SMP-LKV-2026-00198', 2, LOCATIONS.LKV),
  },
  AV2035: {
    taskPacketId: 'TP-2035',
    ref: 'AV-2035',
    serviceLabel: 'Certified Copy retrieval',
    officeLabel: 'Sub-Registrar Office, Greenfield Layout',
    broadArea: 'Greenfield Layout, east zone',
    description: CC_DESC,
    prerequisites: CC_PREREQ,
    estimatedTurnaround: 'About half a day at the office',
    deadlineISO: at(1, 13),
    workflowId: 'certified_copy',
    packet: ccPacket('TP-2035', 'Sub-Registrar Office, Greenfield Layout', '2nd floor, Civic Block, 4th Cross, Greenfield Layout', 'SMP-GFL-2026-00366', 2, LOCATIONS.GFL),
  },
  AV2032: {
    taskPacketId: 'TP-2032',
    ref: 'AV-2032',
    serviceLabel: 'Government fee payment proof',
    officeLabel: 'Taluk Office, Lakeview Ward',
    broadArea: 'Lakeview Ward',
    description: 'Pay a prepaid sample counter fee at the taluk office and photograph the official receipt for Arth review. No originals to hand over.',
    prerequisites: ['Fee amount is prepaid by Arth'],
    estimatedTurnaround: 'Under 2 hours at the office',
    deadlineISO: at(0, 17),
    workflowId: 'fee_payment',
    packet: {
      id: 'TP-2032',
      officeName: 'Taluk Office, Lakeview Ward',
      officeLocation: LOCATIONS.LKV_TALUK,
      officeAddressLine: 'Ground floor, Revenue Building, Lakeview Ward',
      officeHours: 'Mon to Fri, 10:00 AM to 5:00 PM',
      counter: 'Fee counter 1',
      whatToCollect: 'Official fee receipt (1 page)',
      steps: ['Go to fee counter 1.', 'Pay the prepaid sample fee using the Arth slip.', 'Photograph the stamped receipt and send it for review.'],
      permittedReferences: [{ label: 'Fee slip', value: 'FEE-LKV-2026-0057' }],
      expectedPages: 1,
      requiresPhysicalHandover: false,
      handoverInstructions: 'No handover needed for this service.',
      usageNote: 'Use the fee slip only for this payment.',
      approvedExpenses: 'Counter fee prepaid by Arth.',
    },
  },
  AV2029: {
    taskPacketId: 'TP-2029',
    ref: 'AV-2029',
    serviceLabel: 'Certified Copy retrieval',
    officeLabel: 'Sub-Registrar Office, Riverside Extension',
    broadArea: 'Riverside Extension',
    description: CC_DESC,
    prerequisites: CC_PREREQ,
    estimatedTurnaround: 'About half a day at the office',
    deadlineISO: at(-4, 17),
    workflowId: 'certified_copy',
    packet: ccPacket('TP-2029', 'Sub-Registrar Office, Riverside Extension', 'Block B, Old Mill Compound, Riverside Extension', 'SMP-RVE-2026-00870', 2, LOCATIONS.RVE),
  },
  AV2017: {
    taskPacketId: 'TP-2017',
    ref: 'AV-2017',
    serviceLabel: 'Certified Copy retrieval',
    officeLabel: 'Sub-Registrar Office, Greenfield Layout',
    broadArea: 'Greenfield Layout, east zone',
    description: CC_DESC,
    prerequisites: CC_PREREQ,
    estimatedTurnaround: 'About half a day at the office',
    deadlineISO: at(-1, 17),
    workflowId: 'certified_copy',
    packet: ccPacket('TP-2017', 'Sub-Registrar Office, Greenfield Layout', '2nd floor, Civic Block, 4th Cross, Greenfield Layout', 'SMP-GFL-2026-00290', 2, LOCATIONS.GFL),
  },
} satisfies Record<string, TaskTemplate>;

/** Arth remarks for field-step proof (arrival, collection). */
export const STEP_REJECTION_PRESETS = [
  'The office name board is not visible. Please retake the arrival photo from the entrance.',
  'The photo is too dark to read. Please retake it in better light.',
];

export const REJECTION_PRESETS = [
  'Page 2 is blurry. Please upload a clearer photo.',
  'Page 1 is missing. Please add a photo of every page.',
  'The office stamp is cut off on page 2. Please retake it with the full page visible.',
  'This looks like the fee receipt, not the certified copy. Please photograph the certified copy.',
];

export const REPLY_PRESETS = [
  'Thanks for telling us. Please wait at the office; we are calling the record room now.',
  'Please try again tomorrow morning. The due date has been moved by Arth.',
  'Go to counter 5 instead. The record room has moved for this week.',
];
