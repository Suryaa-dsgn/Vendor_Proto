/**
 * Fictional sample data. Every office, person, number and reference here is invented.
 * Do not replace with real customer, government or vendor data.
 */
import type { SafeInstructionPacket, TaskTemplate, Vendor } from '@/domain/types';

export const VENDORS: Vendor[] = [
  {
    id: 'v-ravi',
    name: 'Ravi',
    displayRole: 'Field vendor',
    active: true,
    trustScore: 82,
    maxConcurrentJobs: 4,
    specialties: ['Certified copy retrieval', 'Government fee payment proof'],
    areas: ['Greenfield Layout (sample)', 'Lakeview Ward (sample)', 'Riverside Extension (sample)'],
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
    areas: ['Greenfield Layout (sample)', 'Riverside Extension (sample)'],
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
    areas: ['Lakeview Ward (sample)'],
    languages: ['English', 'Tamil'],
  },
];

const HANDOVER_TEXT =
  'Pack the originals flat in the Arth document envelope. Then either hand them to the Arth courier partner (sample: "DemoCourier") ' +
  'or drop them at the Arth front desk: Ground floor, Sample Tower, Hill Road (fictional), 10:00 AM to 6:00 PM.';

function ccPacket(id: string, office: string, address: string, docNo: string, pages: number): SafeInstructionPacket {
  return {
    id,
    officeName: office,
    officeAddressLine: address,
    officeHours: 'Mon to Sat, 10:00 AM to 5:30 PM (sample)',
    counter: 'Counter 3, Record room',
    whatToCollect: `Certified copy of a registered sale deed (${pages} pages)`,
    steps: [
      'Go to the record room counter and show your Arth vendor ID (sample).',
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
    approvedExpenses: 'Office copy fee is prepaid by Arth (sample). Any extra fee needs approval in the app before you pay.',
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
const CC_PREREQ = ['Carry your Arth vendor ID card (sample)', 'Office copy fee is prepaid by Arth (sample)'];

export const T = {
  AV2041: {
    taskPacketId: 'TP-2041',
    ref: 'AV-2041',
    serviceLabel: 'Certified Copy retrieval',
    officeLabel: 'Sub-Registrar Office (Sample), Greenfield Layout',
    broadArea: 'Greenfield Layout, east zone (sample area)',
    description: CC_DESC,
    prerequisites: CC_PREREQ,
    estimatedTurnaround: 'About half a day at the office',
    deadlineISO: at(2, 17),
    packet: ccPacket('TP-2041', 'Sub-Registrar Office (Sample), Greenfield Layout', '2nd floor, Civic Block (fictional), 4th Cross, Greenfield Layout', 'SMP-GFL-2026-00417', 2),
  },
  AV2044: {
    taskPacketId: 'TP-2044',
    ref: 'AV-2044',
    serviceLabel: 'Certified Copy retrieval',
    officeLabel: 'Sub-Registrar Office (Sample), Riverside Extension',
    broadArea: 'Riverside Extension (sample area)',
    description: CC_DESC,
    prerequisites: CC_PREREQ,
    estimatedTurnaround: 'About half a day at the office',
    deadlineISO: at(3, 17),
    packet: ccPacket('TP-2044', 'Sub-Registrar Office (Sample), Riverside Extension', 'Block B, Old Mill Compound (fictional), Riverside Extension', 'SMP-RVE-2026-00982', 3),
  },
  AV2047: {
    taskPacketId: 'TP-2047',
    ref: 'AV-2047',
    serviceLabel: 'Certified Copy retrieval',
    officeLabel: 'Office of the Joint Sub-Registrar and Record Keeper (Sample), Old Market Road, Riverside Extension Ward 14',
    broadArea: 'Riverside Extension Ward 14 (sample area)',
    description: CC_DESC,
    prerequisites: CC_PREREQ,
    estimatedTurnaround: 'One office visit, may need a second visit',
    deadlineISO: at(4, 17),
    packet: ccPacket('TP-2047', 'Office of the Joint Sub-Registrar and Record Keeper (Sample)', 'Old Market Road (fictional), Riverside Extension Ward 14', 'SMP-RVE-2026-01133', 2),
  },
  AV2050: {
    taskPacketId: 'TP-2050',
    ref: 'AV-2050',
    serviceLabel: 'Certified Copy retrieval',
    officeLabel: 'Sub-Registrar Office (Sample), Lakeview Ward',
    broadArea: 'Lakeview Ward (sample area)',
    description: CC_DESC,
    prerequisites: CC_PREREQ,
    estimatedTurnaround: 'About half a day at the office',
    deadlineISO: at(3, 13),
    packet: ccPacket('TP-2050', 'Sub-Registrar Office (Sample), Lakeview Ward', 'Lake Road Annexe (fictional), Lakeview Ward', 'SMP-LKV-2026-00221', 2),
  },
  AV2038: {
    taskPacketId: 'TP-2038',
    ref: 'AV-2038',
    serviceLabel: 'Certified Copy retrieval',
    officeLabel: 'Sub-Registrar Office (Sample), Lakeview Ward',
    broadArea: 'Lakeview Ward (sample area)',
    description: CC_DESC,
    prerequisites: CC_PREREQ,
    estimatedTurnaround: 'About half a day at the office',
    deadlineISO: at(1, 17),
    packet: ccPacket('TP-2038', 'Sub-Registrar Office (Sample), Lakeview Ward', 'Lake Road Annexe (fictional), Lakeview Ward', 'SMP-LKV-2026-00198', 2),
  },
  AV2035: {
    taskPacketId: 'TP-2035',
    ref: 'AV-2035',
    serviceLabel: 'Certified Copy retrieval',
    officeLabel: 'Sub-Registrar Office (Sample), Greenfield Layout',
    broadArea: 'Greenfield Layout, east zone (sample area)',
    description: CC_DESC,
    prerequisites: CC_PREREQ,
    estimatedTurnaround: 'About half a day at the office',
    deadlineISO: at(1, 13),
    packet: ccPacket('TP-2035', 'Sub-Registrar Office (Sample), Greenfield Layout', '2nd floor, Civic Block (fictional), 4th Cross, Greenfield Layout', 'SMP-GFL-2026-00366', 2),
  },
  AV2032: {
    taskPacketId: 'TP-2032',
    ref: 'AV-2032',
    serviceLabel: 'Government fee payment proof',
    officeLabel: 'Taluk Office (Sample), Lakeview Ward',
    broadArea: 'Lakeview Ward (sample area)',
    description: 'Pay a prepaid sample counter fee at the taluk office and photograph the official receipt for Arth review. No originals to hand over.',
    prerequisites: ['Fee amount is prepaid by Arth (sample)'],
    estimatedTurnaround: 'Under 2 hours at the office',
    deadlineISO: at(0, 17),
    packet: {
      id: 'TP-2032',
      officeName: 'Taluk Office (Sample), Lakeview Ward',
      officeAddressLine: 'Ground floor, Revenue Building (fictional), Lakeview Ward',
      officeHours: 'Mon to Fri, 10:00 AM to 5:00 PM (sample)',
      counter: 'Fee counter 1',
      whatToCollect: 'Official fee receipt (1 page)',
      steps: ['Go to fee counter 1.', 'Pay the prepaid sample fee using the Arth slip.', 'Photograph the stamped receipt and send it for review.'],
      permittedReferences: [{ label: 'Fee slip', value: 'FEE-LKV-2026-0057' }],
      expectedPages: 1,
      requiresPhysicalHandover: false,
      handoverInstructions: 'No handover needed for this service.',
      usageNote: 'Use the fee slip only for this payment.',
      approvedExpenses: 'Counter fee prepaid by Arth (sample).',
    },
  },
  AV2029: {
    taskPacketId: 'TP-2029',
    ref: 'AV-2029',
    serviceLabel: 'Certified Copy retrieval',
    officeLabel: 'Sub-Registrar Office (Sample), Riverside Extension',
    broadArea: 'Riverside Extension (sample area)',
    description: CC_DESC,
    prerequisites: CC_PREREQ,
    estimatedTurnaround: 'About half a day at the office',
    deadlineISO: at(-4, 17),
    packet: ccPacket('TP-2029', 'Sub-Registrar Office (Sample), Riverside Extension', 'Block B, Old Mill Compound (fictional), Riverside Extension', 'SMP-RVE-2026-00870', 2),
  },
  AV2017: {
    taskPacketId: 'TP-2017',
    ref: 'AV-2017',
    serviceLabel: 'Certified Copy retrieval',
    officeLabel: 'Sub-Registrar Office (Sample), Greenfield Layout',
    broadArea: 'Greenfield Layout, east zone (sample area)',
    description: CC_DESC,
    prerequisites: CC_PREREQ,
    estimatedTurnaround: 'About half a day at the office',
    deadlineISO: at(-1, 17),
    packet: ccPacket('TP-2017', 'Sub-Registrar Office (Sample), Greenfield Layout', '2nd floor, Civic Block (fictional), 4th Cross, Greenfield Layout', 'SMP-GFL-2026-00290', 2),
  },
} satisfies Record<string, TaskTemplate>;

export const REJECTION_PRESETS = [
  'Page 2 is blurry. Please upload a clearer photo.',
  'Page 1 is missing. Please add a photo of every page.',
  'The office stamp is cut off on page 2. Please retake it with the full page visible.',
  'This looks like the fee receipt, not the certified copy. Please photograph the certified copy.',
];

export const REPLY_PRESETS = [
  'Thanks for telling us. Please wait at the office; we are calling the record room now.',
  'Please try again tomorrow morning. The due date has been moved by Arth (sample).',
  'Go to counter 5 instead. The record room has moved for this week.',
];
