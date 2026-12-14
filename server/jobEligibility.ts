import type { CandidateProfile, JobItem } from '../src/types.ts';

export type EvidenceState = 'confirmed' | 'not_supported' | 'unknown';
export type GateStatus = 'pass' | 'block' | 'review';

export interface HardEligibilityResult {
  status: GateStatus;
  visa: EvidenceState;
  authenticity: EvidenceState;
  role: EvidenceState;
  reasons: string[];
}

/**
 * Only explicit, positive vacancy-specific sponsorship language counts.
 * Generic mentions of visas, relocation, or right-to-work are not sponsorship.
 */
export function classifyVisaEvidence(text: string): EvidenceState {
  const value = (text || '').replace(/\s+/g, ' ').trim();
  if (!value) return 'unknown';

  const negative = /\b(no|not|cannot|can't|unable to|will not|won't|do not|don't)\b.{0,70}\b(visa sponsorship|sponsor(?:ship)?|work permit sponsorship)\b|\b(visa sponsorship|sponsorship)\b.{0,70}\b(excluded|excludes|not available|not provided|unavailable|not offered)\b/i;
  if (negative.test(value)) return 'not_supported';

  const positive = /\b(we (?:can|will|do) sponsor|visa sponsorship (?:is )?(?:available|provided|offered)|sponsorship (?:is )?(?:available|provided|offered|considered)|(?:will|can) sponsor (?:the )?(?:successful )?candidate|employer-sponsored visa|work permit sponsorship (?:available|provided|offered)|sponsor(?:ship)? available for (?:international|overseas) applicants)\b/i;
  return positive.test(value) ? 'confirmed' : 'unknown';
}

export function classifyAuthenticity(job: Partial<JobItem>): EvidenceState {
  const url = String(job.url || '');
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return 'not_supported';
  }
  if (parsed.protocol !== 'https:') return 'not_supported';
  if (job.authenticity_status === 'suspicious') return 'not_supported';
  if (job.authenticity_status !== 'likely_official') return 'unknown';

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const knownAts = [
    'boards.greenhouse.io',
    'job-boards.greenhouse.io',
    'jobs.ashbyhq.com',
    'jobs.lever.co',
  ];
  const officialSource = /google careers/i.test(String(job.source || ''));
  const googleHost = host === 'google.com' || host.endsWith('.google.com');
  const trustedAts = knownAts.some((domain) => host === domain || host.endsWith('.' + domain));
  return (officialSource && googleHost) || trustedAts ? 'confirmed' : 'unknown';
}

export function classifyRoleFit(job: Partial<JobItem>): EvidenceState {
  const title = String(job.title || '').toLowerCase();
  const description = String(job.description || '').toLowerCase();
  const hardwareHeavyTitle = /\b(electronics? technician|electrical technician|electronics? engineer|electrical engineer|hardware engineer|hardware technician|hardware validation engineer|hardware test engineer|product hardware engineer|pcb designer|pcb design engineer|circuit design engineer|hardware test technician|assembly technician|electrical installer|electrical design engineer)\b/i.test(title);
  if (hardwareHeavyTitle) return 'not_supported';

  const explicitElectronicsDuties = /\b(pcb layout|schematic capture|circuit design|soldering|electrical installation|circuit board assembly|component-level repair|electronic assembly)\b/i.test(description);
  const softwareOrientedTitle = /\b(software|application|backend|back-end|frontend|front-end|qa|quality assurance|test automation|data|ai|machine learning|robotics software|firmware|cloud|it support|technical support|systems analyst|graduate|junior developer)\b/i.test(title);
  if (explicitElectronicsDuties && !softwareOrientedTitle) return 'not_supported';

  return 'confirmed';
}

function isRemoteRole(job: Partial<JobItem>): boolean {
  return /\b(remote|worldwide|work from anywhere|anywhere in the world)\b/i.test(
    String(job.location || '')
  );
}

function remoteIncludesCurrentResidence(profile: Partial<CandidateProfile>, job: Partial<JobItem>): boolean {
  const haystack = `${job.location || ''} ${job.description || ''}`.toLowerCase();
  if (/\b(worldwide|anywhere in the world|global remote)\b/i.test(haystack)) return true;
  const country = (profile.residence || '').split(',').pop()?.trim().toLowerCase() || '';
  return Boolean(country && haystack.includes(country));
}

/**
 * Mandatory gate for Daily Picks. Unknown is not treated as a pass.
 * Remote jobs must explicitly include the candidate's current country or be worldwide.
 */
export function evaluateHardEligibility(
  profile: Partial<CandidateProfile>,
  job: Partial<JobItem>
): HardEligibilityResult {
  const reasons: string[] = [];
  const visa = classifyVisaEvidence(`${job.visa_evidence || ''} ${job.description || ''}`);
  const authenticity = classifyAuthenticity(job);
  const role = classifyRoleFit(job);

  if (authenticity === 'not_supported') {
    reasons.push('Reject: the application URL is invalid, insecure, or marked suspicious.');
  } else if (authenticity === 'unknown') {
    reasons.push('Investigate: the employer and vacancy source are not verified as official.');
  }

  if (role === 'not_supported') {
    reasons.push('Reject: this is an electronics/electrical-heavy role outside the candidate’s stated experience.');
  }

  const remote = isRemoteRole(job);
  if (remote && !remoteIncludesCurrentResidence(profile, job)) {
    reasons.push('Investigate: remote eligibility for Saudi Arabia is not stated.');
  } else if (!remote && !/\b(saudi arabia|saudi|jeddah|riyadh)\b/i.test(String(job.location || ''))) {
    if (visa === 'not_supported') {
      reasons.push('Reject: the vacancy explicitly does not offer visa sponsorship.');
    } else if (visa === 'unknown') {
      reasons.push('Investigate: vacancy-specific visa sponsorship for an overseas applicant is not confirmed.');
    }
  } else if (!remote) {
    reasons.push('Investigate: Saudi work authorization / Iqama transfer eligibility needs confirmation.');
  }

  if (authenticity === 'not_supported' || role === 'not_supported' || visa === 'not_supported' || (remote && !remoteIncludesCurrentResidence(profile, job))) {
    return { status: 'block', visa, authenticity, role, reasons };
  }

  const localSaudiRole = !remote && /\b(saudi arabia|saudi|jeddah|riyadh)\b/i.test(String(job.location || ''));
  const needsVisa = !remote && !localSaudiRole;
  const localIqamaTransferConfirmed = /\b(transferable iqama|iqama transfer (?:available|accepted)|sponsorship transfer (?:available|accepted)|transfer of sponsorship)\b/i.test(String(job.description || ''));
  const remoteEligible = !remote || remoteIncludesCurrentResidence(profile, job);
  if (authenticity !== 'confirmed' || (needsVisa && visa !== 'confirmed') || (localSaudiRole && !localIqamaTransferConfirmed) || !remoteEligible) {
    return { status: 'review', visa, authenticity, role, reasons };
  }

  return { status: 'pass', visa, authenticity, role, reasons };
}
